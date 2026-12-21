/* =========================================================================
   FRONT — SCENA 3D (three.js)

   Pole walki jako makieta: prawdziwe bryły, które rzucają prawdziwy cień,
   chłodny księżyc i ciepłe lampy bazy, a na końcu obraz liczony w niskiej
   rozdzielczości i przepuszczony przez dither — stąd pikselowa, „miniaturowa"
   faktura. Symulacja o niczym tu nie wie: scena co klatkę CZYTA stan gry (S)
   i ustawia pod niego bryły. HUD i cała informacja (paski, etykiety, siatka)
   zostają w nakładce 2D nad tym płótnem.

   Kolejność obrazu:
     1. scena → tekstura (połowa rozdzielczości, kolor zmiennoprzecinkowy,
        więc okna i ogień mogą być jaśniejsze niż biel),
     2. poświata: to, co ponad progiem, rozmyte w dwóch przejściach,
     3. złożenie: tilt-shift (ostrość tylko w pasie gry), poświata, krzywa
        tonalna, winieta, dither z kwantyzacją koloru.

   Światła punktowe są drogie, a lamp w bazie są dziesiątki. Każda lampa kładzie
   więc na ziemi tanią plamę blasku, a PRAWDZIWE światło dostaje dziesięć
   najważniejszych w kadrze (najsilniejsze i najbliższe środka).

   ?fx=0 wyłącza cienie i postprocess (słaby sprzęt, bot testowy).
   ========================================================================= */

import * as THREE from '../vendor/three.module.min.js';
import { S, SECT } from './state.js';
import { B, U, CELL, BASE_X, BASE_Y, COLS, ROWS, LANE_Y, BAL, corridorHalf, roadHalf } from './config.js';
import { buildingModel, unitModel, harvModel, propModels, fortressModel, outpostModel, objectiveModel, dishModel, beamModel, harvGlow, crateModel, planeModel, paraModel, missileModel, barricadeModel, UNIT_DIM } from './mesh3d.js';
import { heightAt } from './ground.js';
import { radarLvl } from './buildings.js';
import { wavePlan } from './enemy.js';
import { CRATE_FALL, barrPos } from './twists.js';
import { DROP_FALL } from './orders.js';

const Q = new URLSearchParams(location.search);
const FX = Q.get('fx') !== '0', NOAUTO = Q.get('fx') === '2';      // fx=2: pełna jakość bez automatycznego obniżania
const USC = 1.3;        // jednostki rysowane o 30% większe niż ich ślad w symulacji — inaczej giną w terenie
const VS = t => (t === 'inf' || t === 'rkt') ? 1.62 : USC;   // piechur jeszcze większy: ma być widać postać, nie kropkę
const NL = 10, MAXU = 320, MAXPOOL = 460, MAXP = 800, MAXS = 420, MAXT = 400, MAXD = 110, MAXR = 48, STEP = 16;
const R = (a, b) => a + Math.random()*(b - a);

let renderer, scene, camera, hemi, moon, rtScene, rtA, rtB, postScene, postCam, quad, matBlur, matFinal;
let matLit, matOff, matBuild, matGlow, matGlowRed, matOre, matGround;
let groundGroup, propGroup, plazaMesh, pools, addPts, smokePts, tracers, frontWall, flags, oreMesh, harvMesh = [], bastion = null;
let plotMesh, plotGlow, scorch, rings, objGroup, objKey = '', quality = FX ? 2 : 0, slow = 0;
let harvG, mist, clouds, rtC, rtD, genv = null, crateLit, crateGlow, crateChute, air = {}, paras, barrG = null, sky = 0;
const uglow = {}, streaks = [], drift = [];
const beams = [], decals = [], shocks = [], objs = [];
const plights = [], lreq = [], units = {}, bviews = new Map(), wrecks = [], flashes = [], burns = [];
const dummy = new THREE.Object3D(), col = new THREE.Color(), _warm = new THREE.Color(1, 0.94, 0.78);
let iw = 0, ih = 0, npool = 0, nring = 0, time = 0, view = null;
const P = { n: 0, d: [] }, SM = { n: 0, d: [] };            // cząsteczki: świecące i dym

const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const BLUR_FRAG = `
uniform sampler2D tSrc; uniform vec2 uDir; uniform float uThresh; varying vec2 vUv;
void main(){
  float w[5] = float[5](0.227, 0.194, 0.121, 0.054, 0.016);
  vec3 acc = vec3(0.);
  for (int i = -4; i <= 4; i++){
    vec3 c = texture2D(tSrc, vUv + uDir*float(i)*1.6).rgb;
    if (uThresh > 0.) c = max(c - uThresh, 0.);
    acc += c * w[i < 0 ? -i : i];
  }
  gl_FragColor = vec4(acc, 1.);
}`;
const FINAL_FRAG = `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tWide; uniform vec2 uPx; uniform vec2 uFocus; uniform float uTime; uniform float uPost; uniform vec3 uTint;
varying vec2 vUv;
float bayer(vec2 p){
  float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
  return m[int(mod(p.x, 4.)) + int(mod(p.y, 4.))*4] / 16.;
}
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  if (uPost > 0.5){
    // tilt-shift: poza pasem gry obraz mięknie, jak makieta fotografowana z bliska
    float r = smoothstep(uFocus.y, uFocus.y + 0.30, abs(vUv.y - uFocus.x)) * 3.2;
    if (r > 0.08){
      vec3 a = c;
      for (int i = 0; i < 8; i++){ float t = float(i)*0.7854; a += texture2D(tScene, vUv + vec2(cos(t), sin(t))*uPx*r).rgb; }
      c = a / 9.;
    }
    c += texture2D(tBloom, vUv).rgb * 0.70 + texture2D(tWide, vUv).rgb * 0.36;   // ciasna poświata + szeroka łuna
  }
  c *= uTint;                                              // chłodna noc; ciepło wnoszą dopiero lampy (a o świcie — słońce)
  c = 1.0 - exp(-c*1.62);                                  // krzywa tonalna: światła nie wypalają się w biel
  // barwienie jak w filmie: cienie schodzą w morski błękit, światła w bursztyn
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c += vec3(-0.012, 0.014, 0.034)*(1.0 - smoothstep(0.0, 0.42, l)) + vec3(0.040, 0.014, -0.030)*smoothstep(0.45, 0.95, l);
  c = mix(vec3(l), c, 1.20);                               // nasycenie
  c = clamp(c, 0.0, 1.0); c = mix(c, c*c*(3.0 - 2.0*c), 0.20);   // łagodna krzywa S: głębszy kontrast
  c = pow(c, vec3(1./2.2));
  if (uPost > 0.5){
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q)*0.75;         // winieta
    c = floor(c*28. + bayer(gl_FragCoord.xy)) / 28.;       // dither + kwantyzacja
  }
  gl_FragColor = vec4(c, 1.);
}`;
const PT_VERT = `attribute float size; attribute vec4 pcol; uniform float uScale; varying vec4 vC;
void main(){ vC = pcol; gl_PointSize = max(1., size*uScale); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const PT_FRAG = `varying vec4 vC; void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q); if (d > 0.25) discard; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0.25, 0.08, d)); }`;

function radialTex(){
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.55)'); g.addColorStop(0.65, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function discTex(stops){
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function points(max, additive){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max*3), 3));
  g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(max), 1));
  g.setAttribute('pcol', new THREE.BufferAttribute(new Float32Array(max*4), 4));
  const m = new THREE.ShaderMaterial({ vertexShader: PT_VERT, fragmentShader: PT_FRAG, uniforms: { uScale: { value: 1 } }, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
}
const inst = (geo, mat, max, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, max); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = shadow; scene.add(m); return m; };

export function init3d(host){
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = FX; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x05070a, 1);
  const cv = renderer.domElement;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;image-rendering:pixelated;image-rendering:crisp-edges;';
  host.prepend(cv);

  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 9000);
  hemi = new THREE.HemisphereLight(0x8ea8ea, 0x2c2538, 0.95); scene.add(hemi);
  moon = new THREE.DirectionalLight(0xcfdcff, 2.9); scene.add(moon); scene.add(moon.target);
  moon.castShadow = FX; moon.shadow.mapSize.set(2048, 2048); moon.shadow.bias = -0.0006; moon.shadow.normalBias = 1.2;
  for (let i = 0; i < NL; i++){ const l = new THREE.PointLight(0xffffff, 0, 200, 1.2); scene.add(l); plights.push(l); }

  matLit   = new THREE.MeshLambertMaterial({ vertexColors: true });
  matOff   = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x8a7676 });
  matBuild = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x7890a8, transparent: true, opacity: 0.72 });
  matGlow  = new THREE.MeshBasicMaterial({ vertexColors: true });
  matGlowRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.2) });
  matOre   = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xb86a10, emissiveIntensity: 0.55 });
  matGround = new THREE.MeshLambertMaterial({ color: 0xffffff });

  groundGroup = new THREE.Group(); scene.add(groundGroup);
  propGroup = new THREE.Group(); scene.add(propGroup);

  // plamy blasku na ziemi (tanie „światła")
  const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI/2);
  pools = inst(pg, new THREE.MeshBasicMaterial({ map: radialTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXPOOL, false);
  pools.renderOrder = 2;
  // osmalenia po wybuchach (ciemne plamy) i fala uderzeniowa (jasny pierścień)
  scorch = inst(pg, new THREE.MeshBasicMaterial({ map: discTex([[0, 'rgba(6,5,4,.85)'], [0.5, 'rgba(10,8,6,.55)'], [1, 'rgba(10,8,6,0)']]), transparent: true, depthWrite: false }), MAXD, false);
  scorch.renderOrder = 1;
  rings = inst(pg, new THREE.MeshBasicMaterial({ map: discTex([[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,.9)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXR, false);
  rings.renderOrder = 2;
  objGroup = new THREE.Group(); scene.add(objGroup);
  // reflektory: stożki światła omiatające pole z baszt twierdzy i ze sztabu
  for (let i = 0; i < 4; i++){
    const b = new THREE.Mesh(beamModel(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    b.visible = false; b.frustumCulled = false; b.renderOrder = 3; scene.add(b); beams.push(b);
  }

  const PM = propModels();
  oreMesh = inst(PM.shard, matOre, 64*9, false); plotMesh = inst(PM.plot, matLit, 64); plotGlow = inst(PM.plotGlow, matGlow, 64, false);
  flags = inst(PM.flag, matLit, 16);
  harvMesh = [inst(harvModel(false), matLit, 24), inst(harvModel(true), matLit, 24)];
  // jednostki: bryła + jej światła. Światła biorą TE SAME macierze co bryła (jeden bufor),
  // a rysują się tylko dla żywych — wraki stoją w tabeli za nimi i zostają ciemne.
  for (const t of Object.keys(U)) for (const s of ['p', 'e']){ const md = unitModel(t, s), k = t + s;
    units[k] = inst(md.lit, matLit, MAXU); uglow[k] = inst(md.glow, matGlow, MAXU, false); uglow[k].instanceMatrix = units[k].instanceMatrix; }
  harvG = inst(harvGlow(), matGlow, 48, false);
  { const CM = crateModel(); crateLit = inst(CM.lit, matLit, 6); crateGlow = inst(CM.glow, matGlow, 6, false); crateChute = inst(CM.chute, matLit, 6); }
  // lotnictwo, skoczkowie i głowice (rozkazy generała)
  for (const s of ['p', 'e']){ const md = planeModel(s); air[s] = [inst(md.lit, matLit, 4), inst(md.glow, matGlow, 4, false)]; }
  { const md = missileModel(); air.m = [inst(md.lit, matLit, 3), inst(md.glow, matGlow, 3, false)]; paras = inst(paraModel(), matLit, 40); }
  // mgła w dolinach i cienie chmur: wielkie, miękkie plamy sunące nad polem
  mist = inst(pg, new THREE.MeshBasicMaterial({ map: discTex([[0, 'rgba(112,134,180,.50)'], [0.45, 'rgba(112,134,180,.24)'], [1, 'rgba(112,134,180,0)']]), transparent: true, depthWrite: false, opacity: 0.17 }), 28, false);
  mist.renderOrder = 2;
  clouds = inst(pg, new THREE.MeshBasicMaterial({ map: discTex([[0, 'rgba(0,2,8,.30)'], [0.55, 'rgba(0,2,8,.17)'], [1, 'rgba(0,2,8,0)']]), transparent: true, depthWrite: false, depthTest: false }), 8, false);
  clouds.renderOrder = 1;

  addPts = points(MAXP, true); smokePts = points(MAXS, false); addPts.renderOrder = 4; smokePts.renderOrder = 3;
  // smugi pocisków: cienkie, jasne belki lecące od lufy do celu
  tracers = inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXT, false);
  tracers.renderOrder = 4;
  // linia frontu: świecąca kurtyna w poprzek korytarza
  const fg = new THREE.PlaneGeometry(1, 1); fg.rotateY(Math.PI/2); fg.translate(0, 0.5, 0);
  frontWall = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.22), transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  frontWall.renderOrder = 3; scene.add(frontWall);

  // łańcuch obrazu
  const T = FX ? THREE.HalfFloatType : THREE.UnsignedByteType;
  rtScene = new THREE.WebGLRenderTarget(4, 4, { type: T, depthBuffer: true });
  rtA = new THREE.WebGLRenderTarget(4, 4, { type: T, depthBuffer: false });
  rtB = new THREE.WebGLRenderTarget(4, 4, { type: T, depthBuffer: false });
  rtC = new THREE.WebGLRenderTarget(4, 4, { type: T, depthBuffer: false });
  rtD = new THREE.WebGLRenderTarget(4, 4, { type: T, depthBuffer: false });
  postScene = new THREE.Scene(); postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  matBlur = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: BLUR_FRAG, uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uThresh: { value: 0 } }, depthTest: false, depthWrite: false });
  matFinal = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: FINAL_FRAG, depthTest: false, depthWrite: false,
    uniforms: { tScene: { value: null }, tBloom: { value: null }, tWide: { value: null }, uPx: { value: new THREE.Vector2() }, uFocus: { value: new THREE.Vector2(0.5, 0.2) }, uTint: { value: new THREE.Vector3(0.94, 0.98, 1.08) }, uTime: { value: 0 }, uPost: { value: FX ? 1 : 0 } } });
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matFinal); quad.frustumCulled = false; postScene.add(quad);
}

/* ------------------------------- TEREN ---------------------------------- */
function clearGroup(g){ for (const c of [...g.children]){ g.remove(c); if (c.material && c.material.map) c.material.map.dispose(); if (c.material && c.material !== matLit) c.material.dispose(); if (c.geometry && c.userData.own) c.geometry.dispose(); } }
/* Płat terenu: płótno z ground.js jako tekstura na siatce co 16 px. Z `env`
   wierzchołki dostają wysokość (heightAt) — płaskie ścianki, żeby wzgórza
   łamały światło jak reszta makiety.                                        */
function canvasPlane(canvas, x, y, h = 0, env = null){
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.anisotropy = 4;
  const w = canvas.width, d = canvas.height, relief = env && env.relief;
  const g = new THREE.PlaneGeometry(w, d, relief ? Math.ceil(w/STEP) : 1, relief ? Math.ceil(d/STEP) : 1); g.rotateX(-Math.PI/2);
  if (relief){ const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(env, x + w/2 + pos.getX(i), y + d/2 + pos.getZ(i)));
    g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, flatShading: !!relief })); m.userData.own = true;
  m.position.set(x + w/2, h, y + d/2); m.receiveShadow = true; m.castShadow = !!relief; return m;
}
// chunks: [{canvas,x,y}] z ground.js (bez wysokich obiektów), props: [{k,x,y,s,r}]
export function setGround(chunks, props, env){
  clearGroup(groundGroup); clearGroup(propGroup);
  genv = env; drift.length = 0;
  if (env){
    // mgła trzyma się obrzeży i dolin między drogami (pas gry zostaje czysty), chmury chodzą wszędzie
    for (let i = 0; i < 20; i++){ const edge = i % 3 !== 0, top = i % 2 === 0;
      drift.push({ k: 0, x: edge ? env.x - 200 + Math.random()*(env.w + 400) : env.x + (0.28 + Math.random()*0.72)*env.w, z: edge ? (top ? env.y + R(-40, 260) : env.y + env.h - R(-40, 260)) : env.y + R(0.2, 0.8)*env.h,
        r: R(170, 380)*(edge ? 1.2 : 0.8), v: R(5, 11), a: edge ? 1 : 0.55, ph: R(0, 6.28) }); }
    for (let i = 0; i < 6; i++) drift.push({ k: 1, x: env.x - 300 + Math.random()*(env.w + 600), z: env.y + Math.random()*env.h, r: R(420, 760), v: R(11, 18), a: 1, ph: R(0, 6.28) });
  }
  for (const ch of chunks) groundGroup.add(canvasPlane(ch.canvas, ch.x, ch.y, 0, env));
  const PM = propModels(), by = {};
  for (const p of props) (by[p.k] = by[p.k] || []).push(p);
  for (const [k, list] of Object.entries(by)){
    if (!PM[k]) continue;
    const m = new THREE.InstancedMesh(PM[k], matLit, list.length); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    list.forEach((p, i) => { dummy.position.set(p.x, (p.h || 0) - 0.5, p.y); dummy.rotation.set(0, p.r, 0); dummy.scale.set(p.s, p.s*(0.85 + (p.r % 1)*0.3), p.s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      const v = 0.82 + ((p.r*7.3) % 1)*0.36; m.setColorAt(i, col.setRGB(v, v, v*0.96)); });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    propGroup.add(m);
  }
}
export function setPlaza(canvas, x, y){
  if (plazaMesh){ scene.remove(plazaMesh); plazaMesh.material.map.dispose(); plazaMesh.material.dispose(); plazaMesh.geometry.dispose(); }
  plazaMesh = canvasPlane(canvas, x, y, 0.35); scene.add(plazaMesh);
}

/* --------------------------- ŚWIATŁA I EFEKTY --------------------------- */
// lampa: plama na ziemi zawsze, prawdziwe światło — jeśli zmieści się w dziesiątce
function lamp(x, h, z, range, color, k, prio = 1){
  if (k <= 0.02) return;
  lreq.push({ x, h, z, range, color, k, prio });
  glow(x, z, range*1.05, color, Math.min(1.2, k)*0.5);
}
function glow(x, z, r, color, a){
  if (npool >= MAXPOOL || a <= 0.01) return;
  dummy.position.set(x, 0.6 + npool*0.002, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(r*2, 1, r*2); dummy.updateMatrix();
  pools.setMatrixAt(npool, dummy.matrix); pools.setColorAt(npool, col.set(color).multiplyScalar(a)); npool++;
}
// plama wydłużona: snop reflektora, światła pojazdu. ang — kierunek w płaszczyźnie ziemi
function oval(x, z, len, wid, ang, color, a){
  if (npool >= MAXPOOL || a <= 0.01) return;
  dummy.position.set(x, 0.6 + npool*0.002, z); dummy.rotation.set(0, ang, 0); dummy.scale.set(len, 1, wid); dummy.updateMatrix();
  pools.setMatrixAt(npool, dummy.matrix); pools.setColorAt(npool, col.set(color).multiplyScalar(a)); npool++;
}
// pierścień na ziemi w tej klatce: zapowiedź umiejętności, znacznik upadku pocisku
function ring(x, z, r, cr, cg, cb){
  if (nring >= MAXR) return;
  dummy.position.set(x, 0.9, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(r*2, 1, r*2); dummy.updateMatrix();
  rings.setMatrixAt(nring, dummy.matrix); rings.setColorAt(nring, col.setRGB(cr, cg, cb)); nring++;
}
function spark(x, y, z, o = {}){
  if (P.d.length >= MAXP) P.d.shift();
  P.d.push({ x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, t: 0, life: o.life || 0.4, s: o.s || 6, c: o.c || 0xffb050, k: o.k || 2.2, g: o.g || 0 });
}
function puff(x, y, z, o = {}){
  if (SM.d.length >= MAXS) SM.d.shift();
  SM.d.push({ x, y, z, vx: o.vx != null ? o.vx : R(-8, -2), vy: o.vy || R(10, 20), vz: o.vz || R(-3, 3), t: 0, life: o.life || 2, s0: o.s0 || 6, s1: o.s1 || 22, a: o.a || 0.5, tone: o.tone || 0.07 });
}
function fireAt(x, y, z, size, dt){
  if (Math.random() < dt*14) spark(x + R(-size, size)*0.5, y + R(0, size*0.4), z + R(-size, size)*0.4, { vy: R(14, 34), vx: R(-5, 5), life: R(0.3, 0.6), s: size*R(1.2, 2.2), c: Math.random() < 0.5 ? 0xffb040 : 0xff6a20, k: 2.6 });
  if (Math.random() < dt*2.4) puff(x, y + size, z, { s0: size*1.2, s1: size*4.2, life: R(1.8, 3), a: 0.5 });
  lamp(x, y + size, z, size*16, 0xff7a30, 0.9 + 0.3*Math.sin(time*23 + x), 2);
}
/* GŁOWICA: oślepiające jądro, trzy fale po ziemi, trzon i kapelusz grzyba z dymu,
   żar spadający dookoła i wielkie osmalenie.                                  */
function nuke(x, z){
  flashes.push({ x, h: 60, z, range: 900, color: 0xffe0a0, k: 6, t: 0, dur: 0.9 }); flashes.push({ x, h: 20, z, range: 420, color: 0xff8030, k: 4, t: 0, dur: 2.4 });
  for (const [r, d] of [[420, 0.9], [300, 0.7], [520, 1.5]]) shocks.push({ x, z, r, t: 0, dur: d, c: [3, 2.1, 1.2] });
  spark(x, 40, z, { life: 0.35, s: 420, c: 0xfff6e0, k: 6 });
  for (let i = 0; i < 26; i++) spark(x + R(-60, 60), R(6, 50), z + R(-40, 40), { vy: R(40, 120), vx: R(-20, 20), life: R(0.7, 1.5), s: R(60, 120), c: i % 2 ? 0xff7a20 : 0xffb648, k: 2.8 });
  for (let i = 0; i < 46; i++){ const a = R(0, 6.28), sp = R(80, 260); spark(x, 8, z, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(60, 200), life: R(0.8, 1.8), s: R(5, 11), c: i % 3 ? 0xffa030 : 0xfff0b0, k: 3, g: 150 }); }
  for (let i = 0; i < 16; i++) puff(x + R(-16, 16), i*11, z + R(-10, 10), { s0: 44, s1: 90, life: R(4, 6), a: 0.6, tone: 0.16, vx: R(-3, 3), vy: R(20, 30) });
  for (let i = 0; i < 20; i++){ const a = i*0.314; puff(x + Math.cos(a)*46, 170 + R(-10, 14), z + Math.sin(a)*32, { s0: 60, s1: 130, life: R(4.5, 6.5), a: 0.6, tone: 0.22, vx: Math.cos(a)*13, vz: Math.sin(a)*9, vy: R(14, 22) }); }
  for (let i = 0; i < 22; i++){ const a = i*0.2856; puff(x + Math.cos(a)*40, 5, z + Math.sin(a)*28, { s0: 30, s1: 80, life: R(1.8, 3), a: 0.4, tone: 0.32, vx: Math.cos(a)*130, vz: Math.sin(a)*92, vy: R(3, 9) }); }
  if (decals.length >= MAXD) decals.shift(); decals.push({ x, z, r: 130, t: 0 });
}
function burst(x, z, n, c, kind){
  if (kind === 'nuke'){ nuke(x, z); return; }
  const s = Math.max(5, Math.min(90, n));
  if (kind === 'shock'){                                   // WSTRZĄS: zimna fala po ziemi i garść iskier, bez ognia
    shocks.push({ x, z, r: s*1.5, t: 0, dur: 0.5, c: [0.9, 1.5, 2.2] }); shocks.push({ x, z, r: s*0.9, t: 0, dur: 0.32, c: [1.6, 1.9, 2.2] });
    flashes.push({ x, h: 10, z, range: s*5, color: 0x9fd4ff, k: 2.0, t: 0, dur: 0.22 });
    for (let i = 0; i < 12; i++){ const a = i*0.52, sp = R(40, 80); spark(x, 3, z, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(4, 18), life: R(0.25, 0.45), s: 3, c: 0xbfe4ff, k: 3, g: 40 }); }
    return;
  }
  if (kind === 'puff'){                                    // potwierdzenie akcji gracza: kurz, nie ogień
    for (let i = 0; i < 5; i++) puff(x + R(-12, 12), 3, z + R(-8, 8), { s0: 6, s1: 18, life: R(0.6, 1.1), a: 0.35, tone: 0.45, vx: R(-14, 14), vy: R(6, 16) });
    flashes.push({ x, h: 14, z, range: 70 + s, color: typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16), k: 0.8, t: 0, dur: 0.25 });
    return;
  }
  const rad = 6 + s*0.6;
  flashes.push({ x, h: 12, z, range: rad*9, color: 0xffb060, k: 2.2, t: 0, dur: 0.24 + s*0.004 });
  spark(x, 7 + rad*0.3, z, { life: 0.11 + s*0.001, s: rad*4.4, c: 0xfff2d0, k: 4.6 });                      // jądro: jedna oślepiająca plama
  for (let i = 0, k = 3 + (s/12 | 0); i < k; i++)                                                           // kula ognia, która wstaje i gaśnie
    spark(x + R(-rad, rad)*0.35, R(4, 6 + rad*0.5), z + R(-rad, rad)*0.3, { vy: R(10, 28), vx: R(-8, 8), life: R(0.32, 0.62), s: rad*R(1.6, 2.7), c: i % 2 ? 0xff8a2a : 0xffb648, k: 2.7 });
  if (s >= 30) for (let i = 0; i < 9; i++){ const a = i*0.698 + R(-0.2, 0.2), sp = R(26, 44) + s*0.3;      // pierścień kurzu po ziemi
    puff(x + Math.cos(a)*rad*0.6, 3, z + Math.sin(a)*rad*0.45, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(3, 8), s0: rad*0.7, s1: rad*2.4, life: R(1.0, 1.7), a: 0.34, tone: 0.30 }); }
  for (let i = 0, k = 6 + (s/3 | 0); i < k; i++){ const a = R(0, 6.28), sp = R(10, 40 + s);
    spark(x, R(2, 8), z, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(10, 50 + s*0.6), life: R(0.25, 0.7), s: rad*R(0.5, 1.3), c: i % 3 ? 0xffa030 : 0xfff0b0, k: 3, g: 60 }); }
  for (let i = 0, k = 2 + (s/8 | 0); i < k; i++) puff(x + R(-rad, rad)*0.5, R(4, 10), z + R(-rad, rad)*0.4, { s0: rad*0.9, s1: rad*R(2.6, 4), life: R(1.4, 2.8), a: 0.55 });
  if (s >= 12){ if (decals.length >= MAXD) decals.shift(); decals.push({ x, z, r: rad*1.5, t: 0 }); }     // ślad zostaje na ziemi
  if (s >= 14 && shocks.length < 14) shocks.push({ x, z, r: rad*4.5, t: 0, dur: 0.35 + s*0.004 });        // fala uderzeniowa
}
function writePoints(pts, list, dt, smoke){
  const pos = pts.geometry.attributes.position.array, size = pts.geometry.attributes.size.array, pc = pts.geometry.attributes.pcol.array;
  let n = 0;
  for (let i = list.length - 1; i >= 0; i--){
    const p = list[i]; p.t += dt;
    if (p.t >= p.life){ list.splice(i, 1); continue; }
    p.x += p.vx*dt; p.y += p.vy*dt; p.z += p.vz*dt;
    const k = p.t/p.life;
    if (smoke){ p.vy *= 1 - dt*0.5; }
    else { p.vy -= p.g*dt; p.vx *= 1 - dt*2.5; p.vz *= 1 - dt*2.5; if (p.y < 0.5){ p.y = 0.5; p.vy = 0; } }
  }
  for (const p of list){
    if (n >= (smoke ? MAXS : MAXP)) break;
    const k = p.t/p.life;
    pos[n*3] = p.x; pos[n*3+1] = p.y; pos[n*3+2] = p.z;
    if (smoke){ size[n] = p.s0 + (p.s1 - p.s0)*Math.sqrt(k); pc[n*4] = pc[n*4+1] = pc[n*4+2] = p.tone; pc[n*4+3] = p.a*(k < 0.15 ? k/0.15 : 1 - (k - 0.15)/0.85); }
    else { size[n] = p.s*(1 - k*0.6); col.set(p.c); const f = p.k*(1 - k*k); pc[n*4] = col.r*f; pc[n*4+1] = col.g*f; pc[n*4+2] = col.b*f; pc[n*4+3] = 1; }
    n++;
  }
  pts.geometry.setDrawRange(0, n);
  pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.size.needsUpdate = pts.geometry.attributes.pcol.needsUpdate = true;
}

/* ------------------------------- OBIEKTY -------------------------------- */
// budowla celu stoi na północ od osi drogi, przy jej krawędzi — trakt zostaje wolny dla wojska
export function objZ(q){
  const zc = q.y != null ? q.y : LANE_Y;
  return zc - (q.road >= 0 ? roadHalf(q.x) : corridorHalf(q.x))*0.66;
}
let nbeam = 0;
function searchlight(x, h, z, yaw, tilt, len, color){
  const dx = Math.cos(yaw), dz = -Math.sin(yaw), reach = Math.min(len, h/Math.tan(tilt));   // gdzie snop dotyka ziemi
  oval(x + dx*reach*0.9, z + dz*reach*0.9, 110, 54, yaw, color, 0.55);
  lreq.push({ x: x + dx*reach*0.9, h: 10, z: z + dz*reach*0.9, range: 120, color, k: 0.9, prio: 0.9 });
  spark(x, h, z, { life: 0.05, s: 5, c: color, k: 3 });
  const b = beams[nbeam]; if (!b || quality < 1) return;
  nbeam++; b.visible = true; b.position.set(x, h, z); b.rotation.set(0, yaw, -tilt); b.scale.setScalar(reach*1.05); b.material.color.set(color);
}
function syncBuildings(dt){
  for (const v of bviews.values()) v.seen = false;
  for (const b of S.buildings){
    let v = bviews.get(b);
    if (!v){
      const md = buildingModel(b.type); if (!md) continue;
      v = { md, g: new THREE.Group(), lit: new THREE.Mesh(md.lit, matLit), glow: md.glow ? new THREE.Mesh(md.glow, matGlow) : null };
      v.lit.castShadow = v.lit.receiveShadow = true; v.g.add(v.lit); if (v.glow) v.g.add(v.glow);
      scene.add(v.g); bviews.set(b, v);
    }
    v.seen = true;
    const X = BASE_X + b.c*CELL, Z = BASE_Y + b.r*CELL, md = v.md;
    const building = (b.build || 0) > 0, on = b.powered && !building, blink = b.brown && (time % 0.6 < 0.3);
    v.g.position.set(X, 0, Z);
    // budowa: bryła WYRASTA z płyty
    v.g.scale.y = building ? 0.12 + 0.88*(b.buildMax > 0 ? 1 - b.build/b.buildMax : 1) : 1;
    v.lit.material = building ? matBuild : (b.powered ? matLit : matOff);
    if (v.glow){ v.glow.visible = on || (b.brown && !building && blink); v.glow.material = b.brown ? matGlowRed : matGlow; }
    if (md.dish){                                           // czasza radaru kręci się, dopóki jest prąd
      if (!v.dish){ v.dish = new THREE.Mesh(dishModel(), matLit); v.dish.castShadow = true; v.dish.position.set(md.dish[0], md.dish[1], md.dish[2]); v.g.add(v.dish); }
      v.dish.material = v.lit.material; if (on) v.dish.rotation.y = time*1.1 + b.id;
    }
    if (b.type === 'hq' && on) searchlight(X + 52, 58, Z + 58, Math.sin(time*0.42)*0.7, 0.20, 300, 0xfff0d0);
    if (on){
      for (const [lx, lh, lz, lr, lc, lk] of md.lights) lamp(X + lx, lh, Z + lz, lr, lc, lk*(0.92 + 0.08*Math.sin(time*3 + b.id)));
      for (const [sx, sh, sz] of md.smoke) if (Math.random() < dt*1.6) puff(X + sx, sh, Z + sz, { s0: 5, s1: 16, life: 2.8, a: 0.28, tone: 0.5, vy: R(12, 18) });
    } else if (b.brown && blink) lamp(b.x, 20, b.y, 90, 0xff3020, 0.8);
    const hf = b.hp/b.maxHp;                               // uszkodzenia: dym poniżej 60%, pożar poniżej 30%
    if (!building && hf < 0.6){
      if (Math.random() < dt*(3.2 - hf*4)) puff(b.x + R(-10, 10), md.h*0.7, b.y, { s0: 7, s1: 24, life: 2.4, a: 0.5 });
      if (hf < 0.3) fireAt(b.x + (b.id % 3 - 1)*8, md.h*0.6, b.y + 4, 4.5, dt);
    }
    if (b.flash > 0) flashes.length < 40 && b.flash > 0.9 && flashes.push({ x: b.x, h: md.h, z: b.y, range: 120, color: 0xffffff, k: 1.2, t: 0, dur: 0.18 });
  }
  for (const [b, v] of bviews) if (!v.seen){ scene.remove(v.g); bviews.delete(b); }
}
function syncUnits(dt){
  const rl = radarLvl(), n = {};
  for (const k in units) n[k] = 0;
  const put = (key, x, y, z, ry, rz, tint, sc = USC) => {
    const m = units[key], i = n[key]; if (i >= MAXU) return;
    dummy.position.set(x, y, z); dummy.rotation.set(0, ry, rz); dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, col.setScalar(tint)); n[key] = i + 1;
  };
  let idx = 0;
  for (const u of S.units){
    idx++;
    const p = u.side === 'p';
    if (!S.demo && (!(p || u.nearT > 0 || rl >= 1) || !(p || u.seenT > 0))) continue;     // niewidoczny albo sam kontakt radarowy
    const foot = u.type === 'inf' || u.type === 'rkt', dir = p ? 1 : -1;
    const walk = u.moveT > 0, ph = time*(foot ? 13 : 20) + idx*1.7;
    const y = walk ? (foot ? Math.abs(Math.sin(ph))*1.5 : Math.sin(ph)*0.25) : 0;
    const rec = u.fireT > 0.38 ? (foot ? 0.6 : 2.2) : 0;                      // odrzut tuż po strzale
    const vs = VS(u.type);
    put(u.type + u.side, u.x - dir*rec, y, u.y, p ? 0 : Math.PI, walk && foot ? Math.sin(ph)*0.10 : 0, u.stunT > 0 ? 0.5 : u.flash > 0 ? 1 + u.flash*1.6 : 1, vs);
    if (!foot && u.type !== 'arty') oval(u.x + dir*(16 + U[u.type].sz*1.6), u.y, 34, 15, 0, p ? 0xfff2cc : 0xffb0a0, 0.20);   // światła pojazdu
    if (u.muzT > 0){                                                         // błysk z lufy
      const a = Math.min(1, u.muzT/0.16), D = UNIT_DIM[u.type], mx = u.x + dir*D[1]*vs;
      spark(mx, D[2]*vs, u.y + (foot ? 2.2*vs : 0), { life: 0.07, s: 7 + U[u.type].sz*1.4, c: 0xffe0a0, k: 3.5*a });
      if (a > 0.85) lreq.push({ x: mx, h: D[2] + 2, z: u.y, range: 60 + U[u.type].sz*8, color: 0xffc070, k: 1.3, prio: 1.4 });
      if (foot) glow(mx, u.y, 20, 0xffc070, 0.5*a);                           // odblask strzału na ziemi
      else { oval(mx + dir*14, u.y, 52 + U[u.type].sz*3, 22, 0, 0xffc070, 0.75*a); spark(mx + dir*5, D[2]*vs, u.y, { life: 0.06, s: 4 + U[u.type].sz, c: 0xfff6dc, k: 4*a }); }
    }
    /* UMIEJĘTNOŚĆ. Ładowanie widać z daleka: pierścień ZBIEGA SIĘ do jednostki,
       a u wylotu lufy rośnie światło w barwie strony. Odpalenie to większy błysk;
       ogłuszony ma nad sobą krążące iskry i stoi przygaszony.                   */
    if (u.abT > 0){
      const ab = U[u.type].ab, k = 1 - Math.min(1, u.abT/ab.tell), D = UNIT_DIM[u.type], g = 0.5 + 1.3*k;
      ring(u.x, u.y, (30 + U[u.type].sz*2)*(1 - 0.72*k), p ? 0.35*g : 1.0*g, p ? 0.7*g : 0.35*g, p ? 1.0*g : 0.25*g);
      spark(u.x + dir*D[1]*vs, D[2]*vs, u.y + (foot ? 2.2*vs : 0), { life: 0.05, s: 3 + (7 + U[u.type].sz)*k, c: p ? 0x9fd4ff : 0xffb090, k: 3.6 });
      if (k > 0.3) lreq.push({ x: u.x, h: D[2] + 4, z: u.y, range: 50 + U[u.type].sz*6, color: p ? 0x60a8ff : 0xff6040, k: 0.9*k, prio: 1.3 });
    }
    if (u.castT > 0){ const D = UNIT_DIM[u.type], a = u.castT/0.3;
      spark(u.x + dir*D[1]*vs, D[2]*vs, u.y, { life: 0.07, s: (10 + U[u.type].sz*2.2)*a, c: 0xfff4dc, k: 4.2 });
      oval(u.x + dir*(D[1]*vs + 18), u.y, 70 + U[u.type].sz*4, 26, 0, p ? 0xa8d4ff : 0xffb090, 0.8*a); }
    if (u.stunT > 0){ const hh = UNIT_DIM[u.type][0]*vs + 4;
      for (let i = 0; i < 2; i++){ const a = time*8 + idx + i*3.14; spark(u.x + Math.cos(a)*(5 + U[u.type].sz*0.6), hh, u.y + Math.sin(a)*4, { life: 0.05, s: 3.2, c: 0xfff080, k: 3.4 }); } }
    if (u.flash > 0) u.flash -= 0.06;
  }
  for (const k in units) uglow[k].count = n[k];                              // światła tylko dla żywych
  // poległych zgłasza symulacja; tu zostają jako wrak albo ciało, które po chwili zapada się w ziemię
  if (S.deaths && S.deaths.length){
    for (const d of S.deaths){
      const foot = d.type === 'inf' || d.type === 'rkt';
      wrecks.push({ key: d.type + (d.p ? 'p' : 'e'), x: d.x, z: d.y, t: 0, life: foot ? 3.5 : 12, foot, ry: (d.p ? 0 : Math.PI) + R(-0.5, 0.5), rz: foot ? (Math.random() < 0.5 ? 1.5 : -1.5) : R(-0.12, 0.12) });
      if (!foot) burns.push({ x: d.x, z: d.y, t: R(4, 8), size: 2 + U[d.type].sz*0.3 });
      if (wrecks.length > 90) wrecks.shift();
    }
    S.deaths.length = 0;
  }
  for (let i = wrecks.length - 1; i >= 0; i--){
    const w = wrecks[i]; w.t += dt;
    if (w.t >= w.life){ wrecks.splice(i, 1); continue; }
    const sink = Math.max(0, (w.t - (w.life - 1.6))/1.6);
    put(w.key, w.x, (w.foot ? 1.6 : 0) - sink*(w.foot ? 5 : 14), w.z, w.ry, w.rz, w.foot ? 0.55 : 0.2, w.foot ? 1.62 : USC);
  }
  for (const k in units){ const m = units[k]; m.count = n[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}
function syncBastion(dt){
  const b = S.bastion, plan = wavePlan();
  const kind = (plan && plan.length === 0 && !b.target) ? '' : (b.target ? 'f' : 'o');
  const half = Math.max(60, corridorHalf(b.x)), key = kind + (kind === 'f' ? Math.max(130, Math.round(half/8)*8) : '');
  if (!bastion || bastion.key !== key){
    if (bastion && bastion.g) scene.remove(bastion.g);
    bastion = { key, g: null };
    if (kind){
      const md = kind === 'f' ? fortressModel(half) : outpostModel();
      bastion.md = md; bastion.g = new THREE.Group(); bastion.lit = new THREE.Mesh(md.lit, matLit); bastion.glow = new THREE.Mesh(md.glow, matGlow);
      bastion.lit.castShadow = bastion.lit.receiveShadow = true; bastion.g.add(bastion.lit, bastion.glow); scene.add(bastion.g);
    }
  }
  if (!bastion.g) return;
  const md = bastion.md, X = b.x, Z = b.y;
  bastion.g.position.set(X, 0, Z);
  bastion.lit.material = b.dead ? matOff : matLit; bastion.glow.visible = !b.dead;
  if (b.dead){ for (const [fx, fh, fz] of md.fires) fireAt(X + fx, fh, Z + fz, 7, dt); return; }
  for (const [lx, lh, lz, lr, lc, lk] of md.lights) lamp(X + lx, lh, Z + lz, lr, lc, lk*(0.9 + 0.1*Math.sin(time*4 + lx))*0.8, 1.0);
  for (const [sx, sh, sz] of md.smoke) if (Math.random() < dt*2.4) puff(X + sx, sh, Z + sz, { s0: 8, s1: 30, life: 3.6, a: 0.45, vy: R(16, 26) });
  glow(X + 60, Z, 520, 0xb02016, 0.36);                      // czerwona łuna nad ich stroną pola
  if (b.target) for (const [i, dz] of [[0, -(md.half - 10)], [1, 0], [2, md.half - 10]]) searchlight(X + 10, 50, Z + dz, Math.PI + Math.sin(time*0.38 + i*2.1)*0.6, 0.17, 330, 0xff9a80);
  if (b.target){ const hf = Math.max(0, b.hp/b.maxHp), n = md.fires.length;
    for (let i = 0; i < n; i++) if (1 - hf > (i + 0.6)/(n + 0.6)) fireAt(X + md.fires[i][0], md.fires[i][1], Z + md.fires[i][2], 6, dt); }
}
/* Rozkazy w powietrzu: samoloty, skoczkowie na spadochronach, spadająca głowica.
   Symulacja trzyma tylko pozycje i czasy (orders.js) — wysokość jest z obrazu. */
const ALT = 150, MIS_T = 1.25;
function syncAir(dt){
  const n = { p: 0, e: 0 }; let nm = 0, np = 0;
  for (const q of (S.planes || [])){
    if (n[q.side] >= 4) continue;
    const dir = q.v > 0 ? 1 : -1, bank = Math.sin(time*2 + q.y)*0.06;
    dummy.position.set(q.x, ALT, q.y); dummy.rotation.set(bank, dir > 0 ? 0 : Math.PI, 0); dummy.scale.setScalar(1.5); dummy.updateMatrix();
    for (const k of air[q.side]) k.setMatrixAt(n[q.side], dummy.matrix); n[q.side]++;
    puff(q.x - dir*44, ALT - 2, q.y, { s0: 5, s1: 16, life: 0.7, a: 0.22, tone: 0.7, vy: 0, vx: 0 });
    glow(q.x, q.y, 90, q.side === 'p' ? 0x60a8ff : 0xff6040, 0.35);
  }
  for (const k of (S.strikes || [])){
    const c = k.side === 'p' ? [1.4, 1.0, 0.35] : [1.8, 0.35, 0.25], pulse = 0.6 + 0.4*Math.sin(time*12);
    ring(k.x, k.y, k.r*(k.kind === 'glowica' ? 1 : 0.55)*(1 + 0.5*Math.max(0, k.t)/(k.T || 1)), c[0]*pulse, c[1]*pulse, c[2]*pulse);
    if (k.kind !== 'glowica' || k.t > MIS_T || nm >= 3) continue;
    const h = 20 + 900*Math.max(0, k.t)/MIS_T;
    dummy.position.set(k.x, h, k.y); dummy.rotation.set(0, time*3, 0); dummy.scale.setScalar(1.3); dummy.updateMatrix();
    for (const q of air.m) q.setMatrixAt(nm, dummy.matrix); nm++;
    for (let i = 0; i < 2; i++) spark(k.x + R(-5, 5), h + 100, k.y + R(-5, 5), { vy: R(20, 60), life: R(0.3, 0.6), s: R(14, 26), c: 0xffa040, k: 3 });
    lamp(k.x, 30, k.y, 260, 0xffb060, 1.4, 2);
  }
  for (const d of (S.drops || [])){
    if (np >= 40 || d.t < 0) continue;
    const f = Math.max(0, 1 - d.t/DROP_FALL), sway = Math.sin(time*2.6 + d.x)*0.16*f;
    dummy.position.set(d.x + sway*30, f*ALT, d.y); dummy.rotation.set(0, 0, sway); dummy.scale.setScalar(1.25); dummy.updateMatrix(); paras.setMatrixAt(np++, dummy.matrix);
    glow(d.x, d.y, 22, 0x60a8ff, 0.25);
  }
  for (const s of ['p', 'e']) for (const k of air[s]){ k.count = n[s]; k.instanceMatrix.needsUpdate = true; }
  for (const k of air.m){ k.count = nm; k.instanceMatrix.needsUpdate = true; }
  paras.count = np; paras.instanceMatrix.needsUpdate = true;
  // osłona bastionu na progu fazy: zimny pierścień wokół murów
  if (S.bastion && S.bastion.shield > 0) ring(S.bastion.x, S.bastion.y, 150 + 10*Math.sin(time*6), 0.4, 1.0, 1.6);
  if (S.hqShield > 0 && S.hq) ring(S.hq.x, S.hq.y, 100 + 8*Math.sin(time*6), 0.4, 1.0, 1.6);
  if (S.rally > 0) for (const u of S.units) if (u.side === 'p' && Math.random() < dt*3) spark(u.x + R(-4, 4), 3, u.y + R(-4, 4), { vy: R(16, 34), life: 0.5, s: 3, c: 0xffe08a, k: 2.6 });
}
function syncField(dt){
  /* RUDA JAKO PLANTACJA: grządka 3×3. Kryształów stoi tyle, ile żyła ma zasobów,
     i wschodzą po kolei (każda kratka w innej kolejności) — wydobycie widać jako
     przerzedzanie, odrost jako dorastanie. Kryształ jest OŚWIETLANY (księżyc łamie
     się na ściankach) i żarzy się od środka; każdy ma trochę inny odcień bursztynu. */
  let n = 0, np = 0;
  if (S.grid) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
    const cell = S.grid[r] && S.grid[r][c]; if (!cell || !cell.seam || cell.b || np >= 64) continue;
    const f = Math.max(0, Math.min(1, cell.ore/BAL.ORE_MAX)), x = BASE_X + (c + 0.5)*CELL, z = BASE_Y + (r + 0.5)*CELL, seed = c*7 + r*13;
    dummy.position.set(x, 0.3, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    plotMesh.setMatrixAt(np, dummy.matrix); plotGlow.setMatrixAt(np, dummy.matrix); plotGlow.setColorAt(np, col.setScalar(0.35 + 0.65*f)); np++;
    for (let i = 0; i < 9; i++){
      const order = (i*4 + seed*5) % 9, g = Math.max(0, Math.min(1, f*9 - order));       // ile ten kryształ już urósł
      if (g <= 0.02) continue;
      const jx = ((i*37 + seed*11) % 10)/10 - 0.5, jz = ((i*53 + seed*17) % 10)/10 - 0.5, sz = 1.25 + ((i*29 + seed*3) % 10)/14, hue = ((i*61 + seed*7) % 10)/10;
      dummy.position.set(x - 14 + (i % 3)*14 + jx*5, 1.8, z - 14 + ((i/3) | 0)*14 + jz*5);
      dummy.rotation.set(jz*0.5, i*1.7 + seed, jx*0.5); dummy.scale.set(sz*(0.6 + 0.4*g), sz*g*1.15, sz*(0.6 + 0.4*g)); dummy.updateMatrix();
      const v = (0.62 + 0.38*g)*(0.93 + 0.07*Math.sin(time*2.4 + i + seed));
      oreMesh.setMatrixAt(n, dummy.matrix); oreMesh.setColorAt(n, col.setRGB(v, v*(0.80 + 0.24*hue), v*(0.55 + 0.75*hue))); n++;
    }
    lamp(x, 8, z, 66, 0xffb030, (0.2 + 0.5*f)*(0.9 + 0.1*Math.sin(time*2 + c)), 0.5);
    if (f > 0.3 && Math.random() < dt*1.2*f) spark(x + R(-16, 16), R(8, 14), z + R(-16, 16), { vy: R(6, 14), life: R(0.8, 1.6), s: 1.8, c: 0xffd070, k: 2.4 });   // iskierki nad dojrzałą uprawą
  }
  oreMesh.count = n; oreMesh.instanceMatrix.needsUpdate = true; if (oreMesh.instanceColor) oreMesh.instanceColor.needsUpdate = true;
  plotMesh.count = plotGlow.count = np; plotMesh.instanceMatrix.needsUpdate = plotGlow.instanceMatrix.needsUpdate = true; if (plotGlow.instanceColor) plotGlow.instanceColor.needsUpdate = true;
  // cele na drogach: budowla danego rodzaju obok traktu + flaga w barwie właściciela
  const key = (S.mission ? S.mission.id : '-') + SECT.map(q => q.kind + Math.round(q.x) + ',' + Math.round(objZ(q))).join('|');
  if (key !== objKey){
    objKey = key; objs.length = 0;
    for (const c of [...objGroup.children]) objGroup.remove(c);
    for (const q of SECT){
      const md = objectiveModel(q.kind || 'sztab'), g = new THREE.Group(), lit = new THREE.Mesh(md.lit, matLit);
      lit.castShadow = lit.receiveShadow = true; g.add(lit, new THREE.Mesh(md.glow, matGlow)); g.position.set(q.x, 0, objZ(q)); objGroup.add(g); objs.push(md);
    }
  }
  n = 0;
  for (const q of SECT){
    if (n >= 16) break;
    const z = objZ(q), c = q.own === 1 ? 0xf2c040 : q.own === -1 ? 0xe04434 : 0x9aa6b4;
    if (objs[n]) for (const [lx, lh, lz, lr, lc, lk] of objs[n].lights) lamp(q.x + lx, lh, z + lz, lr, lc, lk*(q.own === -1 ? 0.5 : 1), 0.7);
    dummy.position.set(q.x, 0, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    flags.setMatrixAt(n, dummy.matrix); flags.setColorAt(n, col.set(c)); n++;
    if (q.own) lamp(q.x, 14, z, 110, q.own === 1 ? 0xffc050 : 0xff4030, 0.9, 0.8);
  }
  flags.count = n; flags.instanceMatrix.needsUpdate = true; if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
  /* ZRZUT: skrzynia spada na spadochronie (kwadratowo — najpierw szybko, potem
     miękko), czasza po lądowaniu opada, a zielona latarnia i słup iskier mówią
     z daleka, na której drodze leży.                                            */
  let nc = 0;
  for (const c of (S.crates || [])){
    if (nc >= 6) break;
    const fall = Math.max(0, 1 - c.t/CRATE_FALL), land = c.t - CRATE_FALL, sway = Math.sin(time*2.3 + c.x)*0.14*fall;
    dummy.position.set(c.x + sway*60, fall*fall*300, c.y); dummy.rotation.set(0, 0.5, sway); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    crateLit.setMatrixAt(nc, dummy.matrix); crateGlow.setMatrixAt(nc, dummy.matrix);
    const cs = land < 0 ? 1 : Math.max(0.001, 1 - land/1.3);
    dummy.scale.set(land < 0 ? 1 : 1 + (1 - cs)*0.5, cs, land < 0 ? 1 : 1 + (1 - cs)*0.5); dummy.updateMatrix(); crateChute.setMatrixAt(nc, dummy.matrix);
    const pulse = 0.6 + 0.4*Math.sin(time*5.5);
    if (land >= 0){
      lamp(c.x, 22, c.y, 120, 0x50ff90, 0.5*pulse, 1.0); ring(c.x, c.y, 24 + 10*pulse, 0.2*pulse, 1.2*pulse, 0.5*pulse);
      if (Math.random() < dt*12) spark(c.x + R(-3, 3), R(12, 30), c.y + R(-3, 3), { vy: R(40, 90), life: R(0.5, 1.1), s: 2.6, c: 0x70ffb0, k: 2.8 });
    } else glow(c.x, c.y, 40, 0x50ff90, 0.3);
    nc++;
  }
  crateLit.count = crateGlow.count = crateChute.count = nc;
  crateLit.instanceMatrix.needsUpdate = crateGlow.instanceMatrix.needsUpdate = crateChute.instanceMatrix.needsUpdate = true;
  // ZAWAŁ na cichej drodze: stoi, póki wróg go nie przebije (twists.js)
  const quiet = S.quiet && S.quiet.length ? S.quiet[0] : -1;
  if (quiet >= 0 && S.state !== 'menu'){
    if (!barrG){ const BM = barricadeModel(); barrG = new THREE.Group(); const l = new THREE.Mesh(BM.lit, matLit); l.castShadow = l.receiveShadow = true; barrG.add(l, new THREE.Mesh(BM.glow, matGlow)); scene.add(barrG); }
    const b = barrPos(quiet), k = Math.max(0.8, roadHalf(b.x)/44);
    barrG.visible = true; barrG.position.set(b.x, 0, b.y); barrG.scale.set(1.25, 1.25, k);
    const bl = time % 1.2 < 0.6 ? 1 : 0.25;
    for (const s of [-1, 1]) lamp(b.x, 20, b.y + s*38*k, 80, 0xff4030, 0.8*bl, 0.7);
  } else if (barrG) barrG.visible = false;
  // FLARA nad frontem: jasne, ciepłe światło, które wolno opada i gaśnie
  if (S.flare){ const f = S.flare, a = Math.min(1, f.t/0.5)*Math.max(0, 1 - Math.max(0, f.t - (f.life - 1.5))/1.5), h = 170 - f.t*16;
    lreq.push({ x: f.x, h, z: f.y, range: 560, color: 0xfff0cc, k: 1.7*a, prio: 6 });
    glow(f.x, f.y, 520, 0xffe9c0, 0.42*a); glow(f.x, f.y, 180, 0xfff4dc, 0.5*a);
    spark(f.x + Math.sin(time*3)*4, h, f.y, { life: 0.07, s: 16, c: 0xfff6e0, k: 5*a });
    if (Math.random() < dt*14) puff(f.x, h + 4, f.y, { s0: 4, s1: 16, life: 1.6, a: 0.25, tone: 0.6, vy: R(4, 10) });
    if (Math.random() < dt*20) spark(f.x + R(-3, 3), h - 2, f.y + R(-3, 3), { vy: R(-30, -8), vx: R(-10, 10), life: R(0.4, 0.9), s: 2.2, c: 0xffd890, k: 2.6 }); }
  // harvestery
  const hn = [0, 0]; let hg = 0;
  for (const h of S.harv){
    const k = (h.state === 'toBase' || h.state === 'dumping') ? 1 : 0; if (hn[k] >= 24) continue;
    dummy.position.set(h.x, 0, h.y); dummy.rotation.set(0, -(h.ang || 0), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    harvMesh[k].setMatrixAt(hn[k]++, dummy.matrix);
    harvG.setMatrixAt(hg, dummy.matrix); harvG.setColorAt(hg, col.setScalar(0.55 + 0.45*Math.sin(time*7 + hg*2.1))); hg++;
    if (h.state === 'mining' && Math.random() < dt*12) spark(h.x + R(-4, 4), 3, h.y + R(-4, 4), { vy: R(10, 30), vx: R(-12, 12), life: 0.3, s: 3, c: 0xffd060, g: 80 });
  }
  for (const k of [0, 1]){ harvMesh[k].count = hn[k]; harvMesh[k].instanceMatrix.needsUpdate = true; }
  harvG.count = hg; harvG.instanceMatrix.needsUpdate = true; if (harvG.instanceColor) harvG.instanceColor.needsUpdate = true;
  // linia frontu
  frontWall.visible = !S.bastion.dead && S.state !== 'menu';
  if (frontWall.visible){
    const ch = corridorHalf(S.frontX);
    frontWall.position.set(S.frontX, 0, LANE_Y); frontWall.scale.set(1, 13 + 2*Math.sin(time*5), ch*2);
    for (let i = -2; i <= 2; i++) glow(S.frontX, LANE_Y + i*ch*0.4, 34, 0xff3a26, 0.42);
  }
}
function syncShots(dt){
  /* SMUGI. Symulacja zgłasza strzał jako odcinek lufa→cel, który żyje ułamek sekundy.
     Scena robi z niego pocisk: krótka, jasna belka LECI po tym odcinku ze stałą
     prędkością, a w celu zostawia iskry. Pod spodem zostaje blady ślad całej linii,
     żeby dało się przeczytać, kto do kogo strzela.                              */
  for (const t of S.tracers){
    if (t._s) continue; t._s = 1;
    const d = Math.hypot(t.x2 - t.x1, t.y2 - t.y1), w = t.w || 1;
    if (streaks.length >= MAXT/2) streaks.shift();
    streaks.push({ x1: t.x1, z1: t.y1, x2: t.x2, z2: t.y2, d, L: Math.min(d, 46 + w*16), w: 1.0 + w*0.55, t: 0, dur: Math.max(0.07, Math.min(0.24, d/1250)), c: t.c, hit: false });
  }
  let n = 0;
  const seg = (q, a, b, wid, gain) => {
    if (n >= MAXT || b - a < 0.5) return;
    const ux = (q.x2 - q.x1)/q.d, uz = (q.z2 - q.z1)/q.d;
    dummy.position.set(q.x1 + ux*a, 8.5 - 2.5*a/q.d, q.z1 + uz*a); dummy.lookAt(q.x1 + ux*b, 8.5 - 2.5*b/q.d, q.z1 + uz*b);
    dummy.scale.set(wid, wid, b - a); dummy.updateMatrix(); tracers.setMatrixAt(n, dummy.matrix);
    col.set(q.c).lerp(_warm, 0.5).multiplyScalar(gain); tracers.setColorAt(n, col); n++;
  };
  for (let i = streaks.length - 1; i >= 0; i--){
    const q = streaks[i]; q.t += dt;
    if (q.t >= q.dur || q.d < 1){ streaks.splice(i, 1); continue; }
    const f = q.t/q.dur, raw = f*(q.d + q.L), head = Math.min(q.d, raw), tail = Math.max(0, raw - q.L);
    seg(q, 0, q.d, q.w*0.45, 0.42*(1 - f));                                   // blady ślad całej linii
    seg(q, tail, head, q.w, 3.4);                                             // sam pocisk
    if (!q.hit && raw >= q.d){ q.hit = true;
      for (let k = 0; k < 3; k++) spark(q.x2 + R(-2, 2), R(3, 8), q.z2 + R(-2, 2), { vx: R(-34, 34), vz: R(-22, 22), vy: R(12, 44), life: R(0.16, 0.3), s: 2.6 + q.w, c: 0xffe090, g: 130 });
      if (npool < MAXPOOL - 60) glow(q.x2, q.z2, 14 + q.w*5, 0xffc880, 0.5);
    }
  }
  tracers.count = n; tracers.instanceMatrix.needsUpdate = true; if (tracers.instanceColor) tracers.instanceColor.needsUpdate = true;
  for (const p of S.projs){
    const shell = !!(p.spl || U[p.src].spl);
    let h = shell ? 26 : 10;
    if (p.arc && p.x0 != null){ const all = Math.hypot(p.tx - p.x0, p.ty - p.y0) || 1, f = Math.min(1, Math.hypot(p.x - p.x0, p.y - p.y0)/all); h = 9 + Math.sin(f*Math.PI)*20; }   // granat leci lobem
    if (p.mark){ const pulse = 0.7 + 0.3*Math.sin(time*18); ring(p.tx, p.ty, 26, 2.0*pulse, 0.5*pulse, 0.25*pulse); glow(p.tx, p.ty, 30, 0xff5030, 0.35*pulse); }   // tu spadnie
    spark(p.x, h, p.y, { life: 0.09, s: p.arc ? 5 : shell ? 9 : 6, c: shell && !p.arc ? 0xfff0b0 : 0xffb060, k: 3.2 });
    if (Math.random() < dt*40) puff(p.x, h, p.y, { s0: 3, s1: 9, life: 0.6, a: 0.3, tone: 0.5, vy: 4, vx: 0 });
    lreq.push({ x: p.x, h, z: p.y, range: shell ? 110 : 70, color: 0xffa050, k: 0.9, prio: 1.2 });
  }
  if (S.booms && S.booms.length){ for (const b of S.booms) burst(b.x, b.y, b.n, b.c, b.k); S.booms.length = 0; }
  for (let i = burns.length - 1; i >= 0; i--){ const b = burns[i]; b.t -= dt; if (b.t <= 0){ burns.splice(i, 1); continue; } fireAt(b.x, 5, b.z, b.size*Math.min(1, b.t/2), dt); }
  for (let i = flashes.length - 1; i >= 0; i--){ const f = flashes[i]; f.t += dt; if (f.t >= f.dur){ flashes.splice(i, 1); continue; } lamp(f.x, f.h, f.z, f.range, f.color, f.k*(1 - f.t/f.dur), 3); }
}

/* -------------------------------- KLATKA --------------------------------
   v: { sw, sh, zoom, yaw, pitch, gx, gy (punkt świata na środku ekranu),
        focusY, focusH (pas gry w ułamku ekranu), menu }                     */
export function frame3d(v, dt){
  view = v; time += dt; npool = 0; nring = 0; lreq.length = 0; nbeam = 0;
  for (const b of beams) b.visible = false;
  /* JAKOŚĆ SAMA SCHODZI, gdy sprzęt nie wyrabia: cztery sekundy poniżej 25 klatek
     zdejmują najpierw cienie, potem postprocess i połowę rozdzielczości.      */
  slow = dt > 0.04 ? slow + dt : Math.max(0, slow - dt);
  if (slow > 4 && quality > 0 && !NOAUTO){ quality--; slow = 0; renderer.shadowMap.enabled = moon.castShadow = quality >= 2; matFinal.uniforms.uPost.value = quality >= 1 ? 1 : 0; }
  // Scena liczy się w pikselach CSS: na ekranie o podwójnej gęstości to połowa rozdzielczości
  // urządzenia (gruby piksel makiety), na zwykłym — pełna. ?fx=0 schodzi do połowy.
  const k = quality >= 1 ? 1 : 0.5;
  const w = Math.max(16, Math.round(v.sw*k)), h = Math.max(16, Math.round(v.sh*k));
  if (w !== iw || h !== ih){
    iw = w; ih = h; renderer.setSize(w, h, false);
    rtScene.setSize(w, h); rtA.setSize(Math.ceil(w/2), Math.ceil(h/2)); rtB.setSize(Math.ceil(w/2), Math.ceil(h/2));
    rtC.setSize(Math.ceil(w/4), Math.ceil(h/4)); rtD.setSize(Math.ceil(w/4), Math.ceil(h/4));
  }
  // kamera: rzut równoległy pod kątem; środek ekranu patrzy na (gx, gy)
  const cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw);
  const dx = sy*cp, dyv = -sp, dz = -cy*cp, D = 4000;
  camera.left = -v.sw/(2*v.zoom); camera.right = -camera.left; camera.top = v.sh/(2*v.zoom); camera.bottom = -camera.top;
  camera.position.set(v.gx - dx*D, -dyv*D, v.gy - dz*D); camera.up.set(0, 1, 0); camera.lookAt(v.gx, 0, v.gy); camera.updateProjectionMatrix();
  // księżyc świeci z południowego zachodu: fronty jasne, cienie na wschód
  const rv = Math.max(v.sw, v.sh)/v.zoom*0.75;
  /* NIEBO. S.sky: −1 głęboka noc (haczyk finału), 0 zwykła noc, +1 świt. Scena
     przechodzi między nimi w kilka sekund: nocą księżyc przygasa i chłodnieje,
     o świcie zamienia się w niskie, bursztynowe słońce ze wschodu — cienie się
     wydłużają i odwracają, a barwienie obrazu z chłodnego robi się ciepłe.     */
  sky += ((v.menu ? 0 : (S.sky || 0)) - sky)*Math.min(1, dt*0.3);
  const nk = Math.max(0, -sky), dk = Math.max(0, sky);
  hemi.intensity = 0.95*(1 - 0.5*nk) + 0.5*dk; hemi.color.setRGB(0.557 + 0.39*dk, 0.659 + 0.12*dk, 0.918 - 0.27*dk); hemi.groundColor.setRGB(0.173 + 0.12*dk, 0.145 + 0.09*dk, 0.22);
  moon.intensity = 2.9*(1 - 0.62*nk) + 1.0*dk; moon.color.setRGB(0.81 + 0.19*dk, 0.863 - 0.10*dk, 1.0 - 0.46*dk);
  matFinal.uniforms.uTint.value.set(0.94 - 0.10*nk + 0.16*dk, 0.98 - 0.05*nk + 0.01*dk, 1.08 + 0.06*nk - 0.22*dk);
  moon.target.position.set(v.gx, 0, v.gy); moon.position.set(v.gx - 1300 + 2700*dk, 1050 - 500*dk, v.gy + 900 - 300*dk);
  const sc = moon.shadow.camera; sc.left = -rv; sc.right = rv; sc.top = rv; sc.bottom = -rv; sc.near = 100; sc.far = 4500; sc.updateProjectionMatrix();

  syncBuildings(dt); syncUnits(dt); syncBastion(dt); syncField(dt); syncAir(dt); syncShots(dt);
  // poświata nad bazą i flary nad frontem — żeby dało się budować i patrzeć na walkę
  glow(BASE_X + COLS*CELL/2, BASE_Y + ROWS*CELL/2, 420, 0x5a74b0, 0.34);
  if (S.wave > 0 && !S.bastion.dead) glow(S.frontX, LANE_Y, 380, 0x8c7c68, 0.28);

  // żar unoszący się nad linią styku
  if (S.wave > 0 && !S.bastion.dead && Math.random() < dt*9){ const ch = corridorHalf(S.frontX);
    spark(S.frontX + R(-260, 260), R(4, 30), LANE_Y + R(-ch, ch), { vy: R(5, 14), vx: R(-10, -3), life: R(2, 4.5), s: 1.7, c: 0xffa050, k: 1.8 }); }
  // mgła i cienie chmur: suną z wiatrem, a po zejściu z pola wracają z drugiej strony
  if (genv){ let nm = 0, nc = 0;
    for (const q of drift){
      q.x += q.v*dt; if (q.x > genv.x + genv.w + 500) q.x = q.k === 0 && q.a < 1 ? genv.x + genv.w*0.28 : genv.x - 500;
      const br = 1 + 0.12*Math.sin(time*0.11 + q.ph);
      dummy.rotation.set(0, q.ph, 0); dummy.scale.set(q.r*2.4*br, 1, q.r*1.5*br);
      if (q.k === 0){ dummy.position.set(q.x, 7 + (nm % 5)*1.3, q.z + Math.sin(time*0.05 + q.ph)*30); dummy.updateMatrix(); mist.setMatrixAt(nm, dummy.matrix); mist.setColorAt(nm, col.setScalar(q.a)); nm++; }
      else { dummy.position.set(q.x, 1, q.z); dummy.updateMatrix(); clouds.setMatrixAt(nc++, dummy.matrix); }
    }
    mist.count = quality >= 1 ? nm : 0; clouds.count = quality >= 1 ? nc : 0; mist.instanceMatrix.needsUpdate = clouds.instanceMatrix.needsUpdate = true; if (mist.instanceColor) mist.instanceColor.needsUpdate = true; }
  // osmalenia i fale uderzeniowe
  let nd = 0;
  for (let i = decals.length - 1; i >= 0; i--){ const d = decals[i]; d.t += dt; if (d.t > 80) decals.splice(i, 1); }
  for (const d of decals){ const f = d.t > 68 ? 1 - (d.t - 68)/12 : 1;
    dummy.position.set(d.x, 0.45 + nd*0.001, d.z); dummy.rotation.set(0, d.x, 0); dummy.scale.set(d.r*2*f, 1, d.r*1.6*f); dummy.updateMatrix(); scorch.setMatrixAt(nd++, dummy.matrix); }
  scorch.count = nd; scorch.instanceMatrix.needsUpdate = true;
  for (let i = shocks.length - 1; i >= 0; i--){ const q = shocks[i]; q.t += dt; if (q.t >= q.dur){ shocks.splice(i, 1); continue; }
    const f = q.t/q.dur, g = (1 - f)*(1 - f), c = q.c || [1.6, 1.2, 0.8];
    ring(q.x, q.z, q.r*(0.25 + 0.75*Math.sqrt(f)), c[0]*g, c[1]*g, c[2]*g); }
  rings.count = nring; rings.instanceMatrix.needsUpdate = true; if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  writePoints(addPts, P.d, dt, false); writePoints(smokePts, SM.d, dt, true);
  addPts.material.uniforms.uScale.value = smokePts.material.uniforms.uScale.value = v.zoom*k;
  pools.count = npool; pools.instanceMatrix.needsUpdate = true; if (pools.instanceColor) pools.instanceColor.needsUpdate = true;
  // dziesięć najważniejszych lamp dostaje prawdziwe światło
  for (const l of lreq){ const ddx = l.x - v.gx, ddz = l.z - v.gy; l.score = l.k*l.range*l.prio/(1 + (ddx*ddx + ddz*ddz)/(900*900)); }
  lreq.sort((a, b) => b.score - a.score);
  for (let i = 0; i < NL; i++){
    const L = plights[i], q = lreq[i];
    if (!q){ L.intensity = 0; continue; }
    L.position.set(q.x, q.h + 6, q.z); L.color.set(q.color); L.distance = q.range*1.7; L.intensity = 520*q.k;
  }

  if (quality < 1){
    renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
    quad.material = matFinal; matFinal.uniforms.tScene.value = rtScene.texture; renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    return;
  }
  renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
  quad.material = matBlur;
  matBlur.uniforms.tSrc.value = rtScene.texture; matBlur.uniforms.uThresh.value = 0.78; matBlur.uniforms.uDir.value.set(1/rtA.width, 0);
  renderer.setRenderTarget(rtA); renderer.render(postScene, postCam);
  matBlur.uniforms.tSrc.value = rtA.texture; matBlur.uniforms.uThresh.value = 0; matBlur.uniforms.uDir.value.set(0, 1/rtA.height);
  renderer.setRenderTarget(rtB); renderer.render(postScene, postCam);
  // szeroka łuna: ta sama poświata rozmyta jeszcze raz w ćwiartce rozdzielczości
  matBlur.uniforms.tSrc.value = rtB.texture; matBlur.uniforms.uDir.value.set(1/rtC.width, 0);
  renderer.setRenderTarget(rtC); renderer.render(postScene, postCam);
  matBlur.uniforms.tSrc.value = rtC.texture; matBlur.uniforms.uDir.value.set(0, 1/rtC.height);
  renderer.setRenderTarget(rtD); renderer.render(postScene, postCam);
  quad.material = matFinal;
  matFinal.uniforms.tScene.value = rtScene.texture; matFinal.uniforms.tBloom.value = rtB.texture; matFinal.uniforms.tWide.value = rtD.texture;
  matFinal.uniforms.uPx.value.set(1/w, 1/h); matFinal.uniforms.uFocus.value.set(1 - v.focusY, v.focusH); matFinal.uniforms.uTime.value = time;
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}
/* Miniatura budynku na pasek budowy: ten sam model, ta sama kamera, małe płótno
   z przezroczystym tłem. Renderowana raz na typ (hud.js trzyma wynik).        */
function shot(obj, cx, cyv, cz, half, size){
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xb8c8f0, 0x3a3344, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4e0, 3.4); sun.position.set(-1.3, 1.5, 1.0); sc.add(sun);
  sc.add(obj);
  const yaw = 15*Math.PI/180, pitch = 46*Math.PI/180, cp = Math.cos(pitch);
  const c2 = new THREE.OrthographicCamera(-half, half, half, -half, 1, 4000);
  c2.position.set(cx - Math.sin(yaw)*cp*1500, cyv + Math.sin(pitch)*1500, cz + Math.cos(yaw)*cp*1500); c2.lookAt(cx, cyv, cz);
  const rt = new THREE.WebGLRenderTarget(size, size), buf = new Uint8Array(size*size*4);
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, c2);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(null); renderer.setClearColor(0x05070a, 1); rt.dispose();
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'), id = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++){
    const i = (y*size + x)*4, j = ((size - 1 - y)*size + x)*4;                 // tekstura ma początek u dołu
    for (let k = 0; k < 3; k++) id.data[i+k] = Math.pow(Math.min(1, buf[j+k]/255*1.15), 1/2.2)*255;
    id.data[i+3] = buf[j+3];
  }
  ctx.putImageData(id, 0, 0);
  return cv;
}
export function thumb3d(type, size = 144){
  const md = buildingModel(type); if (!md || !renderer) return null;
  const W = B[type].fp[0]*CELL, D = B[type].fp[1]*CELL, g = new THREE.Group();
  g.add(new THREE.Mesh(md.lit, matLit)); if (md.glow) g.add(new THREE.Mesh(md.glow, matGlow));
  return shot(g, W/2, md.h*0.42, D/2, Math.max(W, D)*0.66 + md.h*0.36, size);
}
/* Miniatura JEDNOSTKI — ikona do planu szturmu i do kontr na kaflach. Ta sama
   bryła co na polu, w barwie strony; wróg patrzy w lewo, nasi w prawo.        */
export function unitThumb3d(type, side, size = 72){
  if (!renderer || !U[type]) return null;
  const md = unitModel(type, side), g = new THREE.Group();
  g.add(new THREE.Mesh(md.lit, matLit), new THREE.Mesh(md.glow, matGlow));
  if (side === 'e') g.rotation.y = Math.PI;
  md.lit.computeBoundingBox(); const bb = md.lit.boundingBox;
  const half = Math.max(bb.max.x - bb.min.x, (bb.max.y - bb.min.y)*1.2, bb.max.z - bb.min.z)*0.62;
  return shot(g, 0, (bb.max.y + bb.min.y)/2, 0, half, size);
}
export function clear3d(){ streaks.length = 0; wrecks.length = 0; flashes.length = 0; burns.length = 0; decals.length = 0; shocks.length = 0; P.d.length = 0; SM.d.length = 0; }
