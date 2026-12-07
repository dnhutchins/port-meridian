// WebGL2 rasterizer backend for the Port Meridian renderer.
// The scene code still builds, culls and projects polygons exactly as before; this
// module replaces the per-pixel software rasterizer with GPU triangles. Procedural
// textures become a mipmapped texture array, the fixed-point post pass (night
// darkening, emissive windows, distance fog) moves into the fragment shader, and
// translucent "light pools" brighten what is below them via multiplicative blending.
const VS = `#version 300 es
layout(location=0) in vec2 aPos; layout(location=1) in float aD; layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aCol; layout(location=4) in vec4 aEx; layout(location=5) in float aBias;
uniform vec2 uScreen; uniform float uBiasOn;
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; out float vD;
const float N=4.0, F=40000.0;
void main(){
  float d=max(aD,0.5);
  float db=max(d-aBias*uBiasOn, 1.0);
  float zn=(F+N)/(F-N)-2.0*F*N/((F-N)*db);
  vec2 ndc=vec2(aPos.x/uScreen.x*2.0-1.0, 1.0-aPos.y/uScreen.y*2.0);
  gl_Position=vec4(ndc*d, zn*d, d);
  vUV=aUV; vCol=aCol; vEx=aEx; vD=aD;
}`;
const FS = `#version 300 es
precision highp float; precision mediump sampler2DArray;
uniform sampler2DArray uTex; uniform vec3 uLight; uniform vec3 uFog; uniform vec2 uFogRange; uniform vec3 uWarm; uniform int uGlow;
in vec2 vUV; in vec4 vCol; flat in vec4 vEx; in float vD;
out vec4 outColor;
void main(){
  vec3 c=vCol.rgb*2.0; float a=vCol.a; float emit=vEx.z;
  int mode=int(vEx.y*255.0+0.5);
  if(mode>0){
    vec4 t=texture(uTex, vec3(vUV, floor(vEx.x*255.0+0.5)));
    c*=t.rgb*2.0;
    if(mode==2 && t.a<0.5) discard;
    if(mode==3){ float ev=t.a*vEx.w; if(ev>0.003){ c=mix(c,uWarm,ev); emit=max(emit,ev); } }
  }
  if(uGlow==1){
    // multiplicative brighten: dst*(1+src) undoes night darkening under lamps/headlights
    vec3 L=max(uLight,vec3(0.08));
    vec3 k=(vec3(1.0)-L)*emit/L*vec3(1.0,0.9,0.72);
    float f=clamp((vD-uFogRange.x)/(uFogRange.y-uFogRange.x),0.0,1.0); f=f*(2.0-f);
    outColor=vec4(min(k*(1.0-f),vec3(1.0)),1.0); return;
  }
  vec3 L=mix(uLight, vec3(1.0), emit);
  c=min(c,vec3(1.0))*L;
  float f=clamp((vD-uFogRange.x)/(uFogRange.y-uFogRange.x),0.0,1.0); f=f*(2.0-f);
  c=mix(c,uFog,f);
  outColor=vec4(c*a, a);
}`;

const STRIDE = 32, FLOATS = 8, TEX_BIAS = 1048576;
class VList {
  constructor() { this.n = 0; this.alloc(4096); }
  alloc(verts) {
    const buf = new ArrayBuffer(verts * STRIDE), old = this.u8;
    this.buf = buf; this.f32 = new Float32Array(buf); this.u8 = new Uint8Array(buf); this.cap = verts;
    if (old) this.u8.set(old.subarray(0, this.n * STRIDE));
  }
  ensure(k) { if (this.n + k > this.cap) this.alloc(Math.max(this.cap * 2, this.n + k)); }
}

export function createGLBackend(textureList) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  try { gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); }
  catch (e) { console.warn('WebGL shader error — using software renderer.', e); return null; }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('WebGL link error', gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);
  const U = n => gl.getUniformLocation(prog, n);
  const uScreen = U('uScreen'), uBiasOn = U('uBiasOn'), uLight = U('uLight'), uFog = U('uFog'), uFogRange = U('uFogRange'), uWarm = U('uWarm'), uGlow = U('uGlow');
  gl.uniform1i(U('uTex'), 0);

  // ---- textures → one RGBA8 2D array; rgb = multiplier/2, alpha = cutout or emission mask
  textureList.forEach((t, i) => { t.glIndex = i; });
  const TS = 64, layers = Math.max(1, textureList.length), data = new Uint8Array(TS * TS * 4 * layers);
  textureList.forEach((t, li) => {
    const m = t.mips[0], base = li * TS * TS * 4;
    for (let i = 0; i < TS * TS; i++) {
      const o = base + i * 4;
      data[o] = Math.min(255, m.c[i * 3] * 127.5); data[o + 1] = Math.min(255, m.c[i * 3 + 1] * 127.5); data[o + 2] = Math.min(255, m.c[i * 3 + 2] * 127.5);
      data[o + 3] = m.a ? (m.a[i] ? 255 : 0) : (m.e ? m.e[i] : 255);
    }
  });
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TS, TS, layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));

  // ---- geometry
  const vbo = gl.createBuffer(), vao = gl.createVertexArray();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, STRIDE, 8);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE, 12);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 20);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, STRIDE, 24);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, STRIDE, 28);
  // lists[layer][0=opaque,1=translucent,2=glow]
  const lists = [[new VList(), new VList(), new VList()], [new VList(), new VList(), new VList()]];
  let layer = 0, W = 1, H = 1, scale = 1, tris = 0;

  function put(L, p, r, g, b, a, li, mode, emit, nightE, bias) {
    const o = L.n * FLOATS, f = L.f32, u = L.u8, ob = L.n * STRIDE;
    f[o] = p.x; f[o + 1] = p.y; f[o + 2] = p.d;
    if (mode) { f[o + 3] = (p.tu - TEX_BIAS) / 64; f[o + 4] = (p.tv - TEX_BIAS) / 64; } else { f[o + 3] = 0; f[o + 4] = 0; }
    u[ob + 20] = r; u[ob + 21] = g; u[ob + 22] = b; u[ob + 23] = a;
    u[ob + 24] = li; u[ob + 25] = mode; u[ob + 26] = emit; u[ob + 27] = nightE;
    f[o + 7] = bias;
    L.n++;
  }
  const c8 = v => v <= 0 ? 0 : v >= 510 ? 255 : (v * .5) | 0;
  function tri(A, B, C, R, G, Bc, alpha, t, bias, emit, nightE) {
    const glow = alpha < .985 && !t && emit > 0, opaque = alpha >= .985 || !!t;
    const L = lists[layer][glow ? 2 : opaque ? 0 : 1];
    L.ensure(3);
    const r = c8(R), g = c8(G), b = c8(Bc), a = opaque ? 255 : Math.max(0, Math.min(255, Math.round(alpha * 255)));
    const li = t ? t.glIndex : 0, mode = t ? (t.cutout ? 2 : t.mips[0].e ? 3 : 1) : 0, ne = Math.max(0, Math.min(255, Math.round(nightE * 255))), em = Math.max(0, Math.min(255, emit | 0));
    put(L, A, r, g, b, a, li, mode, em, ne, bias); put(L, B, r, g, b, a, li, mode, em, ne, bias); put(L, C, r, g, b, a, li, mode, em, ne, bias);
    tris++;
  }
  function line(A, B, R, G, Bc, alpha, width, bias, emit) {
    const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy); if (len < .2) return;
    const hw = Math.max(.5, width * .5), nx = -dy / len * hw, ny = dx / len * hw;
    const p0 = { x: A.x + nx, y: A.y + ny, d: A.d }, p1 = { x: B.x + nx, y: B.y + ny, d: B.d }, p2 = { x: B.x - nx, y: B.y - ny, d: B.d }, p3 = { x: A.x - nx, y: A.y - ny, d: A.d };
    tri(p0, p1, p2, R, G, Bc, alpha, null, bias, emit, 0); tri(p0, p2, p3, R, G, Bc, alpha, null, bias, emit, 0);
  }
  function begin(cssW, cssH, pixelScale) {
    scale = pixelScale; W = cssW; H = cssH;
    const pw = Math.max(1, Math.round(cssW * pixelScale)), ph = Math.max(1, Math.round(cssH * pixelScale));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    for (const l of lists) for (const L of l) L.n = 0;
    layer = 0; tris = 0;
  }
  function draw(L) { if (!L.n) return; gl.bufferData(gl.ARRAY_BUFFER, L.u8.subarray(0, L.n * STRIDE), gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES, 0, L.n); }
  function end(env) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.uniform2f(uScreen, W, H);
    gl.uniform3f(uLight, env.light[0], env.light[1], env.light[2]);
    gl.uniform3f(uFog, env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform2f(uFogRange, env.fogStart, env.fogEnd);
    gl.uniform3f(uWarm, 1.0, 214 / 255, 150 / 255);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    for (let li = 0; li < 2; li++) {
      const [op, tr, gw] = lists[li];
      gl.uniform1f(uBiasOn, 1); gl.uniform1i(uGlow, 0);
      gl.disable(gl.BLEND); gl.depthMask(true); draw(op);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); draw(tr);
      if (gw.n) { gl.uniform1i(uGlow, 1); gl.blendFunc(gl.DST_COLOR, gl.ONE); draw(gw); gl.uniform1i(uGlow, 0); }
      if (li === 0) {
        // Ground layers were depth-tested with their decal bias; now lay down their TRUE
        // depth so cars, people and props are occluded correctly against kerbs and hills.
        gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false);
        gl.uniform1f(uBiasOn, 0); draw(op); gl.colorMask(true, true, true, true);
      }
    }
    gl.depthMask(true);
    return canvas;
  }
  return {
    canvas, tri, line, begin, end,
    setLayer(l) { layer = l ? 1 : 0; },
    get triangles() { return tris; },
    renderer: (() => { const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'WebGL2'; })()
  };
}
