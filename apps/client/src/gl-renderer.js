// WebGL2 rasterizer backend for the Port Meridian renderer.
// The scene code still builds, culls and projects polygons; this module rasterizes
// them on the GPU. Each fragment reconstructs its camera-relative world position from
// depth, which gives per-pixel face normals (derivatives), tangent frames for normal
// mapping (cotangent frame from UV derivatives), view vectors for specular and sky
// reflections, and world-space macro variation that hides texture tiling.
// Materials: 0 default (gloss from material map) · 1 glass · 2 car paint · 3 water ·
// 4 metal · 255 shadow decal (stencilled so overlapping shadows darken only once).
const VS = `#version 300 es
layout(location=0) in vec2 aPos; layout(location=1) in float aD; layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aCol; layout(location=4) in vec4 aEx; layout(location=5) in float aBias; layout(location=6) in vec4 aMat;
uniform vec2 uScreen; uniform float uBiasOn; uniform vec2 uYaw; uniform vec2 uProj;
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; flat out float vMat; out float vD; out vec3 vP;
const float N=4.0, F=70000.0;
void main(){
  float d=max(aD,0.5);
  float db=max(d-aBias*uBiasOn, 1.0);
  float zn=(F+N)/(F-N)-2.0*F*N/((F-N)*db);
  vec2 ndc=vec2(aPos.x/uScreen.x*2.0-1.0, 1.0-aPos.y/uScreen.y*2.0);
  gl_Position=vec4(ndc*d, zn*d, d);
  float r=(aPos.x-uScreen.x*0.5)*aD/uProj.x, z=(uProj.y-aPos.y)*aD/uProj.x;
  vP=vec3(aD*uYaw.x-r*uYaw.y, aD*uYaw.y+r*uYaw.x, z);
  vUV=aUV; vCol=aCol; vEx=aEx; vD=aD; vMat=aMat.x*255.0;
}`;
const FS = `#version 300 es
precision highp float; precision mediump sampler2DArray;
uniform sampler2DArray uTex; uniform sampler2DArray uMatTex;
uniform vec3 uLight; uniform vec3 uFog; uniform vec2 uFogRange; uniform vec3 uWarm; uniform int uGlow;
uniform vec3 uSun; uniform vec2 uAmbDif; uniform vec3 uSky; uniform vec3 uHor; uniform vec3 uSunCol; uniform vec2 uCamXY; uniform float uTime; uniform float uDetail;
uniform int uGrassL; uniform int uDirtL; uniform int uAnti; uniform vec2 uWet; uniform float uFogLin;
in vec2 vUV; in vec4 vCol; flat in vec4 vEx; flat in float vMat; in float vD; in vec3 vP;
out vec4 outColor;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec3 c=vCol.rgb*2.0; float a=vCol.a; float emit=vEx.z;
  int mode=int(vEx.y*255.0+0.5), mat=int(vMat+0.5);
  float fog=clamp((vD-uFogRange.x)/(uFogRange.y-uFogRange.x),0.0,1.0); fog=mix(fog*(2.0-fog),fog,uFogLin);   // high up: an even haze, so the far horizon reads
  if(uGlow==1){
    vec3 L=max(uLight,vec3(0.08));
    vec3 k=(vec3(1.0)-L)*emit/L*vec3(1.0,0.9,0.72);
    outColor=vec4(min(k*(1.0-fog),vec3(1.0)),1.0); return;
  }
  if(mat==255){ float sa=a*(1.0-fog); outColor=vec4(c*sa,sa); return; }
  vec3 dpx=dFdx(vP), dpy=dFdy(vP), cr=cross(dpx,dpy);
  vec3 Nf=dot(cr,cr)>1e-24?normalize(cr):vec3(0.0,0.0,1.0);
  if(dot(Nf,vP)>0.0) Nf=-Nf;
  vec3 N=Nf; float gloss=0.04, cav=1.0, wetK=1.0;
  if(mode>0){
    float lay=floor(vEx.x*255.0+0.5); int li=int(lay);
    vec3 uvl=vec3(vUV, lay);
    vec4 t=texture(uTex,uvl);
    // anti-tiling: blend in a rotated, rescaled second sample on ground layers
    if(li<31 && ((uAnti>>li)&1)==1){
      vec2 wq=vP.xy+uCamXY;
      vec4 t2=texture(uTex,vec3(mat2(0.8,-0.6,0.6,0.8)*vUV*0.37+vec2(0.31,0.17),lay));
      t.rgb=mix(t.rgb,t2.rgb,(li==uGrassL?0.3:0.18)+(li==uGrassL?0.45:0.25)*vn(wq*0.011));
    }
    c*=t.rgb*2.0;
    if(li==uGrassL){
      wetK=0.3;
      vec2 wq=vP.xy+uCamXY;
      float n1=vn(wq*0.0022)*0.65+vn(wq*0.009)*0.35, n2=vn(wq*0.031+7.3);
      c*=mix(vec3(1.0),vec3(1.14,1.05,0.74),smoothstep(0.56,0.82,n1)*0.85);   // dry, sun-bleached
      c*=mix(vec3(1.0),vec3(0.82,0.98,0.80),smoothstep(0.44,0.18,n1)*0.8);    // lush and damp
      c*=mix(vec3(1.0),vec3(0.80,0.88,0.77),smoothstep(0.62,0.86,n2)*0.5);    // clover/shade clumps
      float dn=vn(wq*0.0065+3.1)*0.62+vn(wq*0.045)*0.38, dm=smoothstep(0.72,0.8,dn);
      if(dm>0.0){ vec4 td=texture(uTex,vec3(vUV*1.3,float(uDirtL))); c=mix(c,vec3(0.60,0.51,0.38)*td.rgb*2.2,dm*0.85); }   // worn earth
    }
    if(mode==2 && t.a<0.5) discard;
    vec4 m=texture(uMatTex,uvl);
    vec2 nxy=(m.rg*2.0-1.0)*uDetail; vec3 nm=vec3(nxy, sqrt(max(0.05,1.0-dot(nxy,nxy))));
    vec2 dux=dFdx(vUV), duy=dFdy(vUV);
    vec3 p2=cross(dpy,Nf), p1=cross(Nf,dpx);
    vec3 Tg=p2*dux.x+p1*duy.x, Bg=p2*dux.y+p1*duy.y;
    float mx=max(dot(Tg,Tg),dot(Bg,Bg));
    if(mx>1e-24){ float im=inversesqrt(mx); N=normalize(Tg*im*nm.x+Bg*im*nm.y+Nf*nm.z); if(dot(N,Nf)<0.2) N=Nf; }
    gloss=m.b; cav=mix(1.0,m.a,uDetail);
    if(mode==3){ float ev=t.a*vEx.w; if(ev>0.003){ c=mix(c,uWarm,ev); emit=max(emit,ev); } }
  }
  vec2 wp=vP.xy+uCamXY;
  float refl=gloss*gloss*0.5;
  if(mat==1){ gloss=0.93; refl=0.55; }
  else if(mat==2){ gloss=max(gloss,0.86); refl=0.36; }
  else if(mat==3){
    gloss=0.92; refl=0.72;
    vec2 g=vec2(vn(wp*0.03+vec2(uTime*0.25,0.0))-vn(wp*0.03+vec2(uTime*0.25+0.37,0.0)),
                vn(wp*0.045+vec2(0.0,uTime*0.3))-vn(wp*0.045+vec2(0.37,uTime*0.3)));
    g+=vec2(vn(wp*0.13-uTime*0.6)-0.5, vn(wp*0.13+9.0+uTime*0.5)-0.5)*0.35;
    N=normalize(Nf+vec3(g*1.2,0.0));
  }
  else if(mat==4){ gloss=max(gloss,0.6); refl=0.25; }
  // weather: wet surfaces darken and turn glossy; puddles collect on flat hard ground, rippled by rain
  if(uWet.x>0.001 && mat!=3 && emit<0.5){
    float up=smoothstep(0.45,0.9,Nf.z), w=uWet.x*mix(0.25,1.0,up);
    c*=1.0-0.36*w*(1.0-gloss*0.6);
    gloss=mix(gloss,max(gloss,0.72*wetK),w); refl=max(refl,0.3*w*wetK);
    N=normalize(mix(N,Nf,w*wetK*mix(0.55,1.0,smoothstep(150.0,700.0,vD))));   // water films over the fine surface detail
    if(up>0.5 && wetK>0.9){
      float pn=vn(wp*0.0032)*0.72+vn(wp*0.011+3.7)*0.28, th=0.74-0.14*uWet.x;
      float pm=smoothstep(th,th+0.05,pn)*up*smoothstep(0.15,0.5,uWet.x);
      if(pm>0.0){
        vec2 rg=vec2(vn(wp*0.16+vec2(uTime*3.0,0.0))-0.5, vn(wp*0.16+vec2(5.0,-uTime*2.6))-0.5)*uWet.y*0.3*smoothstep(420.0,80.0,vD);
        N=normalize(mix(N,normalize(Nf+vec3(rg,0.0)),pm)); gloss=mix(gloss,0.95,pm); refl=mix(refl,0.6,pm); c*=1.0-0.3*pm;
      }
    }
  }
  // bump lighting relative to the CPU-baked face shading, cavity darkening, warm key / cool fill
  float amb=uAmbDif.x, dif=uAmbDif.y;
  float lf=max(dot(Nf,uSun),0.0), lp=max(dot(N,uSun),0.0);
  c*=clamp((amb+dif*lp)/max(amb+dif*lf,0.05),0.55,1.6)*mix(1.0,cav,0.8);
  float sunlit=clamp(dif*lp/(amb+dif*lp+0.001)*1.6,0.0,1.0);
  c*=mix(vec3(0.9,0.95,1.08),uSunCol,sunlit);
  // large-scale weathering/colour drift on upward surfaces breaks visible tiling
  float mv=vn(wp*0.0016)*0.6+vn(wp*0.0061)*0.4;
  c*=mix(1.0,0.84+0.32*mv,smoothstep(0.55,0.9,Nf.z)*(mode>0?1.0:0.5));
  // night darkening (except emissive), then sky reflection and sun/moon glints
  vec3 Lt=mix(uLight,vec3(1.0),emit);
  c=min(c,vec3(1.25))*Lt;
  vec3 V=normalize(-vP), R=reflect(-V,N);
  vec3 env=R.z>0.0?mix(uHor,uSky,pow(clamp(R.z,0.0,1.0),0.6)):mix(uHor*0.6,uHor*0.3,clamp(-R.z*3.0,0.0,1.0));
  float fr=refl*(0.22+0.78*pow(1.0-max(dot(N,V),0.0),3.0));
  c=mix(c,env,clamp(fr,0.0,1.0)*(1.0-emit*0.7));
  vec3 H=normalize(uSun+V);
  float sp=pow(max(dot(N,H),0.0),mix(8.0,180.0,gloss))*gloss*(0.4+0.6*gloss)*smoothstep(-0.02,0.12,uSun.z)*dif*2.0;
  c+=sp*uSunCol*0.9;
  c=mix(c,uFog,fog);
  float l=dot(c,vec3(0.299,0.587,0.114)); c=mix(vec3(l),c,0.92); c=c*(1.04-0.04*c);
  outColor=vec4(c*a,a);
}`;

const STRIDE = 36, FLOATS = 9, TEX_BIAS = 1048576;
class VList {
  constructor(cap = 4096) { this.n = 0; this.alloc(cap); }
  alloc(verts) {
    const buf = new ArrayBuffer(verts * STRIDE), old = this.u8;
    this.buf = buf; this.f32 = new Float32Array(buf); this.u8 = new Uint8Array(buf); this.cap = verts;
    if (old) this.u8.set(old.subarray(0, this.n * STRIDE));
  }
  ensure(k) { if (this.n + k > this.cap) this.alloc(Math.max(this.cap * 2, this.n + k)); }
}

export function createGLBackend(textureList) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  try { gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); }
  catch (e) { console.warn('WebGL shader error — using software renderer.', e); return null; }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('WebGL link error', gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);
  const U = {}; for (const n of ['uScreen', 'uBiasOn', 'uYaw', 'uProj', 'uLight', 'uFog', 'uFogRange', 'uWarm', 'uGlow', 'uSun', 'uAmbDif', 'uSky', 'uHor', 'uSunCol', 'uCamXY', 'uTime', 'uDetail', 'uGrassL', 'uDirtL', 'uAnti', 'uWet', 'uFogLin']) U[n] = gl.getUniformLocation(prog, n);
  gl.uniform1i(U.uGrassL, -1); gl.uniform1i(U.uDirtL, 0); gl.uniform1i(U.uAnti, 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'uTex'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'uMatTex'), 1);

  // ---- materials → two RGBA8 texture arrays (colour/mask and normal/gloss/cavity)
  textureList.forEach((t, i) => { t.glIndex = i; });
  const TS = textureList[0]?.gl?.size || 256, layers = Math.max(1, textureList.length);
  const colorData = new Uint8Array(TS * TS * 4 * layers), matData = new Uint8Array(TS * TS * 4 * layers);
  textureList.forEach((t, li) => { colorData.set(t.gl.color, li * TS * TS * 4); matData.set(t.gl.mat, li * TS * TS * 4); });
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const makeArray = (unit, data) => {
    const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TS, TS, layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return tex;
  };
  const colorTex = makeArray(0, colorData), matTex = makeArray(1, matData);

  // ---- geometry
  // every list owns a persistent, grow-only GPU buffer + VAO. Each frame the
  // vertices are written in place (bufferSubData) and uploaded once, even when the list
  // is drawn twice. Re-creating buffer storage on every draw (bufferData per call) churns
  // driver memory and, on some drivers, let a draw read a buffer mid-reallocation, which
  // showed up as one-frame spikes shooting off real geometry.
  // buffers are sized for the busiest views up front and are NEVER reallocated
  // in place. Some drivers (seen on Linux/Mesa) briefly read stale storage after a buffer
  // is resized, which drew one-frame slivers early in a session while buffers were still
  // growing. If a list ever outgrows its buffer we switch to a brand-new buffer + VAO and
  // delete the old pair a few frames later, once the GPU is surely done with it.
  const retired = [];
  function attachGPU(L, verts = L.cap) {
    L.vbo = gl.createBuffer(); L.vao = gl.createVertexArray(); L.upFrame = -1;
    L.gpuBytes = verts * STRIDE;
    gl.bindVertexArray(L.vao); gl.bindBuffer(gl.ARRAY_BUFFER, L.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, L.gpuBytes, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, STRIDE, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE, 12);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 20);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, STRIDE, 24);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, STRIDE, 28);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, STRIDE, 32);
    return L;
  }
  // lists[layer][0=opaque,1=translucent,2=glow,3=shadow]
  // vertex capacities [opaque, translucent, glow, shadow] for layer 0 (ground) and layer 1 (objects)
  const CAPS = [[300000, 60000, 30000, 150000], [480000, 150000, 60000, 30000]];
  const lists = CAPS.map(cs => cs.map(c => attachGPU(new VList(c))));
  gl.bindVertexArray(null);
  let frameId = 0;
  let layer = 0, W = 1, H = 1, tris = 0, detail = 1;

  function put(L, p, r, g, b, a, li, mode, emit, nightE, bias, mat) {
    const o = L.n * FLOATS, f = L.f32, u = L.u8, ob = L.n * STRIDE;
    f[o] = p.x; f[o + 1] = p.y; f[o + 2] = p.d;
    if (mode) { f[o + 3] = (p.tu - TEX_BIAS) / 64; f[o + 4] = (p.tv - TEX_BIAS) / 64; } else { f[o + 3] = 0; f[o + 4] = 0; }
    u[ob + 20] = r; u[ob + 21] = g; u[ob + 22] = b; u[ob + 23] = a;
    u[ob + 24] = li; u[ob + 25] = mode; u[ob + 26] = emit; u[ob + 27] = nightE;
    f[o + 7] = bias; u[ob + 32] = mat;
    L.n++;
  }
  const c8 = v => v <= 0 ? 0 : v >= 510 ? 255 : (v * .5) | 0;
  function tri(A, B, C, R, G, Bc, alpha, t, bias, emit, nightE, mat = 0) {
    const shadow = mat === 255, glow = !shadow && alpha < .985 && !t && emit > 0, opaque = !shadow && (alpha >= .985 || !!t);
    const L = lists[layer][shadow ? 3 : glow ? 2 : opaque ? 0 : 1];
    L.ensure(3);
    const r = c8(R), g = c8(G), b = c8(Bc), a = opaque ? 255 : Math.max(0, Math.min(255, Math.round(alpha * 255)));
    const li = t ? t.glIndex : 0, mode = t ? (t.cutout ? 2 : t.mips[0].e ? 3 : 1) : 0, ne = Math.max(0, Math.min(255, Math.round(nightE * 255))), em = Math.max(0, Math.min(255, emit | 0));
    put(L, A, r, g, b, a, li, mode, em, ne, bias, mat); put(L, B, r, g, b, a, li, mode, em, ne, bias, mat); put(L, C, r, g, b, a, li, mode, em, ne, bias, mat);
    tris++;
  }
  function line(A, B, R, G, Bc, alpha, width, bias, emit) {
    const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy); if (len < .2) return;
    const hw = Math.max(.5, width * .5), nx = -dy / len * hw, ny = dx / len * hw;
    const p0 = { x: A.x + nx, y: A.y + ny, d: A.d }, p1 = { x: B.x + nx, y: B.y + ny, d: B.d }, p2 = { x: B.x - nx, y: B.y - ny, d: B.d }, p3 = { x: A.x - nx, y: A.y - ny, d: A.d };
    tri(p0, p1, p2, R, G, Bc, alpha, null, bias, emit, 0); tri(p0, p2, p3, R, G, Bc, alpha, null, bias, emit, 0);
  }
  function begin(cssW, cssH, pixelScale) {
    W = cssW; H = cssH;
    const pw = Math.max(1, Math.round(cssW * pixelScale)), ph = Math.max(1, Math.round(cssH * pixelScale));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    for (const l of lists) for (const L of l) L.n = 0;
    layer = 0; tris = 0; frameId++;
    for (let i = retired.length - 1; i >= 0; i--) if (frameId - retired[i].frame > 4) { gl.deleteBuffer(retired[i].vbo); gl.deleteVertexArray(retired[i].vao); retired.splice(i, 1); }
  }
  function draw(L) {
    if (!L.n) return;
    gl.bindVertexArray(L.vao); gl.bindBuffer(gl.ARRAY_BUFFER, L.vbo);
    if (L.upFrame !== frameId) {
      const bytes = L.n * STRIDE;
      if (bytes > L.gpuBytes) {
        retired.push({ vbo: L.vbo, vao: L.vao, frame: frameId });
        attachGPU(L, Math.max(L.cap, Math.ceil(L.n * 1.5)));
        console.info(`[gl] vertex buffer replaced: ${Math.round(L.gpuBytes / 1048576)} MB (${L.n} vertices)`);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, L.u8, 0, bytes);
      L.upFrame = frameId;
    }
    gl.drawArrays(gl.TRIANGLES, 0, L.n - L.n % 3);
  }
  // env: day/night colours from the game; f: camera + lighting for this frame
  function end(env, f) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, colorTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, matTex);
    gl.uniform2f(U.uScreen, W, H);
    gl.uniform3f(U.uLight, env.light[0], env.light[1], env.light[2]);
    gl.uniform3f(U.uFog, env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform2f(U.uFogRange, env.fogStart, env.fogEnd);
    gl.uniform3f(U.uWarm, 1.0, 214 / 255, 150 / 255);
    gl.uniform2f(U.uYaw, f.cos, f.sin); gl.uniform2f(U.uProj, f.focal, f.horizon); gl.uniform2f(U.uCamXY, f.x, f.y);
    gl.uniform3f(U.uSun, f.sun[0], f.sun[1], f.sun[2]); gl.uniform2f(U.uAmbDif, f.amb, f.dif);
    gl.uniform3f(U.uSky, env.top[0] / 255, env.top[1] / 255, env.top[2] / 255); gl.uniform3f(U.uHor, env.hor[0] / 255, env.hor[1] / 255, env.hor[2] / 255);
    gl.uniform3f(U.uSunCol, f.sunCol[0], f.sunCol[1], f.sunCol[2]); gl.uniform1f(U.uTime, f.time % 1000); gl.uniform1f(U.uDetail, detail);
    gl.uniform2f(U.uWet, env.wet || 0, env.rain || 0); gl.uniform1f(U.uFogLin, env.fogLin || 0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    for (let li = 0; li < 2; li++) {
      const [op, tr, gw, sd] = lists[li];
      gl.uniform1f(U.uBiasOn, 1); gl.uniform1i(U.uGlow, 0);
      gl.disable(gl.BLEND); gl.depthMask(true); draw(op);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      draw(tr);
      if (sd.n) {
        // shadows: each pixel darkened at most once, however many shadows overlap
        gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        draw(sd); gl.disable(gl.STENCIL_TEST);
      }
      if (gw.n) { gl.uniform1i(U.uGlow, 1); gl.blendFunc(gl.DST_COLOR, gl.ONE); draw(gw); gl.uniform1i(U.uGlow, 0); }
      if (li === 0) {
        // Ground layers were depth-tested with their decal bias; now lay down their TRUE
        // depth so cars, people and props are occluded correctly against kerbs and hills.
        gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false);
        gl.uniform1f(U.uBiasOn, 0); draw(op); gl.colorMask(true, true, true, true);
      }
    }
    gl.depthMask(true);
    return canvas;
  }
  return {
    setGroundLayers(grass, dirt, anti) { gl.useProgram(prog); gl.uniform1i(U.uGrassL, grass); gl.uniform1i(U.uDirtL, dirt); gl.uniform1i(U.uAnti, anti); },
    canvas, tri, line, begin, end,
    setLayer(l) { layer = l ? 1 : 0; },
    set detail(v) { detail = v; }, get detail() { return detail; },
    get triangles() { return tris; },
    renderer: (() => { const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'WebGL2'; })()
  };
}
