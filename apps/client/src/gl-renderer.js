// WebGL2 rasterizer backend for the Port Meridian renderer.
// The scene code builds and culls polygons, or hands over retained meshes and instances;
// this module projects them in the vertex shader and rasterizes them on the GPU. Each fragment reconstructs its camera-relative world position from
// depth, which gives per-pixel face normals (derivatives), tangent frames for normal
// mapping (cotangent frame from UV derivatives), view vectors for specular and sky
// reflections, and world-space macro variation that hides texture tiling.
// Materials: 0 default (gloss from material map) · 1 glass · 2 car paint · 3 water ·
// 4 metal · 6 airfield light (cuts through fog) · 7 open water · 255 shadow decal (stencilled so overlapping shadows darken only once).
// Texture mode 4 is the far facade: no texture, the window grid of the facade textures drawn
// procedurally (same bays, floors and lit windows), filtered for distance. aMat.zw is a
// screen-door range: the polygon shows only where the 8×8 Bayer threshold falls in [z,w), so two
// levels of detail can cross-fade with opaque geometry (no sorting, no double-blended seams).
import { MESH_STRIDE, MESH_OBJ_STRIDE, DEEP_R, NEAR_R, n8 } from './mesh.js';
import { VIEW } from './reach.js';
import { WALL, ROWS, FLOOR, LINE_GAP } from './textures.js';
import { WALLS, WALL_NAMES, STYLE_NO, NEW } from './facades.js';
const glf = v => Number(v).toFixed(1);   // a number as a GLSL float
// (v25.7) facades.js's table as GLSL constants, one entry a facade
const NF = WALL_NAMES.length, facArr = (type, name, f) => `const ${type} ${name}[${NF}]=${type}[${NF}](${WALL_NAMES.map(k => { const v = f(WALLS[k]); return Array.isArray(v) ? `${type}(${v.map(q => q.toFixed(4)).join(',')})` : v.toFixed(4); }).join(',')});\n`;
const in64 = r => r.map(v => v / 64);
const cuts = rs => '(' + rs.map(r => `inR(q,vec4(${r.map(glf).join(',')}))`).join('||') + ')';   // (v21.23) any of WALL's rectangles
import { MODEL_STRIDE, PERSON_STRIDE } from './gltf.js';
import { SHAPE_DATA, SHAPE_FLOATS, INST_STRIDE } from './far-instances.js';
import { treeShapeData, TREE_VFLOATS, TREE_STRIDE, TREE_SHAPE } from './tree-instances.js';
import { LL_MAX, LG_N } from './local-lights.js';
import { tonesOf } from './look.js';
const VS = `
// (v21.3) The vertex shader projects. aPos is the vertex in world space relative to the camera (the
// CPU subtracts the camera in double precision, so float32 is plenty); yaw, pitch and focal length
// arrive as uniforms. The old pipeline sent screen-space x, y and view depth d and divided on the CPU.
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNrm;
layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aCol; layout(location=4) in vec4 aEx; layout(location=5) in float aBias; layout(location=6) in vec4 aMat;
uniform vec2 uScreen; uniform float uBiasOn; uniform vec2 uYaw; uniform vec2 uProj; uniform vec2 uPitch;
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; flat out vec4 vMat; out float vD; out vec3 vP;
out vec4 vNs;   // (v21.31) a smooth surface's own direction at this corner (w 1), its colour unlit; w 0: lit already
const float N=4.0, F=70000.0, ZA=(F+N)/(F-N), ZB=2.0*F*N/(F-N);
#ifdef SHADOW
// (v21.27) the sun's shadow map: a point is slid along the sun's direction onto the ground plane (uShA.xy, the
// flat shadows' shadowDir), so the map is a square on the ground (uShB.xy its centre from the camera, uShA.z one
// over its half-size); depth is height (uShB.z the lowest, uShB.w one over the range): higher is nearer the sun.
uniform vec4 uShA; uniform vec4 uShB;
vec4 shClip(vec3 p){ return vec4((p.xy+uShA.xy*p.z-uShB.xy)*uShA.z, 1.0-2.0*(p.z-uShB.z)*uShB.w, 1.0); }
#endif
void main(){
  float dh=aPos.x*uYaw.x+aPos.y*uYaw.y, r=aPos.y*uYaw.x-aPos.x*uYaw.y;     // forward and right of the camera, level
  float d=dh*uPitch.x+aPos.z*uPitch.y, zc=aPos.z*uPitch.x-dh*uPitch.y;      // view depth, and height on the pitched view plane
  // clip space written out linearly (this is x/d, y/d times d): the GPU clips against the near plane and the sides
  float cx=2.0*uProj.x*r/uScreen.x;
  float cy=(1.0-2.0*uProj.y/uScreen.y)*d+2.0*uProj.x*zc/uScreen.y;
  float db=max(d-aBias*uBiasOn, 1.0);
  float cz=d>=N ? ZA*d-ZB*d/db : ZA*d-ZB;   // depth bias only where the vertex is in front of the near plane
  gl_Position=vec4(cx, cy, cz, d);
  vP=aPos; vUV=aUV; vCol=aCol; vEx=aEx; vD=d; vMat=aMat*255.0; vNs=aNrm.w<-0.5?vec4(aNrm.xyz,1.0):vec4(0.0);
#ifdef SHADOW
  gl_Position=shClip(aPos);
#endif
}`;
// Static meshes (see mesh.js): the same projection, from positions relative to the mesh's corner (uOff
// is that corner relative to the camera), and the sun shading the CPU bakes in for everything else.
// MESH_NEAR, for meshes the camera stands in or by: the depth bias is applied per pixel (in the
// fragment shader). Per vertex it goes wrong on a polygon that passes behind the camera, which the CPU
// trims for moving geometry (viewPoly) but can't here. Writing depth costs the early depth test, so
// meshes further off keep the vertex bias, which is exact enough at that size on screen.
const MESH_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aCol; layout(location=4) in vec4 aEx; layout(location=5) in float aBias; layout(location=6) in vec4 aMat;
uniform vec2 uScreen; uniform float uBiasOn; uniform vec2 uYaw; uniform vec2 uProj; uniform vec2 uPitch; uniform vec3 uOff; uniform vec3 uSun; uniform vec2 uAmbDif; uniform float uNightE; uniform vec2 uDoor;
out vec4 vNs;   // (v21.31) as in VS: w 1 a smooth corner's direction (aNrm.w -1), lit per pixel
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; flat out vec4 vMat; flat out float vB; out float vD; out vec3 vP;
const float N=4.0, F=70000.0, ZA=(F+N)/(F-N), ZB=2.0*F*N/(F-N);
#ifdef MESH_OBJ
const float DEEP_R=${DEEP_R.toFixed(1)}, VIEW=${VIEW.toFixed(1)};
#endif
#ifdef MESH_OBJ
// (v21.6) A building mesh holds every version of its buildings; each vertex knows its building's centre (aObj)
// and which version it belongs to (aTag.x, mesh.js OBJ_*). The tests drawObjects made per building are made
// here: near detail within 1500, the lit version at night with the grid up (uObj.x), and the screen door
// that fades a building out toward the drawing distance (uObj.y), a house into its block and a small parcel
// building out early, all times the unit's fade-on (uObj.z).
layout(location=13) in vec2 aObj; layout(location=14) in vec4 aTag; layout(location=15) in float aSide;
uniform vec4 uObj; uniform vec4 uHide; uniform float uDbg; uniform vec4 uHideP[16]; uniform float uHideN;   // uDbg: __pm.objDebug bits (v21.19, debugging)
#endif
#ifdef SHADOW
// (v21.27) the sun's shadow map: a point is slid along the sun's direction onto the ground plane (uShA.xy, the
// flat shadows' shadowDir), so the map is a square on the ground (uShB.xy its centre from the camera, uShA.z one
// over its half-size); depth is height (uShB.z the lowest, uShB.w one over the range): higher is nearer the sun.
uniform vec4 uShA; uniform vec4 uShB;
vec4 shClip(vec3 p){ return vec4((p.xy+uShA.xy*p.z-uShB.xy)*uShA.z, 1.0-2.0*(p.z-uShB.z)*uShB.w, 1.0); }
#endif
#ifdef OBJ_CUT
out float vHid;   // (v21.22) 1 at a hidden corner; the pixel shader drops any triangle that has one (see the program list)
#endif
void main(){
  vec3 p=aPos+uOff;
#ifdef MESH_OBJ
  float ob=0.0;
#ifdef MESH_PROP
  // (v21.29) a props mesh (mesh.js packMesh with ranges): each polygon is shown from aSide out to its reach (aTag.zw, whole
  // units) from its object's centre, as the drawer showed it at that distance; t&1 fades it over the last 60 m of its reach,
  // t&2 with the unit's fade-on (uObj.z); t&4 / t&8 by day or lit only, as in a building mesh. uHideP: the centres of what is
  // drawn the old way this frame (knocked props, a lot with a broken fence), uHideN of them.
  { float dc=length(aObj+uOff.xy), reach=aTag.z+aTag.w*256.0; int t=int(aTag.x+0.5);
    bool hide=dc>=reach||dc<aSide||((t&4)!=0&&uObj.x>0.5)||((t&8)!=0&&uObj.x<0.5);
    vec2 cc=aObj+uOff.xy;
    for(int i=0;i<16;i++){ if(float(i*2)>=uHideN) break; vec4 h=uHideP[i]; if(length(cc-h.xy)<0.05||(float(i*2+1)<uHideN&&length(cc-h.zw)<0.05)){ hide=true; break; } }
    float k=((t&2)!=0?uObj.z:1.0)*((t&1)!=0?1.0-smoothstep(reach-600.0,reach,dc):1.0);
    ob=floor(clamp(k,0.0,1.0)*255.0+0.5);
#ifdef OBJ_CUT
    vHid=(hide||ob<=0.0)?1.0:0.0;
#endif
    if(hide||ob<=0.0){ vUV=vec2(0.0); vCol=vec4(0.0); vEx=vec4(0.0); vMat=vec4(0.0); vB=0.0; vD=0.0; vP=vec3(0.0); gl_Position=vec4(0.0,0.0,-2.0,1.0); return; }
  }
#else
  { float dc=length(aObj+uOff.xy); int t=int(aTag.x+0.5), dbg=int(uDbg+0.5);
    // (v21.14) t&128: a window's depth (near) within DEEP_R, or the flat wall it replaces (far) from DEEP_R to 1500
    float nearR=uObj.w;   // where near detail gives way to far: NEAR_R, or 0 while the chunk's near mesh is still being made (v25.12)
    bool hide=((t&128)!=0?((dbg&1)!=0?(t&1)==0:(t&1)!=0?dc>=DEEP_R:(dc<DEEP_R||dc>=nearR)):((t&1)!=0&&dc>=nearR)||((t&2)!=0&&dc<nearR))||((t&4)!=0&&uObj.x>0.5)||((t&8)!=0&&uObj.x<0.5);
    vec2 cc=aObj+uOff.xy; if((dbg&2)==0&&(length(cc-uHide.xy)<0.5||length(cc-uHide.zw)<0.5)) hide=true;   // drawn the old way (camera inside it)
    int fc=(dbg&4)!=0?0:int(aTag.y+0.5);   // seen from one side only: the rake boards of a gable end (1-4), an awning's top and underside (5, 6)
    if(fc>=5){ vec2 e=aTag.zw*(2.0/255.0)-1.0; vec3 fn=vec3(e,1.0-abs(e.x)-abs(e.y));
      if(fn.z<0.0) fn.xy=(1.0-abs(fn.yx))*vec2(fn.x>=0.0?1.0:-1.0,fn.y>=0.0?1.0:-1.0);
      if(-dot(uOff,fn)-aSide<=0.0) hide=true; }   // the camera's side of the plane (v21.15: from the polygon's offset aSide, the same at every corner, so whole polygons go)
    else if(fc>0){ vec2 fn=fc==1?vec2(1.0,0.0):fc==2?vec2(-1.0,0.0):fc==3?vec2(0.0,1.0):vec2(0.0,-1.0); if(-dot(uOff.xy,fn)-aSide<=0.0) hide=true; }
    float k;
    if((t&32)!=0){ float lim=((t&64)!=0?1500.0:2400.0)*VIEW; k=uObj.z*(1.0-smoothstep(lim-300.0,lim,dc)); }
    else{ k=uObj.z*(1.0-smoothstep(uObj.y-900.0,uObj.y-100.0,dc)); if((t&16)!=0) k*=1.0-smoothstep(2688.0*VIEW,3200.0*VIEW,dc); }
    ob=(dbg&8)!=0?255.0:floor(clamp(k,0.0,1.0)*255.0+0.5);
#ifdef OBJ_CUT
    vHid=(hide||ob<=0.0)?1.0:0.0;
#endif
    if(hide||ob<=0.0){ vUV=vec2(0.0); vCol=(dbg&16)!=0?vec4(0.0,2.0,0.0,1.0):vec4(0.0); vEx=vec4(0.0); vMat=vec4(0.0); vB=0.0; vD=0.0; vP=vec3(0.0); gl_Position=vec4(0.0,0.0,-2.0,1.0); return; }
  }
#endif
#endif
  float dh=p.x*uYaw.x+p.y*uYaw.y, r=p.y*uYaw.x-p.x*uYaw.y, d=dh*uPitch.x+p.z*uPitch.y, zc=p.z*uPitch.x-dh*uPitch.y;
  float cz=ZA*d-ZB;
#ifndef MESH_NEAR
  if(d>=N) cz=ZA*d-ZB*d/max(d-aBias*uBiasOn,1.0);
#endif
  gl_Position=vec4(2.0*uProj.x*r/uScreen.x, (1.0-2.0*uProj.y/uScreen.y)*d+2.0*uProj.x*zc/uScreen.y, cz, d);
  bool sm=aNrm.w<-0.5; vNs=sm?vec4(aNrm.xyz,1.0):vec4(0.0);
  float k=(aNrm.w>0.5||sm)?1.0:uAmbDif.x+uAmbDif.y*max(dot(aNrm.xyz,uSun),0.0);
  vP=p; vUV=aUV; vCol=vec4(aCol.rgb*k*0.5,aCol.a); vEx=vec4(aEx.xyz,aEx.w*uNightE); vMat=aMat*255.0; if(uDoor.y>0.0) vMat.zw=uDoor; vB=aBias*uBiasOn; vD=d;
#ifdef MESH_OBJ
  vMat.zw=ob<255.0?vec2(0.0,ob):vec2(0.0);
#endif
#ifdef SHADOW
  gl_Position=shClip(p);   // (v21.27) everything above decided as for the picture; only the projection is the sun's
#endif
}`;
// (v21.8) Loaded models (gltf.js): a vertex in the model's own frame, placed per draw by the part's origin
// relative to the camera (uOff) and its three axes in the world (forward, right, up). The normal goes to
// the fragment shader, which lights per pixel (MODEL), so round shapes shade smoothly.
const MODEL_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol;
uniform vec2 uScreen; uniform vec2 uYaw; uniform vec2 uProj; uniform vec2 uPitch; uniform vec3 uOff; uniform vec3 uAxF; uniform vec3 uAxR; uniform vec3 uAxU; uniform vec4 uTint; uniform vec4 uMP;   // uMP: glow, material, texture layer, texture mode (v21.10; 0: none)
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; flat out vec4 vMat; out float vD; out vec3 vP; out vec3 vN;
const float N=4.0, F=70000.0;
uniform float uNear;   // (v24.7) over 0: the vehicle you sit in, whose dash and pillars stand nearer than N (drawModels)
#ifdef SKIN
// (v21.28) people: each vertex follows up to four bones (aJ, aW); a bone is three rows of a 3×4 matrix taking the
// rest model to the world less uOff (people.js boneMatrices). aNrm.w names the colour slot: uPal[slot], or the
// vertex colour alone (slot 9, 'own').
layout(location=4) in vec4 aJ; layout(location=5) in vec4 aW;
uniform vec4 uBones[63]; uniform vec3 uPal[9];
out vec3 vR;   // (v25.8) the place on the rest model, for the weave of a cloth or the run of hair
#endif
#ifdef SHADOW
// (v21.27) the sun's shadow map: a point is slid along the sun's direction onto the ground plane (uShA.xy, the
// flat shadows' shadowDir), so the map is a square on the ground (uShB.xy its centre from the camera, uShA.z one
// over its half-size); depth is height (uShB.z the lowest, uShB.w one over the range): higher is nearer the sun.
uniform vec4 uShA; uniform vec4 uShB;
vec4 shClip(vec3 p){ return vec4((p.xy+uShA.xy*p.z-uShB.xy)*uShA.z, 1.0-2.0*(p.z-uShB.z)*uShB.w, 1.0); }
#endif
void main(){
#ifdef SKIN
  vec4 q=vec4(aPos,1.0), nq=vec4(aNrm.xyz,0.0); vec3 sp=vec3(0.0), sn=vec3(0.0);
  for(int k=0;k<4;k++){ int b=int(aJ[k]+0.5)*3; float w=aW[k];
    sp+=w*vec3(dot(uBones[b],q),dot(uBones[b+1],q),dot(uBones[b+2],q)); sn+=w*vec3(dot(uBones[b],nq),dot(uBones[b+1],nq),dot(uBones[b+2],nq)); }
  vec3 p=uOff+sp;
#else
  vec3 p=uOff+uAxF*aPos.x+uAxR*aPos.y+uAxU*aPos.z;
#endif
  float dh=p.x*uYaw.x+p.y*uYaw.y, r=p.y*uYaw.x-p.x*uYaw.y, d=dh*uPitch.x+p.z*uPitch.y, zc=p.z*uPitch.x-dh*uPitch.y;
  gl_Position=vec4(2.0*uProj.x*r/uScreen.x, (1.0-2.0*uProj.y/uScreen.y)*d+2.0*uProj.x*zc/uScreen.y, uNear>0.0?d*(200.0+uNear)/(200.0-uNear)-400.0*uNear/(200.0-uNear):d*(F+N)/(F-N)-2.0*F*N/(F-N), d);
#ifdef SKIN
  vN=sn;
#else
  vN=uAxF*aNrm.x+uAxR*aNrm.y+uAxU*aNrm.z;
#endif
  // (v21.10) Two programs: untextured (MODEL), where the texture mode is the constant 0 so the driver drops the
  // pixel shader's texture branch, as before v21.10; and textured (MODEL_TEX). With the mode from a uniform for
  // every model, frames at the starting car park were 15 ms slower on an Intel HD 4600.
#if defined(SKIN)
  int sl=int(aNrm.w*127.0+0.5);
  vR=aPos; vP=p; vUV=vec2(0.0); vCol=vec4(aCol.rgb*(sl<9?uPal[min(sl,8)]:vec3(1.0))*0.5,1.0); vEx=vec4(0.0,0.0,uMP.x,0.0); vMat=vec4(uMP.y,floor(255.5-aCol.a*255.0),0.0,0.0); vD=d;
#elif defined(MODEL_TEX)
  vP=p; vUV=aUV; vCol=vec4(aCol.rgb*uTint.rgb*0.5,uTint.a); vEx=vec4(uMP.z/255.0,uMP.w/255.0,uMP.x,0.0); vMat=vec4(uMP.y,0.0,0.0,0.0); vD=d;
#else
  vP=p; vUV=vec2(0.0); vCol=vec4(aCol.rgb*uTint.rgb*0.5,uTint.a); vEx=vec4(0.0,0.0,uMP.x,0.0); vMat=vec4(uMP.y,0.0,0.0,0.0); vD=d;
#endif
#ifdef SHADOW
  gl_Position=shClip(p);
#endif
}`;
// (v21.5) Far blocks as instances (far-instances.js): a shape vertex (corner, height, face, normal) and a
// block (place, size, heights, colours, facade fit) make each vertex. The tests drawFarRecord made per
// block on the CPU are made here: too small or out of reach, it is dropped (moved out of the clip
// volume); the screen-door range is the record's share, fading out small blocks and giving way to the
// loaded town near the drawing distance (uFarA: record's door start, its share, the town's fade-on,
// town loaded; uFarB: reach, drawing distance). Under 6 px a block is its plain version.
const INST_VS = `
layout(location=0) in vec4 aShp; layout(location=1) in vec4 aSN;
layout(location=7) in vec4 iBox; layout(location=8) in vec4 iZ; layout(location=9) in vec4 iFx;
layout(location=10) in vec4 iCol; layout(location=11) in vec4 iRoof; layout(location=12) in vec4 iFlag;
uniform vec2 uScreen; uniform vec2 uYaw; uniform vec2 uProj; uniform vec2 uPitch; uniform vec3 uOff; uniform vec3 uSun; uniform vec2 uAmbDif; uniform float uNightE;
uniform vec4 uFarA; uniform vec2 uFarB;
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; flat out vec4 vMat; out float vD; out vec3 vP;
const float N=4.0, F=70000.0, ZA=(F+N)/(F-N), ZB=2.0*F*N/(F-N), FAR_PX=3.0, BAY1=43.0;
// (v21.24) windowLine of textures.js: the height over the base where a wall of this height goes plain (-1: none);
// far styles 1 brick, 3 shed, 5 house
float windowLine(float H,int s){
  vec2 R=s==1?vec2(${glf(ROWS.brick[0])},${glf(ROWS.brick[1])}):s==3?vec2(${glf(ROWS.shed[0])},${glf(ROWS.shed[1])}):s==5?vec2(${glf(ROWS.house[0])},${glf(ROWS.house[1])}):s==${STYLE_NO.stucco}?vec2(${glf(ROWS.stucco[0])},${glf(ROWS.stucco[1])}):vec2(-1.0);
  if(R.x<0.0||H<=0.0) return -1.0;
  float fl=floor(H/${glf(FLOOR)}+1e-6), t=(H-fl*${glf(FLOOR)})/${glf(FLOOR)}*64.0;
  return t>R.x+0.01&&t<R.y-0.01 ? fl*${glf(FLOOR)}+(R.x-${glf(LINE_GAP)})/64.0*${glf(FLOOR)} : -1.0;
}
void main(){
  vec2 C=iBox.xy+0.5*iBox.zw+uOff.xy;
  float dc=length(C), px=iFx.x*uProj.x/max(dc,1e-3), a=uFarA.x;
  int fl=int(iFlag.y*255.0+0.5), face=int(aShp.w+0.5);
  bool tiny=px<6.0, hide=dc>uFarB.x+iFx.y || px<FAR_PX;
  if(uFarA.w>0.5){ if((fl&1)!=0 && dc<uFarB.y+iFx.y) hide=true; a=max(a,uFarA.z*(1.0-smoothstep(uFarB.y-900.0,uFarB.y-100.0,dc))); }
  float b=uFarA.x+uFarA.y*smoothstep(FAR_PX,FAR_PX*1.4,px);
  float A=floor(clamp(a,0.0,1.0)*255.0+0.5), B=floor(clamp(b,0.0,1.0)*255.0+0.5);
  vUV=vec2(0.0); vCol=vec4(0.0); vEx=vec4(0.0); vMat=vec4(0.0); vD=0.0; vP=vec3(0.0);
  if(hide || B<=A){ gl_Position=vec4(0.0,0.0,-2.0,1.0); return; }
  if(A==0.0 && B==255.0){ A=0.0; B=0.0; }
  float z0=iZ.x, z1=iZ.y, pitch=0.0, wl=0.0; bool house=(fl&4)!=0;
  if(house){ if(tiny) z1+=0.5*iZ.w; else pitch=iZ.w; } else if(tiny) z1=iZ.w;
  vec3 p, n=aSN.xyz, col=iCol.rgb; int mode=0, sty=int(iCol.a*255.0+0.5);
  float zt=aShp.z>1.5?z1+pitch:aShp.z>0.5?z1:z0;
  if(face<7) p=vec3(iBox.xy+aShp.xy*iBox.zw, zt);
  else p=vec3(iBox.xy+0.5*iBox.zw+aShp.xy*(0.5*min(iBox.z,iBox.w)), zt);
  if(face<4){
    mode=4; float len=face<2?iBox.z:iBox.w, bays=max(1.0,floor(len/BAY1+0.5)), fsv=64.0/(4.0*((fl&2)!=0?38.0:29.0));
    vUV=vec2((aSN.w*16.0*bays+iFx.z)/64.0, ((p.z-iZ.z)*fsv+iFx.w)/64.0);
    float hl=windowLine(iZ.y-iZ.z, sty); if(hl>0.0) wl=(hl*fsv+iFx.w)/16.0;   // (v21.24) plain above a row the top cuts, in floors
  }else if(face==4||face==5){
    col=iRoof.rgb;
    if(face==5) n=normalize(vec3(aSN.xy*pitch, dot(abs(aSN.xy),0.5*iBox.zw)));
  }
  vec3 q=p+uOff;
  float dh=q.x*uYaw.x+q.y*uYaw.y, r=q.y*uYaw.x-q.x*uYaw.y, d=dh*uPitch.x+q.z*uPitch.y, zc=q.z*uPitch.x-dh*uPitch.y;
  gl_Position=vec4(2.0*uProj.x*r/uScreen.x, (1.0-2.0*uProj.y/uScreen.y)*d+2.0*uProj.x*zc/uScreen.y, ZA*d-ZB, d);
  float k=uAmbDif.x+uAmbDif.y*max(dot(n,uSun),0.0);
  vP=q; vD=d; vCol=vec4(col*k*0.5,1.0);
  vEx=vec4(wl, float(mode==4?4+((sty>>3)<<4):mode)/255.0, 0.0, mode==4?iFlag.x*uNightE:0.0);
  vMat=vec4(0.0, mode==4?float((sty&7)+int(iRoof.a*255.0+0.5)):0.0, A, B);
}`;
// (v21.5) Far street lamps as instances: a point of light facing the camera, at least lamp px across (uLampB.x;
// uLampB.y is the drawing distance), thinned out past 6 km (iL.w: the lamp's own hash) and fading as the
// loaded town's own lamps take over (uLampA: record's share, town loaded, its fade-on, reach), as farLight.
const LAMP_VS = `
layout(location=0) in vec4 aShp;
layout(location=7) in vec4 iL; layout(location=8) in vec4 iC;
uniform vec2 uScreen; uniform vec2 uYaw; uniform vec2 uProj; uniform vec2 uPitch; uniform vec3 uOff; uniform vec4 uLampA; uniform vec2 uLampB;
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; flat out vec4 vMat; out float vD; out vec3 vP;
const float N=4.0, F=70000.0, ZA=(F+N)/(F-N), ZB=2.0*F*N/(F-N);
void main(){
  vec3 c=iL.xyz+uOff; float dh=length(c.xy), k=uLampA.x;
  if(uLampA.y>0.5) k*=uLampA.z*smoothstep(3600.0,4200.0,dh)+(1.0-uLampA.z);
  float thin=dh>6000.0?pow(6000.0/dh,0.95):1.0;
  vUV=vec2(0.0); vCol=vec4(0.0); vEx=vec4(0.0); vMat=vec4(0.0); vD=0.0; vP=vec3(0.0);
  if(dh>uLampA.w || dh<300.0 || (thin<1.0 && iL.w>thin) || k<0.05){ gl_Position=vec4(0.0,0.0,-2.0,1.0); return; }
  float s=max(8.0*sqrt(k), uLampB.x*dh/uProj.x)*0.5;
  vec3 q=c+vec3(-uYaw.y*s*aShp.x, uYaw.x*s*aShp.x, s*aShp.y);
  float h=q.x*uYaw.x+q.y*uYaw.y, r=q.y*uYaw.x-q.x*uYaw.y, d=h*uPitch.x+q.z*uPitch.y, zc=q.z*uPitch.x-h*uPitch.y;
  gl_Position=vec4(2.0*uProj.x*r/uScreen.x, (1.0-2.0*uProj.y/uScreen.y)*d+2.0*uProj.x*zc/uScreen.y, d>=N?ZA*d-ZB*d/max(d-2.0,1.0):ZA*d-ZB, d);
  vP=q; vD=d; vCol=vec4(iC.rgb*0.5,1.0); vEx=vec4(0.0,0.0,1.0,0.0);
}`;
// (v21.6) Distant trees as instances (tree-instances.js): a card point (side, up) facing the camera, or a
// shadow point on the ground, and a tree (place, foot, size, kind, its shadow's heights). Which version a
// tree shows at its distance is decided here as drawTree decides it (uTreeL: the 3D models' reach, near and
// mid, for trees and woods, already scaled by the detail setting); uTreeT.x is the version this call draws
// (1 mid card, 2 far card, 3 the mid card's shadow), uTreeT.y the unit's fade-on. They fade out from 6 km.
const TREE_VS = `
layout(location=0) in vec4 aG; layout(location=1) in vec4 aC; layout(location=2) in vec4 aE;
layout(location=7) in vec4 iA; layout(location=8) in vec4 iB; layout(location=9) in vec4 iS1; layout(location=10) in vec4 iS2;
uniform vec2 uScreen; uniform vec2 uYaw; uniform vec2 uProj; uniform vec2 uPitch; uniform vec3 uOff; uniform vec3 uSun; uniform vec2 uAmbDif;
uniform vec4 uTreeL; uniform vec2 uTreeT;
out vec2 vUV; out vec4 vCol; flat out vec4 vEx; flat out vec4 vMat; out float vD; out vec3 vP;
const float N=4.0, F=70000.0, ZA=(F+N)/(F-N), ZB=2.0*F*N/(F-N);
#ifdef SHADOW
// (v21.27) the sun's shadow map: a point is slid along the sun's direction onto the ground plane (uShA.xy, the
// flat shadows' shadowDir), so the map is a square on the ground (uShB.xy its centre from the camera, uShA.z one
// over its half-size); depth is height (uShB.z the lowest, uShB.w one over the range): higher is nearer the sun.
uniform vec4 uShA; uniform vec4 uShB;
vec4 shClip(vec3 p){ return vec4((p.xy+uShA.xy*p.z-uShB.xy)*uShA.z, 1.0-2.0*(p.z-uShB.z)*uShB.w, 1.0); }
#endif
void main(){
  float dc=length(iA.xy+uOff.xy);
  int fl=int(iB.x+0.5); bool con=(fl&1)!=0, wild=(fl&2)!=0;
  float nr=wild?uTreeL.z:uTreeL.x, md=wild?uTreeL.w:uTreeL.y, fr=wild?2400.0:3400.0;
  int tier=dc>=6800.0?-1:dc>md?(dc>fr?2:1):(con&&dc>nr?1:0), want=int(uTreeT.x+0.5);
  float B=floor(clamp(uTreeT.y*(1.0-smoothstep(6000.0,6800.0,dc)),0.0,1.0)*255.0+0.5);
  vUV=vec2(0.0); vCol=vec4(0.0); vEx=vec4(0.0); vMat=vec4(0.0); vD=0.0; vP=vec3(0.0);
  if(tier!=(want==3?1:want) || B<=0.0){ gl_Position=vec4(0.0,0.0,-2.0,1.0); return; }
  if(B==255.0) B=0.0;
  float r=iA.w; vec3 p;
  if(aE.y>=0.0){
    int i=int(aE.y+0.5); float sz=i==0?iB.y:i==1?iB.z:i==2?iB.w:i<7?iS1[i-3]:iS2[i-7];
    p=vec3(iA.xy+aG.xy*r, iA.z+sz);
  }else{
    float side=aG.x+aG.y*r; p=vec3(iA.xy+vec2(-uYaw.y,uYaw.x)*side, iA.z+aG.z+aG.w*r);
  }
  vec3 q=p+uOff;
  float dh=q.x*uYaw.x+q.y*uYaw.y, rt=q.y*uYaw.x-q.x*uYaw.y, d=dh*uPitch.x+q.z*uPitch.y, zc=q.z*uPitch.x-dh*uPitch.y;
  gl_Position=vec4(2.0*uProj.x*rt/uScreen.x, (1.0-2.0*uProj.y/uScreen.y)*d+2.0*uProj.x*zc/uScreen.y, d>=N?ZA*d-ZB*d/max(d-aE.x,1.0):ZA*d-ZB, d);
  float k=aC.w<0.0?1.0:(uAmbDif.x+uAmbDif.y*max(uSun.z,0.0))*aC.w;
  vP=q; vD=d; vCol=vec4(aC.rgb*k*0.5, aC.w<0.0?0.2:1.0); vMat=vec4(0.0,0.0,0.0,B);
  if(want==3) vEx.w=-1.0;   // (v21.27) a flat shadow: the fragment shader fades it out where the shadow map takes over
#ifdef SHADOW
  gl_Position=shClip(q);
#endif
}`;
// (v22.18) The Underlay's strands (underlay-view.js): each instance is a piece of one, two ends with how far along it they are,
// turned to the camera and never thinner than a pixel or so. A pulse of light runs along it, moved here by the clock.
const STRAND_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aShp;   // side -1 or 1, end 0 or 1
layout(location=1) in vec4 iA; layout(location=2) in vec4 iB; layout(location=3) in vec4 iC; layout(location=4) in vec4 iP;
uniform vec2 uScreen; uniform vec2 uYaw; uniform vec2 uProj; uniform vec2 uPitch; uniform vec3 uOff;
out float vT; out float vD; flat out vec3 vCol; flat out vec4 vPulse;
const float N=4.0, F=70000.0, ZA=(F+N)/(F-N), ZB=2.0*F*N/(F-N);
void main(){
  vec3 a=iA.xyz+uOff, b=iB.xyz+uOff, p=mix(a,b,aShp.y), side=cross(b-a,-p); float l=length(side), dist=length(p);
  side=l>1e-6?side/l:vec3(0.0); p+=side*aShp.x*0.5*max(iC.w,1.15*dist/uProj.x);
  float h=p.x*uYaw.x+p.y*uYaw.y, r=p.y*uYaw.x-p.x*uYaw.y, d=h*uPitch.x+p.z*uPitch.y, zc=p.z*uPitch.x-h*uPitch.y;
  gl_Position=vec4(2.0*uProj.x*r/uScreen.x, (1.0-2.0*uProj.y/uScreen.y)*d+2.0*uProj.x*zc/uScreen.y, d>=N?ZA*d-ZB*d/max(d-0.6,1.0):ZA*d-ZB, d);
  vT=mix(iA.w,iB.w,aShp.y); vD=dist; vCol=iC.rgb; vPulse=iP;
}`;
const STRAND_FS = `#version 300 es
precision highp float;
in float vT; in float vD; flat in vec3 vCol; flat in vec4 vPulse; out vec4 o;
uniform vec3 uFog; uniform vec2 uFogRange; uniform float uTime;
void main(){
  float q=vPulse.y>0.0?fract(uTime*vPulse.y+vPulse.z-vT):1.0, k=q<vPulse.w?1.0-0.6*q/vPulse.w:0.0;   // a bright head, a fading tail
  vec3 c=mix(vCol,vec3(vPulse.x)*mix(vec3(1.0),normalize(vCol+1e-4)*1.5,0.25),k);
  float f=clamp((vD-uFogRange.x)/(uFogRange.y-uFogRange.x),0.0,1.0); o=vec4(mix(c,uFog,f*(2.0-f)),1.0);
}`;
const FS = `
precision highp float; precision highp int; precision mediump sampler2DArray;   // highp int: the window hashes need 32 bits (mediump ints can be 16-bit on Apple/mobile GPUs)
uniform sampler2DArray uTex; uniform sampler2DArray uMatTex;
const mat2 DROT=mat2(0.6,0.8,-0.8,0.6);   // (v21.13) the near detail sample is turned 53 degrees from the layer
uniform vec3 uLight; uniform vec3 uFog; uniform vec2 uFogRange; uniform vec3 uWarm; uniform int uGlow;
uniform vec3 uSun; uniform vec2 uAmbDif; uniform vec3 uSky; uniform vec3 uHor; uniform vec3 uSunCol; uniform vec2 uCamXY; uniform vec4 uWave; uniform float uTime; uniform float uDetail;
uniform int uGrassL; uniform int uDirtL; uniform int uAnti; uniform float uGDet; uniform int uDetL[32]; uniform vec2 uWet; uniform float uFogLin; uniform ivec4 uFacL;
uniform float uWDet, uWJnt; uniform ivec4 uWDetL, uFacP; uniform int uFacN;
// (v21.26) local lights: up to LL_MAX (uLT, a row each of 3 texels: position from the camera and reach; colour times strength and
// the distance its light halves over twice; a cone's direction and the cosine of its edge, -2 none; the direction longer than 1 by h: two lamps, h to each side), found per pixel through a
// grid over the ground round the camera (uLGo: its corner from the camera and the cell's size; LG_N by LG_N
// cells, each the numbers + 1 of up to 4 lights that reach it). uLN 0: none (by day, or __pm.localLights off).
uniform int uLN; uniform highp sampler2D uLG; uniform highp sampler2D uLT; uniform vec3 uLGo; uniform int uLDbg;
#if defined(MODEL) && !defined(SKIN)
uniform float uShine;
#endif
// (v21.27) the sun's shadow map (see shClip): uShOn 0 none, 1 on, 2 __pm.shadowMap (the sun's share alone); uShK: strength,
// the offset along the surface's normal and the extra height a pixel is looked up at (against acne), one texel in the map
uniform int uShOn; uniform mediump sampler2DShadow uShM; uniform vec4 uShA; uniform vec4 uShB; uniform vec4 uShK;
// (v22.0) a fight's view: everything above uCut.x (a height from the camera) fades out by uCut.y, by dithering; uCut.z 1
// on. uFogM: the fight's grid of what the player sees (1), has seen (dim) or never has (0), its corner from the camera
// and square size in uFogG (xy, z), n squares a side (w); outside it is black.
uniform vec4 uCut; uniform highp sampler2D uFogM; uniform vec4 uFogG;
in vec2 vUV; in vec4 vCol; flat in vec4 vEx; flat in vec4 vMat; in float vD; in vec3 vP;
out vec4 outColor;
#ifdef MESH_NEAR
flat in float vB;
#endif
#ifdef MODEL
in vec3 vN;
#endif
#ifdef SKIN
in vec3 vR;
#endif
#ifdef SMOOTHN
in vec4 vNs; uniform int uPixL;
#endif
#ifdef MESH_EDGE
uniform float uReach; uniform float uInner;
#endif
#ifdef OBJ_CUT
in float vHid;
#endif
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
// (v22.4) the same noise repeating every per lattice cells: the world's noise period is NOISE_P units (10 km), and uCamXY
// is the camera's position modulo it, so a noise of frequency f is given per = NOISE_P·f (a whole number for every one used)
float vnp(float per,vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);vec2 a=mod(i,per),b=mod(i+1.0,per);return mix(mix(h2(a),h2(vec2(b.x,a.y)),f.x),mix(h2(vec2(a.x,b.y)),h2(b),f.x),f.y);}
// textures.js hash(a,b,c), bit for bit, so far windows light up where the near ones do
float hi3(highp int a,highp int b,highp int c){highp uint h=uint(a)*374761393u+uint(b)*668265263u+uint(c)*1442695041u;h=(h^(h>>13u))*1274126177u;h^=h>>16u;return float(h)*(1.0/4294967296.0);}
// share of [x-w/2,x+w/2] covered by the pulse [a,b) repeating every 1: a box-filtered window edge
float pulse(float x,float w,float a,float b){w=max(w,1e-3);float x0=x-0.5*w,x1=x+0.5*w;
  return ((floor(x1)-floor(x0))*(b-a)+clamp(fract(x1),a,b)-clamp(fract(x0),a,b))/w;}
// far facade, lit or not for a group of windows at level L (2^L bays by 2^(L-1) floors); some
// wings and floors of a building are busier than others
float litG(ivec2 ci,int L,int sty,float pm){ivec2 g=ivec2(ci.x>>L,ci.y>>max(L-1,0));
  float p=clamp(pm*(0.15+1.25*hi3(g.x>>2,g.y>>1,97+sty)),0.0,1.0);return step(hi3(g.x,g.y,53+L*7+sty),p);}
// The facade textures repeat their lit windows every 4×4; a few lit windows are switched off
// per window across the whole wall (near texture and far facade alike) so the pattern doesn't show.
// Light tones (aMat.y bits 3-6; bit 7: "mixed", each window its own): 0 the classic warm, then
// incandescent, warm white, soft white, neutral, four cool or coloured ones, and three for street lights.
// (v24.0) They and the share of mixed windows are the look's (look.js), written in when the shader is compiled.
const vec3 TONES[12]=vec3[12](@TONES);
// a window's (or a group of windows') light: the building's tone, or in a "mixed" building
// (flats, houses) about 40% of windows pick their own
vec3 winCol(int tone,bool mixed,ivec2 g){int t=min(tone,11);if(mixed&&hi3(g.x,g.y,131)<@MIXED)t=1+int(hi3(g.x,g.y,137)*7.99);return TONES[t];}
float winOn(ivec2 ci){return step(hi3(ci.x,ci.y,191),0.7);}   // off for the top 30%: a broken hash (≈0) leaves windows lit, not dark
float bayer2(vec2 a){a=floor(a);return fract(dot(a,vec2(0.5,a.y*0.75)));}
float bayer8(vec2 a){return (bayer2(0.25*a)*0.25+bayer2(0.5*a))*0.25+bayer2(a);}
// (v21.23) Near walls: which part of a facade texture a point is on (textures.js, WALL), from g, its bays (a
// tower's columns) across and floors up. 0: not plain wall (windows and their frames, sills and lintels, trim,
// shutters, tower glass); 1 brick; 2 a stone band or a tower's spandrel; 3 siding; 4 sheet metal.
bool inR(vec2 q,vec4 r){return q.x>=r.x&&q.x<r.y&&q.y>=r.z&&q.y<r.w;}
int wallPart(int fk,vec2 g,bool plain){
  if(plain){ vec2 q=fract(g)*64.0; return fk==0?(q.y<${glf(WALL.brick.band)}?2:1):fk==2?4:q.y<${glf(WALL.house.trim)}?0:3; }   // (v21.24) a plain layer: all wall
  if(fk==1){ vec2 q=fract(g)*vec2(32.0,64.0); return q.x>=${glf(WALL.tower.mull)}&&q.y<${glf(WALL.tower.span)}?2:0; }
  vec2 q=fract(g)*64.0;
  if(fk==0){ if(q.y<${glf(WALL.brick.band)}) return 2; if(${cuts(WALL.brick.cut)}) return 0; return 1; }
  if(fk==2) return ${cuts(WALL.shed.cut)}?0:4;
  if(q.y<${glf(WALL.house.trim)}||${cuts(WALL.house.cut)}) return 0;
  if(q.y>=${glf(WALL.house.shutY[0])}&&q.y<${glf(WALL.house.shutY[1])}&&((q.x>=${glf(WALL.house.shut[0][0])}&&q.x<${glf(WALL.house.shut[0][1])})||(q.x>=${glf(WALL.house.shut[1][0])}&&q.x<${glf(WALL.house.shut[1][1])}))){
    ivec2 cl=ivec2(floor(mod(g,4.0))); if(hi3(cl.x>>1,cl.y,${WALL.house.shutSeed})<${WALL.house.shutP}) return 0; }   // a bay pair's shutters, as the texture picks them
  return 3;
}
${facArr('vec4','F_WIN',w=>in64(w.win))}${facArr('vec4','F_FRM',w=>in64(w.frame))}${facArr('vec3','F_GLS',w=>w.glass)}${facArr('vec3','F_TRM',w=>w.trim)}${facArr('vec4','F_VAL',w=>[w.wall,w.lit,w.off/64,w.part])}
// (v25.7) the same for the newer facades: plain wall is whatever is outside the table's frames
int newPart(int k,vec2 g){
  if(k>=${NF}) return 2;   // stucco without windows
  vec2 q=fract(g); vec4 r=F_FRM[k]; if(inR(q,r)||F_VAL[k].z>0.0&&inR(q-vec2(F_VAL[k].z,0.0),r)) return 0;
  return int(F_VAL[k].w+0.5);
}
// Bricks at true size: 37 courses a floor above the band (7.6 cm), 19 stretchers a bay (22.6 cm), joints 1 cm.
// JF is the share of the wall in joints; the brick's shade is chosen so that bricks and joints average 1.
const float BJH=0.133, BJV=0.044, BJF=BJH+(1.0-BJH)*BJV; const vec3 MORT=vec3(1.12,1.14,1.16);
// how much the shadow map covers here (1 inside, to 0 over its last 10 m), and how much of the sun reaches (1 all)
float shCov(vec3 p){ if(uShOn==0) return 0.0; vec2 g=(p.xy+uShA.xy*p.z-uShB.xy)*uShA.z; return 1.0-smoothstep(0.866,0.995,max(abs(g.x),abs(g.y))); }
float sunVis(vec3 p, vec3 n){
  p+=n*uShK.y; p.z+=uShK.z;
  vec2 g=(p.xy+uShA.xy*p.z-uShB.xy)*uShA.z; float cov=1.0-smoothstep(0.866,0.995,max(abs(g.x),abs(g.y)));
  if(cov<=0.0) return 1.0;
  vec2 uv=g*0.5+0.5; float z=1.0-(p.z-uShB.z)*uShB.w, t=0.6*uShK.w;
  float s=texture(uShM,vec3(uv+vec2(-t,-t),z))+texture(uShM,vec3(uv+vec2(t,-t),z))+texture(uShM,vec3(uv+vec2(-t,t),z))+texture(uShM,vec3(uv+vec2(t,t),z));
  return mix(1.0,s*0.25,cov);
}
void main(){
#ifdef OBJ_CUT
  if(vHid>0.0) discard;
#endif
#ifdef MESH_EDGE
  { float r2=dot(vP.xy,vP.xy); if(r2>uReach*uReach || r2<uInner*uInner) discard; }   // the far layer takes over from here; (far ground) a nearer layer has this
#endif
  if(uCut.z>0.5){ if(vP.z>uCut.y) discard; if(vP.z>uCut.x && bayer8(gl_FragCoord.xy)<(vP.z-uCut.x)/(uCut.y-uCut.x)) discard; }
#ifdef MESH_NEAR
  if(vD<10.0) discard;   // the 1 m near cut everything else gets on the CPU
  gl_FragDepth=0.5+0.5*((70004.0-560000.0/max(vD-vB,1.0))/69996.0);
#endif
  if(vMat.w>0.5){ float th=bayer8(gl_FragCoord.xy); if(th<vMat.z*(1.0/255.0) || th>=vMat.w*(1.0/255.0)) discard; }
  vec3 c=vCol.rgb*2.0; float a=vCol.a; float emit=vEx.z;
  if(vEx.w<-0.5) a*=1.0-shCov(vP);   // (v21.27) a tree's flat shadow
  // (v21.2) the light wave: inside the front the city is lit as the grid says; outside it is still as dark as it was
  float wm=1.0, wring=0.0;
  if(uWave.z>=0.0){ float wd=length(vP.xy+uCamXY-uWave.xy); wm=mix(uWave.w,1.0,1.0-smoothstep(uWave.z-70.0,uWave.z+70.0,wd));
    float q=(wd-uWave.z)/60.0; wring=exp(-q*q)*(1.0-smoothstep(14000.0,24000.0,uWave.z)); emit*=wm; }
  int mb=int(vEx.y*255.0+0.5), mode=mb&15, mat=int(vMat.x+0.5);   // (v25.7) the far facade's fourth style bit is above the mode
  float fog=clamp((vD-uFogRange.x)/(uFogRange.y-uFogRange.x),0.0,1.0); fog=mix(fog*(2.0-fog),fog,uFogLin);   // high up: an even haze, so the far horizon reads
  if(uGlow==1){
    vec3 L=max(uLight,vec3(0.08));
    int tg=(int(vMat.y+0.5)>>3)&15;
    vec3 k=(vec3(1.0)-L)*emit/L*(tg>0?TONES[min(tg,11)]:vec3(1.0,0.9,0.72));
    outColor=vec4(min(k*(1.0-fog),vec3(1.0)),1.0); return;
  }
  if(mat==255){ float sa=a*(1.0-fog)*(1.0-shCov(vP)); outColor=vec4(c*sa,sa); return; }   // (v21.27) flat shadows give way to the map
  vec3 dpx=dFdx(vP), dpy=dFdy(vP), cr=cross(dpx,dpy);
  vec3 Nf=dot(cr,cr)>1e-24?normalize(cr):vec3(0.0,0.0,1.0);
  if(dot(Nf,vP)>0.0) Nf=-Nf;
#ifdef MODEL
  // a loaded model brings its own normals: light it here, per pixel, with the formula the CPU bakes in elsewhere
  { vec3 n=normalize(vN); c*=uAmbDif.x+uAmbDif.y*max(dot(n,uSun),0.0); Nf=dot(n,vP)>0.0?-n:n; }
#endif
  // (v21.31) Ns, what the light and the surface detail are built on: a smooth surface's own direction (its colour comes
  // unlit, sm), else the flat face. Nf stays the true face for the shadow map's tests. __pm.pixelLight off: the face.
  vec3 Ns=Nf; bool sm=false;
#ifdef SMOOTHN
  if(vNs.w>0.5){ sm=true; if(uPixL>0){ vec3 n=normalize(vNs.xyz); Ns=dot(n,vP)>0.0?-n:n; } }
#endif
  vec3 N=Ns; float gloss=0.04, cav=1.0, wetK=1.0;
  if(mode==4){
    // uv are the facade textures' own coordinates (tiles of 4 floors; 4 bays, a tower 8 columns)
    int tb=int(vMat.y+0.5), sty=(tb&7)|((mb>>4)<<3), tone=(tb>>3)&15; bool mixed=(tb&128)!=0;
    vec2 g=vUV*vec2(sty==2?8.0:4.0,4.0), w=min(fwidth(g),vec2(64.0));
    ivec2 ci=ivec2(floor(g));
    float px=max(w.x,w.y);   // cells per pixel: past ~1 the windows are a texture of light, not windows
    vec4 gl4, fr4; vec3 gc, frameV; float wallV, lit, pm, off=sty==1?27.0/64.0:0.0;
    if(sty==2){        // tower: mullions, spandrel panels, full-height glass; lit in pairs of columns
      gl4=vec4(2.0/32.0,1.0,17.0/64.0,1.0); fr4=gl4; gc=vec3(0.35,0.44,0.54); wallV=0.78; frameV=vec3(1.16);
      pm=0.5; lit=step(hi3(((ci.x&7)>>1),ci.y&3,21),0.5)*winOn(ci);
    }else if(sty==3){  // shed: a band of high windows
      gl4=vec4(7.0/64.0,57.0/64.0,41.0/64.0,54.0/64.0); fr4=vec4(6.0/64.0,58.0/64.0,40.0/64.0,55.0/64.0); gc=vec3(0.3,0.36,0.42); wallV=0.95; frameV=vec3(1.1);
      pm=0.25; lit=step(hi3(ci.x&3,ci.y&3,31),0.25)*winOn(ci);
    }else if(sty==4){  // car park deck: open floors, lit evenly
      gl4=vec4(0.0,1.0,0.36,0.86); fr4=gl4; gc=vec3(0.2,0.21,0.23); wallV=0.92; frameV=vec3(0.92); pm=0.55; lit=0.55;
    }else if(sty==5){  // house siding: one trimmed window to a bay
      gl4=vec4(24.0/64.0,40.0/64.0,19.0/64.0,48.0/64.0); fr4=vec4(21.0/64.0,43.0/64.0,15.0/64.0,51.0/64.0); gc=vec3(0.3,0.36,0.46); wallV=0.97; frameV=vec3(1.26);
      pm=0.42; lit=step(hi3(ci.x&3,ci.y&3,11),0.42)*winOn(ci);
    }else if(sty>=${NEW}){   // (v25.7) the newer ones, from facades.js's table
      int k=sty-${NEW}; gl4=F_WIN[k]; fr4=F_FRM[k]; gc=F_GLS[k]; wallV=F_VAL[k].x; pm=F_VAL[k].y; frameV=F_TRM[k]; off=F_VAL[k].z;
      lit=step(hi3(ci.x&3,ci.y&3,11),pm)*winOn(ci);
    }else{             // brick (v17.8): a pair of tall sash windows to a bay, sills and lintels
      gl4=vec4(10.0/64.0,28.0/64.0,16.0/64.0,53.0/64.0); fr4=vec4(7.0/64.0,30.0/64.0,12.0/64.0,58.0/64.0); gc=vec3(0.28,0.34,0.45); wallV=0.92; frameV=vec3(1.14);
      pm=0.42; lit=step(hi3(ci.x&3,ci.y&3,11),0.42)*winOn(ci);
    }
    float glass=pulse(g.x,w.x,gl4.x,gl4.y)*pulse(g.y,w.y,gl4.z,gl4.w);
    float frame=max(0.0,pulse(g.x,w.x,fr4.x,fr4.y)*pulse(g.y,w.y,fr4.z,fr4.w)-glass);
    if(off>0.0){       // the second window of the pair, 27 texels along on brick
      float g2=pulse(g.x-off,w.x,gl4.x,gl4.y)*pulse(g.y,w.y,gl4.z,gl4.w);
      frame=max(frame,max(0.0,pulse(g.x-off,w.x,fr4.x,fr4.y)*pulse(g.y,w.y,fr4.z,fr4.w)-g2)); glass+=g2;
    }
    if(mat==5 || (vEx.x>0.0 && g.y>=vEx.x)){ glass=0.0; frame=0.0; }   // (v21.24) plain wall above a row the top cuts (material 5: a polygon of it)
    c*=wallV*(1.0-glass-frame)+frameV*frame+gc*glass;
    gloss=mix(0.05,sty==2?0.95:0.88,glass);
    // Which windows are lit: up close exactly the texture's; as they shrink below a pixel, groups
    // of windows light up or stay dark together, so a far tower is grains of light, not a glow.
    float lv=clamp(log2(max(w.x*1.6,1e-3)),0.0,4.0); int L=int(lv); float lf=smoothstep(0.55,1.0,fract(lv));
    if(sty!=4) lit=mix(L==0?lit:litG(ci,L,sty,pm),litG(ci,L+1,sty,pm),lf);
    ivec2 gq=L==0?ci:ivec2(ci.x>>L,ci.y>>max(L-1,0));
    vec3 wc=winCol(tone,mixed,gq);   // as the near facade colours each window
    float ev=min(0.92,glass*lit*(1.0+1.1*smoothstep(0.5,3.0,px)))*vEx.w*(0.8+0.2*hi3(gq.x,gq.y,139));   // a lit group fills its pixel
    ev*=wm; if(ev>0.003){ c=mix(c,wc,ev); emit=max(emit,ev); }
  }else if(mode>0){
    float lay=floor(vEx.x*255.0+0.5); int li=int(lay);
    vec3 uvl=vec3(vUV, lay);
    vec4 t=texture(uTex,uvl); float gk=0.0; vec2 dnx=vec2(0.0);
    // anti-tiling: blend in a rotated, rescaled second sample on ground layers
    if(li<31 && ((uAnti>>li)&1)==1){
      vec2 wq=vP.xy+uCamXY;
      vec4 t2=texture(uTex,vec3(mat2(0.8,-0.6,0.6,0.8)*vUV*0.37+vec2(0.31,0.17),lay));
      t.rgb=mix(t.rgb,t2.rgb,(li==uGrassL?0.3:0.18)+(li==uGrassL?0.45:0.25)*vnp(1100.0,wq*0.011));
      // (v21.13) near detail: the layer's detail layer (uDetL) at four times the frequency, turned, as grain over
      // it: its colour (mean 1, so the ground keeps its brightness) and its bump;
      // full at the camera, gone by 25 m
      int dl=uDetL[li]; gk=dl>=0?uGDet*(1.0-smoothstep(70.0,250.0,vD)):0.0;
      if(gk>0.002){
        vec3 uvD=vec3(DROT*vUV*4.0+vec2(0.53,0.71),float(dl));
        t.rgb*=mix(vec3(1.0),texture(uTex,uvD).rgb*2.0,0.55*gk);   // (a detail layer's mean is exactly 1: textures.js, unit)
        dnx=transpose(DROT)*(texture(uMatTex,uvD).rg*2.0-1.0)*0.7*gk;
      }
    }
    // (v21.23) near walls: brick courses and siding laps drawn at true size from the coordinates (box-filtered,
    // so they fade to their mean where they shrink below a pixel), and fine grain on the wall between the
    // windows within 25 m (uWDetL: stone, wood, metal)
    bool fpl=mode==3&&(li==uFacP.x||li==uFacP.z||li==uFacP.w);   // (v21.24) the plain brick, shed and house layers
    int fk=mode!=3?-1:li==uFacL.x||li==uFacP.x?0:li==uFacL.y?1:li==uFacL.z||li==uFacP.z?2:li==uFacL.w||li==uFacP.w?3:uFacN>=0&&li>=uFacN&&li<=uFacN+${NF}?4:-1;   // (v25.7) 4: the newer ones, then stucco's plain one
    if(fk>=0){
      vec2 g=vUV*vec2(fk==1?8.0:4.0,4.0), gw=fwidth(g);
      vec2 uvW=vUV*vec2(12.0,8.0)+vec2(0.37,0.61), wdx=dFdx(uvW), wdy=dFdy(uvW);
      int wp=fk==4?newPart(li-uFacN,g):wallPart(fk,g,fpl);
      if(wp==1 && uWJnt>0.5){
        float cu=(fract(g.y)*64.0-${glf(WALL.brick.band)})*(37.0/${glf(64 - WALL.brick.band)}), kf=floor(g.y)*37.0+floor(cu), cs=kf+fract(cu);   // courses from the tile's bottom
        float wcs=gw.y*(64.0*37.0/${glf(64 - WALL.brick.band)});
        float bs=g.x*19.0+0.5*mod(kf,2.0), wbs=gw.x*19.0;
        float j=pulse(cs,wcs,0.0,BJH); j+=(1.0-j)*pulse(bs,wbs,0.0,BJV);
        float aa=1.0-smoothstep(0.35,0.9,max(wbs,wcs)), id=hi3(int(floor(bs)),int(kf),143);
        float sh=1.0+aa*(0.13*(id-0.5)-(id>0.94?0.12:0.0)+0.0072);   // each brick its own shade, a few burnt dark; mean 1
        t.rgb*=mix((vec3(1.0)-BJF*MORT)/(1.0-BJF)*sh,MORT,j);
        // the joints are struck back: a bevel along each edge of a brick
        float ny=fract(cs), nx=fract(bs), d1=(ny-BJH)/0.06, d2=(ny-floor(ny+0.5))/0.06, d3=(nx-BJV)/0.02, d4=(nx-floor(nx+0.5))/0.02;
        dnx.y-=(exp(-d1*d1)-exp(-d2*d2))*0.5*(1.0-smoothstep(0.03,0.15,wcs));
        dnx.x-=(exp(-d3*d3)-exp(-d4*d4))*0.5*(1.0-smoothstep(0.01,0.06,wbs));
      }else if(wp==3 && uWJnt>0.5){
        // lap siding: each board (4 texels, 18 cm) lit along its face and dark under the lip of the one above
        float bc=(fract(g.y)*64.0-${glf(WALL.house.trim)})*0.25, wb=gw.y*16.0, f=fract(bc);
        float s=pulse(bc,wb,0.0,0.11), ab=1.0-smoothstep(0.15,0.6,wb);
        t.rgb*=mix(mix(1.01,1.06-0.1*clamp((f-0.11)/0.89,0.0,1.0),ab),0.70,s)*(1.0/0.976);   // mean 1 (the relief is the texture's)
      }
      float wk=uWDet*(1.0-smoothstep(70.0,250.0,vD)); int dl=wp==3?uWDetL.y:wp==4?uWDetL.z:uWDetL.x;
      if(wp>0 && dl>=0 && wk>0.002){
        vec3 uvD=vec3(uvW,float(dl));
        t.rgb*=mix(vec3(1.0),textureGrad(uTex,uvD,wdx,wdy).rgb*2.0,0.45*wk);   // (a detail layer's mean is exactly 1)
        dnx+=(textureGrad(uMatTex,uvD,wdx,wdy).rg*2.0-1.0)*0.3*wk;   // (raking sun across a fin's side made 0.6 a rope)
      }
    }
    c*=t.rgb*2.0;
    if(li==uGrassL){
      wetK=0.3;
      vec2 wq=vP.xy+uCamXY;
      float n1=vnp(220.0,wq*0.0022)*0.65+vnp(900.0,wq*0.009)*0.35, n2=vnp(3100.0,wq*0.031+7.3);
      c*=mix(vec3(1.0),vec3(1.14,1.05,0.74),smoothstep(0.56,0.82,n1)*0.85);   // dry, sun-bleached
      c*=mix(vec3(1.0),vec3(0.82,0.98,0.80),smoothstep(0.44,0.18,n1)*0.8);    // lush and damp
      c*=mix(vec3(1.0),vec3(0.80,0.88,0.77),smoothstep(0.62,0.86,n2)*0.5);    // clover/shade clumps
      float dn=vnp(650.0,wq*0.0065+3.1)*0.62+vnp(4500.0,wq*0.045)*0.38, dm=smoothstep(0.72,0.8,dn);
      if(dm>0.0){ vec4 td=texture(uTex,vec3(vUV*1.3,float(uDirtL))); c=mix(c,vec3(0.60,0.51,0.38)*td.rgb*2.2,dm*0.85); }   // worn earth
    }
    if(mode==2 && t.a<0.5) discard;
    vec4 m=texture(uMatTex,uvl);
    vec2 nxy=(m.rg*2.0-1.0+dnx)*uDetail; vec3 nm=vec3(nxy, sqrt(max(0.05,1.0-dot(nxy,nxy))));
    vec2 dux=dFdx(vUV), duy=dFdy(vUV);
    vec3 p2=cross(dpy,Ns), p1=cross(Ns,dpx);
    vec3 Tg=p2*dux.x+p1*duy.x, Bg=p2*dux.y+p1*duy.y;
    float mx=max(dot(Tg,Tg),dot(Bg,Bg));
    if(mx>1e-24){ float im=inversesqrt(mx); N=normalize(Tg*im*nm.x+Bg*im*nm.y+Ns*nm.z); if(dot(N,Ns)<0.2) N=Ns; }
    gloss=m.b; cav=mix(1.0,m.a,uDetail);
    if(mode==3){ float ev=t.a*vEx.w; int tb=int(vMat.y+0.5); vec3 wc=TONES[min((tb>>3)&15,11)];
      if(li==uFacL.x||li==uFacL.y||li==uFacL.z||li==uFacL.w||uFacN>=0&&li>=uFacN&&li<=uFacN+${NF}){ ivec2 wi=ivec2(floor(vUV*vec2(li==uFacL.y?8.0:4.0,4.0)));
        ev*=winOn(wi)*(0.8+0.2*hi3(wi.x,wi.y,139)); wc=winCol((tb>>3)&15,(tb&128)!=0,wi); }
      ev*=wm; if(ev>0.003){ c=mix(c,wc,ev); emit=max(emit,ev); } }
  }
  if(wring>0.003){ c=mix(c,vec3(0.25,0.95,1.0),min(wring*0.7,0.8)); emit=max(emit,wring*0.9); }
  vec2 wp=vP.xy+uCamXY;
  float refl=gloss*gloss*0.5;
#ifdef SKIN
  // (v25.8) what a person's surface is made of (player.mjs FINISH; 0: the older bodies, plain). The weave fades out where a
  // pixel would hold several threads.
  { int fin=int(vMat.y+0.5);
    if(fin>0){
      float nr=1.0-smoothstep(18.0,60.0,vD), md=1.0-smoothstep(60.0,220.0,vD), fz=pow(1.0-max(dot(N,normalize(-vP)),0.0),3.0);
      vec2 q=vec2(vR.x+vR.y,vR.z);
      if(fin==1||fin==8){ float w=vn(q*vec2(34.0,34.0))-0.5, b=vn(q*3.1)-0.5; c*=1.0+0.10*w*nr+0.07*b*md; gloss=0.10; c+=c*fz*0.25;   // cloth, and a rib
        if(fin==8){ float r=cos(abs(vR.y)<2.1?atan(vR.y,vR.x)*70.0:vR.x*46.0); c*=1.0-0.13*(0.5-0.5*r)*(1.0-smoothstep(30.0,90.0,vD)); } }
      else if(fin==2){ float t=clamp(dot(N,uSun)*0.5+0.5,0.0,1.0); c*=mix(vec3(1.07,0.93,0.88),vec3(1.0),smoothstep(0.35,0.8,t))*(1.0+0.05*(vn(q*24.0)-0.5)*nr); gloss=0.29; }   // skin: light bleeds red into its shadow
      else if(fin==3){ float s=vn(vec2(atan(vR.y,vR.x)*22.0+vR.y*13.0,vR.z*2.2+vR.x*1.6))-0.5, f=vn(vec2(vR.y*46.0+vR.x*7.0,vR.z*5.0+vR.x*4.0))-0.5; c*=1.0+(0.5*s+0.45*f*nr)*md*mix(1.0,0.4,smoothstep(0.2,0.7,c.g)); N=normalize(N+vec3(s,f,s)*0.35*md); gloss=0.42; }
      else if(fin==4){ float w=vn(vec2(q.x*30.0,q.y*4.5))-0.5, tw=sin((q.x+q.y)*150.0); c*=1.0+(0.20*w+0.05*tw*nr)*md; gloss=0.07; }   // denim: long slubs, a slanting twill up close
      else if(fin==5){ c*=1.0+0.16*(vn(q*9.0)-0.5)*md; gloss=0.30; }
      else if(fin==6){ gloss=0.92; }
      else { gloss=0.82; }
      refl=fin==6?0.16:fin==7?0.45:gloss*gloss*0.22;
    } }
#endif
  if(mat==1){ gloss=0.93; refl=0.55; }
  else if(mat==2){ gloss=max(gloss,0.86); refl=0.36; }
  else if(mat==3){
    gloss=0.92; refl=0.72;
    vec2 g=vec2(vnp(3000.0,wp*0.03+vec2(uTime*0.25,0.0))-vnp(3000.0,wp*0.03+vec2(uTime*0.25+0.37,0.0)),
                vnp(4500.0,wp*0.045+vec2(0.0,uTime*0.3))-vnp(4500.0,wp*0.045+vec2(0.37,uTime*0.3)));
    g+=vec2(vnp(13000.0,wp*0.13-uTime*0.6)-0.5, vnp(13000.0,wp*0.13+9.0+uTime*0.5)-0.5)*0.35;
    N=normalize(Ns+vec3(g*1.2,0.0));
  }
  else if(mat==4){ gloss=max(gloss,0.6); refl=0.25; }
  else if(mat==7){   // open water (lakes, rivers): broad slow swell, fine ripples only up close
    float fade=1.0-smoothstep(700.0,4500.0,vD);
    vec2 g=vec2(vnp(1100.0,wp*0.011+vec2(uTime*0.07,0.0))-vnp(1100.0,wp*0.011+vec2(uTime*0.07+0.37,0.0)),
                vnp(1600.0,wp*0.016+vec2(0.0,uTime*0.09))-vnp(1600.0,wp*0.016+vec2(0.37,uTime*0.09)));
    g+=vec2(vnp(7000.0,wp*0.07-uTime*0.35)-0.5, vnp(7000.0,wp*0.07+9.0+uTime*0.3)-0.5)*0.5*fade;
    N=normalize(Ns+vec3(g*mix(0.12,0.55,fade),0.0));
    gloss=0.9; refl=0.55;
  }
  // weather: wet surfaces darken and turn glossy; puddles collect on flat hard ground, rippled by rain
  if(uWet.x>0.001 && mat!=3 && mat!=7 && emit<0.5){
    float up=smoothstep(0.45,0.9,Ns.z), w=uWet.x*mix(0.25,1.0,up);
    c*=1.0-0.36*w*(1.0-gloss*0.6);
    gloss=mix(gloss,max(gloss,0.72*wetK),w); refl=max(refl,0.3*w*wetK);
    N=normalize(mix(N,Ns,w*wetK*mix(0.55,1.0,smoothstep(150.0,700.0,vD))));   // water films over the fine surface detail
    if(up>0.5 && wetK>0.9){
      float pn=vnp(320.0,wp*0.0032)*0.72+vnp(1100.0,wp*0.011+3.7)*0.28, th=0.74-0.14*uWet.x;
      float pm=smoothstep(th,th+0.05,pn)*up*smoothstep(0.15,0.5,uWet.x);
      if(pm>0.0){
        vec2 rg=vec2(vnp(16000.0,wp*0.16+vec2(uTime*3.0,0.0))-0.5, vnp(16000.0,wp*0.16+vec2(5.0,-uTime*2.6))-0.5)*uWet.y*0.3*smoothstep(420.0,80.0,vD);
        N=normalize(mix(N,normalize(Ns+vec3(rg,0.0)),pm)); gloss=mix(gloss,0.95,pm); refl=mix(refl,0.6,pm); c*=1.0-0.3*pm;
      }
    }
  }
  // bump lighting relative to the CPU-baked face shading, cavity darkening, warm key / cool fill
  float amb=uAmbDif.x, dif=uAmbDif.y;
  float lf=max(dot(Nf,uSun),0.0), lp=max(dot(N,uSun),0.0);
  // (v21.27) in the sun's shadow a surface turned to the sun is darkened as the flat shadows darken the ground (the same
  // strength and colour, so no seam where they take over); one turned away was never lit by it
  float shs=0.0;
#ifndef NOLOCAL
  if(uShOn>0 && lf>0.0){ shs=uShK.x*(1.0-sunVis(vP,Nf))*clamp(lp/max(uSun.z,0.2),0.0,1.0); if(uShOn==2){ outColor=vec4(vec3(1.0-shs/max(uShK.x,0.01)),1.0); return; } }
#endif
  // flat: relative to the face's light, baked in the colour; smooth (v21.31): the whole light here
  c*=(sm?amb+dif*lp:clamp((amb+dif*lp)/max(amb+dif*lf,0.05),0.55,1.6))*mix(1.0,cav,0.8);
  float sunlit=clamp(dif*lp/(amb+dif*lp+0.001)*1.6,0.0,1.0)*(1.0-shs*2.5);
  c*=mix(vec3(0.9,0.95,1.08),uSunCol,sunlit);
  // large-scale weathering/colour drift on upward surfaces breaks visible tiling
  float mv=vnp(160.0,wp*0.0016)*0.6+vnp(610.0,wp*0.0061)*0.4;
  c*=mix(1.0,0.84+0.32*mv,smoothstep(0.55,0.9,Ns.z)*(mode>0?1.0:0.5));
  // (v21.26) local lights: added to the night's light, so a wall facing a lamp is lit and its back isn't
  vec3 loc=vec3(0.0);
#ifndef NOLOCAL
  if(uLN>0){
    vec2 gc=(vP.xy-uLGo.xy)/uLGo.z;
    if(gc.x>=0.0 && gc.y>=0.0 && gc.x<${LG_N}.0 && gc.y<${LG_N}.0){
      vec4 ids=texelFetch(uLG,ivec2(gc),0)*255.0+0.5; vec3 Vl=normalize(-vP); int cnt=0;
      for(int k=0;k<4;k++){
        int id=int(ids[k])-1; if(id<0) break; cnt++;
        vec4 A=texelFetch(uLT,ivec2(0,id),0), B=texelFetch(uLT,ivec2(1,id),0), C=texelFetch(uLT,ivec2(2,id),0);
        if(C.w>-1.5 && dot(vP-A.xyz,C.xyz)<=0.0) continue;   // behind it
        float hp=length(C.xyz)-1.0; bool two=hp>0.5; vec3 cd=C.xyz/max(hp+1.0,0.001), sd=two?normalize(vec3(-cd.y,cd.x,0.0)):vec3(0.0);
        for(int j=0;j<2;j++){   // (v23.4) a vehicle's two headlamps, a little toed out, each with a bright middle; any other light once
          if(j==1 && !two) break;
          float sg=j==0?-1.0:1.0;
          vec3 d=A.xyz-vP+sd*(sg*hp*float(two)); float r=length(d); if(r>=A.w) continue;
          vec3 l=d/max(r,0.001); float q=r/A.w, att=(1.0-q*q)*(1.0-q*q)/(1.0+r*r/(B.w*B.w));
          if(two){ float ca=dot(-l,normalize(cd+sd*(sg*0.10))); att*=0.16*smoothstep(C.w,1.0,ca)+0.95*smoothstep(0.972,0.9985,ca); }
          else if(C.w>-1.5) att*=smoothstep(C.w,mix(C.w,1.0,0.45),dot(-l,cd));
          if(att<=0.0) continue;
          float nl=max(dot(N,l),0.0);
          loc+=B.rgb*att*(nl+pow(max(dot(N,normalize(l+Vl)),0.0),mix(8.0,120.0,gloss))*gloss*1.5);
        }
      }
      loc*=1.15/(1.0+0.25*max(loc.r,max(loc.g,loc.b)));   // rolls off toward white instead of clipping (a white car under a lamp)
      if(uLDbg==1) loc+=vec3(float(cnt)*0.25,0.0,float(4-cnt)*0.02);
      if(uLDbg==2){ outColor=vec4(min(loc*0.5,vec3(1.0)),1.0); return; }   // __pm.lightGrid 2: the light itself
    }
  }
#endif
  // night darkening (except emissive), then sky reflection and sun/moon glints
  vec3 Lt=mix(uLight+loc,vec3(1.0),emit);
  c=min(c,vec3(1.25))*Lt;
  vec3 V=normalize(-vP), R=reflect(-V,N);
  vec3 env=R.z>0.0?mix(uHor,uSky,pow(clamp(R.z,0.0,1.0),0.6)):mix(uHor*0.6,uHor*0.3,clamp(-R.z*3.0,0.0,1.0));
  float ndv=max(dot(N,V),0.0), fr=refl*(0.22+0.78*pow(1.0-ndv,3.0));
#if defined(MODEL) && !defined(SKIN)
  // (v24.3) what a car's paint, glass and metal reflect: a bright sky over a dark, uneven skyline, and the road under
  // it, more of it at a glancing angle. Only on the models of vehicles; __pm.modelShine off: the plain sky above.
  bool shine=uShine>0.5&&(mat==1||mat==2||mat==4);
  if(shine){
    float sky=0.07+0.035*sin(R.x*5.0+R.y*3.0+1.0)+0.03*sin(R.x*11.0-R.y*13.0)+0.02*sin(R.x*23.0+R.y*29.0);
    vec3 up=mix(uHor*1.12,uSky*0.92,smoothstep(0.05,0.75,R.z)), dn=mix(uHor*0.30,uHor*0.13,smoothstep(0.0,-0.5,R.z));
    env=mix(dn,mix(uHor*0.34,up,smoothstep(sky-0.03,sky+0.05,R.z)),smoothstep(-0.03,0.01,R.z));
    float f2=(1.0-ndv)*(1.0-ndv), f5=f2*f2*(1.0-ndv);
    fr=mat==4?0.72:mat==1?0.13+0.8*f5:0.11+0.75*f5;
    if(mat==4) env*=0.35+1.1*c;
    fr*=1.0-shs*1.2;
  }
#endif
  c=mix(c,env,clamp(fr,0.0,1.0)*(1.0-emit*0.7));
  vec3 H=normalize(uSun+V);
  float sp=pow(max(dot(N,H),0.0),mix(8.0,180.0,gloss))*gloss*(0.4+0.6*gloss)*smoothstep(-0.02,0.12,uSun.z)*dif*2.0;
#if defined(MODEL) && !defined(SKIN)
  if(shine&&mat!=4) sp=(pow(max(dot(N,H),0.0),900.0)*2.6+pow(max(dot(N,H),0.0),70.0)*(mat==2?0.22:0.05))*smoothstep(-0.02,0.12,uSun.z)*dif*1.6;   // clear coat: a hard glint in a soft bloom
#endif
  c+=sp*uSunCol*0.9;
  c=mix(c,vec3(14.0,22.0,34.0)/255.0,shs);   // after the glints, as a flat shadow lies over them
  float fg=fog*(1.0-0.45*uFogLin*min(emit,1.0));   // up high, lights carry through the haze
  if(mat==6) fg=fog*fog*0.55;   // airfield lights (material 6) are made to be seen through murk
  c=mix(c,uFog,fg);
  float l=dot(c,vec3(0.299,0.587,0.114)); c=mix(vec3(l),c,0.92); c=c*(1.04-0.04*c);
  if(uCut.z>0.5){ vec2 gq=(vP.xy-uFogG.xy)/(uFogG.z*uFogG.w); c*=(gq.x>0.0 && gq.y>0.0 && gq.x<1.0 && gq.y<1.0) ? texture(uFogM,gq).r : 0.0; }
  outColor=vec4(c*a,a);
}`;

// (v21.27) The shadow pass: depth only; cut-out textures are dropped where they are clear, and so is a triangle
// with a hidden corner (OBJ_CUT), as in the picture.
const SHADOW_FS = `
precision highp float; precision mediump sampler2DArray; uniform sampler2DArray uTex;
in vec2 vUV; flat in vec4 vEx;
#ifdef OBJ_CUT
in float vHid;
#endif
void main(){
#ifdef OBJ_CUT
  if(vHid>0.0) discard;
#endif
  if(int(vEx.y*255.0+0.5)==2 && texture(uTex,vec3(vUV,floor(vEx.x*255.0+0.5))).a<0.5) discard;
}`;

// Depth only, for laying down the ground's true depth.
const MESH_DEPTH_FS = `
precision highp float; in vec3 vP;
#ifdef MESH_EDGE
uniform float uReach; uniform float uInner;
#endif
#ifdef OBJ_CUT
in float vHid;   // (v21.29) the lots' ground (a props mesh) in the true-depth pass: its hidden triangles go, as in the picture
#endif
void main(){
#ifdef OBJ_CUT
  if(vHid>0.0) discard;
#endif
#ifdef MESH_EDGE
  { float r2=dot(vP.xy,vP.xy); if(r2>uReach*uReach || r2<uInner*uInner) discard; }
#endif
}`;

// Post pass. The scene renders into an offscreen 4× multisampled target; its colour and depth are
// resolved into textures and one full-screen pass finishes the frame:
//  · FXAA on top of the multisampling: it smooths what MSAA can't (cut-out edges of trees and
//    fences, fine window lines, shading edges) and steps that a lowered render scale leaves.
//  · Atmosphere: past about 400 m each pixel is softened by a small gaussian (to ~1.1 px at 3 km
//    and beyond) that mixes only with samples that are themselves far, so a near building never
//    smears into the skyline behind it; a pixel much brighter than its surroundings (a distant
//    lamp, a lit window) keeps its sharpness. On a bright day a slow heat shimmer, under a pixel,
//    rises toward the horizon.
// Premultiplied colour and alpha are filtered together, so silhouettes against the sky soften too.
const POST_VS = `#version 300 es
out vec2 vT;
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vT=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
const POST_FS = `#version 300 es
precision highp float;
uniform sampler2D uCol; uniform highp sampler2D uDep;
uniform vec2 uPx; uniform vec4 uAtm; uniform float uTime; uniform int uAA; uniform vec2 uScr; uniform vec2 uPrj; uniform vec4 uFx; uniform int uMode; uniform sampler2D uSh;
in vec2 vT; out vec4 o;
const float N=4.0, F=70000.0;
float lin(vec2 uv){ float z=texture(uDep,uv).r*2.0-1.0; return 2.0*F*N/((F+N)-z*(F-N)); }
float farK(float d){ return smoothstep(uAtm.y,uAtm.z,d); }
// camera-space position (right, forward, up) of the surface under uv, in world units, and back
vec3 posAt(vec2 uv){ float d=lin(uv); vec2 s=vec2(uv.x*uScr.x,(1.0-uv.y)*uScr.y); return vec3((s.x-0.5*uScr.x)*d/uPrj.x, d, (uPrj.y-s.y)*d/uPrj.x); }
vec2 uvOf(vec3 p){ vec2 s=vec2(0.5*uScr.x+p.x*uPrj.x/p.y, uPrj.y-p.z*uPrj.x/p.y); return vec2(s.x/uScr.x, 1.0-s.y/uScr.y); }
// Shape from depth, near range only (fades out by uFx.w): ambient occlusion in creases and where
// things meet the ground, and edge shading, where a convex edge catches a little light and a
// concave one darkens, so box corners read as slightly rounded rather than razor-cut.
// Returns the multiplier for the colour.
float shape(vec2 uv){
  vec3 P=posAt(uv); float fade=1.0-smoothstep(uFx.w*0.6,uFx.w,P.y); if(fade<=0.0) return 1.0;
  vec2 dx=vec2(uPx.x,0.0), dy=vec2(0.0,uPx.y);
  vec3 L=posAt(uv-dx), R=posAt(uv+dx), D=posAt(uv-dy), U=posAt(uv+dy);
  vec3 ex=abs(R.y-P.y)<abs(P.y-L.y)?R-P:P-L, ey=abs(U.y-P.y)<abs(P.y-D.y)?U-P:P-D;   // the smoother side: no normals across a silhouette
  vec3 Nn=normalize(cross(ex,ey)); if(dot(Nn,P)>0.0) Nn=-Nn;   // facing the camera
  float m=1.0;
  // edge shading: how the surface two pixels either side bends away from (convex) or toward (concave) its plane
  if(uFx.z>0.0){
    vec2 dx2=dx*2.0, dy2=dy*2.0; vec3 L2=posAt(uv-dx2), R2=posAt(uv+dx2), D2=posAt(uv-dy2), U2=posAt(uv+dy2);
    float fp=2.0*P.y/uPrj.x;   // two pixels' footprint at this distance
    float cx=dot(0.5*(L2+R2)-P,Nn), cy=dot(0.5*(D2+U2)-P,Nn);
    float jx=abs(R2.y-L2.y)>P.y*0.06?0.0:1.0, jy=abs(U2.y-D2.y)>P.y*0.06?0.0:1.0;   // a silhouette, not an edge: leave it
    float c=(cx*jx+cy*jy)/fp;
    m*=1.0+uFx.z*(0.4*smoothstep(0.08,0.6,-c)-0.45*smoothstep(0.08,0.6,c));
  }
  // ambient occlusion: twelve samples in the hemisphere over the surface, turned per pixel
  if(uFx.x>0.0){
    vec3 T=normalize(abs(Nn.z)<0.9?cross(Nn,vec3(0,0,1)):cross(Nn,vec3(1,0,0))), B=cross(Nn,T);
    ivec2 q=ivec2(gl_FragCoord.xy)&3; int b4=((q.x^q.y)&1)*8+(q.y&1)*4+((q.x^q.y)&2)+((q.y>>1)&1);   // 4×4 Bayer: the blur pass averages the sixteen turns away
    float ang=6.2831853*(float(b4)+0.5)/16.0;
    float rad=uFx.y, occ=0.0;
    for(int i=0;i<12;i++){
      float fi=float(i)+0.5, h=fi/12.0, th=fi*2.3999632+ang, rr=rad*(0.2+0.8*h*h), up=sqrt(1.0-h)*0.9+0.1;
      vec3 S=P+(T*cos(th)*sqrt(1.0-up*up)+B*sin(th)*sqrt(1.0-up*up)+Nn*up)*rr;
      if(S.y<1.0) continue;
      float sd=lin(uvOf(S)), dz=S.y-sd;
      occ+=smoothstep(rad*0.04,rad*0.12,dz)*(1.0-smoothstep(rad*1.5,rad*3.0,dz));   // something in front of the sample, but not far in front
    }
    m*=1.0-uFx.x*occ/12.0;
  }
  return mix(1.0,m,fade);
}
float luma(vec3 c){ return dot(c,vec3(0.299,0.587,0.114)); }
vec4 fxaa(vec2 uv){
  vec4 M=texture(uCol,uv);
  float lNW=luma(texture(uCol,uv+vec2(-1.0,-1.0)*uPx).rgb), lNE=luma(texture(uCol,uv+vec2(1.0,-1.0)*uPx).rgb);
  float lSW=luma(texture(uCol,uv+vec2(-1.0,1.0)*uPx).rgb), lSE=luma(texture(uCol,uv+vec2(1.0,1.0)*uPx).rgb), lM=luma(M.rgb);
  float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE))), lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
  if(lMax-lMin<max(0.035,lMax*0.11)) return M;   // no edge worth smoothing
  vec2 dir=vec2(-((lNW+lNE)-(lSW+lSE)),(lNW+lSW)-(lNE+lSE));
  float red=max((lNW+lNE+lSW+lSE)*0.03125,1.0/128.0);
  dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+red),vec2(-6.0),vec2(6.0))*uPx;
  vec4 A=0.5*(texture(uCol,uv-dir*(1.0/6.0))+texture(uCol,uv+dir*(1.0/6.0)));
  vec4 B=0.5*A+0.25*(texture(uCol,uv-dir*0.5)+texture(uCol,uv+dir*0.5));
  float lB=luma(B.rgb);
  return (lB<lMin||lB>lMax)?A:B;
}
// the shape factor, blurred 4×4 where the depth agrees (so it never bleeds across a silhouette)
float shapeBlur(vec2 uv){
  float d0=lin(uv), acc=0.0, ws=0.0;
  for(int j=-2;j<2;j++)for(int i=-2;i<2;i++){
    vec2 t=uv+(vec2(float(i),float(j))+0.5)*uPx;   // between texels: four values per fetch
    float w=exp(-abs(lin(t)-d0)/(d0*0.015+0.5));
    acc+=texture(uSh,t).r*w; ws+=w;
  }
  return acc/max(ws,1e-4);
}
void main(){
  if(uMode==1){ o=vec4(shape(vT)*0.5,0.0,0.0,1.0); return; }   // pass 1: shape factor (0..2 stored as 0..1)
  if(uMode==2){ o=vec4(vec3(shapeBlur(vT)),1.0); return; }   // debug: the shape factor (0.5 = untouched)
  if(uMode==3){ float d=lin(vT); o=vec4(fract(d/100.0),fract(d/1000.0),d>20000.0?1.0:0.0,1.0); return; }   // debug: depth bands
  vec2 uv=vT; float a=0.0;
  if(uAtm.x>0.0||uAtm.w>0.0) a=farK(lin(uv));
  if(uAtm.w>0.0&&a>0.0){   // heat shimmer: rows sway side to side, slowly, more toward the horizon
    vec2 q=uv/uPx;
    vec2 s=vec2(sin(q.y*0.21+uTime*2.1+sin(q.x*0.043+uTime*0.6)*2.5), 0.5*sin(q.x*0.17-uTime*1.7+sin(q.y*0.051-uTime*0.4)*2.5));
    uv+=s*(uAtm.w*a*a)*uPx;
  }
  vec4 c=uAA==1?fxaa(uv):texture(uCol,uv);
  if(uFx.x>0.0||uFx.z>0.0) c.rgb*=2.0*shapeBlur(uv);
  if(uAtm.x>0.0&&a>0.002){
    float r=uAtm.x*a, ang=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
    vec4 acc=c*2.5; float ws=2.5;   // the pixel itself keeps most of its weight: a touch, not a smear
    for(int i=0;i<8;i++){
      float fi=float(i)+0.5, rr=sqrt(fi/8.0)*r, th=fi*2.3999632+ang;
      vec2 off=vec2(cos(th),sin(th))*rr*uPx;
      float w=farK(lin(uv+off))*exp(-2.0*rr*rr/(r*r+1e-4));
      acc+=texture(uCol,uv+off)*w; ws+=w;
    }
    vec4 b=acc/ws;
    c=mix(b,c,smoothstep(0.015,0.08,luma(c.rgb)-luma(b.rgb)));   // anything brighter than its surroundings (lamps, lit windows) stays sharp
  }
  o=c;
}`;
const STRIDE = 40, FLOATS = 10, TEX_BIAS = 1048576;
class VList {
  constructor(cap = 4096) { this.n = 0; this.alloc(cap); }
  alloc(verts) {
    const buf = new ArrayBuffer(verts * STRIDE), old = this.u8;
    this.buf = buf; this.f32 = new Float32Array(buf); this.u32 = new Uint32Array(buf); this.u8 = new Uint8Array(buf); this.cap = verts;
    if (old) this.u8.set(old.subarray(0, this.n * STRIDE));
  }
  ensure(k) { if (this.n + k > this.cap) this.alloc(Math.max(this.cap * 2, this.n + k)); }
}

// (v22.4) the shaders' noise period, in world units: the camera's position goes to them modulo it (worked out in 64 bits)
export const NOISE_P = 100000;
const wrapP = v => v - Math.floor(v / NOISE_P) * NOISE_P;

export function createGLBackend(textureList, look) {
  const num = v => Number.isInteger(v) ? v.toFixed(1) : String(v), worn = { '@TONES': tonesOf(look).map(t => `vec3(${t.map(num)})`).join(','), '@MIXED': num(look.windows.mixed) };
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: true, stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const UNIFORMS = ['uDbg', 'uShine', 'uFacL', 'uFacN', 'uScreen', 'uBiasOn', 'uYaw', 'uProj', 'uPitch', 'uLight', 'uFog', 'uFogRange', 'uWarm', 'uGlow', 'uSun', 'uAmbDif', 'uSky', 'uHor', 'uSunCol', 'uCamXY', 'uWave', 'uTime', 'uDetail', 'uGrassL', 'uDirtL', 'uGDet', 'uDetL', 'uWDet', 'uWJnt', 'uWDetL', 'uFacP', 'uAnti', 'uWet', 'uFogLin', 'uOff', 'uNightE', 'uReach', 'uFarA', 'uFarB', 'uInner', 'uDoor', 'uLampA', 'uLampB', 'uTreeL', 'uTreeT', 'uObj', 'uHide', 'uAxF', 'uAxR', 'uAxU', 'uTint', 'uMP', 'uLN', 'uLGo', 'uLDbg', 'uShOn', 'uShA', 'uShB', 'uShK', 'uBones', 'uPal', 'uHideP', 'uHideN', 'uPixL', 'uCut', 'uFogG', 'uNear'];
  // one scene program: its uniforms, with the settings that hardly change given their defaults
  function sceneProgram(vs, fs, defs = []) {
    if ((vs === VS || vs === MESH_VS) && fs === FS) defs = [...defs, 'SMOOTHN'];   // (v21.31) the world's smooth surfaces
    fs = fs.replace(/@[A-Z]+/g, k => worn[k]);   // the look's colours: after the line above, which asks which shader this is
    const head = '#version 300 es\n' + defs.map(d => `#define ${d}\n`).join(''), p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, head + vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, head + fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const U = {}; for (const n of UNIFORMS) U[n] = gl.getUniformLocation(p, n);
    gl.useProgram(p); gl.uniform1i(U.uGrassL, -1); gl.uniform1i(U.uDirtL, 0); gl.uniform1i(U.uAnti, 0); gl.uniform4i(U.uFacL, -1, -1, -1, -1); if (U.uFacN) gl.uniform1i(U.uFacN, -1); if (U.uWDetL) gl.uniform4i(U.uWDetL, -1, -1, -1, -1); if (U.uFacP) gl.uniform4i(U.uFacP, -1, -1, -1, -1); if (U.uDetL) gl.uniform1iv(U.uDetL, new Int32Array(32).fill(-1));
    gl.uniform1i(gl.getUniformLocation(p, 'uTex'), 0); gl.uniform1i(gl.getUniformLocation(p, 'uMatTex'), 1); gl.uniform1i(gl.getUniformLocation(p, 'uLG'), 5); gl.uniform1i(gl.getUniformLocation(p, 'uLT'), 6); gl.uniform1i(gl.getUniformLocation(p, 'uShM'), 7); gl.uniform1i(gl.getUniformLocation(p, 'uFogM'), 8);
    return { p, U };
  }
  let main, MP, IP, LP, TP, MDP, MDT, MDS, SP;   // SP (v21.27): the shadow pass's programs   // MP: the mesh programs, [near][edge], and depth-only [edge]; IP: far blocks; LP: far lamps; TP: trees
  try {
    main = sceneProgram(VS, FS); IP = sceneProgram(INST_VS, FS, ['NOLOCAL']); LP = sceneProgram(LAMP_VS, FS, ['NOLOCAL']); TP = sceneProgram(TREE_VS, FS); MDP = sceneProgram(MODEL_VS, FS, ['MODEL']); MDT = sceneProgram(MODEL_VS, FS, ['MODEL', 'MODEL_TEX']); MDS = sceneProgram(MODEL_VS, FS, ['MODEL', 'SKIN']);
    MP = { near: [['MESH_NEAR'], ['MESH_NEAR', 'MESH_EDGE']].map(d => sceneProgram(MESH_VS, FS, d)), far: [[], ['MESH_EDGE']].map(d => sceneProgram(MESH_VS, FS, d)), depth: [[], ['MESH_EDGE']].map(d => sceneProgram(MESH_VS, MESH_DEPTH_FS, d)),
      // (v21.22) OBJ_CUT by default: an NVIDIA RTX 3080 Ti (ANGLE, GL ES 3.2) sometimes hides one corner of a triangle
      // and not the others from identical inputs (__pm.meshAudit replays the data it holds and finds every polygon's
      // corners agree), and the triangle drew as a plate out to the middle of the screen. Dropping, pixel by pixel, any
      // triangle with a hidden corner removed them there; on the HD 4600 it cost nothing measurable. objDebug 256
      // goes back to the old programs, for comparison.
      obj: [['MESH_OBJ', 'MESH_NEAR', 'OBJ_CUT'], ['MESH_OBJ', 'OBJ_CUT'], ['MESH_OBJ', 'MESH_NEAR'], ['MESH_OBJ']].map(d => sceneProgram(MESH_VS, FS, d)),
      // (v21.29) props meshes: near (per-pixel bias) and far, and the lots' ground in the true-depth pass
      prop: [['MESH_OBJ', 'MESH_PROP', 'OBJ_CUT', 'MESH_NEAR'], ['MESH_OBJ', 'MESH_PROP', 'OBJ_CUT']].map(d => sceneProgram(MESH_VS, FS, d)),
      propDepth: sceneProgram(MESH_VS, MESH_DEPTH_FS, ['MESH_OBJ', 'MESH_PROP', 'OBJ_CUT']) };
    // (v21.27) the same vertex shaders with SHADOW: the building meshes keep MESH_OBJ's hide tests and OBJ_CUT
    SP = { main: sceneProgram(VS, SHADOW_FS, ['SHADOW']), obj: sceneProgram(MESH_VS, SHADOW_FS, ['MESH_OBJ', 'OBJ_CUT', 'SHADOW']), tree: sceneProgram(TREE_VS, SHADOW_FS, ['SHADOW']), model: sceneProgram(MODEL_VS, SHADOW_FS, ['MODEL_TEX', 'SHADOW']), skin: sceneProgram(MODEL_VS, SHADOW_FS, ['SKIN', 'SHADOW']), prop: sceneProgram(MESH_VS, SHADOW_FS, ['MESH_OBJ', 'MESH_PROP', 'OBJ_CUT', 'SHADOW']) };
  } catch (e) { console.warn('WebGL shader error', e); return null; }
  // (v22.18) the strands' program, made the first time you go under
  let strandP = null; const stq = [];
  function strandsCreate(data) {   // Float32Array, 16 a piece: ends (xyz, along), colour and width, pulse (brightness, speed, start, length)
    if (!strandP) {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, STRAND_VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, STRAND_FS)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const U = {}; for (const n of ['uScreen', 'uYaw', 'uProj', 'uPitch', 'uOff', 'uFog', 'uFogRange', 'uTime']) U[n] = gl.getUniformLocation(p, n);
      const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW); strandP = { p, U, quad };
    }
    const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, strandP.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(k + 1); gl.vertexAttribPointer(k + 1, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(k + 1, 1); }
    gl.bindVertexArray(null); return { vao, buf, n: data.length / 16 };
  }
  const strandsFree = h => { gl.deleteVertexArray(h.vao); gl.deleteBuffer(h.buf); };
  const strands = h => { stq.push(h); tris += h.n * 2; };
  function drawStrands(env, f) {
    if (!stq.length) return; const { p, U } = strandP; gl.useProgram(p);
    gl.uniform2f(U.uScreen, W, H); gl.uniform2f(U.uYaw, f.cos, f.sin); gl.uniform2f(U.uProj, f.focal, f.center ?? f.horizon); gl.uniform2f(U.uPitch, f.pcos ?? 1, f.psin ?? 0); gl.uniform3f(U.uOff, -f.x, -f.y, -f.z);
    gl.uniform3f(U.uFog, env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255); gl.uniform2f(U.uFogRange, env.fogStart, env.fogEnd); gl.uniform1f(U.uTime, f.time % 1000);
    for (const h of stq) { gl.bindVertexArray(h.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, h.n); }
    gl.useProgram(prog);
  }
  const prog = main.p, U = main.U, meshPrograms = [...MP.near, ...MP.far, ...MP.depth, ...MP.obj, ...MP.prop, MP.propDepth, IP, LP, TP, MDP, MDT, MDS];
  gl.useProgram(prog);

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

  // ---- post pass: program and render targets (see POST_FS). Without it (a driver that can't build
  // the targets) the scene draws straight to the canvas as before, unsmoothed.
  let post = null;
  try {
    const pp = gl.createProgram(); gl.attachShader(pp, sh(gl.VERTEX_SHADER, POST_VS)); gl.attachShader(pp, sh(gl.FRAGMENT_SHADER, POST_FS)); gl.linkProgram(pp);
    if (!gl.getProgramParameter(pp, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pp));
    const PU = {}; for (const n of ['uCol', 'uDep', 'uPx', 'uAtm', 'uTime', 'uAA', 'uScr', 'uPrj', 'uFx', 'uMode', 'uSh']) PU[n] = gl.getUniformLocation(pp, n);
    gl.useProgram(pp); gl.uniform1i(PU.uCol, 2); gl.uniform1i(PU.uDep, 3); gl.uniform1i(PU.uSh, 4); gl.useProgram(prog);
    post = { prog: pp, U: PU, vao: gl.createVertexArray() };
  } catch (e) { console.warn('[gl] post pass unavailable', e); }
  const RT = { w: 0, h: 0, ok: false, samples: 0, ms: null, rbs: [], rs: null, col: null, dep: null, sh: null, shf: null };
  function freeTargets() {
    if (RT.ms) gl.deleteFramebuffer(RT.ms); for (const r of RT.rbs) gl.deleteRenderbuffer(r);
    if (RT.rs) gl.deleteFramebuffer(RT.rs); if (RT.col) gl.deleteTexture(RT.col); if (RT.dep) gl.deleteTexture(RT.dep);
    if (RT.shf) gl.deleteFramebuffer(RT.shf); if (RT.sh) gl.deleteTexture(RT.sh);
    Object.assign(RT, { ok: false, ms: null, rbs: [], rs: null, col: null, dep: null, sh: null, shf: null });
  }
  function targets(w, h) {
    if (RT.w === w && RT.h === h) return RT.ok;
    freeTargets(); RT.w = w; RT.h = h;
    const max = gl.getParameter(gl.MAX_SAMPLES) || 0;
    for (const samples of [Math.min(4, max), 0]) {
      const tex = (fmt, f, t, filt) => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, x);
        gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, f, t, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return x; };
      RT.col = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR); RT.dep = tex(gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, gl.NEAREST);
      RT.rs = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, RT.rs);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, RT.col, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, RT.dep, 0);
      let ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (ok && samples) {
        RT.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, RT.ms);
        for (const [fmt, att] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT]]) {
          const rb = gl.createRenderbuffer(); RT.rbs.push(rb); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, att, gl.RENDERBUFFER, rb);
        }
        ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      }
      if (ok) {   // the shape factor's own target (ambient occlusion and edge shading, before the blur)
        RT.sh = tex(gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR); RT.shf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, RT.shf);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, RT.sh, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteFramebuffer(RT.shf); gl.deleteTexture(RT.sh); RT.shf = RT.sh = null; }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (ok) { RT.ok = true; RT.samples = samples; console.info(`[gl] post targets ${w}×${h}, ${samples ? samples + '× MSAA' : 'no MSAA'}`); return true; }
      freeTargets(); RT.w = w; RT.h = h;
    }
    console.warn('[gl] post targets unavailable: drawing straight to the canvas'); return false;
  }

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
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE, 12);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 20);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, STRIDE, 24);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, STRIDE, 28);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, STRIDE, 32);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, STRIDE, 36);   // (v21.31) normal: w -1 smooth, 0 lit already
    return L;
  }
  // lists[layer][0=opaque,1=translucent,2=glow,3=shadow]
  // vertex capacities [opaque, translucent, glow, shadow] for layer 0 (ground) and layer 1 (objects)
  const CAPS = [[300000, 60000, 30000, 150000], [480000, 150000, 60000, 30000]];
  const lists = CAPS.map(cs => cs.map(c => attachGPU(new VList(c))));
  gl.bindVertexArray(null);
  let frameId = 0;
  let layer = 0, W = 1, H = 1, tris = 0, detail = 1, groundDetail = true, wallDetail = true, wallJoints = true;

  function put(L, p, r, g, b, a, li, mode, emit, nightE, bias, mat, sty, d0, d1) {
    const o = L.n * FLOATS, f = L.f32, u = L.u8, ob = L.n * STRIDE;
    f[o] = p.x; f[o + 1] = p.y; f[o + 2] = p.z;
    if (mode) { f[o + 3] = (p.tu - TEX_BIAS) / 64; f[o + 4] = (p.tv - TEX_BIAS) / 64; } else { f[o + 3] = 0; f[o + 4] = 0; }
    u[ob + 20] = r; u[ob + 21] = g; u[ob + 22] = b; u[ob + 23] = a;
    u[ob + 24] = li; u[ob + 25] = mode; u[ob + 26] = emit; u[ob + 27] = nightE;
    f[o + 7] = bias; u[ob + 32] = mat; u[ob + 33] = sty; u[ob + 34] = d0; u[ob + 35] = d1;
    if (p.sm) { u[ob + 36] = n8(p.nx); u[ob + 37] = n8(p.ny); u[ob + 38] = n8(p.nz); u[ob + 39] = 129; } else L.u32[o + 9] = 0;
    L.n++;
  }
  const c8 = v => v <= 0 ? 0 : v >= 510 ? 255 : (v * .5) | 0;
  // d0/d1: screen-door range in 0..255 (d1 = 0: no screen door)
  // tone: light tone byte (bits 3-6 palette index, bit 7 mixed), shares aMat.y with the far facade style
  function tri(A, B, C, R, G, Bc, alpha, t, bias, emit, nightE, mat = 0, d0 = 0, d1 = 0, tone = 0) {
    const shadow = mat === 255, glow = !shadow && mat !== 254 && alpha < .985 && !t && emit > 0,   // (v22.16) 254: a colour laid over the ground that shines by day and by night (the fight's squares), not a pool of lamplight
      opaque = !shadow && (alpha >= .985 || !!t);
    const L = lists[layer][shadow ? 3 : glow ? 2 : opaque ? 0 : 1];
    L.ensure(3);
    const r = c8(R), g = c8(G), b = c8(Bc), a = opaque ? 255 : Math.max(0, Math.min(255, Math.round(alpha * 255)));
    const li = t ? t.glIndex : 0, mode = t ? (t.proc ? 4 | t.sty >> 3 << 4 : t.cutout ? 2 : t.emit ? 3 : 1) : 0, sty = (t && t.proc ? t.sty & 7 : 0) | tone, ne = Math.max(0, Math.min(255, Math.round(nightE * 255))), em = Math.max(0, Math.min(255, emit | 0));
    put(L, A, r, g, b, a, li, mode, em, ne, bias, mat, sty, d0, d1); put(L, B, r, g, b, a, li, mode, em, ne, bias, mat, sty, d0, d1); put(L, C, r, g, b, a, li, mode, em, ne, bias, mat, sty, d0, d1);
    tris++;
  }
  // ---- static meshes: built once (mesh.js), drawn in the ground layer with a call or two each
  const queue = [], pool = { n: 0, bytes: 0, drawn: 0 };
  // a static mesh's attributes: location, size, type, normalized, offset (building meshes add their centre, tag and side)
  const meshAttribs = obj => [[0, 3, gl.FLOAT, false, 0], [2, 2, gl.FLOAT, false, 12], [3, 4, gl.UNSIGNED_BYTE, true, 20], [4, 4, gl.UNSIGNED_BYTE, true, 24], [6, 4, gl.UNSIGNED_BYTE, true, 28], [1, 4, gl.BYTE, true, 32], [5, 1, gl.FLOAT, false, 36],
    ...(obj ? [[13, 2, gl.FLOAT, false, 40], [14, 4, gl.UNSIGNED_BYTE, false, 48], [15, 1, gl.FLOAT, false, 52]] : [])];
  function meshCreate(m, obj = false) {
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer(), S = obj ? MESH_OBJ_STRIDE : MESH_STRIDE;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    for (const [loc, n, type, norm, off] of meshAttribs(obj)) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, norm, S, off); }
    gl.bindVertexArray(null);
    const bytes = m.verts.byteLength + m.idx.byteLength; pool.n++; pool.bytes += bytes;
    return { vao, vbo, ibo, bytes, obj, opaque: m.opaque, trans: m.trans, ox: m.ox, oy: m.oy, box: m.box, wide: m.idx.BYTES_PER_ELEMENT === 4 };
  }
  // (v21.16, debugging) what the GPU holds for a mesh, read back: { verts, idx } as bytes
  function meshRead(M) {
    gl.bindVertexArray(null);
    const nv = M.bytes - (M.opaque + M.trans) * (M.wide ? 4 : 2), v = new Uint8Array(nv), ix = new Uint8Array(M.bytes - nv);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.vbo); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, v);
    gl.bindBuffer(gl.COPY_READ_BUFFER, M.ibo); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, ix);
    // and the VAO's wiring: its index buffer, and each attribute's buffer, size, type, stride and offset as made
    const vao = [];
    gl.bindVertexArray(M.vao);
    if (gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING) !== M.ibo) vao.push('index buffer');
    for (const [loc, n, type, norm, off] of meshAttribs(M.obj)) {
      const q = p => gl.getVertexAttrib(loc, p);
      if (!q(gl.VERTEX_ATTRIB_ARRAY_ENABLED) || q(gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) !== M.vbo || q(gl.VERTEX_ATTRIB_ARRAY_SIZE) !== n || q(gl.VERTEX_ATTRIB_ARRAY_TYPE) !== type
        || q(gl.VERTEX_ATTRIB_ARRAY_NORMALIZED) !== norm || q(gl.VERTEX_ATTRIB_ARRAY_STRIDE) !== (M.obj ? MESH_OBJ_STRIDE : MESH_STRIDE) || gl.getVertexAttribOffset(loc, gl.VERTEX_ATTRIB_ARRAY_POINTER) !== off) vao.push('attribute ' + loc);
    }
    gl.bindVertexArray(null);
    return { verts: v, idx: ix, vao };
  }
  // (v21.20, debugging) the readback above sees WebGL's record of a VAO, not the driver's. meshRewire gives a mesh a
  // new VAO on the same buffers; meshReload uploads its buffers again (same sizes) under the same VAO. Whichever clears
  // a broken picture says which part the driver got wrong.
  function meshRewire(M) {
    const old = M.vao, vao = gl.createVertexArray(), S = M.obj ? MESH_OBJ_STRIDE : MESH_STRIDE;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, M.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.ibo);
    for (const [loc, n, type, norm, off] of meshAttribs(M.obj)) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, norm, S, off); }
    gl.bindVertexArray(null); M.vao = vao; gl.deleteVertexArray(old);
  }
  function meshReload(M, m) {
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.vbo); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, M.ibo); gl.bufferData(gl.COPY_WRITE_BUFFER, m.idx, gl.STATIC_DRAW); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
  }
  function meshFree(M) { gl.deleteVertexArray(M.vao); gl.deleteBuffer(M.vbo); gl.deleteBuffer(M.ibo); pool.n--; pool.bytes -= M.bytes; }
  // near: bias per pixel. reach: cut off at this distance (0: the mesh lies wholly inside it); inner: and
  // nearer than this. door: a screen-door range [door>>8, door&255) for the whole mesh (0: its own)
  function mesh(M, near, reach, inner = 0, door = 0) { queue.push(M, near ? 1 : 0, reach, inner, door); tris += (M.opaque + M.trans) / 3; pool.drawn++; }
  // (v21.6) building meshes, drawn with the objects: near (bias per pixel), lit (night, grid up), the drawing
  // distance and the unit's fade-on (see MESH_OBJ)
  const oqueue = [];
  function objMesh(M, near, lit, drawFar, uf) { oqueue.push(M, near ? 1 : 0, lit ? 1 : 0, drawFar, uf); tris += (M.opaque + M.trans) / 3; pool.drawn++; }
  // (v21.27) a building mesh out of view whose shadow may fall in the sun's map: drawn only in the shadow pass
  const squeue = [];
  function objShadow(M, lit, drawFar, uf) { squeue.push(M, 0, lit ? 1 : 0, drawFar, uf); }
  // (up to 2) buildings by centre, x0,y0,x1,y1, that are drawn the old way this frame
  let ohide = [], objDbg = 0, objLast = null;   // objDbg: __pm.objDebug (v21.19, debugging): bits that switch parts of MESH_OBJ off
  function objHide(list) { ohide = list; }
  // (v21.29) props meshes: the lots' ground with the ground (layer 0, its passes and the true-depth pass), the rest with the
  // objects; both hide what propHide lists (drawn the old way this frame). propShadow: one out of view that may cast.
  const pgq = [], psq = [], pshq = [], phide = new Float32Array(64), pshift = new Float32Array(64), pinfo = { drawn: 0, hidden: 0 };
  let phn = 0, phKey = '';
  function propMesh(M, ground, near, lit, uf) { (ground ? pgq : psq).push(M, near ? 1 : 0, lit ? 1 : 0, uf); tris += (M.opaque + M.trans) / 3; pool.drawn++; pinfo.drawn++; }
  function propShadow(M, lit, uf) { pshq.push(M, 0, lit ? 1 : 0, uf); }
  function propHide(list) { phn = pinfo.hidden = Math.min(32, list.length >> 1); for (let i = 0; i < phn * 2; i++) phide[i] = list[i]; phKey = list.slice(0, phn * 2).join(','); }
  function propUniforms(P, f) {
    const H = pshift;   // (v25.16: one table, not a new one for every draw)
    for (let i = 0; i < phn; i++) { H[i * 2] = phide[i * 2] - f.x; H[i * 2 + 1] = phide[i * 2 + 1] - f.y; }
    gl.uniform4fv(P.U.uHideP, H); gl.uniform1f(P.U.uHideN, phn);
  }
  function drawPropMeshes(Q, pass, f) {
    if (!Q.length) return;
    let cur = null;
    for (let i = 0; i < Q.length; i += 4) {
      const M = Q[i], n = pass === 'trans' ? M.trans : M.opaque; if (!n) continue;
      const P = pass === 'depth' ? MP.propDepth : MP.prop[Q[i + 1] ? 0 : 1];
      if (P !== cur) { gl.useProgram(P.p); cur = P; gl.uniform1f(P.U.uBiasOn, pass === 'depth' ? 0 : 1); gl.uniform2f(P.U.uDoor, 0, 0); propUniforms(P, f); }
      gl.uniform4f(P.U.uObj, Q[i + 2], 0, Q[i + 3], 0);
      gl.uniform3f(P.U.uOff, M.ox - f.x, M.oy - f.y, -f.z);
      gl.bindVertexArray(M.vao); gl.drawElements(gl.TRIANGLES, n, M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, pass === 'trans' ? M.opaque * (M.wide ? 4 : 2) : 0);
    }
    if (cur) gl.useProgram(prog);
  }
  function drawObjMeshes(pass, f) {
    if (!oqueue.length) return;
    const H = [0, 1, 2, 3].map(i => i < ohide.length ? ohide[i] - (i & 1 ? f.y : f.x) : 1e9);
    if (pass === 'opaque') objLast = { q: oqueue.slice(), cam: [f.x, f.y, f.z], H };   // (v21.21) for __pm.meshAudit
    let cur = null;
    for (let i = 0; i < oqueue.length; i += 5) {
      const M = oqueue[i], n = pass === 'trans' ? M.trans : M.opaque; if (!n) continue;
      const P = MP.obj[(objDbg & 64 ? 1 : objDbg & 128 ? 0 : oqueue[i + 1] ? 0 : 1) + (objDbg & 256 ? 2 : 0)];
      if (P !== cur) { gl.useProgram(P.p); cur = P; gl.uniform1f(P.U.uBiasOn, 1); gl.uniform2f(P.U.uDoor, 0, 0); gl.uniform4f(P.U.uHide, H[0], H[1], H[2], H[3]); gl.uniform1f(P.U.uDbg, objDbg); }
      gl.uniform4f(P.U.uObj, oqueue[i + 2], oqueue[i + 3], oqueue[i + 4], M.whole ? 0 : NEAR_R);
      gl.uniform3f(P.U.uOff, M.ox - f.x, M.oy - f.y, -f.z);
      gl.bindVertexArray(M.vao); gl.drawElements(gl.TRIANGLES, n, M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, pass === 'trans' ? M.opaque * (M.wide ? 4 : 2) : 0);
    }
    if (cur) gl.useProgram(prog);
  }
  // pass: 'opaque' | 'trans' | 'depth'
  function drawMeshes(pass, f) {
    let cur = null;
    for (let i = 0; i < queue.length; i += 5) {
      const M = queue[i], reach = queue[i + 2], door = queue[i + 4], n = pass === 'trans' ? M.trans : M.opaque; if (!n) continue;
      const P = (pass === 'depth' ? MP.depth : queue[i + 1] ? MP.near : MP.far)[reach ? 1 : 0];
      if (P !== cur) { gl.useProgram(P.p); cur = P; gl.uniform1f(P.U.uBiasOn, pass === 'depth' ? 0 : 1); }
      if (reach) { gl.uniform1f(P.U.uReach, reach); gl.uniform1f(P.U.uInner, queue[i + 3]); }
      gl.uniform2f(P.U.uDoor, door >> 8, door & 255);
      gl.uniform3f(P.U.uOff, M.ox - f.x, M.oy - f.y, -f.z);
      gl.bindVertexArray(M.vao); gl.drawElements(gl.TRIANGLES, n, M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, pass === 'trans' ? M.opaque * (M.wide ? 4 : 2) : 0);
    }
    if (cur) gl.useProgram(prog);
  }
  // ---- loaded models (gltf.js): uploaded once; each part of each vehicle is one draw with its own placement.
  // model(): o = the part's origin in the world, ax = its forward, right and up axes (9 numbers),
  // rgb = the colour its vertex colours are multiplied by, emit 0..1, mat = the material number (see the top).
  let modelShine = true;   // (v24.3) __pm.modelShine
  const mqueue = [], mtrans = [], mpool = { n: 0, bytes: 0, drawn: 0 };
  function modelCreate(m) {
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, MODEL_STRIDE, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, MODEL_STRIDE, 12);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, MODEL_STRIDE, 16);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.HALF_FLOAT, false, MODEL_STRIDE, 20);   // (v21.10) texture coordinates, in tiles
    gl.bindVertexArray(null);
    const bytes = m.verts.byteLength + m.idx.byteLength; mpool.n++; mpool.bytes += bytes;
    return { vao, vbo, ibo, bytes, wide: m.idx.BYTES_PER_ELEMENT === 4 };
  }
  function modelFree(M) { gl.deleteVertexArray(M.vao); gl.deleteBuffer(M.vbo); gl.deleteBuffer(M.ibo); mpool.n--; mpool.bytes -= M.bytes; }
  // alpha under 1 (see-through glass) is drawn with the other translucent things, after everything solid.
  // tex (v21.10): one of the game's materials (textures.js), sampled with the model's own coordinates
  // own (v24.7): part of the vehicle you are sitting in
  function model(M, first, count, o, ax, r, g, b, emit, mat, alpha = 1, tex = null, own = 0) {
    const li = tex ? tex.glIndex : 0, mode = tex ? (tex.cutout ? 2 : 1) : 0;
    (alpha < .985 ? mtrans : mqueue).push(M, first, count, o[0], o[1], o[2], ax[0], ax[1], ax[2], ax[3], ax[4], ax[5], ax[6], ax[7], ax[8], r, g, b, emit, mat, alpha, li, mode, own); tris += count / 3; mpool.drawn++;
  }
  function drawModels(f, trans) {
    const Q = trans ? mtrans : mqueue; let cur = null;
    if (!Q.length) return;
    // untextured primitives with MDP, then the textured ones (Q[i + 22]: their mode) with MDT
    for (const P of [MDP, MDT]) { const tex = P === MDT; let used = false, near = 0;
    for (let i = 0; i < Q.length; i += 24) {
      if ((Q[i + 22] > 0) !== tex) continue;
      if (!used) { gl.useProgram(P.p); gl.uniform1f(P.U.uShine, modelShine ? 1 : 0); gl.uniform1f(P.U.uNear, 0); used = true; }
      // (v24.7) the vehicle round you, drawn from 5 cm on into the first hundredth of the depth range (nothing of the world is nearer than 40 cm, which is where that ends; v25.3: a thousandth was too coarse for a wing 7 m off): it stands before
      // the whole world, and the world keeps its own near limit and all its precision
      if (Q[i + 23] !== near) { near = Q[i + 23]; gl.uniform1f(P.U.uNear, near ? .5 : 0); gl.depthRange(0, near ? .01 : 1); }
      const M = Q[i]; if (M !== cur) { gl.bindVertexArray(M.vao); cur = M; }
      gl.uniform3f(P.U.uOff, Q[i + 3] - f.x, Q[i + 4] - f.y, Q[i + 5] - f.z);
      gl.uniform3f(P.U.uAxF, Q[i + 6], Q[i + 7], Q[i + 8]); gl.uniform3f(P.U.uAxR, Q[i + 9], Q[i + 10], Q[i + 11]); gl.uniform3f(P.U.uAxU, Q[i + 12], Q[i + 13], Q[i + 14]);
      gl.uniform4f(P.U.uTint, Q[i + 15], Q[i + 16], Q[i + 17], Q[i + 20]); gl.uniform4f(P.U.uMP, Q[i + 18], Q[i + 19], Q[i + 21], Q[i + 22]);
      gl.drawElements(gl.TRIANGLES, Q[i + 2], M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, Q[i + 1] * (M.wide ? 4 : 2));
    }
    if (near) { gl.uniform1f(P.U.uNear, 0); gl.depthRange(0, 1); } }
    gl.bindVertexArray(null); gl.useProgram(prog);
  }
  // ---- people (v21.28): skinned files (gltf.js readPerson), uploaded once; each person is a few draws (one per
  // part: body, legs, garments, hair) sharing one set of bones and one palette.
  // person(): M = personCreate's, parts = [first, count, ...], o = the person's origin in the world, bones = 63
  // vec4 (people.js boneMatrices, less o), pal = 9 colours (27 numbers, 0..1, multiplied by 2 in the shader as
  // the models' tints are).
  const pqueue = [], ppool = { n: 0, bytes: 0, drawn: 0 };
  const PN = 279;   // numbers a person: 21 bones of three rows, 9 colours
  let pbuf = new Float32Array(32 * PN), pn = 0;
  function personCreate(m) {
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer(), S = PERSON_STRIDE;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, S, 12);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, S, 16);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, false, S, 20);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.UNSIGNED_BYTE, true, S, 24);
    gl.bindVertexArray(null);
    const bytes = m.verts.byteLength + m.idx.byteLength; ppool.n++; ppool.bytes += bytes;
    return { vao, vbo, ibo, bytes, wide: m.idx.BYTES_PER_ELEMENT === 4 };
  }
  function personFree(M) { gl.deleteVertexArray(M.vao); gl.deleteBuffer(M.vbo); gl.deleteBuffer(M.ibo); ppool.n--; ppool.bytes -= M.bytes; }
  function person(M, parts, o, bones, pal) {
    if ((pn + 1) * PN > pbuf.length) { const nb = new Float32Array(pbuf.length * 2); nb.set(pbuf); pbuf = nb; }
    pbuf.set(bones.subarray(0, 252), pn * PN); pbuf.set(pal.subarray(0, 27), pn * PN + 252);
    pqueue.push(M, parts, o[0], o[1], o[2], pn++);
    for (let i = 1; i < parts.length; i += 2) tris += parts[i] / 3;
    ppool.drawn++;
  }
  function drawPeople(f, P) {
    if (!pqueue.length) return;
    gl.useProgram(P.p); let cur = null;
    if (P.U.uMP) gl.uniform4f(P.U.uMP, 0, 0, 0, 0);
    for (let i = 0; i < pqueue.length; i += 6) {
      const M = pqueue[i], parts = pqueue[i + 1], k = pqueue[i + 5] * PN; if (M !== cur) { gl.bindVertexArray(M.vao); cur = M; }
      gl.uniform3f(P.U.uOff, pqueue[i + 2] - f.x, pqueue[i + 3] - f.y, pqueue[i + 4] - f.z);
      gl.uniform4fv(P.U.uBones, pbuf, k, 252);
      if (P.U.uPal) gl.uniform3fv(P.U.uPal, pbuf, k + 252, 27);
      for (let j = 0; j < parts.length; j += 2) gl.drawElements(gl.TRIANGLES, parts[j + 1], M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, parts[j] * (M.wide ? 4 : 2));
    }
    gl.bindVertexArray(null); gl.useProgram(prog);
  }
  // ---- far blocks as instances (far-instances.js): one buffer of blocks per far record tile, drawn
  // with one call per shape. The shapes are made once.
  const shapes = SHAPE_DATA.map(S => {
    const vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, S.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, S.idx, gl.STATIC_DRAW);
    return { vbo, ibo, n: S.idx.length };
  });
  const iqueue = [], ipool = { n: 0, bytes: 0, drawn: 0, blocks: 0 };
  function instCreate(pk) {
    const buf = gl.createBuffer(), S = INST_STRIDE;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, pk.data, gl.STATIC_DRAW);
    const vaos = pk.groups.map(g => {
      const sh = shapes[g.shape], vao = gl.createVertexArray();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, sh.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sh.ibo);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, SHAPE_FLOATS * 4, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, SHAPE_FLOATS * 4, 16);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (const [loc, n, type, norm, off] of [[7, 4, gl.FLOAT, false, 0], [8, 4, gl.FLOAT, false, 16], [9, 4, gl.FLOAT, false, 32], [10, 4, gl.UNSIGNED_BYTE, true, 48], [11, 4, gl.UNSIGNED_BYTE, true, 52], [12, 4, gl.UNSIGNED_BYTE, true, 56]]) {
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, norm, S, g.first * S + off); gl.vertexAttribDivisor(loc, 1);
      }
      return { vao, n: sh.n };
    });
    gl.bindVertexArray(null);
    ipool.n++; ipool.bytes += pk.data.byteLength;
    return { buf, vaos, bytes: pk.data.byteLength };
  }
  function instFree(I) { for (const v of I.vaos) gl.deleteVertexArray(v.vao); gl.deleteBuffer(I.buf); ipool.n--; ipool.bytes -= I.bytes; }
  // draw the first `count` blocks of group g. ox, oy: the tile's corner; lo, share, uf, ready, reach, drawFar: see INST_VS
  function inst(I, g, count, ox, oy, lo, share, uf, ready, reach, drawFar) {
    iqueue.push(I.vaos[g], count, ox, oy, lo, share, uf, ready ? 1 : 0, reach, drawFar);
    tris += count * I.vaos[g].n / 3; ipool.drawn++; ipool.blocks += count;
  }
  // far lamps: x, y (from the tile's corner), z, thinning hash as 4f, then rgb + spare
  const lampQuad = (() => { const vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 0, 1, -1, 0, 0, 1, 1, 0, 0, -1, 1, 0, 0]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW); return { vbo, ibo }; })();
  const lqueue = [];
  function lampCreate(data) {
    const buf = gl.createBuffer(), vao = gl.createVertexArray();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, lampQuad.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lampQuad.ibo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(7, 1);
    gl.enableVertexAttribArray(8); gl.vertexAttribPointer(8, 4, gl.UNSIGNED_BYTE, true, 20, 16); gl.vertexAttribDivisor(8, 1);
    gl.bindVertexArray(null);
    ipool.n++; ipool.bytes += data.byteLength;
    return { buf, vaos: [{ vao, n: 6 }], bytes: data.byteLength, count: data.byteLength / 20 };
  }
  // share, ready, uf, reach: as farLight's k; px: lamps at least this many pixels across
  function lamps(I, ox, oy, share, ready, uf, reach, px) { lqueue.push(I, ox, oy, share, ready ? 1 : 0, uf, reach, px); tris += I.count * 2; ipool.drawn++; }
  // ---- distant trees as instances (tree-instances.js): one buffer per tile of a unit's trees, conifers then
  // broadleaves, drawn with one call per kind and version in reach.
  const treeShapes = treeShapeData().map(S => {
    const vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, S.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, S.idx, gl.STATIC_DRAW);
    return { vbo, ibo, n: S.idx.length };
  });
  // per kind (conifer, broadleaf): the shapes of its mid card, far card and shadow
  const TREE_KIND_SHAPES = [[TREE_SHAPE.MID_CONIFER, TREE_SHAPE.FAR_CONIFER, TREE_SHAPE.SHADOW], [TREE_SHAPE.MID_BROAD, TREE_SHAPE.FAR_BROAD, TREE_SHAPE.SHADOW]];
  const tqueue = [], tpool = { n: 0, bytes: 0, drawn: 0, trees: 0 }, treeL = [0, 0, 0, 0];
  function treeCreate(pk) {
    const buf = gl.createBuffer(), S = TREE_STRIDE;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, pk.data, gl.STATIC_DRAW);
    const kinds = pk.groups.map((g, kind) => !g.count ? null : TREE_KIND_SHAPES[kind].map(si => {
      const sh = treeShapes[si], vao = gl.createVertexArray();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, sh.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sh.ibo);
      for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, TREE_VFLOATS * 4, k * 16); }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(7 + k); gl.vertexAttribPointer(7 + k, 4, gl.FLOAT, false, S, g.first * S + k * 16); gl.vertexAttribDivisor(7 + k, 1); }
      return { vao, n: sh.n, count: g.count };
    }));
    gl.bindVertexArray(null);
    tpool.n++; tpool.bytes += pk.data.byteLength;
    return { buf, kinds, bytes: pk.data.byteLength, count: pk.n };
  }
  function treeFree(I) { for (const k of I.kinds) if (k) for (const v of k) gl.deleteVertexArray(v.vao); gl.deleteBuffer(I.buf); tpool.n--; tpool.bytes -= I.bytes; }
  // this frame's reach of the 3D models (near, mid; for woods nearW, midW)
  function treeReach(near, mid, nearW, midW) { treeL[0] = near; treeL[1] = mid; treeL[2] = nearW; treeL[3] = midW; }
  // a tile's trees: ox, oy its corner, uf its unit's fade-on; mid, far: whether any could show as that card
  function trees(I, ox, oy, uf, mid, far) { tqueue.push(I, ox, oy, uf, mid ? 1 : 0, far ? 1 : 0); tpool.drawn++; tpool.trees += I.count; }
  function drawTrees(f, shadow) {
    if (!tqueue.length) return;
    const P = TP; gl.useProgram(P.p); gl.uniform4f(P.U.uTreeL, treeL[0], treeL[1], treeL[2], treeL[3]);
    for (let i = 0; i < tqueue.length; i += 6) {
      const I = tqueue[i], mid = tqueue[i + 4], far = tqueue[i + 5];
      if (shadow && !mid) continue;
      gl.uniform3f(P.U.uOff, tqueue[i + 1] - f.x, tqueue[i + 2] - f.y, -f.z);
      for (const K of I.kinds) {
        if (!K) continue;
        for (let v = shadow ? 2 : 0; v < (shadow ? 3 : 2); v++) {
          if (!shadow && !(v ? far : mid)) continue;
          gl.uniform2f(P.U.uTreeT, shadow ? 3 : v + 1, tqueue[i + 3]);
          gl.bindVertexArray(K[v].vao); gl.drawElementsInstanced(gl.TRIANGLES, K[v].n, gl.UNSIGNED_SHORT, 0, K[v].count);
          tris += K[v].count * K[v].n / 3;
        }
      }
    }
    gl.useProgram(prog);
  }
  function drawInst(f) {
    drawObjMeshes('opaque', f); drawPropMeshes(psq, 'opaque', f);
    drawTrees(f, false);
    if (lqueue.length) {
      const P = LP; gl.useProgram(P.p);
      for (let i = 0; i < lqueue.length; i += 8) {
        const I = lqueue[i];
        gl.uniform3f(P.U.uOff, lqueue[i + 1] - f.x, lqueue[i + 2] - f.y, -f.z);
        gl.uniform4f(P.U.uLampA, lqueue[i + 3], lqueue[i + 4], lqueue[i + 5], lqueue[i + 6]); gl.uniform2f(P.U.uLampB, lqueue[i + 7], 0);
        gl.bindVertexArray(I.vaos[0].vao); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, I.count);
      }
      gl.useProgram(prog);
    }
    if (!iqueue.length) return;
    const P = IP; gl.useProgram(P.p);
    for (let i = 0; i < iqueue.length; i += 10) {
      const V = iqueue[i];
      gl.uniform3f(P.U.uOff, iqueue[i + 2] - f.x, iqueue[i + 3] - f.y, -f.z);
      gl.uniform4f(P.U.uFarA, iqueue[i + 4], iqueue[i + 5], iqueue[i + 6], iqueue[i + 7]); gl.uniform2f(P.U.uFarB, iqueue[i + 8], iqueue[i + 9]);
      gl.bindVertexArray(V.vao); gl.drawElementsInstanced(gl.TRIANGLES, V.n, gl.UNSIGNED_SHORT, 0, iqueue[i + 1]);
    }
    gl.useProgram(prog);
  }
  function begin(cssW, cssH, pixelScale) {
    W = cssW; H = cssH;
    const pw = Math.max(1, Math.round(cssW * pixelScale)), ph = Math.max(1, Math.round(cssH * pixelScale));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    for (const l of lists) for (const L of l) L.n = 0;
    layer = 0; tris = 0; frameId++; stq.length = 0; queue.length = 0; pool.drawn = 0; iqueue.length = 0; lqueue.length = 0; ipool.drawn = 0; ipool.blocks = 0; tqueue.length = 0; ohide = []; squeue.length = 0; tpool.drawn = 0; tpool.trees = 0; oqueue.length = 0; pgq.length = 0; psq.length = 0; pshq.length = 0; pinfo.drawn = 0; mqueue.length = 0; pqueue.length = 0; pn = 0; ppool.drawn = 0; mtrans.length = 0; mpool.drawn = 0;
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
  function frameUniforms(U, env, f) {
    gl.uniform2f(U.uScreen, W, H);
    gl.uniform3f(U.uLight, env.light[0], env.light[1], env.light[2]);
    gl.uniform3f(U.uFog, env.fog[0] / 255, env.fog[1] / 255, env.fog[2] / 255);
    gl.uniform2f(U.uFogRange, env.fogStart, env.fogEnd);
    gl.uniform3f(U.uWarm, 1.0, 214 / 255, 150 / 255);
    gl.uniform2f(U.uYaw, f.cos, f.sin); gl.uniform2f(U.uProj, f.focal, f.center ?? f.horizon); gl.uniform2f(U.uPitch, f.pcos ?? 1, f.psin ?? 0); gl.uniform2f(U.uCamXY, wrapP(f.x), wrapP(f.y)); { const wv = env.wave; if (wv) gl.uniform4f(U.uWave, wv[0] - f.x + wrapP(f.x), wv[1] - f.y + wrapP(f.y), wv[2], wv[3]); else gl.uniform4f(U.uWave, 0, 0, -1, 1); }
    gl.uniform3f(U.uSun, f.sun[0], f.sun[1], f.sun[2]); gl.uniform2f(U.uAmbDif, f.amb, f.dif); if (U.uPixL) gl.uniform1i(U.uPixL, f.pixelLight === false ? 0 : 1);
    gl.uniform3f(U.uSky, env.top[0] / 255, env.top[1] / 255, env.top[2] / 255); gl.uniform3f(U.uHor, env.hor[0] / 255, env.hor[1] / 255, env.hor[2] / 255);
    gl.uniform3f(U.uSunCol, f.sunCol[0], f.sunCol[1], f.sunCol[2]); gl.uniform1f(U.uTime, f.time % 1000); gl.uniform1f(U.uDetail, detail); gl.uniform1f(U.uGDet, groundDetail && detail > 0 ? 1 : 0); gl.uniform1f(U.uWDet, wallDetail && detail > 0 ? 1 : 0); gl.uniform1f(U.uWJnt, wallJoints ? 1 : 0);
    gl.uniform2f(U.uWet, env.wet || 0, env.rain || 0); gl.uniform1f(U.uFogLin, env.fogLin || 0);
    if (U.uLN) { gl.uniform1i(U.uLN, LT.dbg === 3 ? 0 : LT.n); if (LT.n) { gl.uniform3f(U.uLGo, LT.ox, LT.oy, LT.cell); gl.uniform1i(U.uLDbg, LT.dbg); } }
    gl.uniform1i(U.uShOn, shOn); if (shOn) { const S = f.shadow; shadowUniforms(U, S); gl.uniform4f(U.uShK, S.k, S.nOff, S.lift, 1 / SHN); }
    if (U.uCut) { const C = CB.on ? f.combat : null; if (C) { gl.uniform4f(U.uCut, C.cut, C.top, 1, 0); gl.uniform4f(U.uFogG, C.gx, C.gy, C.cell, C.n); } else gl.uniform4f(U.uCut, 0, 0, 0, 0); }
  }
  // (v22.0) the fight's fog of war: an N-by-N texture (setCombat), linear so its edges are soft
  const CB = { on: false, tex: gl.createTexture(), n: 0 };
  gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, CB.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  function setCombat(fog, n) {   // fog: Uint8Array n*n (row by row from the grid's corner), or null: no fight
    if (!fog) { CB.on = false; return; }
    CB.on = true; gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, CB.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (CB.n !== n) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, fog); CB.n = n; } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.UNSIGNED_BYTE, fog);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0);
  }
  // (v21.26) the frame's local lights (setLights, from the game each frame) and their grid texture
  const LT = { n: 0, ll: new Float32Array(LL_MAX * 12), ox: 0, oy: 0, cell: 80, dbg: 0, tex: null, grid: new Uint8Array(LG_N * LG_N * 4) };
  LT.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, LT.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, LG_N, LG_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, LT.grid);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // the lights themselves: a 3-by-LL_MAX float texture, a light a row (texelFetch is cached; a uniform array read by a computed index was ~14 ms on an HD 4600)
  LT.ltex = gl.createTexture(); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, LT.ltex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, LL_MAX, 0, gl.RGBA, gl.FLOAT, LT.ll);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  function setLights(L) {   // L: {n, ll (Float32Array, 12 floats a light), grid (Uint8Array 20*20*4), ox, oy, cell, dbg}, or null for none
    if (!L || !L.n) { LT.n = 0; return; }
    LT.n = L.n; LT.ll.set(L.ll.subarray(0, LL_MAX * 12)); LT.ox = L.ox; LT.oy = L.oy; LT.cell = L.cell; LT.dbg = L.dbg | 0;
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, LT.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LG_N, LG_N, gl.RGBA, gl.UNSIGNED_BYTE, L.grid);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, LT.ltex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, LL_MAX, gl.RGBA, gl.FLOAT, LT.ll); gl.activeTexture(gl.TEXTURE0);
  }
  // ---- (v21.27) the sun's shadow map. Two depth textures: the kept one holds what doesn't move (building meshes,
  // trees), drawn again only when the game says (S.redraw: the camera or the sun has moved enough, or the map's centre)
  // or the buildings drawn the old way change; each frame it is copied into the other and what moves is drawn on top.
  const SHN = 2048 * VIEW, SH = { ok: false, valid: false, hide: '', tex: [], fb: [] };
  try {
    for (let i = 0; i < 2; i++) {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHN, SHN);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('shadow map framebuffer incomplete');
      SH.tex.push(t); SH.fb.push(fb);
    }
    SH.ok = true;
  } catch (e) { console.warn('[gl] no sun shadow map:', e.message); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
  let shOn = 0, shDbg = 0;
  function shadowUniforms(U, S) { gl.uniform4f(U.uShA, S.d[0], S.d[1], 1 / S.half, 0); gl.uniform4f(U.uShB, S.g[0], S.g[1], S.lo, S.inv); }
  function shadowPass(f, S) {
    const hide = ohide.join(',') + '|' + phKey, redraw = S.redraw || !SH.valid || hide !== SH.hide;
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.viewport(0, 0, SHN, SHN); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0);
    const sl = Math.hypot(S.d[0], S.d[1]), yc = sl > 1e-4 ? -S.d[0] / sl : 1, ys = sl > 1e-4 ? -S.d[1] / sl : 0;   // tree cards turned to the sun
    for (const P of [SP.main, SP.obj, SP.tree, SP.model, SP.skin, SP.prop]) { gl.useProgram(P.p); shadowUniforms(P.U, S); gl.uniform2f(P.U.uYaw, yc, ys); }
    if (redraw) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fb[0]); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      // building meshes, in view and out of it, with the picture's own hide tests (the camera is still the camera)
      const P = SP.obj, H = [0, 1, 2, 3].map(i => i < ohide.length ? ohide[i] - (i & 1 ? f.y : f.x) : 1e9);
      gl.useProgram(P.p); gl.uniform4f(P.U.uHide, H[0], H[1], H[2], H[3]); gl.uniform1f(P.U.uDbg, objDbg); gl.uniform1f(P.U.uBiasOn, 0); gl.uniform2f(P.U.uDoor, 0, 0);
      for (const Q of [oqueue, squeue]) for (let i = 0; i < Q.length; i += 5) {
        // glass included: a building is hollow behind its windows, and without it the sun shone through one wall's
        // windows and out of the other's, in patches on the street
        const M = Q[i], n = M.opaque + M.trans; if (!n) continue;
        gl.uniform4f(P.U.uObj, Q[i + 2], Q[i + 3], Q[i + 4], M.whole ? 0 : NEAR_R); gl.uniform3f(P.U.uOff, M.ox - f.x, M.oy - f.y, -f.z);
        gl.bindVertexArray(M.vao); gl.drawElements(gl.TRIANGLES, n, M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      }
      // (v21.29) the props meshes' solid parts, with the picture's hide list
      if (psq.length || pshq.length) {
        const P = SP.prop; gl.useProgram(P.p); gl.uniform1f(P.U.uBiasOn, 0); gl.uniform2f(P.U.uDoor, 0, 0); propUniforms(P, f);
        for (const Q of [psq, pshq]) for (let i = 0; i < Q.length; i += 4) {
          const M = Q[i], n = M.opaque; if (!n) continue;   // solid parts only, as the frame's polygons cast
          gl.uniform4f(P.U.uObj, Q[i + 2], 0, Q[i + 3], 0); gl.uniform3f(P.U.uOff, M.ox - f.x, M.oy - f.y, -f.z);
          gl.bindVertexArray(M.vao); gl.drawElements(gl.TRIANGLES, n, M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
        }
      }
      // the trees drawn as models (the nearest are in the frame's own polygons)
      if (tqueue.length) {
        const T = SP.tree; gl.useProgram(T.p); gl.uniform4f(T.U.uTreeL, treeL[0], treeL[1], treeL[2], treeL[3]);
        for (let i = 0; i < tqueue.length; i += 6) {
          if (!tqueue[i + 4]) continue;
          const I = tqueue[i]; gl.uniform3f(T.U.uOff, tqueue[i + 1] - f.x, tqueue[i + 2] - f.y, -f.z); gl.uniform2f(T.U.uTreeT, 1, tqueue[i + 3]);
          for (const K of I.kinds) if (K) { gl.bindVertexArray(K[0].vao); gl.drawElementsInstanced(gl.TRIANGLES, K[0].n, gl.UNSIGNED_SHORT, 0, K[0].count); }
        }
      }
      SH.valid = true; SH.hide = hide; SH.drawn++;
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, SH.fb[0]); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, SH.fb[1]);
    gl.blitFramebuffer(0, 0, SHN, SHN, 0, 0, SHN, SHN, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fb[1]);
    // what moves: the vehicle models (solid parts), then the frame's own solid polygons (people, props, near trees...)
    if (mqueue.length) {
      const P = SP.model; gl.useProgram(P.p); let cur = null;
      for (let i = 0; i < mqueue.length; i += 24) {
        const Q = mqueue, M = Q[i]; if (M !== cur) { gl.bindVertexArray(M.vao); cur = M; }
        gl.uniform3f(P.U.uOff, Q[i + 3] - f.x, Q[i + 4] - f.y, Q[i + 5] - f.z);
        gl.uniform3f(P.U.uAxF, Q[i + 6], Q[i + 7], Q[i + 8]); gl.uniform3f(P.U.uAxR, Q[i + 9], Q[i + 10], Q[i + 11]); gl.uniform3f(P.U.uAxU, Q[i + 12], Q[i + 13], Q[i + 14]);
        gl.uniform4f(P.U.uMP, Q[i + 18], Q[i + 19], Q[i + 21], Q[i + 22]);
        gl.drawElements(gl.TRIANGLES, Q[i + 2], M.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, Q[i + 1] * (M.wide ? 4 : 2));
      }
    }
    drawPeople(f, SP.skin);   // (v21.28) people
    gl.useProgram(SP.main.p); draw(lists[1][0]);
    gl.bindVertexArray(null); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LEQUAL); gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, SH.tex[1]); gl.activeTexture(gl.TEXTURE0);
  }
  SH.drawn = 0;
  // env: day/night colours from the game; f: camera + lighting for this frame
  function end(env, f) {
    const S = f.shadow; shOn = S && SH.ok ? (shDbg ? 2 : 1) : 0;
    if (shOn) shadowPass(f, S);
    const P = f.post || { aa: true, blur: 0, shim: 0 }, usePost = !!post && targets(canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, usePost ? (RT.ms || RT.rs) : null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, colorTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, matTex);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, LT.tex); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, LT.ltex); gl.activeTexture(gl.TEXTURE0);
    frameUniforms(U, env, f);
    if (queue.length || iqueue.length || lqueue.length || tqueue.length || oqueue.length || mqueue.length || mtrans.length || pqueue.length || pgq.length || psq.length) { for (const P of meshPrograms) { gl.useProgram(P.p); frameUniforms(P.U, env, f); gl.uniform1f(P.U.uNightE, f.nightE || 0); gl.uniform1i(P.U.uGlow, 0); } gl.useProgram(prog); }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    for (let li = 0; li < 2; li++) {
      const [op, tr, gw, sd] = lists[li];
      gl.uniform1f(U.uBiasOn, 1); gl.uniform1i(U.uGlow, 0);
      gl.disable(gl.BLEND); gl.depthMask(true); if (li === 0) { drawMeshes('opaque', f); drawPropMeshes(pgq, 'opaque', f); } else { drawInst(f); drawModels(f, false); drawPeople(f, MDS); drawStrands(env, f); } draw(op);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      if (li === 0) { drawMeshes('trans', f); drawPropMeshes(pgq, 'trans', f); } else { drawObjMeshes('trans', f); drawPropMeshes(psq, 'trans', f); drawTrees(f, true); } draw(tr); if (li === 1) drawModels(f, true);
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
        gl.uniform1f(U.uBiasOn, 0); drawMeshes('depth', f); drawPropMeshes(pgq, 'depth', f); draw(op); gl.colorMask(true, true, true, true);
      }
    }
    gl.depthMask(true);
    if (usePost) {
      const w = canvas.width, h = canvas.height, ps = w / W;
      if (RT.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, RT.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, RT.rs); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
      gl.useProgram(post.prog);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, RT.col); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, RT.dep);
      gl.uniform2f(post.U.uPx, 1 / w, 1 / h); gl.uniform1i(post.U.uAA, P.aa ? 1 : 0); gl.uniform1f(post.U.uTime, f.time % 1000);
      gl.uniform4f(post.U.uAtm, (P.blur || 0) * ps, P.near ?? 3500, P.far ?? 22000, (P.shim || 0) * ps);
      gl.uniform2f(post.U.uScr, W, H); gl.uniform2f(post.U.uPrj, f.focal, f.center ?? f.horizon);
      const shapeOn = !!RT.shf && ((P.ao || 0) > 0 || (P.edge || 0) > 0);
      gl.uniform4f(post.U.uFx, shapeOn ? P.ao || 0 : 0, P.aoR || 40, shapeOn ? P.edge || 0 : 0, P.shapeFar || 2500);
      gl.bindVertexArray(post.vao);
      if (shapeOn) {   // pass 1: the shape factor into RT.sh
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);   // not bound while drawn into: WebGL would refuse the draw (feedback loop) and keep last frame's
        gl.bindFramebuffer(gl.FRAMEBUFFER, RT.shf); gl.uniform1i(post.U.uMode, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, RT.sh);
      }
      gl.uniform1i(post.U.uMode, P.debug || 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
      gl.useProgram(prog); gl.activeTexture(gl.TEXTURE0);
    }
    return canvas;
  }
  return {
    // detail: [layer, its detail layer] pairs (v21.13)
    setGroundLayers(grass, dirt, anti, detail = []) { const dm = new Int32Array(32).fill(-1); for (const [l, d] of detail) dm[l] = d;
      for (const { p, U } of [main, ...meshPrograms]) { gl.useProgram(p); gl.uniform1i(U.uGrassL, grass); gl.uniform1i(U.uDirtL, dirt); gl.uniform1i(U.uAnti, anti); if (U.uDetL) gl.uniform1iv(U.uDetL, dm); } },
    // texture layers of the brick, tower and shed facades (their lit windows get winOn)
    setFacadeLayers(brick, tower, shed, house = -1, plain = [-1, -1, -1], newer = -1) { for (const { p, U } of [main, ...meshPrograms]) { gl.useProgram(p); gl.uniform4i(U.uFacL, brick, tower, shed, house); if (U.uFacN) gl.uniform1i(U.uFacN, newer); if (U.uFacP) gl.uniform4i(U.uFacP, plain[0], -1, plain[1], plain[2]); } },   // plain: brick, shed, house (v21.24)
    // (v21.27) the sun's shadow map: whether it could be made, the kept part's redraws, __pm.shadowMap
    get shadowsOK() { return SH.ok; }, get shadowInfo() { return { ok: SH.ok, on: shOn, kept: SH.drawn, size: SHN, extra: squeue.length / 5 }; },
    set shadowDebug(v) { shDbg = v ? 1 : 0; }, get shadowDebug() { return shDbg; }, objShadow,
    strandsCreate, strandsFree, strands,   // (v22.18)
    canvas, tri, begin, end, setLights, setCombat, mesh, objMesh, objHide, propMesh, propShadow, propHide, propInfo: pinfo, get modelShine() { return modelShine; }, set modelShine(v) { modelShine = !!v; }, get objDebug() { return objDbg; }, get objLast() { return objLast; }, set objDebug(v) { objDbg = v | 0; }, meshCreate, meshRead, meshRewire, meshReload, meshFree, meshes: pool, inst, instCreate, instFree, lamps, lampCreate, instances: ipool, trees, treeCreate, treeFree, treeReach, treeInfo: tpool, model, modelCreate, modelFree, modelInfo: mpool, person, personCreate, personFree, personInfo: ppool,
    loseContext() { const x = gl.getExtension('WEBGL_lose_context'); x.loseContext(); setTimeout(() => x.restoreContext(), 500); },   // (harness: a graphics reset)
    setLayer(l) { layer = l ? 1 : 0; },
    set detail(v) { detail = v; }, get detail() { return detail; },
    set groundDetail(v) { groundDetail = !!v; }, get groundDetail() { return groundDetail; },   // (v21.13) near ground detail; __pm.groundDetail
    set wallDetail(v) { wallDetail = !!v; }, get wallDetail() { return wallDetail; },   // (v21.23) grain on near walls; __pm.wallDetail
    set wallJoints(v) { wallJoints = !!v; }, get wallJoints() { return wallJoints; },   // (v21.23) the shader's brick courses and siding laps; off only to time them (the wall goes plain)
    setWallLayers(stone, wood, metal) { for (const { p, U } of [main, ...meshPrograms]) { gl.useProgram(p); if (U.uWDetL) gl.uniform4i(U.uWDetL, stone, wood, metal, -1); } },
    get triangles() { return tris; },
    get postInfo() { return post ? (RT.ok ? `${RT.samples}x` : 'none') : 'off'; },
    renderer: (() => { const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'WebGL2'; })()
  };
}
