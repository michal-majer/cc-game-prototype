/* =========================================================================
   FRONT — SCENA 3D (three.js)

   Pole walki w pełnym świetle dnia: materiały fizyczne (szorstkość, metal,
   odbicia nieba), słońce z ostrym cieniem, bryły z mesh3d.js, jednostki
   z units3d.js, grunt i pancerz z surface3d.js. Symulacja o niczym tu nie wie: scena co klatkę CZYTA stan gry
   (S) i ustawia pod niego bryły. HUD i cała informacja (paski, etykiety,
   siatka) zostają w nakładce 2D nad tym płótnem.

   Kolejność obrazu:
     1. scena → tekstura z wygładzaniem krawędzi (kolor zmiennoprzecinkowy, więc
        ogień i lampy mogą być jaśniejsze niż biel) i osobno jej głębia,
     2. cienie zakamarków (AO) policzone z głębi — to one sadzają bryły na ziemi,
     3. poświata: tylko to, co ponad progiem, w dwóch promieniach,
     4. złożenie: filmowa krzywa tonalna, barwienie, wyostrzenie, winieta.

   JAKOŚĆ ma pięć stopni (LV), a reguluj() sama schodzi i wraca. Uwaga gracza
   z 23.12.2026: „na mobilce brzydka grafika”. Telefon rysował scenę w 1,25
   piksela na punkt ekranu (ekran ma 3), a po pierwszym zadyszeniu w 1,0 i bez
   wygładzania krawędzi, i tak zostawało na trzy dni. Teraz najpierw znikają
   rzeczy, których na małym ekranie nie widać (cienie w zakamarkach, dokładność
   cienia), a ostrość i gładkie krawędzie na końcu.
   ?fx=0 wymusza najniższy (bot testowy), ?fx=2 — najwyższy bez regulacji.
   ========================================================================= */

import * as THREE from '../vendor/three.module.min.js';
import { S, SECT } from './state.js';
import { dzialoXY, RB } from './battle.js';
import { B, U, CELL, BASE_X, BASE_Y, COLS, ROWS, LANE_Y, BAL, WAR, corridorHalf, roadHalf, roadY, roadCount, cellAt } from './config.js';
import { fieldPos } from './harvesters.js';
import { MB, setDetail, buildingModel, propModels, fortressModel, fortGun, outpostModel, objectiveModel, dishModel, beamModel, crateModel, chuteModel, missileModel, barricadeModel } from './mesh3d.js';
import { UNIT_DIM, isFoot, askModel, readyModel } from './units3d.js';
import { TEX, U3, GUARD, initSurfaces, surfMat, glowMat, unitMat, unitDepth, leafMat, groundMat } from './surface3d.js';
import { HSTEP } from './ground.js';
import { radarLvl, fits, fitsMoved } from './buildings.js';
import { wavePlan } from './enemy.js';
import { CRATE_FALL, barrPos } from './twists.js';
import { DROP_FALL } from './orders.js';
import { initAtaki, smugaBroni, atak, cofniecie, wyroznij, skosil, wzrost, ranga, stopien, rytm, RYTM } from './ataki3d.js';

const Q = new URLSearchParams(location.search);
const FX = Q.get('fx') !== '0', NOAUTO = Q.get('fx') === '2', SKYDEV = Q.get('sky');      // ?sky=-1..1 trzyma porę dnia (zrzuty)
/* px — gęstość pikseli SCENY, max — najwięcej pikseli sceny, ms — próbki wygładzania, sh — mapa
   cienia, post: 0 sama krzywa tonalna, 1 poświata, 2 poświata i AO. Obraz składa się zawsze
   w gęstości ekranu (OUT), więc mniejsza scena jest powiększana z wyostrzeniem, a nie rozciągana. */
const MOB = matchMedia('(pointer: coarse)').matches, OUT = 2;
const LV = [ { px: FX ? 0.8 : 0.5, max: 1.0e6, ms: 0, sh: 0, post: 0 }, { px: 1.25, max: 1.4e6, ms: 4, sh: 1024, post: 1 }, { px: 1.5, max: 2.0e6, ms: 4, sh: 1024, post: 1 }, { px: 1.75, max: 3.0e6, ms: 4, sh: 2048, post: 1 }, { px: 2, max: 4.6e6, ms: 4, sh: MOB ? 2048 : 4096, post: 2 } ];
const USC = 1.3;        // jednostki rysowane o 30% większe niż ich ślad w symulacji — inaczej giną w terenie
export const HELI_H = 46;                                    // wysokość lotu śmigłowca (render.js wiesza na niej pasek)
export const VS = t => (isFoot(t) ? 1.62 : t === 'heli' ? 1.5 : USC)*(S.kr ? 1.16 : 1);   // piechur jeszcze większy: ma być widać postać, nie kropkę
const RICH = 34;        // kryształów w jednym złożu na froncie
const NL = 6, MAXU = 320, MAXPOOL = 420, MAXP = 900, MAXS = 700, MAXT = 400, MAXD = 900, MAXR = 48, MAXC = 160;
const R = (a, b) => a + Math.random()*(b - a);

let renderer, scene, camera, hemi, sun, rtScene, rtA, rtB, rtC, rtD, rtAO, rtAO2, postScene, postCam, quad, matBright, matBlur, matFinal, matAO, matAOb;
let matLit, matFort, matOff, matHurt, matBuild, matFoot, matVeh, depFoot, depVeh, matLeaf, matProp, matGlow, matGlowRed, matOre, matRich;
let groundGroup, propGroup, plazaMesh, pools, addPts, smokePts, tracers, frontWall, flags, oreMesh, richMesh, bastion = null;
/* Na jakim stopniu zacząć: telefon o jeden niżej, a sprzęt, który był już zmierzony, tam, gdzie
   skończył (pamięć na trzy dni). Trzecie pole to numer drabiny: zapis sprzed zmiany stopni znaczył
   co innego, więc się nie liczy.                                                              */
const DRAB = 2;
function startQ(){
  if (!FX) return 0;
  let q = MOB ? 3 : 4;
  try { const [a, t, d] = (localStorage.getItem('front.q') || '').split('|').map(Number); if (!NOAUTO && d === DRAB && Date.now() - t < 2592e5) q = Math.max(1, Math.min(4, a)); } catch (e){}
  return q;
}
let plotMesh, plotGlow, marks, rings, chunks, objGroup, objKey = '', quality = startQ();
let clouds, genv = null, crateLit, crateGlow, crateChute, air = {}, paras, barrG = null, sky = 0, night = 0.2;
const streaks = [], drift = [], belki = [];
const beams = [], decals = [], shocks = [], objs = [], debris = [];
const plights = [], lreq = [], units = {}, bviews = new Map(), wrecks = [], flashes = [], burns = [];
const dummy = new THREE.Object3D(), col = new THREE.Color(), _warm = new THREE.Color(1, 0.94, 0.78), v3 = new THREE.Vector3();
let iw = 0, ih = 0, npool = 0, nring = 0, time = 0, view = null, decT = 0;
const P = { d: [] }, SM = { d: [] };                        // cząsteczki: iskry i błyski (dodają światło) oraz dym i ogień

const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/* POŚWIATA. Najpierw zmniejszenie: cztery próbki pokrywają cały piksel celu, zostaje to,
   co jaśniejsze od progu, a wartości błędne wypadają. Potem rozmycie, w którym próbki
   stoją PARAMI co piksel (filtr liniowy czyta dwa naraz), więc nie ma między nimi dziur —
   przy kroku 1,6 pojedynczy jasny piksel zostawiał na ekranie białą kratkę.            */
const BRIGHT_FRAG = GUARD + `
uniform sampler2D tSrc; uniform vec2 uPx; uniform float uThresh; varying vec2 vUv;
vec3 t(vec2 o){ vec3 c = texture2D(tSrc, vUv + o*uPx).rgb; if (zly(c)) return vec3(0.); c = clamp(c, 0., 14.); return c*smoothstep(uThresh, uThresh*2.2, max(c.r, max(c.g, c.b))); }
void main(){ gl_FragColor = vec4((t(vec2(-.25, -.25)) + t(vec2(.25, -.25)) + t(vec2(-.25, .25)) + t(vec2(.25, .25)))*.25, 1.); }`;
const BLUR_FRAG = `
uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main(){
  float o[4] = float[4](1.452, 3.390, 5.331, 7.278), w[4] = float[4](.2447, .1318, .0434, .0087);
  vec3 acc = texture2D(tSrc, vUv).rgb*.1428;
  for (int i = 0; i < 4; i++) acc += (texture2D(tSrc, vUv + uDir*o[i]).rgb + texture2D(tSrc, vUv - uDir*o[i]).rgb)*w[i];
  gl_FragColor = vec4(acc, 1.);
}`;
/* AO z głębi w rzucie równoległym: pozycja piksela wychodzi wprost z uv, normalna
   z różnic sąsiadów, a dwanaście próbek na spirali mówi, ile nieba coś zasłania. */
const AO_FRAG = `
uniform sampler2D tDepth; uniform vec2 uView; uniform vec2 uPx; uniform float uRange; varying vec2 vUv;
vec3 pos(vec2 uv){ return vec3((uv - .5)*uView, -texture2D(tDepth, uv).r*uRange); }
void main(){
  vec3 p = pos(vUv), l = pos(vUv - vec2(uPx.x, 0.)), r = pos(vUv + vec2(uPx.x, 0.)), d = pos(vUv - vec2(0., uPx.y)), u = pos(vUv + vec2(0., uPx.y));
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p, n = normalize(cross(dx, dy));
  float a0 = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))*6.2832, occ = 0.;
  for (int i = 0; i < 12; i++){ float k = (float(i) + .5)/12., a = a0 + float(i)*2.4, rad = 20.*k + 1.; vec3 v = pos(vUv + vec2(cos(a), sin(a))*rad/uView) - p; float q = dot(v, v); occ += max(0., dot(v, n) - .5 - .012*rad)/(q + 14.)*(1. - smoothstep(300., 900., q)); }
  gl_FragColor = vec4(vec3(clamp(1. - occ*.62, 0., 1.)), 1.);
}`;
const AOB_FRAG = `
uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
void main(){ float s = 0.; for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) s += texture2D(tSrc, vUv + (vec2(float(x), float(y)) - .5)*uPx).r; gl_FragColor = vec4(vec3(s/16.), 1.); }`;
const FINAL_FRAG = GUARD + `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tWide; uniform sampler2D tAO; uniform vec2 uPx; uniform float uPost; uniform vec3 uTint; uniform float uExp; uniform float uSat; uniform float uSh;
varying vec2 vUv;
vec3 sc(vec2 uv){ vec3 c = texture2D(tScene, uv).rgb; return zly(c) ? vec3(0.) : c; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.); }
void main(){
  vec3 c = sc(vUv);
  if (uPost > .5){
    // wyostrzenie: różnica od sąsiadów, przycięta, żeby krawędzie ognia nie świeciły
    vec3 b = (sc(vUv + vec2(uPx.x, 0.)) + sc(vUv - vec2(uPx.x, 0.)) + sc(vUv + vec2(0., uPx.y)) + sc(vUv - vec2(0., uPx.y)))*.25;
    c = max(c + clamp(c - b, -.16, .16)*uSh, 0.);
    if (uPost > 1.5) c *= mix(1., texture2D(tAO, vUv).r, .85*(1. - smoothstep(1.2, 3., max(c.r, max(c.g, c.b)))));
    c += texture2D(tBloom, vUv).rgb*.34 + texture2D(tWide, vUv).rgb*.22;
  }
  c = aces(c*uTint*uExp);
  float l = dot(c, vec3(.3, .59, .11));
  c += vec3(-.010, .004, .018)*(1. - smoothstep(0., .4, l)) + vec3(.016, .006, -.014)*smoothstep(.45, .95, l);   // cienie chłodne, światła ciepłe
  c = clamp(mix(vec3(l), c, uSat), 0., 1.); c = mix(c, c*c*(3. - 2.*c), .22);
  c = mix(12.92*c, 1.055*pow(max(c, vec3(.0001)), vec3(1./2.4)) - .055, step(.0031308, c));
  vec2 q = vUv - .5; c *= 1. - dot(q, q)*.42*step(.5, uPost);
  c += (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5)/255.;                    // rozbija pasy na gładkich przejściach
  gl_FragColor = vec4(c, 1.);
}`;
/* CZĄSTECZKI. Iskra: jasna kropka (albo gwiazda błysku). Kłąb: wycinek atlasu
   TEX.puff z normalną, więc dym ma jasną stronę od słońca; `heat` rozżarza jego
   gęste miejsca — ta sama cząsteczka jest najpierw kulą ognia, a potem dymem. */
const PT_VERT = `attribute float size; attribute vec4 pcol; attribute vec3 aux; uniform float uScale; varying vec4 vC; varying vec3 vA;
void main(){ vC = pcol; vA = aux; gl_PointSize = max(1.5, size*uScale); vec4 mv = modelViewMatrix*vec4(position, 1.); mv.z += size*.55; gl_Position = projectionMatrix*mv; }`;      // ku kamerze o promień: inaczej dolną połowę błysku ucina grunt
/* Iskry i błyski. vA.x: 0 — żarzący punkt, 4 — krzyżyk, 1 — gwiazda wylotowa, 2 — wybuch (małe
   jądro, gorąca obwódka i poszarpane języki, które z czasem uciekają na zewnątrz),
   3 — smużka: rozgrzany odłamek rozciągnięty wzdłuż lotu, z ogonem za sobą.       */
const SPARK_FRAG = `varying vec4 vC; varying vec3 vA; void main(){ vec2 q = gl_PointCoord*2. - 1.; float d = dot(q, q); if (d > 1.) discard; float a = (1. - d)*(1. - d);
  if (vA.x > 3.5){ vec2 e = abs(q); float b = max(smoothstep(.34, .22, e.x)*smoothstep(.92, .78, e.y), smoothstep(.34, .22, e.y)*smoothstep(.92, .78, e.x)); gl_FragColor = vec4(vC.rgb*(b + a*.22), 1.); return; }
  if (vA.x > 2.5){ float cs = cos(vA.y), sn = sin(vA.y); vec2 r = vec2(q.x*cs - q.y*sn, q.x*sn + q.y*cs); float u = r.x*.5 + .5, w = abs(r.y)*vA.z/(.25 + u); a = max(0., 1. - w*w)*u*u*u*smoothstep(1., .9, u);
    gl_FragColor = vec4(mix(vC.rgb*vec3(1., .55, .30), vC.rgb*1.5, u*u)*a*1.5, 1.); return; }
  if (vA.x > 1.5){ float r = sqrt(d), t = atan(q.y, q.x) + vA.y, k = vA.z;
    float jz = .5 + .24*sin(t*3. + vA.y*7.) + .16*sin(t*7. - vA.y*3.) + .10*sin(t*13. + vA.y);                         // długość języka zależna od kąta
    float R = (.34 + .62*jz)*(.62 + .5*k), tong = smoothstep(R, R*.25, r), core = smoothstep(.34*(1. - k*.7), .0, r);
    float shell = tong*smoothstep(k*.55 - .12, k*.55 + .16, r + .06);
    gl_FragColor = vec4(vec3(1., .93, .78)*core*core*3.4*(1. - k*k) + vec3(1., .46, .10)*shell*shell*1.75*(1. - k) + vec3(1., .30, .05)*a*a*.34*(1. - k), 1.)*vC.a*vec4(vec3(vC.r), 1.); return; }
  if (vA.x > .5){ float t = atan(q.y, q.x) + vA.y; float s = pow(abs(cos(t*2.5)), 9.); a = a*a*.9 + pow(1. - sqrt(d), 2.)*s*1.3; }
  gl_FragColor = vec4(vC.rgb*a, 1.); }`;
const PUFF_FRAG = `uniform sampler2D tPuff; uniform vec3 uSun; uniform vec3 uAmb; varying vec4 vC; varying vec3 vA;
void main(){ vec2 q = gl_PointCoord - .5; q.y = -q.y; float cs = cos(vA.y), sn = sin(vA.y); vec2 r = vec2(q.x*cs - q.y*sn, q.x*sn + q.y*cs); 
  vec4 t = texture2D(tPuff, (vec2(mod(vA.x, 2.), floor(vA.x/2.)) + r + .5)*.5); if (max(abs(r.x), abs(r.y)) > .49) discard; float dens = t.r*mix(1., t.a, .45*(1. - vC.a)); float a = clamp(dens*1.7, 0., 1.)*vC.a; if (a < .01) discard;
  vec2 n2 = (t.gb*2. - 1.); vec2 n = vec2(n2.x*cs + n2.y*sn, -n2.x*sn + n2.y*cs); float lit = clamp(dot(vec3(n, sqrt(max(0., 1. - dot(n, n)))), vec3(-.70, .52, .49)), 0., 1.);
  vec3 c = vC.rgb*(uAmb + uSun*lit); float h = clamp(vA.z*1.30 - (1. - dens)*.60 - t.a*.62*vA.z, 0., 1.4);
  vec3 e = vec3(1., .25, .035)*h*h*4.2 + vec3(1., .62, .20)*max(h - .62, 0.)*7.;
  gl_FragColor = vec4(c*a + e*clamp(dens*1.8, 0., 1.)*min(1., vC.a*1.6), a); }`;

function radialTex(stops){
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, s] of stops) g.addColorStop(o, s);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function points(max, smoke){
  const g = new THREE.BufferGeometry();
  for (const [n, k] of [['position', 3], ['size', 1], ['pcol', 4], ['aux', 3]]){ const a = new THREE.BufferAttribute(new Float32Array(max*k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
  const m = new THREE.ShaderMaterial({ vertexShader: PT_VERT, fragmentShader: smoke ? PUFF_FRAG : SPARK_FRAG, uniforms: { uScale: { value: 1 }, tPuff: { value: TEX.puff }, uSun: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.4, 0.4, 0.4) } }, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: smoke ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
}
const inst = (geo, mat, max, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, max); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = shadow; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadow; return m; };

export function init3d(host){
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = LV[quality].sh > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x050704, 1);
  const cv = renderer.domElement;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  host.prepend(cv);
  initSurfaces(renderer);

  scene = new THREE.Scene(); scene.environment = TEX.env;
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1800, 6200);
  hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 1); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 4); scene.add(sun); scene.add(sun.target);
  sun.castShadow = LV[quality].sh > 0; sun.shadow.mapSize.setScalar(LV[quality].sh || 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 1.1; sun.shadow.radius = 1.6;
  for (let i = 0; i < NL; i++){ const l = new THREE.PointLight(0xffffff, 0, 200, 1.2); scene.add(l); plights.push(l); }

  U3.uDet.value = quality > 1 ? 1 : 0; setDetail(MOB || quality < 4); renderer.info.autoReset = false;
  matLit   = surfMat(); matFort = surfMat({}, { osl: true }); matFoot = unitMat(true); matVeh = unitMat(false); depFoot = unitDepth(true); depVeh = unitDepth(false);
  matOff   = surfMat({ color: 0x77706e }, { still: true }); matHurt = surfMat({ color: 0xa3978e });
  matBuild = surfMat({ side: THREE.DoubleSide }, { build: true });
  matGlow  = glowMat();
  matGlowRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.2) });
  matOre   = surfMat({ emissive: 0xff8a10, emissiveIntensity: 0.50 }, { ore: true });
  matRich  = surfMat({ emissive: 0x8a2cf0, emissiveIntensity: 0.66 }, { ore: true });         // bogata ruda na froncie: fiolet, żeby nie myliła się z bazą
  matLeaf  = leafMat(); matProp = surfMat({}, { snow: true });

  groundGroup = new THREE.Group(); scene.add(groundGroup);
  propGroup = new THREE.Group(); scene.add(propGroup);

  // plamy blasku na ziemi (tanie „światła") i pierścienie
  const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI/2);
  pools = inst(pg, new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,.55)'], [0.65, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXPOOL, false);
  pools.renderOrder = 2;
  rings = inst(pg, new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,255,255,0)'], [0.80, 'rgba(255,255,255,0)'], [0.90, 'rgba(255,255,255,.95)'], [0.94, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXR, false);
  rings.renderOrder = 2;
  marks = decalMesh(MAXD); scene.add(marks); marks.renderOrder = 1;
  objGroup = new THREE.Group(); scene.add(objGroup);
  // reflektory: stożki światła omiatające pole z baszt twierdzy i ze sztabu (tylko po zmroku)
  for (let i = 0; i < 4; i++){
    const b = new THREE.Mesh(beamModel(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    b.visible = false; b.frustumCulled = false; b.renderOrder = 3; scene.add(b); beams.push(b);
  }

  const PM = propModels();
  richMesh = inst(PM.gem, matRich, 4*RICH); oreMesh = inst(PM.shard, matOre, 64*9); plotMesh = inst(PM.plot.lit, matLit, 64); plotGlow = inst(PM.plotGlow, matGlow, 64, false);
  flags = inst(PM.flag, matLit, 16);
  // jednostki, harwestery i samoloty: lekkie modele zamawiamy od razu, powstają w tle
  for (const t of Object.keys(U)) for (const c of ['p', 'e']) units[t + c] = unitRec(t, c, MAXU);
  units.harv = unitRec('harv', '', 24); units.harvf = unitRec('harv', 'f', 24); for (const c of ['p', 'e']) units['plane' + c] = unitRec('plane', c, 4);
  for (const k in units) askModel(units[k].t, units[k].side, quality < 1 ? 0 : 1);
  { const CM = crateModel(); crateLit = inst(CM.lit, matLit, 6); crateGlow = inst(CM.glow, matGlow, 6, false); crateChute = inst(CM.chute, matLit, 6); }
  // lotnictwo, skoczkowie i głowice (rozkazy generała)
  { const md = missileModel(); air.m = [inst(md.lit, matLit, 3), inst(md.glow, matGlow, 3, false)]; paras = inst(chuteModel(), matLit, 40); }
  // odłamki: kawałki blachy lecące po wybuchu
  { const m = new MB(); m.mat('dark').rock(0, 0, 0, 1.6, 0x2b2724, 3, 0.5, 5, 4); m.box(-2, -0.2, -0.8, 3.4, 0.5, 1.8, 0x3a332c); chunks = inst(m.geometry(), matLit, MAXC); }
  // cienie chmur sunące nad polem
  clouds = inst(pg, new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(4,8,18,.36)'], [0.5, 'rgba(4,8,18,.24)'], [1, 'rgba(4,8,18,0)']]), transparent: true, depthWrite: false, depthTest: false }), 10, false);
  clouds.renderOrder = 1;
  wx = inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false }), NWX, false); wx.renderOrder = 6;

  smokePts = points(MAXS, true); addPts = points(MAXP, false); addPts.renderOrder = 5; smokePts.renderOrder = 4;
  // smugi pocisków: cienkie, jasne belki lecące od lufy do celu
  tracers = inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXT, false);
  tracers.renderOrder = 5;
  // pędzle dla obrazu ataków
  initAtaki({ spark, puff, glow, oval, ring, smuga, mark, light: q => lreq.push(q), belka: (...b) => belki.push(b), burn: b => { if (burns.length < 60) burns.push(b); }, shock: q => { if (shocks.length < 24) shocks.push(q); }, dens: () => dens, KURZ: DUST });
  // linia frontu: świecąca kurtyna w poprzek korytarza
  const fg = new THREE.PlaneGeometry(1, 1, 1, 6); fg.rotateY(Math.PI/2); fg.translate(0, 0.5, 0);
  { const p = fg.attributes.position, c = []; for (let i = 0; i < p.count; i++){ const v = Math.pow(1 - p.getY(i), 2); c.push(v, v, v); } fg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
  frontWall = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 0.42, 0.24), transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  frontWall.renderOrder = 3; scene.add(frontWall);

  // łańcuch obrazu
  const T = THREE.HalfFloatType, rt = o => new THREE.WebGLRenderTarget(4, 4, { type: T, depthBuffer: false, ...o });
  rtScene = rt({ depthBuffer: true, samples: LV[quality].ms }); rtScene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  rtA = rt(); rtB = rt(); rtC = rt(); rtD = rt(); rtAO = rt({ type: THREE.UnsignedByteType }); rtAO2 = rt({ type: THREE.UnsignedByteType });
  postScene = new THREE.Scene(); postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pm = (f, u) => new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
  matBright = pm(BRIGHT_FRAG, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uThresh: { value: 1.25 } });
  matBlur = pm(BLUR_FRAG, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
  matAO = pm(AO_FRAG, { tDepth: { value: rtScene.depthTexture }, uView: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, uRange: { value: camera.far - camera.near } });
  matAOb = pm(AOB_FRAG, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
  matFinal = pm(FINAL_FRAG, { tScene: { value: null }, tBloom: { value: null }, tWide: { value: null }, tAO: { value: null }, uPx: { value: new THREE.Vector2() }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uExp: { value: 1 }, uSat: { value: 1.03 }, uSh: { value: 0.38 }, uPost: { value: LV[quality].post } });
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matFinal); quad.frustumCulled = false; postScene.add(quad);
}
/* Odciski na ziemi: jedna siatka instancji na atlasie TEX.decal; `aDec` mówi,
   które pole atlasu i jak mocno kryje.                                       */
function decalMesh(max){
  const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI/2); const a = new THREE.InstancedBufferAttribute(new Float32Array(max*2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aDec', a);
  const m = new THREE.MeshLambertMaterial({ map: TEX.decal, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = s => { s.vertexShader = 'attribute vec2 aDec; varying float vDa;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (vec2(mod(aDec.x, 4.), floor(aDec.x/4.)) + uv*.97 + .015)/vec2(4., 2.); vDa = aDec.y;'); s.fragmentShader = 'varying float vDa;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.a *= vDa;'); };
  const k = new THREE.InstancedMesh(g, m, max); k.count = 0; k.frustumCulled = false; k.receiveShadow = true; k.dec = a; return k;
}
function putDecal(M, i, d, a){ dummy.position.set(d.x, 0.35 + (i % 40)*0.004, d.y); dummy.rotation.set(0, d.ang || 0, 0); dummy.scale.set(d.r*2, 1, d.r*2); dummy.updateMatrix(); M.setMatrixAt(i, dummy.matrix); M.dec.setXY(i, d.c, a); }
function mark(d){ if (decals.length >= MAXD) decals.shift(); d.t = 0; decals.push(d); decT = 0; }

/* ------------------------------- TEREN ---------------------------------- */
function clearGroup(g){ for (const c of [...g.children]){ g.remove(c); if (c.userData.own){ c.geometry.dispose(); if (c.userData.mat) c.userData.mat.dispose(); } if (c.isInstancedMesh) c.dispose(); } }
let gmat = null;
/* KRAINY WYPRAWY: barwa liści i kurzu, tonacja obrazu i to, co lata w powietrzu.
   Barwę gruntu miesza shader (surface3d.groundMat) po numerze `i`.               */
const BIOM = {
  dolina:   { i: 0, hull: 0x8a7256, dust: [0.40, 0.31, 0.215], leaf: [1, 1, 1],        tint: [1, 1, 1],          pog: '' },
  pustynia: { i: 1, hull: 0xb08a5a, dust: [0.60, 0.45, 0.29],  leaf: [1.5, 1.12, 0.7], tint: [1.045, 1, 0.93],   pog: 'pyl' },
  zima:     { i: 2, hull: 0xb9c2cc, dust: [0.72, 0.76, 0.82],  leaf: [0.9, 1.02, 1.1], tint: [0.965, 1, 1.05],   pog: 'snieg' },
};
let biom = BIOM.dolina, wx = null;
/* POGODA: garść płatków w pudle, które jedzie z kamerą; płatek, który wyleciał
   jedną ścianą, wraca drugą, więc nigdy nie trzeba ich dosypywać.                */
const NWX = 420;
function weather(v, dt){
  const kind = S.demo || !S.kr ? '' : biom.pog, n = kind && quality >= 1 ? (kind === 'snieg' ? NWX : 150) : 0; wx.count = n; if (!n) return;
  const W = v.sw/v.zoom*1.5 + 200, H = 260, D = v.sh/v.zoom*2 + 300, sn = kind === 'snieg', t = time;
  for (let i = 0; i < n; i++){ const a = (i*0.6180339) % 1, b = (i*0.7548776) % 1, c = (i*0.5698402) % 1, sp = 0.7 + a*0.7, m = (q, s) => ((q % s) + s) % s;
    const x = v.gx - W/2 + m(b*W + t*(sn ? 34 : 230)*sp - v.gx, W), z = v.gy - D/2 + m(c*D + t*(sn ? 12 : 16)*sp - v.gy, D), y = sn ? H - m(a*H + t*46*sp, H) : 6 + a*70 + Math.sin(t*2 + i)*6;
    dummy.position.set(x + (sn ? Math.sin(t*1.6 + i)*9 : 0), y, z); dummy.quaternion.copy(camera.quaternion); const s = sn ? 2.2 + a*2.6 : 2.4; dummy.scale.set(sn ? s : 34 + b*40, s, 1); dummy.updateMatrix(); wx.setMatrixAt(i, dummy.matrix); }
  wx.instanceMatrix.needsUpdate = true; wx.material.opacity = sn ? 0.85 : 0.16; wx.material.color.setRGB(...(sn ? [0.95, 0.97, 1] : [0.85, 0.66, 0.42]));
}
// env — miary i siatka wysokości z ground.js, ctrl — mapa sterująca, props — lista obiektów i odcisków
export function setGround(env, ctrl, props){
  clearGroup(groundGroup); clearGroup(propGroup); if (gmat){ gmat.userData.tex.dispose(); gmat.dispose(); }
  genv = env; drift.length = 0; const B = BIOM[env.biome] || BIOM.dolina; U3.uBio.value = B.i; U3.uDust.value.set(B.hull); for (let i = 0; i < 3; i++) DUST[i] = B.dust[i]; biom = B; sky = S.sky || 0;
  for (let i = 0; i < 9; i++) drift.push({ x: env.x - 300 + Math.random()*(env.w + 600), z: env.y + Math.random()*env.h, r: R(300, 620), v: R(9, 15), ph: R(0, 6.28) });
  ctrl.road = new THREE.Vector2(19, 0); gmat = groundMat(ctrl);
  // siatka terenu w płatach 48 × 48 oczek (płat poza kadrem nie kosztuje); normalne z różnic wysokości
  const { x, y, nx, ny, h } = env.hg, C = 48, H = (i, j) => h[Math.max(0, Math.min(ny-1, j))*nx + Math.max(0, Math.min(nx-1, i))];
  for (let cj = 0; cj < ny-1; cj += C) for (let ci = 0; ci < nx-1; ci += C){
    const w = Math.min(C, nx-1-ci), d = Math.min(C, ny-1-cj), p = new Float32Array((w+1)*(d+1)*3), n = new Float32Array((w+1)*(d+1)*3), ix = []; let k = 0, top = 0;
    for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++, k += 3){ const a = ci+i, b = cj+j, v = H(a, b); top = Math.max(top, v); p[k] = x + a*HSTEP; p[k+1] = v; p[k+2] = y + b*HSTEP; v3.set(H(a-1, b) - H(a+1, b), 2*HSTEP, H(a, b-1) - H(a, b+1)).normalize(); n[k] = v3.x; n[k+1] = v3.y; n[k+2] = v3.z;
      if (i < w && j < d){ const q = j*(w+1) + i; ix.push(q, q+w+1, q+1, q+1, q+w+1, q+w+2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(ix);
    const m = mesh(g, gmat); m.castShadow = top > 6; m.userData.own = true; groundGroup.add(m);
  }
  // obiekty: instancje w kubełkach co 700 jednostek, żeby poza kadrem odpadały całe zagajniki
  const PM = propModels(), by = {}, dec = props.filter(p => p.k === 'decal');
  relics = { list: props.filter(p => p.k === 'wreck'), up: false };
  for (const p of props) if (p.k !== 'decal' && PM[p.k]) (by[p.k + '|' + Math.floor(p.x/700)] ||= []).push(p);
  for (const [key, list] of Object.entries(by)){ const k = key.split('|')[0], tree = k === 'tree' || k === 'pine' || k === 'bush', low = k === 'tuft' || k === 'reed';
    for (const part of ['lit', 'leaf']){ if (!PM[k][part]) continue;
      const m = new THREE.InstancedMesh(PM[k][part], part === 'leaf' ? matLeaf : matProp, list.length); m.castShadow = !low; m.receiveShadow = true;
      list.forEach((p, i) => { const f = (p.r*7.3) % 1, g = (p.r*3.1) % 1; dummy.position.set(p.x, (p.h || 0) - (tree ? 0.4 : 1), p.y); dummy.rotation.set(0, p.r, 0); dummy.scale.set(p.s, p.s*(tree ? 0.9 + f*0.35 : 1), p.s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
        const v = (0.78 + f*0.40)*(p.dim == null ? 1 : p.dim); m.setColorAt(i, part === 'leaf' ? col.setRGB(v*(0.92 + g*0.42)*biom.leaf[0], v*(0.98 + g*0.06)*biom.leaf[1], v*0.9*biom.leaf[2]) : col.setRGB(v, v, v*0.97)); });
      m.computeBoundingSphere(); propGroup.add(m); } }
  if (dec.length){ const m = decalMesh(dec.length); dec.forEach((d, i) => putDecal(m, i, d, d.a)); m.count = dec.length; m.renderOrder = 0; m.userData.own = true; m.userData.mat = m.material; propGroup.add(m); }
}
/* WRAKI NA MAPIE to te same modele, co na polu, tylko dawno wypalone: część bez
   wieży, część z wieżą przekrzywioną. Stają, gdy wątek w tle skończy modele.   */
let relics = null;
function syncRelics(){
  const T = [['tank', 'e'], ['tank', 'p'], ['arty', 'e'], ['lazik', 'p']], lv = quality < 1 ? 0 : 1, md = T.map(q => askModel(...q, lv)); if (md.some(m => !m)) return;
  relics.up = true; const by = {};
  relics.list.forEach((p, i) => (by[(Math.floor(p.r*37.7) % 7 < 4 ? i % 2 : 2 + i % 2) + '|' + Math.floor(p.x/700)] ||= []).push(p));
  for (const key in by){ const L = by[key], q = md[+key[0]], n = L.length, zero = v4(n), iA = v4(n), iB = v4(n), iC = v4(n);
    const make = (geo, a, b) => { const m = new THREE.InstancedMesh(dress(geo, a, b, iC), matVeh, n); m.customDepthMaterial = depVeh; m.castShadow = m.receiveShadow = true; propGroup.add(m); return m; }, hull = make(q.lit, iA, iB), tur = make(q.tur, iA, zero);
    L.forEach((p, i) => { const f = fr(p.r*7.3), g = fr(p.r*3.1), s = USC*(p.s || 1); put4(iB, i, (f - 0.5)*0.16, (g - 0.5)*0.2, -0.8, 0); put4(iC, i, f, 1, 1, 0.9995); put4(iA, i, 0, 0, 0, 0);
      dummy.position.set(p.x, p.h || 0, p.y); dummy.rotation.set(0, p.r, 0, 'XYZ'); dummy.scale.set(s, s, s); dummy.updateMatrix(); hull.setMatrixAt(i, dummy.matrix);
      const off = g > 0.62; M2.makeRotationFromEuler(_e.set(off ? 2.9 : (f - 0.5)*0.24, f*5, (g - 0.5)*0.2, 'YXZ')); if (off) M2.setPosition(-4 + f*6, 4.6, 15 + g*3); else M2.setPosition(q.piv[0], q.piv[1] - 1, 0); tur.setMatrixAt(i, M0.copy(dummy.matrix).multiply(M2)); });
    hull.computeBoundingSphere(); tur.computeBoundingSphere(); }
}
export function setPlaza(p, x, y){
  if (plazaMesh){ scene.remove(plazaMesh); plazaMesh.material.map.dispose(); plazaMesh.material.dispose(); plazaMesh.geometry.dispose(); }
  const t = new THREE.CanvasTexture(p.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const w = p.canvas.width/p.k, d = p.canvas.height/p.k, g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI/2);
  const nm = TEX.conc; nm.repeat.set(w/110, d/110);
  plazaMesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, normalMap: nm, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.92, metalness: 0, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); plazaMesh.renderOrder = 0;
  plazaMesh.position.set(x + w/2, 0.3, y + d/2); plazaMesh.receiveShadow = true; scene.add(plazaMesh);
}

/* --------------------------- ŚWIATŁA I EFEKTY ---------------------------
   Prawdziwe światło dostaje sześć najważniejszych źródeł w kadrze; reszta kładzie
   na ziemi tanią plamę. Lampy stałe (okna, latarnie) za dnia ledwo widać —
   rządzi nimi `night`; wybuchy i strzały (prio ≥ 1.2) świecą zawsze.          */
function lamp(x, h, z, range, color, k, prio = 1){
  if (prio < 1.2) k *= night;
  if (k <= 0.03) return;
  lreq.push({ x, h, z, range, color, k, prio });
  glow(x, z, range*0.9, color, Math.min(1.2, k)*(prio < 1.2 ? 0.34 : 0.10 + 0.12*night));
}
function glow(x, z, r, color, a){
  if (npool >= MAXPOOL || a <= 0.01) return;
  dummy.position.set(x, 0.7 + npool*0.002, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(r*2, 1, r*2); dummy.updateMatrix();
  pools.setMatrixAt(npool, dummy.matrix); pools.setColorAt(npool, col.set(color).multiplyScalar(a)); npool++;
}
// plama wydłużona: snop reflektora, światła pojazdu. ang — kierunek w płaszczyźnie ziemi
function oval(x, z, len, wid, ang, color, a){
  if (npool >= MAXPOOL || a <= 0.01) return;
  dummy.position.set(x, 0.7 + npool*0.002, z); dummy.rotation.set(0, ang, 0); dummy.scale.set(len, 1, wid); dummy.updateMatrix();
  pools.setMatrixAt(npool, dummy.matrix); pools.setColorAt(npool, col.set(color).multiplyScalar(a)); npool++;
}
// pierścień na ziemi w tej klatce: zapowiedź umiejętności, znacznik upadku pocisku
function ring(x, z, r, cr, cg, cb){
  if (nring >= MAXR) return;
  dummy.position.set(x, 1.0, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(r*2.15, 1, r*2.15); dummy.updateMatrix();
  rings.setMatrixAt(nring, dummy.matrix); rings.setColorAt(nring, col.setRGB(cr, cg, cb)); nring++;
}
// iskra / błysk; f: 1 = gwiazda, 2 = jądro wybuchu, 4 = krzyżyk medyka; s1 — wielkość na końcu życia; z ciążeniem (g) rysuje się jako smużka
function spark(x, y, z, o = {}){
  if (P.d.length >= MAXP) P.d.shift();
  P.d.push({ x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, t: 0, life: o.life || 0.4, s: o.s || 6, c: o.c || 0xffb050, k: o.k || 2.2, g: o.g || 0, f: o.f || 0, s1: o.s1 || 0, r: R(0, 6.28) });
}
/* Kłąb: tone — jasność albo kolor [r,g,b]; heat — żar na starcie (gaśnie po `hl`
   części życia), rise — ciepłe powietrze przyspiesza w górę.                  */
function puff(x, y, z, o = {}){
  if (SM.d.length >= MAXS) SM.d.shift();
  // im więcej dymu już wisi, tym nowy jest rzadszy: w wielkiej bitwie mają być widać jednostki, nie samą chmurę
  const t = o.tone == null ? 0.07 : o.tone, thin = o.solid ? 1 : 1 - 0.55*Math.min(1, SM.d.length/420);
  SM.d.push({ x, y, z, vx: o.vx != null ? o.vx : R(2, 8), vy: o.vy != null ? o.vy : R(10, 20), vz: o.vz || R(-3, 3), t: 0, life: o.life || 2, s0: o.s0 || 6, s1: o.s1 || 22, a: (o.a || 0.5)*thin, c: Array.isArray(t) ? t : [t, t*0.96, t*0.91], heat: o.heat || 0, hl: o.hl || 0.55, drag: o.drag || 0.5, i: (Math.random()*4) | 0, r: R(0, 6.28), w: R(-0.5, 0.5) });
}
const DUST = [0.40, 0.31, 0.215];
function fireAt(x, y, z, size, dt){
  if (Math.random() < dt*11) puff(x + R(-size, size)*0.5, y + R(0, size*0.3), z + R(-size, size)*0.4, { s0: size*R(1.8, 2.6), s1: size*R(2.6, 3.8), vy: R(14, 30), vx: R(-2, 6), life: R(0.5, 0.95), a: 0.75, heat: R(0.85, 1.1), hl: 0.9, tone: 0.03 });
  if (Math.random() < dt*3.6) puff(x, y + size*1.4, z, { s0: size*1.8, s1: size*7, vy: R(20, 32), vx: R(4, 12), life: R(2.2, 3.8), a: 0.62, tone: 0.035, heat: 0.25, hl: 0.2 });
  if (Math.random() < dt*3) spark(x + R(-size, size)*0.5, y + size, z, { vy: R(26, 60), vx: R(-6, 14), life: R(0.6, 1.3), s: R(1.4, 2.4), c: 0xff9a3a, k: 3.4 });
  lamp(x, y + size, z, size*15, 0xff7a30, 0.75 + 0.25*Math.sin(time*23 + x), 1.3);
}
function chunk(x, y, z, sp, up, s = 1, smoke = false){
  if (debris.length >= MAXC) debris.shift();
  const a = R(0, 6.28); debris.push({ x, y, z, vx: Math.cos(a)*sp, vz: Math.sin(a)*sp, vy: up, rx: R(0, 6), ry: R(0, 6), w: R(-9, 9), s, t: 0, life: R(2.2, 4), smoke });
}
/* GŁOWICA: oślepiające jądro, trzy fale po ziemi, trzon i kapelusz grzyba z ognia
   i dymu, żar spadający dookoła i wielkie osmalenie.                          */
function nuke(x, z){
  flashes.push({ x, h: 90, z, range: 1100, color: 0xffe0a0, k: 9, t: 0, dur: 1.1 }); flashes.push({ x, h: 30, z, range: 520, color: 0xff8030, k: 5, t: 0, dur: 3.2 });
  for (const [r, d] of [[420, 0.9], [300, 0.7], [560, 1.6]]) shocks.push({ x, z, r, t: 0, dur: d, c: [3, 2.2, 1.3] });
  spark(x, 60, z, { life: 0.5, s: 640, c: 0xfff6e0, k: 9 }); spark(x, 90, z, { life: 1.1, s: 420, c: 0xffc878, k: 3.4 });
  for (let i = 0; i < 26; i++) puff(x + R(-46, 46), R(6, 60), z + R(-32, 32), { s0: R(50, 80), s1: R(110, 170), vy: R(26, 70), vx: R(-16, 16), life: R(1.6, 3), a: 0.95, heat: 1.35, hl: 0.75, tone: 0.09 });
  for (let i = 0; i < 34; i++){ const a = i*0.185; puff(x + Math.cos(a)*50, 8, z + Math.sin(a)*36, { s0: 40, s1: 120, life: R(2, 3.4), a: 0.62, tone: DUST, vx: Math.cos(a)*170, vz: Math.sin(a)*120, vy: R(4, 12), drag: 1.4 }); }
  for (let i = 0; i < 26; i++) puff(x + R(-12, 12), i*10, z + R(-8, 8), { solid: 1, s0: 58, s1: 96, life: R(5, 7), a: 1, heat: 0.95 - i*0.012, hl: 0.42, tone: [0.150, 0.118, 0.096], vx: R(-2, 3), vy: R(22, 28) });
  for (let i = 0; i < 44; i++){ const a = i*0.419, q = i < 24 ? 74 : 34; puff(x + Math.cos(a)*q, 232 + (i < 24 ? R(-14, 12) : R(10, 40)), z + Math.sin(a)*q*0.8, { solid: 1, s0: 84, s1: 168, life: R(5.5, 7.5), a: 1, heat: 1.0, hl: 0.40, tone: [0.175, 0.138, 0.112], vx: Math.cos(a)*17, vz: Math.sin(a)*12, vy: R(20, 28) }); }
  for (let i = 0; i < 50; i++){ const a = R(0, 6.28), sp = R(80, 280); spark(x, 8, z, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(60, 220), life: R(0.9, 2), s: R(3, 6), c: i % 3 ? 0xffa030 : 0xfff0b0, k: 4, g: 150 }); }
  for (let i = 0; i < 26; i++) chunk(x, 10, z, R(60, 200), R(110, 240), R(1.2, 2.6), i % 3 === 0);
  mark({ c: 2, x, y: z, r: 210, a: 0.98, ang: 0, life: 200 }); mark({ c: 0, x, y: z, r: 92, a: 1, ang: 0, life: 200 });
}
function burst(x, z, n, c, kind){
  if (kind === 'nuke'){ nuke(x, z); return; }
  const s = Math.max(5, Math.min(90, n));
  if (kind === 'shock'){                                   // WSTRZĄS: zimna fala po ziemi i garść iskier, bez ognia
    shocks.push({ x, z, r: s*1.5, t: 0, dur: 0.5, c: [0.9, 1.6, 2.6] }); shocks.push({ x, z, r: s*0.9, t: 0, dur: 0.32, c: [1.8, 2.1, 2.6] });
    flashes.push({ x, h: 10, z, range: s*5, color: 0x9fd4ff, k: 2.2, t: 0, dur: 0.22 });
    for (let i = 0; i < 12; i++){ const a = i*0.52, sp = R(40, 80); spark(x, 3, z, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(4, 18), life: R(0.25, 0.45), s: 3, c: 0xbfe4ff, k: 4, g: 40 }); puff(x + Math.cos(a)*s*0.4, 3, z + Math.sin(a)*s*0.3, { s0: 8, s1: 26, life: R(0.5, 0.9), a: 0.3, tone: DUST, vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: 3, drag: 2 }); }
    return;
  }
  if (kind === 'niebo'){                                   // STRĄCONY POCISK: błysk w powietrzu, dym i smuga od gniazda rakiet (c — skąd)
    const h = s; flashes.push({ x, h, z, range: 190, color: 0xffd08a, k: 2, t: 0, dur: 0.25 }); spark(x, h, z, { life: 0.22, s: 130, c: 0xffffff, k: 1.6, f: 2 });
    for (let i = 0; i < 9; i++) puff(x + R(-10, 10), h + R(-8, 8), z + R(-8, 8), { s0: 16, s1: 46, life: R(0.7, 1.4), a: 0.6, tone: 0.14, heat: 1.1, hl: 0.3, vx: R(-26, 26), vy: R(-10, 14), drag: 1.4 });
    for (let i = 0; i < 14; i++){ const a = R(0, 6.28), sp = R(60, 150); spark(x, h, z, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(-30, 70), life: R(0.4, 0.8), s: 3, c: i % 3 ? 0xffb040 : 0xfff0c0, k: 4, g: 150 }); }
    if (c && c.x != null) for (let i = 0; i < 16; i++){ const k = i/16; puff(c.x + (x - c.x)*k, 24 + (h - 24)*Math.pow(k, 0.7), c.y + (z - c.y)*k, { s0: 6, s1: 15, life: 0.5 + k*0.6, a: 0.5, tone: 0.5, vy: 4 }); }
    return;
  }
  if (kind === 'puff'){                                    // potwierdzenie akcji gracza: kurz, nie ogień
    for (let i = 0; i < 7; i++) puff(x + R(-14, 14), 3, z + R(-10, 10), { s0: 9, s1: 28, life: R(0.7, 1.3), a: 0.42, tone: DUST, vx: R(-16, 16), vy: R(6, 16) });
    flashes.push({ x, h: 14, z, range: 70 + s, color: typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16), k: 0.6, t: 0, dur: 0.25 });
    return;
  }
  if (podOslona(x, z)){ odbicie(z, 1, 0, Math.min(1, s/22)); if (s < 34) return; }      // wielkie wybuchy (nalot, głowica) widać i tak
  const rad = 6 + s*0.6, dym = s < 34 && S.kr ? 0.62 : 1;      // w wyprawie dym ma nie zasłaniać żołnierzy: mniejszy, rzadszy i krótszy
  flashes.push({ x, h: 12, z, range: rad*7, color: 0xffa048, k: 1.5, t: 0, dur: 0.18 + s*0.003 });
  spark(x, 6 + rad*0.4, z, { life: 0.15 + s*0.0012, s: rad*5.6, c: 0xffffff, k: 1.5, f: 2 });                // jądro: jeden oślepiający błysk z językami ognia
  for (let i = 0, k = 4 + (s/9 | 0); i < k; i++){ const a = R(0, 6.28), q = R(0, rad)*0.45;                 // kula ognia, która w połowie życia staje się dymem
    puff(x + Math.cos(a)*q, R(4, 6 + rad*0.6), z + Math.sin(a)*q*0.8, { vx: Math.cos(a)*rad*1.1, vz: Math.sin(a)*rad*0.8, vy: R(12, 26) + rad*0.6, life: (R(0.8, 1.4) + s*0.007)*dym, s0: rad*R(1.1, 1.6), s1: rad*R(2.4, 3.4)*(0.4 + 0.6*dym), a: 0.86*(0.35 + 0.65*dym), heat: R(0.95, 1.30), hl: 0.42/(0.4 + 0.6*dym), tone: dym < 1 ? 0.15 : 0.075, drag: 1.6 }); }
  for (let i = 0, k = 1 + (s/12 | 0); i < k; i++) puff(x + R(-rad, rad)*0.5, R(6, 12), z + R(-rad, rad)*0.4, { s0: rad*1.3, s1: rad*R(3.4, 5)*(0.4 + 0.6*dym), life: (R(1.2, 2.2) + s*0.02)*dym, a: 0.42*dym, tone: dym < 1 ? 0.2 : 0.10, heat: 0.35, hl: 0.25, vy: R(18, 32) });
  if (s >= 22) for (let i = 0; i < 12; i++){ const a = i*0.5236 + R(-0.2, 0.2), sp = R(40, 70) + s*0.5;     // pierścień kurzu po ziemi
    puff(x + Math.cos(a)*rad*0.6, 3, z + Math.sin(a)*rad*0.45, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(3, 8), s0: rad*0.8, s1: rad*2.8, life: R(1.1, 1.9)*dym, a: 0.42*dym, tone: DUST, drag: 1.8 }); }
  for (let i = 0, k = (5 + (s/4 | 0))*(1 - 0.7*Math.min(1, P.d.length/220)); i < k; i++){ const a = R(0, 6.28), sp = R(30, 80 + s*1.6);      // w tłoku rzadziej: widać jednostki, nie same iskry
   
    spark(x, R(2, 8), z, { vx: Math.cos(a)*sp, vz: Math.sin(a)*sp*0.7, vy: R(24, 80 + s), life: R(0.3, 0.8), s: R(2, 3.6), c: i % 3 ? 0xffa030 : 0xfff0b0, k: 4, g: 150 }); }
  if (s >= 12) for (let i = 0, k = 2 + (s/9 | 0); i < k; i++) chunk(x, 5, z, R(16, 40 + s), R(50, 90 + s*0.9), R(0.5, 0.9 + s*0.012), s >= 26 && i % 3 === 0);
  if (s >= 12) mark({ c: 2 + (Math.random()*2 | 0), x, y: z, r: rad*1.25, a: 0.8, ang: R(0, 6.28), life: 90 });     // ślad zostaje na ziemi
  if (s >= 34) mark({ c: Math.random()*2 | 0, x, y: z, r: rad*0.8, a: 0.95, ang: 0, life: 120 });
  if (s >= 14 && shocks.length < 14) shocks.push({ x, z, r: rad*3.6, t: 0, dur: 0.30 + s*0.004, c: [0.5, 0.4, 0.28] });    // fala uderzeniowa
}
/* SMUGA: pocisk lecący od lufy do celu. L — długość, w — grubość, isk — ile iskier w celu,
   wyb — wielkość wybuchu, fala — pierścień po ziemi, kreska — cała linia naraz (snajper). */
function smuga(o){
  if (streaks.length >= MAXT*0.22) streaks.shift();
  const d = Math.hypot(o.x2 - o.x1, o.z2 - o.z1); streaks.push({ isk: 3, kurz: 0.5, ...o, d, L: Math.min(d, o.L), t: 0, dur: o.dur || Math.max(0.07, Math.min(0.24, d/1250)), hit: false });
}
function writePoints(pts, list, dt, smoke){
  const at = pts.geometry.attributes, pos = at.position.array, size = at.size.array, pc = at.pcol.array, ax = at.aux.array;
  const e = [...camera.matrixWorld.elements]; let n = 0, w = 0;
  for (const p of list){
    p.t += dt; if (p.t >= p.life) continue; list[w++] = p;
    p.x += p.vx*dt; p.y += p.vy*dt; p.z += p.vz*dt;
    if (smoke){ const q = Math.max(0, 1 - dt*p.drag); p.vy *= Math.max(0, 1 - dt*p.drag*0.6); p.vx = 6 + (p.vx - 6)*q; p.vz *= q; p.r += p.w*dt; }          // wiatr z zachodu
    else { p.vy -= p.g*dt; const q = Math.max(0, 1 - dt*(p.g ? 0.6 : 2.5)); p.vx *= q; p.vz *= q; if (p.y < 0.8){ p.y = 0.8; p.vy = Math.abs(p.vy)*0.35; } }
  }
  list.length = w;
  for (const p of list){
    if (n >= (smoke ? MAXS : MAXP)) break;
    const k = p.t/p.life;
    pos[n*3] = p.x; pos[n*3+1] = p.y; pos[n*3+2] = p.z;
    if (smoke){ const f = 1 - (1 - k)*(1 - k); size[n] = p.s0 + (p.s1 - p.s0)*f; pc[n*4] = p.c[0]; pc[n*4+1] = p.c[1]; pc[n*4+2] = p.c[2]; pc[n*4+3] = p.a*(k < 0.08 ? k/0.08 : k < 0.35 ? 1 : 1 - (k - 0.35)/0.65); ax[n*3] = p.i; ax[n*3+1] = p.r; ax[n*3+2] = Math.max(0, p.heat*(1 - k/p.hl)); }
    else { size[n] = p.s1 ? p.s + (p.s1 - p.s)*k : p.s*(1 - k*0.5); col.set(p.c); const f = p.k*(1 - k*k); pc[n*4] = col.r*f; pc[n*4+1] = col.g*f; pc[n*4+2] = col.b*f; pc[n*4+3] = 1; ax[n*3] = p.f; ax[n*3+1] = p.r; ax[n*3+2] = k;
      if (p.f === 4){ size[n] = p.s*(k < 0.12 ? k/0.12 : 1); ax[n*3+1] = 0; }
      else if (p.f === 2){ size[n] = p.s; pc[n*4] = pc[n*4+1] = pc[n*4+2] = p.k; }
      else if (p.g > 0){ const sx = p.vx*e[0] + p.vy*e[1] + p.vz*e[2], sy = p.vx*e[4] + p.vy*e[5] + p.vz*e[6], v = Math.hypot(sx, sy);       // leci: smużka wzdłuż ruchu na ekranie
        if (v > 12){ const L = 1 + Math.min(7, v*0.055); size[n] = p.s*(1 - k*0.4)*L; ax[n*3] = 3; ax[n*3+1] = Math.atan2(sy, sx); ax[n*3+2] = L*1.9; } } }
    n++;
  }
  pts.geometry.setDrawRange(0, n);
  for (const k of ['position', 'size', 'pcol', 'aux']) at[k].needsUpdate = true;
}

/* ------------------------------- OBIEKTY -------------------------------- */
// budowla celu stoi na północ od osi drogi, przy jej krawędzi — trakt zostaje wolny dla wojska
export function objZ(q){
  const zc = q.y != null ? q.y : LANE_Y;
  return zc - (q.road >= 0 ? roadHalf(q.x) : corridorHalf(q.x))*0.66;
}
const turn = (a, b, k) => { let d = (b - a) % 6.28319; if (d > 3.14159) d -= 6.28319; else if (d < -3.14159) d += 6.28319; return a + Math.max(-k, Math.min(k, d)); };
let nbeam = 0;
function searchlight(x, h, z, yaw, tilt, len, color){
  if (night < 0.5) return;                                  // za dnia reflektory zgaszone
  const dx = Math.cos(yaw), dz = -Math.sin(yaw), reach = Math.min(len, h/Math.tan(tilt));   // gdzie snop dotyka ziemi
  oval(x + dx*reach*0.9, z + dz*reach*0.9, 110, 54, yaw, color, 0.5*night);
  lreq.push({ x: x + dx*reach*0.9, h: 10, z: z + dz*reach*0.9, range: 120, color, k: 0.9*night, prio: 0.9 });
  spark(x, h, z, { life: 0.05, s: 5, c: color, k: 3 });
  const b = beams[nbeam]; if (!b || quality < 1) return;
  nbeam++; b.visible = true; b.position.set(x, h, z); b.rotation.set(0, yaw, -tilt); b.scale.setScalar(reach*1.05); b.material.color.set(color).multiplyScalar(night);
}
/* DUCH BUDYNKU: półprzezroczysta bryła tam, gdzie stanie — pod kursorem albo
   pod palcem (place.js). Zielonkawa = można, czerwona = zajęte.               */
let ghost = null, matGhost = null;
function syncGhost(){
  const p = S.place, mv = S.sel === 'MOVE' && S.moveSel, t = S.state !== 'play' ? null : p ? p.t : mv ? mv.type : B[S.sel] ? S.sel : null;
  const q = p || (t && S.wmouse.over && !S.touch ? cellAt(S.wmouse.x, S.wmouse.y) : null);
  if (!t || !q){ if (ghost) ghost.g.visible = false; return; }
  if (!ghost || ghost.t !== t){
    if (ghost) scene.remove(ghost.g);
    matGhost = matGhost || new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: true });
    const md = buildingModel(t), g = new THREE.Group(); if (!md) return;
    g.add(new THREE.Mesh(md.lit, matGhost)); if (md.glow) g.add(new THREE.Mesh(md.glow, matGhost));
    if (md.tur){ const m = new THREE.Mesh(md.tur, matGhost); m.position.set(...md.piv); g.add(m); }
    if (md.dish){ const m = new THREE.Mesh(dishModel(), matGhost); m.position.set(...md.dish); g.add(m); }
    scene.add(g); ghost = { t, g };
  }
  const ok = p ? p.ok : mv ? fitsMoved(mv, q.c, q.r) : fits(t, q.c, q.r), k = 1.9 + 0.35*Math.sin(time*5);
  ghost.g.visible = true; ghost.g.position.set(BASE_X + q.c*CELL, 2, BASE_Y + q.r*CELL);
  if (ok) matGhost.color.setRGB(k*0.85, k*1.15, k*0.95); else matGhost.color.setRGB(k*1.6, k*0.35, k*0.30);
}
function syncBuildings(dt){
  syncGhost();
  for (const v of bviews.values()) v.seen = false;
  for (const b of S.buildings){
    let v = bviews.get(b);
    if (!v){
      const md = buildingModel(b.type); if (!md) continue;
      v = { md, g: new THREE.Group(), lit: mesh(md.lit, matLit), glow: md.glow ? new THREE.Mesh(md.glow, matGlow) : null, up: 0, ta: 0, was: (b.build || 0) > 0 };
      v.lit.onBeforeRender = (r, s, c, g, m) => { if (m === matBuild){ m.userData.uBuild.value = v.up; m.uniformsNeedUpdate = true; } };
      v.g.add(v.lit); if (v.glow) v.g.add(v.glow);
      if (md.tur){ v.tur = mesh(md.tur, matLit); v.tur.position.set(...md.piv); v.g.add(v.tur); }
      scene.add(v.g); bviews.set(b, v);
    }
    v.seen = true;
    const X = BASE_X + b.c*CELL, Z = BASE_Y + b.r*CELL, md = v.md, W = B[b.type].fp[0]*CELL, D = B[b.type].fp[1]*CELL;
    const building = (b.build || 0) > 0, on = b.powered && !building, blink = b.brown && (time % 0.6 < 0.3), hf = b.hp/b.maxHp;
    v.g.position.set(X, 0, Z);
    /* BUDOWA: bryła wyrasta od fundamentu w górę, a jej krawędź się żarzy —
       spawacze idą po obwodzie. Po skończeniu kurz spod ścian.                */
    v.lit.material = building ? matBuild : !b.powered ? matOff : hf < 0.45 ? matHurt : matLit; v.lit.castShadow = !building;
    if (building){ v.up = 2.4 + (md.h + 4)*Math.pow(b.buildMax > 0 ? 1 - b.build/b.buildMax : 1, 1.25);
      if (Math.random() < dt*26){ const s = R(0, 1), e = Math.random() < 0.5; spark(X + (e ? s*W : R(0, 1) < 0.5 ? 5 : W - 5), v.up, Z + (e ? D - 6 : s*D), { vx: R(-16, 16), vz: R(-10, 16), vy: R(4, 26), life: R(0.25, 0.5), s: 2.6, c: 0xffd890, k: 5, g: 110 }); }
      if (Math.random() < dt*3) puff(X + R(4, W - 4), 4, Z + R(4, D), { s0: 6, s1: 20, life: 1.4, a: 0.3, tone: DUST, vy: R(5, 11) }); }
    else if (v.was){ v.was = false; for (let i = 0; i < 16; i++){ const s = R(0, 1), e = i % 2; puff(X + (e ? s*W : i % 4 ? 0 : W), 4, Z + (e ? D : s*D), { s0: 10, s1: 34, life: R(0.9, 1.7), a: 0.45, tone: DUST, vx: e ? R(-6, 6) : i % 4 ? -26 : 26, vz: e ? 24 : 0, vy: R(4, 10), drag: 1.6 }); } }
    if (building) v.was = true;
    if (v.glow){ v.glow.visible = on || (b.brown && !building && blink); v.glow.material = b.brown ? matGlowRed : matGlow; }
    if (v.tur){ v.tur.visible = !building; v.tur.material = b.powered ? matLit : matOff;
      v.ta = turn(v.ta, b.ax != null && b.cd > 0 ? Math.atan2(-(b.ay - (Z + md.piv[2])), b.ax - (X + md.piv[0])) : Math.sin(time*0.35 + b.id)*0.5, dt*3.4); v.tur.rotation.y = v.ta; }
    if (md.dish){                                           // czasza radaru kręci się, dopóki jest prąd
      if (!v.dish){ v.dish = mesh(dishModel(), matLit); v.dish.position.set(md.dish[0], md.dish[1], md.dish[2]); v.g.add(v.dish); }
      v.dish.visible = !building; v.dish.material = b.powered ? matLit : matOff; if (on) v.dish.rotation.y = time*0.9 + b.id;
    }
    if (b.type === 'hq' && on) searchlight(X + 52, 58, Z + 58, Math.sin(time*0.42)*0.7, 0.20, 300, 0xfff0d0);
    if (on){
      for (const [lx, lh, lz, lr, lc, lk] of md.lights) lamp(X + lx, lh, Z + lz, lr, lc, lk*(0.92 + 0.08*Math.sin(time*3 + b.id)));
      for (const [sx, sh, sz] of md.smoke) if (Math.random() < dt*4.2) puff(X + sx, sh, Z + sz, { s0: 7, s1: 30, life: 3.2, a: 0.34, tone: b.type === 'power' || b.type === 'reactor' ? 0.62 : 0.20, vy: R(14, 20), vx: R(2, 6) });
    } else if (b.brown && blink) lamp(b.x, 20, b.y, 90, 0xff3020, 0.8, 1.2);
    // uszkodzenia: dym poniżej 60%, pożar poniżej 30%
    if (!building && hf < 0.6){
      if (Math.random() < dt*(6 - hf*7)) puff(b.x + R(-10, 10), md.h*0.6, b.y, { s0: 10, s1: 40, life: 2.8, a: 0.55, tone: 0.045, vy: R(16, 26) });
      if (hf < 0.3) fireAt(b.x + (b.id % 3 - 1)*8, md.h*0.5, b.y + 4, 6, dt);
    }
    if (b.flash > 0) flashes.length < 40 && b.flash > 0.9 && flashes.push({ x: b.x, h: md.h, z: b.y, range: 120, color: 0xffffff, k: 1.2, t: 0, dur: 0.18 });
  }
  for (const [b, v] of bviews) if (!v.seen){ scene.remove(v.g); bviews.delete(b); }
}
/* ------------------------------- JEDNOSTKI -------------------------------
   Każdy typ i strona to jeden rekord: kadłub i wieża (osobne siatki, bo wieża
   ma własną macierz). Ruch części liczy shader (POSE w surface3d.js), scena
   podaje mu na egzemplarz trzy wektory: iA, iB i iC.

   STOPIEŃ SZCZEGÓŁU wybiera się co klatkę na typ: ile pikseli przypada na
   jednostkę świata, jaka jest jakość i ile trójkątów stoi razem w kadrze.
   Modele przychodzą z wątku w tle; póki pełnego nie ma, rysuje się lżejszy.  */
const BUDGET = [0, 2.6e5, 4.5e5, 9e5, MOB ? 1.3e6 : 2.4e6], TRI = { foot: [1400, 3000, 7200], veh: [2400, 7600, 21000] };
let dens = 1, cap = 2;
const fr = x => x - Math.floor(x);
const unitRec = (t, side, max) => ({ t, side, max, foot: isFoot(t), n: 0, last: 0, lv: 1, geo: [], hull: null, tur: null, piv: null });
const v4 = max => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max*4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
const put4 = (at, i, x, y, z, w) => { const a = at.array; i *= 4; a[i] = x; a[i+1] = y; a[i+2] = z; a[i+3] = w; };
// geometria modelu z dołożonymi danymi na egzemplarz (wierzchołki są wspólne, bez kopii)
const dress = (g, a, b, c) => { const q = new THREE.BufferGeometry(); for (const n in g.attributes) q.setAttribute(n, g.attributes[n]); q.setIndex(g.index); q.setAttribute('iA', a); q.setAttribute('iB', b); q.setAttribute('iC', c); return q; };
function useModel(r, md, lv){
  if (!r.hull){
    r.a = v4(r.max); r.b = v4(r.max); r.c = v4(r.max); if (md.tur){ r.ta = v4(r.max); r.tb = v4(r.max); r.piv = md.piv; }
    const make = () => { const m = inst(undefined, r.foot ? matFoot : matVeh, r.max); m.customDepthMaterial = r.foot ? depFoot : depVeh; return m; };
    r.hull = make(); if (md.tur) r.tur = make();
  }
  const g = r.geo[lv] || (r.geo[lv] = { hull: dress(md.lit, r.a, r.b, r.c), tur: md.tur && dress(md.tur, r.ta, r.tb, r.c) });
  if (r.hull.geometry !== g.hull){ r.hull.geometry = g.hull; if (r.tur) r.tur.geometry = g.tur; } r.lv = lv;
}
function beginUnits(){
  if (relics && !relics.up) syncRelics();
  const want = r => { if (quality < 1) return 0; const lim = r.foot ? 2.1 : 1.4; return dens > (r.lv === 2 ? lim*0.92 : lim) ? 2 : dens < (r.lv === 0 ? 0.85 : 0.75) ? 0 : 1; };
  const sum = q => { let s = 0; for (const k in units){ const r = units[k]; if (r.last) s += r.last*TRI[r.foot ? 'foot' : 'veh'][Math.min(q, want(r))]; } return s; };
  const lim = BUDGET[quality]; let q = 2; while (q > 0 && sum(q) > lim*(q > cap ? 0.8 : 1)) q--; cap = q;
  for (const k in units){ const r = units[k]; r.n = 0; if (r.hull && !r.last) continue;      // zmiana szczegółu tylko dla tych, których widać
    let lv = Math.min(cap, want(r)), md = askModel(r.t, r.side, lv); if (!md){ if (r.hull) continue; for (const o of [1, 0, 2]) if ((md = askModel(r.t, r.side, quality < 1 ? 0 : o))){ lv = quality < 1 ? 0 : o; break; } }
    if (md && (!r.hull || r.lv !== lv)) useModel(r, md, lv); }
}
function flushUnits(){
  const up = (at, n) => { at.clearUpdateRanges(); at.addUpdateRange(0, n*at.itemSize); at.needsUpdate = true; };
  for (const k in units){ const r = units[k], n = r.n; r.last = n; if (!r.hull) continue; r.hull.count = n; if (r.tur) r.tur.count = n; if (!n) continue;
    up(r.hull.instanceMatrix, n); up(r.a, n); up(r.b, n); up(r.c, n); if (r.tur){ up(r.tur.instanceMatrix, n); up(r.ta, n); up(r.tb, n); } }
}
const _e = new THREE.Euler(), M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4();
// wstawia egzemplarz i zwraca jego numer (−1: brak miejsca albo modelu)
function put(k, M, ax, ay, az, aw, bx, by, bz, seed, tint, dmg, dead){
  const r = units[k]; if (r.n >= r.max) return -1; const i = r.n++; if (!r.hull) return -1;
  r.hull.setMatrixAt(i, M); put4(r.a, i, ax, ay, az, aw); put4(r.b, i, bx, by, bz, 0); put4(r.c, i, seed, tint, dmg, dead); return i;
}
// wieża siedzi na kadłubie, który się kołysze — ten sam przechył co w shaderze, tylko policzony tutaj
function putTur(k, i, M, yaw, pitch, roll, heave, r0, r1, el, spin){
  const r = units[k]; if (i < 0 || !r.tur) return;
  M1.makeRotationFromEuler(_e.set(roll, 0, pitch, 'XYZ')).setPosition(0, 3, 0); M2.makeRotationY(yaw).setPosition(r.piv[0], r.piv[1] + heave - 3, 0);
  M0.copy(M).multiply(M1).multiply(M2); r.tur.setMatrixAt(i, M0); put4(r.ta, i, r0, r1, el, spin);
}
/* Czym różnią się pojazdy w ruchu: hw — pół rozstawu gąsienic, wb — rozstaw osi
   (tylko kołowe: skręcają przednie koła), rec — odrzut lufy, kick — jak mocno
   strzał buja kadłubem, k i c — sprężyna i tłumienie zawieszenia.             */
const VEH = {
  tank:  { hw: 6.4, rec: 5, kick: 1.55, k: 90, c: 8 },
  lazik: { hw: 5.3, wb: 13.4, rec: 0, kick: 0.16, k: 150, c: 9 },
  arty:  { hw: 5.6, rec: 7, kick: 1.9, k: 80, c: 9, el: 0.22, sup: 1.05 },
  kolos: { hw: 9.2, rec: 6, kick: 0.6, k: 60, c: 8, twin: 2.9 },
  ciez:  { hw: 4.6, wb: 16.3, rec: 0, kick: 0, k: 110, c: 8 },
  heli:  { hw: 4, rec: 0.5, kick: 0, k: 60, c: 8, air: true },
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/* DZIAŁO PRZY PUNKCIE WROGA: to ono ostrzeliwuje sztab (battle.dziala). Lufa w górę, odrzut i dym przy
   strzale; gdy pod punktem stoi nasze wojsko, opuszcza lufę i milczy.                                    */
function syncDziala(dt){
  if (!S.kr) return; const t = S.kr.endT ? 0 : 1;
  for (const q of SECT){ if (q.own === 1 && q.um){ naszeDzialo(q, dt); continue; } if (q.own !== -1) { q._dz = null; continue; }
    const { x, y } = dzialoXY(q), g = q._dz ||= { r:0, el:0, up:0 }, vs = VS('arty')*1.12, cisza = q.nasi > 0 || !t; g.up = Math.min(1, g.up + dt*1.4); g.el += ((cisza ? -0.1 : 0.5) - g.el)*Math.min(1, dt*3); g.r = Math.max(0, g.r - dt/0.5);
    const a = Math.PI, h = 13 + g.el*26, mx = x - 26*vs*Math.cos(g.el);
    if (q.strz){ q.strz = 0; g.r = 1; spark(mx, h*vs, y, { life:0.07, s:62, c:0xffd890, k:3.6, f:1 }); lreq.push({ x:mx, h:h*vs, z:y, range:190, color:0xffb060, k:2.4, prio:1.6 }); shocks.push({ x:x - 10, z:y, r:46, t:0, dur:0.35, c:[1.8, 1.3, 0.8] }); for (let i = 0; i < 6; i++) puff(mx - i*4, h*vs + i*3, y + R(-3, 3), { s0:9, s1:36, life:R(0.9, 1.7), a:0.5, tone:0.42, vx:-46 + i*4, vy:26, drag:1.8, heat:i < 2 ? 1 : 0, hl:0.25 }); }
    dummy.position.set(x + g.r*3, 0, y); dummy.rotation.set(0, a, 0, 'XYZ'); dummy.scale.set(vs, vs*g.up, vs); dummy.updateMatrix();
    const i = put('artye', dummy.matrix, 0, 0, 0, 1.05, 0, 0, 0, 0.4, 1, 0, 0); putTur('artye', i, dummy.matrix, 0, 0, 0, 0, g.r*g.r*7, g.r*g.r*7, g.el, 0);
    if (!cisza) glow(x, y, 64, 0xff4a30, 0.32 + 0.14*Math.sin(time*3)); }
}
/* DZIAŁO, KTÓRE POSTAWIŁ GRACZ (battle.umocnij): stoi w tym samym miejscu, w naszych barwach, i patrzy tam, gdzie ostatnio strzeliło. */
function naszeDzialo(q, dt){
  const { x, y } = dzialoXY(q), g = q._dz && q._dz.my ? q._dz : (q._dz = { my:1, r:0, up:0, a:0 }), vs = VS('tank')*0.95; g.up = Math.min(1, g.up + dt*1.6); g.r = Math.max(0, g.r - dt/0.45);
  if (q.ax != null){ let d = Math.atan2(y - q.ay, q.ax - x) - g.a; d = Math.atan2(Math.sin(d), Math.cos(d)); g.a += d*Math.min(1, dt*9); }
  const mx = x + Math.cos(g.a)*30*vs, mz = y - Math.sin(g.a)*30*vs, h = 17*vs;
  if (q.strzP){ q.strzP = 0; g.r = 1; spark(mx, h, mz, { life:0.07, s:46, c:0xffe0a0, k:3.4, f:1 }); lreq.push({ x:mx, h, z:mz, range:150, color:0xffc070, k:2, prio:1.4 }); for (let i = 0; i < 4; i++) puff(mx, h + i*2, mz, { s0:7, s1:26, life:R(0.6, 1.1), a:0.42, tone:0.5, vx:Math.cos(g.a)*40, vz:-Math.sin(g.a)*40, vy:18, drag:2, hl:0.25 }); }
  dummy.position.set(x, 0, y); dummy.rotation.set(0, 0, 0, 'XYZ'); dummy.scale.set(vs, vs*g.up, vs); dummy.updateMatrix();
  const i = put('tankp', dummy.matrix, 0, 0, 0, 1.05, 0, 0, 0, 0.4, 0, 0, 0); putTur('tankp', i, dummy.matrix, g.a, 0, 0, 0, g.r*g.r*6, g.r*g.r*6, 0, 0);
}
function syncUnits(dt){
  const rl = radarLvl(); let nveh = 0; beginUnits();
  let idx = 0; const sm = Math.min(1, dt*5), h = Math.min(dt, 0.04);
  for (const u of S.units) if (!isFoot(u.type)) nveh++;
  // co stoi poza kadrem, tego nie rysujemy (zapas na cień i wysokie bryły)
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), sp = Math.sin(view.pitch), hx = view.sw/(2*view.zoom) + 60, hy = view.sh/(2*view.zoom) + 60;
  const out = (x, z) => { const a = x - view.gx, b = z - view.gy; return Math.abs(a*cy + b*sy) > hx || Math.abs((b*cy - a*sy)*sp) > hy; };
  for (const u of S.units){
    idx++;
    const p = u.side === 'p', foot = isFoot(u.type), air = !!u.air, base = p ? 0 : Math.PI, d = U[u.type], D = UNIT_DIM[u.type], vs = VS(u.type)*wzrost(u), walk = u.moveT > 0 || u.krok === true, V = VEH[u.type];
    /* KIERUNEK. Kadłub i nogi obracają się za ruchem, wieża i tułów — za celem.
       Prędkość bierzemy z przesunięcia między klatkami, wygładzoną.           */
    if (u._ha == null){ u._ha = u._ta = base; u._px = u.x; u._py = u.y; u._vx = u._vy = 0; }
    const g = u._v || (u._v = { seed: Math.random(), ph: R(0, 6.28), am: 0, aim: 0, l: 0, r: 0, st: 0, w: 0, spin: 0, roll: 0, p: 0, pv: 0, q: 0, qv: 0, y: 0, yv: 0, v: 0, r0: 0, r1: 0, el: 0, sup: 0, brl: 0, mz: 0, bk: 0, g: stopien(u) });
    if (dt > 0){ u._vx += ((u.x - u._px)/dt - u._vx)*sm; u._vy += ((u.y - u._py)/dt - u._vy)*sm; } u._px = u.x; u._py = u.y;
    const v = Math.min(140, Math.hypot(u._vx, u._vy)), aim = u.aimT > 0 && u.ax != null ? Math.atan2(-(u.ay - u.y), u.ax - u.x) : null; if (u.aimT > 0) u.aimT -= dt;
    const go = walk && v > 7 ? Math.atan2(-u._vy, u._vx) : null, head = air ? aim ?? go ?? base : foot ? go ?? aim ?? base : go ?? (aim == null && !walk ? base : u._ha), a0 = u._ha;
    u._ha = turn(u._ha, head, dt*(foot ? 8 : air ? 3.2 : 2.6)); u._ta = turn(u._ta, aim != null ? aim : u._ha, dt*(foot ? 9 : 4.5));
    // strzał poznajemy po tym, że licznik błysku podskoczył
    const shot = u.muzT > g.mz + 0.01, cast = u.castT > 0.29 && shot; g.mz = u.muzT || 0;
    if (foot){
      // stopa ma stać w miejscu na ziemi, więc faza kroku idzie z przebytej drogi
      g.am += ((walk && v > 4 ? 0.56*Math.min(1, 0.45 + v/38) : 0) - g.am)*Math.min(1, dt*7); g.ph += Math.min(v, 135)*dt*0.295;
      g.aim += ((aim != null || u.fireT > 0 ? 1 : 0) - g.aim)*Math.min(1, dt*6); rytm(u, g, dt, shot, g.am < 0.12); if (shot) g.r0 = u.type === 'rkt' || u.type === 'snip' ? 1.5 : 1; g.r0 = Math.max(0, g.r0 - dt*(RYTM[u.type] || RYTM.inf).od);
    } else if (air){
      // lot: nos w dół przy rozpędzaniu, przechył w zakręcie, a w zawisie lekkie kołysanie
      const w = dt > 0 ? turn(0, u._ha - a0, 1)/dt : 0, k = Math.min(1, dt*2.6); if (shot) g.r0 = 1; g.r0 = Math.max(0, g.r0 - dt/0.2);
      g.p += ((walk ? -0.17 : -0.02) + 0.02*Math.sin(time*1.3 + g.seed*40) - g.p)*k; g.q += (clamp(w*0.22, -0.3, 0.3) + 0.03*Math.sin(time*1.1 + g.seed*70) - g.q)*k; g.y = Math.sin(time*1.7 + g.seed*6.28)*2;
    } else {
      const w = dt > 0 ? turn(0, u._ha - a0, 1)/dt : 0, f = go != null ? v*Math.cos(turn(0, go - u._ha, 9))/vs : 0, q = u._ta - u._ha;
      g.l += (f - w*V.hw)*dt; g.r += (f + w*V.hw)*dt; if (V.wb) g.st += (clamp(Math.atan(V.wb*w/Math.max(6, f)), -0.55, 0.55) - g.st)*Math.min(1, dt*7);
      if (shot){ const k = V.kick*(cast ? 1.5 : 1)*(1 + 0.12*g.g); g.pv += k*Math.cos(q); g.qv += k*Math.sin(q)*1.2; g.yv -= k*3; if (V.twin && !cast){ g.brl ^= 1; if (g.brl) g.r1 = 1; else g.r0 = 1; } else g.r0 = g.r1 = 1; }
      rytm(u, g, dt, shot, !walk); const od = (RYTM[u.type] || RYTM.tank).od; g.r0 = Math.max(0, g.r0 - dt*od); g.r1 = Math.max(0, g.r1 - dt*od);
      if (g.go > 0 && V.kick > 0.3) g.pv -= dt*0.9*g.go;      // przed strzałem kadłub przysiada, po strzale odskakuje
      // zawieszenie: ruszanie zadziera przód, hamowanie nurkuje, zakręt przechyla na zewnątrz, a nierówności kołyszą
      const rough = Math.min(1, f/18), acc = dt > 0 ? clamp((f - g.v)*5, -70, 70) : 0; g.v += (f - g.v)*sm;
      g.pv += (acc*0.0010*V.k*0.35 - V.k*(g.p + rough*0.010*Math.sin(time*7.3 + g.seed*40)) - V.c*g.pv)*h; g.p += g.pv*h;
      g.qv += (clamp(f*w*0.0011, -0.05, 0.05)*V.k - V.k*(g.q + rough*0.014*Math.sin(time*5.1 + g.seed*70)) - V.c*g.qv)*h; g.q += g.qv*h; g.p = clamp(g.p, -0.16, 0.16); g.q = clamp(g.q, -0.14, 0.14);      // przeskok pozycji nie może przewrócić kadłuba
      g.yv += (-V.k*1.4*(g.y - rough*0.10*Math.sin(time*11 + g.seed*90)) - V.c*1.3*g.yv)*h; g.y += g.yv*h;
      if (u.type === 'lazik'){ g.spin += ((u.fireT > 0 || u.abT > 0 ? 34 : 0) - g.spin)*Math.min(1, dt*(u.fireT > 0 ? 9 : 1.6)); g.roll = (g.roll + g.spin*dt) % 6.28319; }
      if (V.sup){ const on = aim != null && !walk ? 1 : 0; g.sup += clamp(on - g.sup, -dt*1.6, dt*1.6); g.el += clamp((on ? V.el : walk ? -0.26 : 0) - g.el, -dt*0.7, dt*0.7); }
    }
    const up = air ? HELI_H : 0;
    // wylot lufy w świecie: stąd idzie błysk, smuga i pocisk
    const a = foot || units[u.type + u.side].piv || u.type !== 'ciez' ? u._ta : u._ha, ca = Math.cos(a), sa = Math.sin(a), side = foot ? (u.type === 'rkt' ? 3.05 : u.type === 'med' ? 2.4 : 1.95) : V.twin && !(u.castT > 0) ? (g.brl ? -V.twin : V.twin) : 0;
    const mx = u.x + (ca*D[1] + sa*side)*vs, mz = u.y + (-sa*D[1] + ca*side)*vs, mh = D[2]*vs + up, m3 = u._mz || (u._mz = [0, 0, 0]); m3[0] = mx; m3[1] = mh; m3[2] = mz;
    if (!S.demo && (!(p || u.nearT > 0 || rl >= 1) || !(p || u.seenT > 0))) continue;     // niewidoczny albo sam kontakt radarowy
    if (out(u.x, u.y)){ if (u.flash > 0) u.flash -= 0.06; continue; }
    const key = u.type + u.side, hp = u.hp/u.maxHp, tint = u.stunT > 0 ? 0.5 : u.flash > 0 ? 1 + u.flash*0.8 : 1, hurt = clamp((0.62 - hp)/0.62, 0, 1)*0.85;
    if (S.kr) krFx(u, p, foot, d, dt);
    const bk = cofniecie(u, g); dummy.position.set(u.x - ca*bk, up, u.y + sa*bk); dummy.rotation.set(0, u._ha, 0, 'XYZ'); dummy.scale.set(vs, vs, vs); dummy.updateMatrix();
    const los = g.seed*0.98 + ranga(u);                                      // część całkowita: wykończenie pancerza (surface3d U_COL)
    if (foot) put(key, dummy.matrix, g.ph, g.am, clamp(turn(0, u._ta - u._ha, 9), -1.15, 1.15), g.r0*g.r0, g.aim, g.kl || 0, g.prz || 0, los, tint, hurt*0.7, 0);
    else {
      const i = put(key, dummy.matrix, g.l, g.r, g.st, air ? (time*38 + idx) % 6.28319 : g.sup*(V.sup || 0), g.p, g.q, g.y, los, tint, hurt, 0);
      putTur(key, i, dummy.matrix, u._ta - u._ha, g.p, g.q, g.y, g.r0*g.r0*V.rec, (V.twin ? g.r1*g.r1 : g.r0*g.r0)*V.rec, g.el, g.roll);
      if (air){ if (Math.random() < dt*3){ const q = R(0, 6.28); puff(u.x + Math.cos(q)*26, 2, u.y + Math.sin(q)*20, { s0: 8, s1: 26, life: 0.9, a: 0.18, tone: DUST, vx: Math.cos(q)*36, vz: Math.sin(q)*28, vy: 3 }); } }      // podmuch wirnika
      else if (night > 0.45 && u.type !== 'arty') oval(u.x + Math.cos(u._ha)*(16 + d.sz*1.6), u.y - Math.sin(u._ha)*(16 + d.sz*1.6), 40, 17, u._ha, p ? 0xfff2cc : 0xffb0a0, 0.45*night);   // światła pojazdu
      const bx = u.x - Math.cos(u._ha)*D[0]*0.7*vs, bz = u.y + Math.sin(u._ha)*D[0]*0.7*vs;
      if (!air && walk && v > 9){                                              // kurz spod gąsienic, spaliny i ślady na ziemi
        if (Math.random() < dt*(nveh > 40 ? 1.2 : 3)) puff(bx, 3, bz + R(-6, 6), { s0: 6 + d.sz*0.4, s1: 18 + d.sz, life: R(0.9, 1.6), a: 0.26, tone: DUST, vy: R(3, 8), vx: R(0, 6) });
        if (nveh < 40 && Math.random() < dt*2) puff(bx, 9*vs, bz, { s0: 3, s1: 11, life: R(0.5, 0.9), a: 0.22, tone: 0.10, vy: R(10, 18), vx: R(0, 5) });
        const sz = u.type === 'kolos' ? 19 : V.wb ? 9.6 : 12.4; if (u._mx == null) { u._mx = u.x; u._my = u.y; }
        if (Math.hypot(u.x - u._mx, u.y - u._my) > sz*1.9){ u._mx = u.x; u._my = u.y; if (nveh < 70 || Math.random() < 0.5) mark({ c: V.wb ? 5 : 4, x: u.x, y: u.y, r: sz, a: 0.5, ang: u._ha, life: 22 }); }
      }
      // ranny pojazd dymi, a ledwo żywy się pali
      if (hp < 0.42 && Math.random() < dt*(nveh > 40 ? 2 : 5)*(1.2 - hp)) puff(u.x + R(-3, 3), D[0]*0.62*vs + up, u.y + R(-3, 3), { s0: 5, s1: 20 + d.sz, life: R(1.1, 2), a: 0.42, tone: 0.06, vy: R(16, 26), vx: R(3, 9), heat: hp < 0.2 ? R(0.7, 1) : 0, hl: 0.3 });
    }
    atak(u, g, m3, a, dt, shot, foot, time); wyroznij(u, g, m3, dt, time);
    if (u.muzT > 0 && u.type !== 'ogn'){                                     // błysk z lufy: tym większy, im mocniejszy strzał
      const k = Math.min(1, u.muzT/0.16), z = d.sz, seria = u.type === 'inf' || u.type === 'lazik' || air;
      if (!seria) spark(mx, mh, mz, { life: 0.05, s: (foot ? 14 : 16 + z*1.8)*(1 + 0.18*g.g), c: 0xffd890, k: 3.2*k, f: 1 });
      if (k > 0.85){ lreq.push({ x: mx, h: mh + 2, z: mz, range: (60 + z*8)*(1 + 0.15*g.g), color: 0xffc070, k: 1.2 + 0.2*g.g, prio: 1.4 }); if (!foot && Math.random() < 0.5) puff(mx + ca*4, mh, mz - sa*4, { s0: 5 + z*0.4, s1: 14 + z*1.4, life: 0.8, a: 0.32, tone: 0.42, vx: ca*26, vz: -sa*26, vy: 5, drag: 2.4, heat: 0.7, hl: 0.12 }); }
      if (foot) glow(mx, mz, 20, 0xffc070, 0.35*k); else if (!air) oval(mx + ca*14, mz - sa*14, 52 + z*3, 24, a, 0xffc070, 0.5*k);      // odblask strzału na ziemi
    }
    /* UMIEJĘTNOŚĆ. Ładowanie widać u wylotu lufy: rośnie tam światło w barwie strony.
       Odpalenie to większy błysk; ogłuszony ma nad sobą krążące iskry i stoi przygaszony.
       Pierścień na ziemi, który zbiegał się do jednostki, wypadł: gracz pytał, co znaczy. */
    if (u.abT > 0){
      const k = 1 - Math.min(1, u.abT/d.ab.tell);
      spark(mx, mh, mz, { life: 0.05, s: 4 + (12 + d.sz*1.5)*k, c: p ? 0x9fd4ff : 0xffb090, k: 3.2, f: 1 });
      if (k > 0.3) lreq.push({ x: u.x, h: D[2] + 4, z: u.y, range: 50 + d.sz*6, color: p ? 0x60a8ff : 0xff6040, k: 0.9*k, prio: 1.3 });
    }
    if (u.castT > 0){ const k = u.castT/0.3;
      spark(mx, mh, mz, { life: 0.06, s: (22 + d.sz*3.6)*k, c: 0xfff0cc, k: 4, f: 1 });
      oval(mx + ca*18, mz - sa*18, 80 + d.sz*4, 30, a, p ? 0xa8d4ff : 0xffb090, 0.7*k); }
    if (u.stunT > 0){ const hh = D[0]*vs + 4;
      for (let i = 0; i < 2; i++){ const q = time*8 + idx + i*3.14; spark(u.x + Math.cos(q)*(5 + d.sz*0.6), hh, u.y + Math.sin(q)*4, { life: 0.05, s: 3.4, c: 0xfff080, k: 4 }); } }
    if (u.flash > 0) u.flash -= 0.06;
  }
  syncDziala(dt); syncWrecks(dt, out);
}
/* POLEGLI. Symulacja zgłasza śmierć, tu zostaje ciało albo wrak: piechur pada,
   czołgowi wybuch zrywa wieżę (część spada obok, do góry dnem), a po chwili
   wszystko zapada się w ziemię.                                              */
const GW = 260;      // ciążenie wyrzuconego ciała
const TURH = { tank: 5, lazik: 4, arty: 6, kolos: 8.5 };
function syncWrecks(dt, out){
  if (S.deaths && S.deaths.length){
    for (const d of S.deaths){
      const foot = isFoot(d.type), key = d.type + (d.p ? 'p' : 'e'), g = d.u && d.u._v || { seed: Math.random(), l: 0, r: 0, st: 0, ph: 0, am: 0 }, ry = d.u && d.u._ha != null ? d.u._ha : (d.p ? 0 : Math.PI) + R(-0.6, 0.6), vs = VS(d.type);
      const w = { sc: d.u ? wzrost(d.u) : d.sc || 1, fall: d.type === 'heli' ? HELI_H : 0, up: 0, tilt: 0, spin: 0, key, type: d.type, x: d.x, z: d.y, t: 0, life: foot ? 5 : 16, foot, ry: ry + (foot ? R(-0.5, 0.5) : 0), g, rz: foot ? (Math.random() < 0.65 ? 1.5 : -1.5) : R(-0.05, 0.05), rx: foot ? R(-0.25, 0.25) : R(-0.07, 0.07), ta: d.u && d.u._ta != null ? d.u._ta - ry : R(-1, 1) };
      if (TURH[d.type]){ const off = Math.random() < (d.type === 'kolos' ? 0.3 : 0.45), a = R(0, 6.28), sp = R(14, 30);
        w.up = off ? R(105, 150) : R(26, 44); w.off = off; w.vx = off ? Math.cos(a)*sp : 0; w.vz = off ? Math.sin(a)*sp : 0; w.spin = R(-3, 3); w.tilt = off ? 3.14159*(Math.random() < 0.6 ? 1 : 0) + R(-0.3, 0.3) : R(-0.09, 0.09); w.flip = off ? (Math.random() < 0.5 ? 6.28319 : 0) : 0; }
      const rzut = d.kon && !out(d.x, d.y) ? skosil(d, d.p ? -1 : 1, foot) : null;      // zginął od swojej kontry: ciało leci, pojazdowi zawsze zrywa wieżę
      if (rzut && foot){ w.up = rzut.up; w.bok = rzut.bok; } else if (rzut && TURH[d.type] && !w.off){ w.up = 105 + rzut.up*0.4; w.off = true; w.vx = rzut.bok*0.8; w.vz = R(-14, 14); w.tilt = 3.14159; w.flip = 6.28319; }
      wrecks.push(w);
      if (!foot && d.type !== 'heli'){ burns.push({ x: d.x, z: d.y, t: R(5, 10), size: 2.4 + U[d.type].sz*0.34 }); mark({ c: 2 + (Math.random()*2 | 0), x: d.x, y: d.y, r: 14 + U[d.type].sz*1.6, a: 0.85, ang: R(0, 6.28), life: 70 }); }
      if (wrecks.length > 110) wrecks.shift();
    }
    S.deaths.length = 0;
  }
  let nw = 0;
  for (const w of wrecks){ w.t += dt; if (w.t >= w.life) continue; wrecks[nw++] = w;
    if (w.fall > 0){                                                          // śmigłowiec spada w korkociągu, dymiąc, i wybucha o ziemię
      w.fall -= dt*(20 + 95*w.t); w.ry += dt*(3 + 5*w.t); w.x += Math.cos(w.ry)*dt*14; w.z -= Math.sin(w.ry)*dt*14; if (Math.random() < dt*34) puff(w.x, w.fall + 8, w.z, { s0: 8, s1: 28, life: 1.3, a: 0.6, tone: 0.05, heat: 0.8, hl: 0.3 });
      if (w.fall <= 0){ w.fall = 0; w.t = 0.2; burst(w.x, w.z, 40); burns.push({ x: w.x, z: w.z, t: 8, size: 5 }); mark({ c: 3, x: w.x, y: w.z, r: 30, a: 0.85, ang: R(0, 6.28), life: 70 }); } }
    if (out(w.x, w.z)) continue;
    const vs = VS(w.type)*w.sc, g = w.g, sink = Math.max(0, (w.t - (w.life - 1.8))/1.8), f = w.t/w.life;
    if (w.foot){                                                              // kolana puszczają, ciało leci i raz odbija się od ziemi
      const T = w.up*2/GW, tl = Math.min(w.t, T), lot = w.up ? Math.max(0, w.up*tl - GW*tl*tl/2) : 0; if (w.up && !w.pad && w.t >= T){ w.pad = 1; puff(w.x + w.bok*T, 2, w.z, { s0: 5, s1: 15, life: 0.6, a: 0.4, tone: DUST, vy: 6 }); }
      const q = Math.min(1, w.t*2.7), fall = q < 1 ? q*q : 1 - 0.05*Math.max(0, Math.sin((w.t - 0.37)*14))*Math.exp(-(w.t - 0.37)*7);
      dummy.position.set(w.x + (w.bok || 0)*tl - Math.cos(w.ry)*w.rz*3*q, 2.4*q + lot - sink*6, w.z + Math.sin(w.ry)*w.rz*3*q); dummy.rotation.set(w.rx*q, w.ry, w.rz*fall, 'YXZ'); dummy.scale.set(vs, vs, vs); dummy.updateMatrix();
      put(w.key, dummy.matrix, g.ph, g.am*(1 - q), 0, 0, 0, 0, 0, g.seed, 1, 0.5, Math.min(1, w.t*3));
      continue; }
    const dead = w.fall > 0 ? 0.04 : 0.075 + 0.92*f, s = Math.min(1, w.t*5);
    dummy.position.set(w.x, w.fall - sink*22, w.z); dummy.rotation.set(0, w.ry, 0, 'XYZ'); dummy.scale.set(vs, vs, vs); dummy.updateMatrix();
    const i = put(w.key, dummy.matrix, g.l, g.r, g.st, 0, w.rz*s, w.rx*s, -0.5*s, g.seed, 1, 1, dead), r = units[w.key]; if (i < 0 || !r.tur) continue;
    if (!w.off){ const y = Math.max(0, w.up*w.t - 90*w.t*w.t)/vs, on = y > 0 ? 0 : 1; putTur(w.key, i, dummy.matrix, w.ta + w.spin*0.06*Math.min(1, w.t), w.rz*s + (y > 0 ? y*0.02 : w.tilt), w.rx*s, -0.5*s + y - 0.2*on, 0, 0, -0.13*s, 0); continue; }
    // zerwana wieża: lot po łuku z koziołkiem i twarde lądowanie
    const G = 95, h0 = r.piv[1]*vs, h1 = Math.cos(w.tilt) < 0 ? TURH[w.type]*vs*0.82 : 0.4, T = (w.up + Math.sqrt(w.up*w.up + 4*G*(h0 - h1)))/(2*G), t = Math.min(w.t, T), q = t/T;
    if (w.t >= T && !w.hit){ w.hit = 1; puff(w.x + w.vx*T, 3, w.z + w.vz*T, { s0: 12, s1: 44, life: 1.2, a: 0.4, tone: DUST, vy: 8 }); chunk(w.x + w.vx*T, 4, w.z + w.vz*T, 40, 50, 0.7); }
    if (t < T && Math.random() < dt*30) puff(w.x + w.vx*t, h0 + w.up*t - G*t*t, w.z + w.vz*t, { s0: 5, s1: 15, life: 0.8, a: 0.5, tone: 0.06, heat: 0.9, hl: 0.3, vy: 4, vx: 0 });
    dummy.position.set(w.x + r.piv[0]*Math.cos(w.ry)*vs + w.vx*t, h0 + w.up*t - G*t*t - sink*22, w.z - r.piv[0]*Math.sin(w.ry)*vs + w.vz*t); dummy.rotation.set((w.tilt + w.flip)*q, w.ry + w.ta + w.spin*t, 0.12*q, 'YXZ'); dummy.updateMatrix();
    r.tur.setMatrixAt(i, dummy.matrix); put4(r.ta, i, 0, 0, -0.16*q, 0);
  }
  wrecks.length = nw;
}
/* ŚLADY WYPRAWY na jednostkach: elita i boss mają czerwony krąg, osłona niebieski,
   leczony żołnierz zielone iskry. Płonący pas napalmu pali się naprawdę.          */
function krFx(u, p, foot, d, dt){
  if (u.boss) ring(u.x, u.y, 46 + 3*Math.sin(time*4), 1.5, 0.3, 0.16); else if (u.elite) ring(u.x, u.y, 13 + d.sz, 1.2, 0.35, 0.12);
  if (u.boss && S.kr.boss && S.kr.boss.open > 0) ring(u.x, u.y, 58 + 6*Math.sin(time*9), 1.7, 1.2, 0.25);      // odsłonięty: teraz bierze więcej
  if (p && S.kr.shield > 0) ring(u.x, u.y, 12 + d.sz + Math.sin(time*7 + u.x)*1.5, 0.3, 0.8, 1.6);
  if (p && S.rally > 0 && Math.random() < dt*3) spark(u.x + R(-6, 6), 3, u.y + R(-5, 5), { vy: R(20, 44), life: 0.45, s: 3, c: 0xffc850, k: 3 });
  if (!p && u.ogT > 0) fireAt(u.x + R(-0.4, 0.4)*d.sz, u.air ? HELI_H : foot ? 5 : 9, u.y + R(-0.3, 0.3)*d.sz, (foot ? 3.4 : 4.6 + d.sz*0.16)*Math.min(1, 0.5 + u.ogT), dt*(foot ? 1.1 : 1.7));      // płonie
  if (!p && u.nmT > 0){ const r = 10 + d.sz*1.15, k = Math.min(1, u.nmT); ring(u.x, u.y, r, 1.7*k, 1.35*k, 0.2*k); ring(u.x, u.y, r*0.55 + 1.5*Math.sin(time*8), 1.5*k, 1.1*k, 0.15*k); }      // namierzony: dwa żółte okręgi, jak celownik
  if (u.zar > 0){ u.zar -= dt; if (!(u.ogT > 0)) fireAt(u.x + R(-0.4, 0.4)*d.sz, foot ? 6 : 10, u.y + R(-0.3, 0.3)*d.sz, foot ? 3.6 : 4.6, dt*1.5*Math.min(1, u.zar*2)); }      // świeżo oblany ogniem
  if (u.healT > 0){ u.healT -= dt; if (Math.random() < dt*2.4) spark(u.x + R(-6, 6), R(8, 16), u.y + R(-4, 4), { f: 4, vy: R(20, 32), life: 0.9, s: 8, c: 0x50ff98, k: 1.6 }); }
}
function syncKr(dt){ if (!S.kr) return;
  for (const f of S.kr.fires){ if (f.wait > 0) continue; for (let i = 0; i < 3; i++) fireAt(f.x + R(-0.8, 0.8)*f.r, 2, f.y + R(-0.6, 0.6)*f.r, 9*Math.min(1, f.t), dt*1.4); glow(f.x, f.y, f.r*2, 0xff7a30, 0.5*Math.min(1, f.t)); }
  if (S.kr.boss && !S.kr.boss.dead){ const u = S.kr.boss.u, k = u.hp/u.maxHp; if (k < 0.55) fireAt(u.x, u.air ? HELI_H + 10 : 22, u.y, 5 + 6*(1 - k), dt); }
}
/* OSŁONA BASTIONU: na progu zamyka bramy i przez kilka sekund mur prawie nic nie czuje. Był tu pierścień na ziemi
   wokół twierdzy, ale wypalał się na piasku do bieli i leżał na naszych żołnierzach, więc wyglądał jak efekt wokół
   nich (gracz 24.12.2026: „co to za biały ring”). Teraz świecą same mury (surface3d FOSL): najmocniej na starcie,
   potem coraz słabiej, a przez ostatnią sekundę mrugają. Co w nie trafi, odbija się błękitną iskrą zamiast ognia. */
let trafN = 0;
const podOslona = (x, z) => { const b = S.bastion; return b.shield > 0 && !b.dead && bastion && bastion.g && x > b.x - 16 && x < b.x + 30 && Math.abs(z - b.y) < bastion.md.half + 12; };
function oslonaMuru(b, md, dt){
  const u = matFort.userData, on = b.shield > 0 && !b.dead, f = on ? Math.min(1, b.shield/(S.kr ? RB.MUR.oslona : WAR.SHIELD)) : 0;
  const cel = on ? (0.42 + 0.58*f)*(b.shield < 1 ? 0.72 + 0.28*Math.cos(b.shield*18.85) : 1) : 0; u.uOsl.value += (cel - u.uOsl.value)*Math.min(1, dt*10); if (!on && u.uOsl.value < 0.01) u.uOsl.value = 0;
  for (const q of u.uTraf.value) if (q.w < 1) q.w = Math.min(1, q.w + dt/0.55);
  const k = u.uOsl.value; if (k > 0) for (let i = -2; i <= 2; i++) glow(b.x - 16, b.y + i*md.half*0.42, 54, 0x2fb0ff, 0.16*k);      // chłodny odblask tuż pod murem
}
// pocisk w osłonę: błysk na murze, krąg w shaderze i iskry lecące tam, skąd przyszedł strzał; m 0–1 — siła trafienia
function odbicie(z, ux, uz, m){
  const x = S.bastion.x - 5, h = R(9, 21); matFort.userData.uTraf.value[trafN++ % 6].set(x + 4, h, z, 0);
  spark(x, h, z, { life: 0.10, s: 15 + 17*m, c: 0x4ac4ff, k: 1.7, f: 1 });
  for (let i = 0, n = 3 + Math.round(4*m); i < n; i++) spark(x, h, z, { vx: -ux*R(70, 170), vz: -uz*R(70, 170) + R(-55, 55), vy: R(5, 75), g: 130, life: R(0.22, 0.45), s: 2.2 + m, c: i % 3 ? 0x58ccff : 0xd6f4ff, k: 3 });
  if (m > 0.4) lreq.push({ x: x - 8, h, z, range: 90, color: 0x58ccff, k: 1.1*m, prio: 1.35 });
}
function syncBastion(dt){
  syncKr(dt);
  const b = S.bastion, plan = wavePlan();
  const kind = (plan && plan.length === 0 && !b.target) ? '' : (b.target ? 'f' : 'o');
  const half = Math.max(60, corridorHalf(b.x)), key = kind + (kind === 'f' ? Math.max(130, Math.round(half/8)*8) : '');
  if (!bastion || bastion.key !== key){
    if (bastion && bastion.g) scene.remove(bastion.g);
    bastion = { key, g: null };
    if (kind){
      const md = kind === 'f' ? fortressModel(half) : outpostModel();
      bastion.md = md; bastion.g = new THREE.Group(); bastion.lit = mesh(md.lit, matFort); bastion.glow = new THREE.Mesh(md.glow, matGlow);
      bastion.g.add(bastion.lit, bastion.glow); bastion.guns = md.guns.map(q => { const m = mesh(fortGun(), matFort); m.position.set(...q); m.rotation.y = Math.PI; bastion.g.add(m); return m; }); scene.add(bastion.g);
    }
  }
  if (!bastion.g) return;
  const md = bastion.md, X = b.x, Z = b.y;
  bastion.g.position.set(X, 0, Z);
  bastion.lit.material = b.dead ? matOff : matFort; bastion.glow.visible = !b.dead;
  oslonaMuru(b, md, dt);
  if (b.dead){ for (const [fx, fh, fz] of md.fires) fireAt(X + fx, fh, Z + fz, 11, dt); return; }
  for (const m of bastion.guns) m.rotation.y = turn(m.rotation.y, b.ax != null && b.cd > 0 ? Math.atan2(-(b.ay - Z - m.position.z), b.ax - X - m.position.x) : Math.PI + Math.sin(time*0.3 + m.position.z)*0.5, dt*2.2);
  for (const [lx, lh, lz, lr, lc, lk] of md.lights) lamp(X + lx, lh, Z + lz, lr, lc, lk*(0.9 + 0.1*Math.sin(time*4 + lx))*0.8, 1.0);
  for (const [sx, sh, sz] of md.smoke) if (Math.random() < dt*5) puff(X + sx, sh, Z + sz, { s0: 12, s1: 52, life: 4.2, a: 0.5, tone: 0.075, vy: R(18, 28), vx: R(2, 8) });
  glow(X + 60, Z, 520, 0xb02016, 0.36*night);                // czerwona łuna nad ich stroną pola
  if (b.target) for (const [i, dz] of [[0, -(md.half - 10)], [1, 0], [2, md.half - 10]]) searchlight(X + 10, 50, Z + dz, Math.PI + Math.sin(time*0.38 + i*2.1)*0.6, 0.17, 330, 0xff9a80);
  if (b.target){ const hf = Math.max(0, b.hp/b.maxHp), n = md.fires.length;
    for (let i = 0; i < n; i++) if (1 - hf > (i + 0.6)/(n + 0.6)) fireAt(X + md.fires[i][0], md.fires[i][1], Z + md.fires[i][2], 9, dt); }
}
/* Rozkazy w powietrzu: samoloty, skoczkowie na spadochronach, spadająca głowica.
   Symulacja trzyma tylko pozycje i czasy (orders.js) — wysokość jest z obrazu. */
const ALT = 150, MIS_T = 1.25;
function syncAir(dt){
  const n = { p: 0, e: 0 }; let nm = 0, np = 0;
  for (const q of (S.planes || [])){
    if (n[q.side] >= 4) continue;
    const dir = q.v > 0 ? 1 : -1, bank = Math.sin(time*2 + q.y)*0.08;
    dummy.position.set(q.x, ALT, q.y); dummy.rotation.set(bank, dir > 0 ? 0 : Math.PI, 0, 'XYZ'); dummy.scale.setScalar(1.45); dummy.updateMatrix();
    put('plane' + q.side, dummy.matrix, 0, 0, 0, 0, 0, 0, 0, fr(q.y*0.37), 1, 0, 0); n[q.side]++;
    for (const s of [-1, 1]){ puff(q.x - dir*44, ALT - 1, q.y + s*5, { s0: 5, s1: 14, life: 0.7, a: 0.20, tone: 0.75, vy: 0, vx: 0, heat: 0.8, hl: 0.10 }); spark(q.x - dir*46, ALT - 1, q.y + s*5, { life: 0.05, s: 12, c: 0xffb060, k: 3 }); }
  }
  for (const k of (S.strikes || [])){
    const c = k.side === 'p' ? [2.0, 1.4, 0.4] : [2.4, 0.4, 0.25], pulse = 0.6 + 0.4*Math.sin(time*12);
    ring(k.x, k.y, k.r*(k.kind === 'glowica' ? 1 : 0.55)*(1 + 0.5*Math.max(0, k.t)/(k.T || 1)), c[0]*pulse, c[1]*pulse, c[2]*pulse);
    if (k.kind !== 'glowica' || k.t > MIS_T || nm >= 3) continue;
    const h = 20 + 900*Math.max(0, k.t)/MIS_T;
    dummy.position.set(k.x, h, k.y); dummy.rotation.set(0, time*3, 0); dummy.scale.setScalar(1.3); dummy.updateMatrix();
    for (const q of air.m) q.setMatrixAt(nm, dummy.matrix); nm++;
    for (let i = 0; i < 2; i++) puff(k.x + R(-4, 4), h + 104, k.y + R(-4, 4), { vy: R(20, 60), life: R(0.5, 1), s0: 16, s1: 40, a: 0.7, heat: 1.2, hl: 0.5, tone: 0.4 });
    lamp(k.x, 30, k.y, 260, 0xffb060, 1.4, 2);
  }
  for (const d of (S.drops || [])){
    if (np >= 40 || d.t < 0) continue;
    const f = Math.max(0, 1 - d.t/DROP_FALL), sway = Math.sin(time*2.6 + d.x)*0.16*f;
    dummy.position.set(d.x + sway*30, f*ALT, d.y); dummy.rotation.set(0, 0, sway); dummy.scale.setScalar(1.4); dummy.updateMatrix(); paras.setColorAt(np, col.set(d.side ? 0xff7a66 : 0xffffff)); paras.setMatrixAt(np++, dummy.matrix);
    put(d.side ? 'infe' : 'infp', dummy.matrix, time*2 + d.x, 0.16, 0, 0, 0.35, 0, 0, fr(d.x*0.31 + d.y*0.17), 1, 0, 0);
  }
  for (const k of air.m){ k.count = nm; k.instanceMatrix.needsUpdate = true; }
  paras.count = np; paras.instanceMatrix.needsUpdate = true; if (paras.instanceColor) paras.instanceColor.needsUpdate = true;
  if (S.hqShield > 0 && S.hq) ring(S.hq.x, S.hq.y, 100 + 8*Math.sin(time*6), 0.5, 1.3, 2.2);
  if (S.rally > 0) for (const u of S.units) if (u.side === 'p' && Math.random() < dt*3) spark(u.x + R(-4, 4), 3, u.y + R(-4, 4), { vy: R(16, 34), life: 0.5, s: 3.4, c: 0xffe08a, k: 3.4 });
}
function syncField(dt){
  /* RUDA JAKO PLANTACJA: grządka 3×3. Kryształów stoi tyle, ile żyła ma zasobów,
     i wschodzą po kolei (każda kratka w innej kolejności) — wydobycie widać jako
     przerzedzanie, odrost jako dorastanie. Ścianki odbijają niebo i żarzą się od
     środka; każdy kryształ ma trochę inny odcień bursztynu.                     */
  let n = 0, np = 0;
  if (S.grid) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++){
    const cell = S.grid[r] && S.grid[r][c]; if (!cell || !cell.seam || cell.b || np >= 64) continue;
    const f = Math.max(0, Math.min(1, cell.ore/BAL.ORE_MAX)), x = BASE_X + (c + 0.5)*CELL, z = BASE_Y + (r + 0.5)*CELL, seed = c*7 + r*13;
    dummy.position.set(x, 0.3, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    plotMesh.setMatrixAt(np, dummy.matrix); plotGlow.setMatrixAt(np, dummy.matrix); plotGlow.setColorAt(np, col.setScalar(0.35 + 0.65*f)); np++;
    for (let i = 0; i < 9; i++){
      const order = (i*4 + seed*5) % 9, g = Math.max(0, Math.min(1, f*9 - order));       // ile ten kryształ już urósł
      if (g <= 0.02) continue;
      const jx = ((i*37 + seed*11) % 10)/10 - 0.5, jz = ((i*53 + seed*17) % 10)/10 - 0.5, sz = 1.3 + ((i*29 + seed*3) % 10)/13, hue = ((i*61 + seed*7) % 10)/10;
      dummy.position.set(x - 14 + (i % 3)*14 + jx*5, 1.6, z - 14 + ((i/3) | 0)*14 + jz*5);
      dummy.rotation.set(jz*0.5, i*1.7 + seed, jx*0.5); dummy.scale.set(sz*(0.6 + 0.4*g), sz*g*1.2, sz*(0.6 + 0.4*g)); dummy.updateMatrix();
      const v = (0.62 + 0.38*g)*(0.95 + 0.05*Math.sin(time*2.4 + i + seed));
      oreMesh.setMatrixAt(n, dummy.matrix); oreMesh.setColorAt(n, col.setRGB(v, v*(0.80 + 0.24*hue), v*(0.55 + 0.75*hue))); n++;
    }
    lamp(x, 8, z, 66, 0xffb030, (0.3 + 0.7*f)*(0.9 + 0.1*Math.sin(time*2 + c)), 0.5);
    if (f > 0.3 && Math.random() < dt*0.9*f) spark(x + R(-16, 16), R(8, 14), z + R(-16, 16), { vy: R(4, 10), life: R(0.5, 1.1), s: 5, c: 0xffd070, k: 2.6, f: 1 });   // refleksy na dojrzałej uprawie
  }
  // BOGATE ZŁOŻA przy celach: kępa większych, fioletowych kryształów po południowej stronie drogi
  let rn = 0;
  for (const q of SECT){
    if (!q.oreMax || rn >= 4*RICH) continue;
    const p = fieldPos(q), f = Math.max(0, Math.min(1, q.ore/q.oreMax));
    for (let i = 0; i < RICH; i++){
      const g = Math.max(0, Math.min(1, f*RICH - (i*13) % RICH)); if (g <= 0.02) continue;
      const a = i*2.39996, d = Math.sqrt((i + 0.6)/RICH), sz = 1.5 + ((i*29) % 10)/9*(1.2 - d*0.7), hue = ((i*61) % 10)/10;
      dummy.position.set(p.x + Math.cos(a)*d*58, 0.4, p.y + Math.sin(a)*d*25); dummy.rotation.set(Math.sin(a)*0.22*d, i*1.7, -Math.cos(a)*0.22*d); dummy.scale.set(sz*(0.6 + 0.4*g), sz*g*1.35, sz*(0.6 + 0.4*g)); dummy.updateMatrix();
      const v = (0.75 + 0.25*g)*(0.94 + 0.06*Math.sin(time*2 + i));
      richMesh.setMatrixAt(rn, dummy.matrix); richMesh.setColorAt(rn, col.setRGB(v*(0.85 + 0.35*hue), v*(0.8 + 0.4*hue), v)); rn++;
    }
    lamp(p.x, 12, p.y, 120, 0xa050ff, (0.35 + 0.65*f)*(0.9 + 0.1*Math.sin(time*2 + p.x)), 0.7);
    if (q.dig && Math.random() < dt*5) puff(p.x + R(-22, 22), 5, p.y + R(-10, 10), { s0: 6, s1: 24, life: 1.6, a: 0.32, tone: DUST, vy: R(8, 15) });      // szyb pracuje
    if (f > 0.1 && Math.random() < dt*3*f) spark(p.x + R(-50, 50), R(8, 18), p.y + R(-20, 20), { vy: R(5, 12), life: R(0.5, 1.2), s: 5, c: 0xc890ff, k: 2.8, f: 1 });
  }
  richMesh.count = rn; richMesh.instanceMatrix.needsUpdate = true; if (richMesh.instanceColor) richMesh.instanceColor.needsUpdate = true;
  oreMesh.count = n; oreMesh.instanceMatrix.needsUpdate = true; if (oreMesh.instanceColor) oreMesh.instanceColor.needsUpdate = true;
  plotMesh.count = plotGlow.count = np; plotMesh.instanceMatrix.needsUpdate = plotGlow.instanceMatrix.needsUpdate = true; if (plotGlow.instanceColor) plotGlow.instanceColor.needsUpdate = true;
  // cele na drogach: budowla danego rodzaju obok traktu + flaga w barwie właściciela
  const key = (S.mission ? S.mission.id : '-') + SECT.map(q => q.kind + Math.round(q.x) + ',' + Math.round(objZ(q))).join('|');
  if (key !== objKey){
    objKey = key; objs.length = 0;
    for (const c of [...objGroup.children]) objGroup.remove(c);
    for (const q of SECT){
      const md = objectiveModel(q.kind || 'sztab'), g = new THREE.Group();
      g.add(mesh(md.lit, matLit), new THREE.Mesh(md.glow, matGlow)); g.position.set(q.x, 0, objZ(q)); objGroup.add(g); objs.push(md);
    }
  }
  n = 0;
  for (const q of SECT){
    if (n >= 16) break;
    const z = objZ(q), c = q.own === 1 ? 0x2f7fe8 : q.own === -1 ? 0xd8301f : 0xc8ccd0;
    if (objs[n]) for (const [lx, lh, lz, lr, lc, lk] of objs[n].lights) lamp(q.x + lx, lh, z + lz, lr, lc, lk*(q.own === -1 ? 0.5 : 1), 0.7);
    dummy.position.set(q.x, 0, z); dummy.rotation.set(0, Math.sin(time*1.4 + n)*0.12, 0); dummy.scale.set(1.35, 1.35, 1.35); dummy.updateMatrix();
    flags.setMatrixAt(n, dummy.matrix); flags.setColorAt(n, col.set(c)); n++;
    if (q.own) lamp(q.x, 14, z, 110, q.own === 1 ? 0x4a98ff : 0xff4030, 0.9, 0.8);
  }
  flags.count = n; flags.instanceMatrix.needsUpdate = true; if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
  /* ZRZUT: skrzynia spada na spadochronie (kwadratowo — najpierw szybko, potem
     miękko), czasza po lądowaniu opada, a zielony dym i latarnia mówią z daleka,
     na której drodze leży.                                                      */
  let nc = 0;
  for (const c of (S.crates || [])){
    if (nc >= 6) break;
    const fall = Math.max(0, 1 - c.t/CRATE_FALL), land = c.t - CRATE_FALL, sway = Math.sin(time*2.3 + c.x)*0.14*fall;
    dummy.position.set(c.x + sway*60, fall*fall*300, c.y); dummy.rotation.set(0, 0.5, sway); dummy.scale.set(1.2, 1.2, 1.2); dummy.updateMatrix();
    crateLit.setMatrixAt(nc, dummy.matrix); crateGlow.setMatrixAt(nc, dummy.matrix);
    const cs = land < 0 ? 1 : Math.max(0.001, 1 - land/1.3);
    dummy.scale.set(1.2*(land < 0 ? 1 : 1 + (1 - cs)*0.5), 1.2*cs, 1.2*(land < 0 ? 1 : 1 + (1 - cs)*0.5)); dummy.updateMatrix(); crateChute.setMatrixAt(nc, dummy.matrix);
    const pulse = 0.6 + 0.4*Math.sin(time*5.5);
    if (land >= 0){
      ring(c.x, c.y, 26 + 10*pulse, 0.3*pulse, 1.6*pulse, 0.6*pulse);
      if (Math.random() < dt*6) puff(c.x + 8, 12, c.y + 6, { s0: 7, s1: 34, life: R(2, 3.2), a: 0.5, tone: [0.16, 0.62, 0.24], vy: R(24, 36), vx: R(4, 10) });
    }
    nc++;
  }
  crateLit.count = crateGlow.count = crateChute.count = nc;
  crateLit.instanceMatrix.needsUpdate = crateGlow.instanceMatrix.needsUpdate = crateChute.instanceMatrix.needsUpdate = true;
  // ZAWAŁ na cichej drodze: stoi, póki wróg go nie przebije (twists.js)
  const quiet = S.quiet && S.quiet.length ? S.quiet[0] : -1;
  if (quiet >= 0 && S.state !== 'menu'){
    if (!barrG){ const BM = barricadeModel(); barrG = new THREE.Group(); barrG.add(mesh(BM.lit, matLit), new THREE.Mesh(BM.glow, matGlow)); scene.add(barrG); }
    const b = barrPos(quiet), k = Math.max(0.8, roadHalf(b.x)/44);
    barrG.visible = true; barrG.position.set(b.x, 0, b.y); barrG.scale.set(1.25, 1.25, k);
    const bl = time % 1.2 < 0.6 ? 1 : 0.25;
    for (const s of [-1, 1]) lamp(b.x, 20, b.y + s*38*k, 80, 0xff4030, 0.8*bl, 0.7);
  } else if (barrG) barrG.visible = false;
  // FLARA nad frontem: jasne, ciepłe światło, które wolno opada i gaśnie
  if (S.flare){ const f = S.flare, a = Math.min(1, f.t/0.5)*Math.max(0, 1 - Math.max(0, f.t - (f.life - 1.5))/1.5), h = 170 - f.t*16;
    lreq.push({ x: f.x, h, z: f.y, range: 560, color: 0xfff0cc, k: 1.7*a, prio: 6 });
    glow(f.x, f.y, 420, 0xffe9c0, 0.42*a*night);
    spark(f.x + Math.sin(time*3)*4, h, f.y, { life: 0.07, s: 34, c: 0xfff6e0, k: 5*a, f: 1 });
    if (Math.random() < dt*14) puff(f.x, h + 4, f.y, { s0: 5, s1: 22, life: 1.8, a: 0.35, tone: 0.7, vy: R(4, 10) });
    if (Math.random() < dt*20) spark(f.x + R(-3, 3), h - 2, f.y + R(-3, 3), { vy: R(-30, -8), vx: R(-10, 10), life: R(0.4, 0.9), s: 2.4, c: 0xffd890, k: 3 }); }
  // harvestery
  for (const h of S.harv){
    const q = h._v || (h._v = { x: h.x, y: h.y, a: h.ang || 0, l: 0, r: 0, st: 0, drum: 0, w: 0, seed: Math.random(), p: 0, pv: 0, v: 0 }), a = -(h.ang || 0), ca = Math.cos(a), sa = Math.sin(a);
    if (dt > 0){ const f = (h.x - q.x)*ca - (h.y - q.y)*sa, w = turn(0, a - q.a, 1), v = f/dt; q.l += f - w*4.5; q.r += f + w*4.5; q.st += (Math.max(-0.5, Math.min(0.5, 13*w/Math.max(0.3, Math.abs(f)))) - q.st)*Math.min(1, dt*8);
      q.w += ((h.state === 'mining' ? 9 : 0) - q.w)*Math.min(1, dt*3); q.drum -= q.w*dt; q.pv += (-90*q.p - 9*q.pv + (Math.max(-60, Math.min(60, v)) - q.v)*0.9 + (h.state === 'mining' ? R(-5, 5) : 0))*Math.min(dt, 0.04); q.p += q.pv*Math.min(dt, 0.04); q.v += (Math.max(-60, Math.min(60, v)) - q.v)*Math.min(1, dt*4); }
    q.x = h.x; q.y = h.y; q.a = a;
    dummy.position.set(h.x, 0.2, h.y); dummy.rotation.set(0, a, 0, 'XYZ'); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    put(h.load > 0 ? 'harvf' : 'harv', dummy.matrix, q.l, q.r, q.st, q.drum, q.p, 0, 0, q.seed, h.flash > 0 ? 1 + h.flash : 1, 0, 0);
    if (h.flash > 0 && Math.random() < dt*20) spark(h.x + R(-6, 6), R(4, 12), h.y + R(-4, 4), { vy: R(10, 40), vx: R(-30, 30), life: 0.25, s: 2.6, c: 0xffe0a0, k: 5, g: 120 });
    if (h.state === 'mining'){ if (Math.random() < dt*12) spark(h.x + R(-4, 4), 3, h.y + R(-4, 4), { vy: R(16, 40), vx: R(-16, 16), life: 0.35, s: 2.6, c: 0xffd060, k: 4, g: 110 }); if (Math.random() < dt*4) puff(h.x + R(-6, 6), 4, h.y + R(-6, 6), { s0: 5, s1: 18, life: 1.1, a: 0.32, tone: [0.55, 0.38, 0.16], vy: R(6, 12) }); }
  }
  // linia frontu
  frontWall.visible = !S.bastion.dead && S.state !== 'menu';
  if (frontWall.visible){
    const ch = corridorHalf(S.frontX), y0 = roadCount() < 2 ? roadY(0, S.frontX) : LANE_Y;
    frontWall.position.set(S.frontX, 0.4, y0); frontWall.scale.set(1, 11 + 1.5*Math.sin(time*5), ch*2);
    for (let i = -2; i <= 2; i++) glow(S.frontX, y0 + i*ch*0.4, 26, 0xff3a26, 0.16*night);
  }
}
/* POCISK Z ARMATY: czołg, kolos i postawione działo. Lecąca kreska żaru z jasnym czubem i cienkim śladem, a nie rakieta
   z dymem: po samym locie widać, kto strzelał. Kolos wypuszcza dwa, jeden za drugim, bo ma dwie lufy.                  */
function pociskArmaty(p, x, h, z, G, dt){
  const X = p._px ?? x, Z = p._pz ?? z, D = Math.hypot(x - X, z - Z); p._px = x; p._pz = z; if (D < 0.01 || D > 120) return;
  const ux = (x - X)/D, uz = (z - Z)/D, k = (p.src === 'kolos' ? 1.25 : 1)*(p.burz ? 1.5 : 1)*G, c = p.side === 'p' ? 0x8fd0ff : 0xff8a5a;
  for (const [o, b] of p.src === 'kolos' ? [[0, 3], [-46, -3]] : [[0, 0]]){ const a = x + ux*o - uz*b, q = z + uz*o + ux*b; if (o && p._m && Math.hypot(a - p._m[3], q - p._m[4]) < 30) continue;
    belki.push([a - ux*52*k, h, q - uz*52*k, a - ux*8, h, q - uz*8, 3*k, c, 2.6]); belki.push([a - ux*22*k, h, q - uz*22*k, a, h, q, 3.6*k, 0xffd890, 5.5]);
    spark(a, h, q, { life:0.05, s:9*k, c:0xffe6b0, k:4.6 }); }
  p._dr = (p._dr || 0) + D; for (let i = 0; i < 6 && p._dr > 13; i++){ p._dr -= 13; const f = Math.random(); puff(X + (x - X)*f - ux*10, h + R(-1, 1), Z + (z - Z)*f - uz*10, { s0:2.5*k, s1:9*k, life:R(0.35, 0.6), a:0.3, tone:0.7, vy:3, vx:0 }); }
  lreq.push({ x, h, z, range:95*k, color:0xffb870, k:1.1, prio:1.3 });
}
function syncShots(dt){
  /* SMUGI. Symulacja zgłasza strzał jako odcinek lufa→cel, który żyje ułamek sekundy.
     Scena robi z niego pocisk: krótka, jasna belka LECI po tym odcinku ze stałą
     prędkością, a w celu zostawia iskry i kurz. Pod spodem zostaje blady ślad całej
     linii, żeby dało się przeczytać, kto do kogo strzela.                        */
  for (const t of S.tracers){
    if (t._s) continue; t._s = 1; if (t.flame && podOslona(t.x2, t.y2)) odbicie(t.y2 + R(-9, 9), 1, 0, 0.5); if (smugaBroni(t)) continue;
    if (t.flame){                                                            // miotacz: strumień ognia, nie smuga
      const m = t.by && t.by._mz, ax = m ? m[0] : t.x1, ay = m ? m[1] : 11, az = m ? m[2] : t.y1, L = Math.hypot(t.x2 - ax, t.y2 - az) || 1, fx = (t.x2 - ax)/L, fz = (t.y2 - az)/L;
      for (let i = 0; i < 4; i++){ const f = i/4; puff(ax + fx*L*0.55*f, ay, az + fz*L*0.55*f, { s0: 5 + 5*f, s1: 20 + 12*f, life: R(0.26, 0.42), a: 0.8, heat: 1.3, hl: 0.95, tone: 0.05, vx: fx*L*1.5 + R(-8, 8), vz: fz*L*1.5 + R(-8, 8), vy: R(-6, 8), drag: 1.5 }); }
      lreq.push({ x: (t.x1 + t.x2)/2, h: 12, z: (t.y1 + t.y2)/2, range: 110, color: 0xff8030, k: 1.3, prio: 1.35 }); if (Math.random() < 0.12) mark({ c: 2, x: t.x2, y: t.y2, r: 16, a: 0.5, ang: R(0, 6.28), life: 30 });
      continue; }
    let x1 = t.x1, z1 = t.y1, h1 = 9.5; const w = t.w || 1, q = Math.hypot(t.x2 - x1, t.y2 - z1) || 1, ux = (t.x2 - x1)/q, uz = (t.y2 - z1)/q;
    // strzał z działa bunkra albo baszty: smuga i błysk zaczynają się przy lufie
    let gun = null; if (S.bastion && x1 === S.bastion.x && z1 === S.bastion.y && bastion && bastion.guns && bastion.guns.length){ let bd = 1e9; for (const m of bastion.guns){ const e = Math.hypot(t.x2 - x1 - m.position.x, t.y2 - z1 - m.position.z); if (e < bd){ bd = e; gun = [x1 + m.position.x, m.position.y + 7, z1 + m.position.z, 38]; } } }
    else if (t.by && t.by._mz){ const m = t.by._mz; x1 = m[0]; h1 = m[1]; z1 = m[2]; }
    else for (const [b, v] of bviews) if (b.x === x1 && b.y === z1){ gun = v.md.piv ? [v.g.position.x + v.md.piv[0], v.md.piv[1] + 4, v.g.position.z + v.md.piv[2], 22] : [x1, v.md.h*0.6, z1, 8]; break; }
    if (gun){ x1 = gun[0] + ux*gun[3]; z1 = gun[2] + uz*gun[3]; h1 = gun[1]; spark(x1, h1, z1, { life: 0.07, s: 20 + gun[3]*0.8, c: 0xffd890, k: 3.4, f: 1 }); lreq.push({ x: x1, h: h1, z: z1, range: 110, color: 0xffc070, k: 1.2, prio: 1.4 }); }
    smuga({ x1, z1, x2: t.x2, z2: t.y2, h1, L: 40 + w*16, w: 0.8 + w*0.5, c: t.c, isk: 3 });
  }
  let n = 0;
  // wstęgi i promienie z tej klatki (medyk, celownik snajpera): gotowe odcinki, bez lotu
  for (const b of belki){ if (n >= MAXT*0.7) break; const L = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]); if (L < 0.2) continue;
    dummy.position.set(b[0], b[1], b[2]); dummy.lookAt(b[3], b[4], b[5]); dummy.scale.set(b[6], b[6], L); dummy.updateMatrix(); tracers.setMatrixAt(n, dummy.matrix); tracers.setColorAt(n, col.set(b[7]).multiplyScalar(b[8])); n++; }
  belki.length = 0;
  const seg = (q, a, b, wid, gain) => {
    if (n >= MAXT || b - a < 0.5) return;
    const ux = (q.x2 - q.x1)/q.d, uz = (q.z2 - q.z1)/q.d, H = s => q.h1 + (6 - q.h1)*s/q.d;
    dummy.position.set(q.x1 + ux*a, H(a), q.z1 + uz*a); dummy.lookAt(q.x1 + ux*b, H(b), q.z1 + uz*b);
    dummy.scale.set(wid, wid, b - a); dummy.updateMatrix(); tracers.setMatrixAt(n, dummy.matrix);
    col.set(q.c).lerp(_warm, 0.45).multiplyScalar(gain); tracers.setColorAt(n, col); n++;
  };
  for (let i = streaks.length - 1; i >= 0; i--){
    const q = streaks[i]; q.t += dt;
    if (q.t >= q.dur || q.d < 1){ streaks.splice(i, 1); continue; }
    const f = q.t/q.dur; let raw = f*(q.d + q.L);
    if (q.kreska){ const e = (1 - f)*(1 - f); raw = q.d; seg(q, 0, q.d, q.w*(1.1 - 0.7*f), 9*e); seg(q, 0, q.d, q.w*(2.6 + 1.6*f), 1.1*e); }      // snajper: cała linia naraz, gaśnie powoli
    else { const head = Math.min(q.d, raw), tail = Math.max(0, raw - q.L);
      seg(q, 0, q.d, q.w*0.4, 0.34*(1 - f));                                  // blady ślad całej linii
      seg(q, tail, head, q.w*1.5, 1.2); seg(q, tail + (head - tail)*0.35, head, q.w*0.75, 7); }      // otoczka i rozżarzony rdzeń pocisku
    if (!q.hit && raw >= q.d){ q.hit = true;
      if (q.wyb) burst(q.x2, q.z2, q.wyb); if (q.fala) shocks.push({ x: q.x2, z: q.z2, r: q.fala*1.6, t: 0, dur: 0.34, c: [1.3, 0.95, 0.6] });
      if (podOslona(q.x2, q.z2)){ if (!q.wyb) odbicie(q.z2, (q.x2 - q.x1)/q.d, (q.z2 - q.z1)/q.d, Math.min(1, q.w*0.22)); continue; }
      for (let k = 0; k < q.isk; k++) spark(q.x2 + R(-2, 2), R(3, 8), q.z2 + R(-2, 2), { vx: R(-40, 40), vz: R(-26, 26), vy: R(16, 52), life: R(0.16, 0.32), s: 2 + q.w, c: 0xffe090, k: 4, g: 150 });
      spark(q.x2, 6, q.z2, { life: 0.05, s: 9 + q.w*6, c: 0xffd8a0, k: 2.6, f: 1 });
      if (Math.random() < q.kurz) puff(q.x2 + R(-3, 3), 4, q.z2 + R(-3, 3), { s0: 5, s1: 15 + q.w*3, life: R(0.5, 0.9), a: 0.34, tone: DUST, vy: R(8, 16) });
    }
  }
  tracers.count = n; tracers.instanceMatrix.needsUpdate = true; if (tracers.instanceColor) tracers.instanceColor.needsUpdate = true;
  for (const p of S.projs){
    const kula = !p.arc && (p.src === 'tank' || p.src === 'kolos'), shell = !kula && !!(p.spl || U[p.src].spl);
    let h = shell ? 24 : 12;
    if (p.arc && p.x0 != null){ const all = Math.hypot(p.tx - p.x0, p.ty - p.y0) || 1, f = Math.min(1, Math.hypot(p.x - p.x0, p.y - p.y0)/all); h = 9 + Math.sin(f*Math.PI)*(p.sztab ? 170 : 24) + (p.sztab ? 14*(1 - f) : 0); if (p.sztab){ spark(p.x, h, p.y, { life:0.06, s:11, c:0xffb060, k:3.6, f:1 }); if (Math.random() < dt*60) puff(p.x, h, p.y, { s0:5, s1:20, life:R(0.7, 1.2), a:0.45, tone:0.5, vy:4, heat:0.8, hl:0.1 }); glow(p.x, p.y, 34, 0xff8040, 0.28); } }   // granat leci lobem
    else if (shell){ if (p._d == null) p._d = Math.hypot(p.tx - p.x, p.ty - p.y) || 1; const f = 1 - Math.min(1, Math.hypot(p.tx - p.x, p.ty - p.y)/p._d); h = 22*(1 - f) + Math.sin(f*Math.PI)*p._d*0.16; }
    if (p.mark){ const pulse = 0.7 + 0.3*Math.sin(time*18); ring(p.tx, p.ty, 26, 2.6*pulse, 0.6*pulse, 0.25*pulse); }   // tu spadnie
    // pocisk wychodzi z lufy, nie ze środka jednostki: różnica rozpływa się na początku lotu
    if (p._m == null){ const m = p.by && p.by._mz; p._m = m ? [m[0] - p.x, m[1], m[2] - p.y, p.x, p.y] : 0; }
    let px = p.x, pz = p.y; if (p._m){ const m = p._m, q = Math.max(0, 1 - Math.hypot(p.x - m[3], p.y - m[4])/45); px += m[0]*q; pz += m[2]*q; h += (m[1] - h)*q; }
    if (p.g == null) p.g = p.by && p.by._v ? stopien(p.by) : 0; const G = 1 + 0.2*p.g;      // im mocniejszy oddział, tym większy pocisk, warkocz i wybuch
    if (kula){ pociskArmaty(p, px, h, pz, G, dt); continue; }
    spark(px, h, pz, { life: 0.05, s: (p.arc ? 7 : shell ? 15 : 12)*G, c: shell && !p.arc ? 0xfff0b0 : 0xffb060, k: 4.4 });
    if (!p.arc && !shell){                                                   // rakieta: płomień z dyszy i gęsty biały warkocz co kilka kroków
      const X = p._px == null ? px : p._px, Z = p._pz == null ? pz : p._pz, H = p._ph == null ? h : p._ph, D = Math.hypot(px - X, pz - Z), ux = D > 0.01 ? (px - X)/D : 1, uz = D > 0.01 ? (pz - Z)/D : 0; p._px = px; p._pz = pz; p._ph = h;
      if (D < 90){ belki.push([px - ux*15*G, h, pz - uz*15*G, px, h, pz, 1.9*G, 0xffc070, 5]); belki.push([px, h, pz, px + ux*7, h, pz + uz*7, 1.7*G, 0xd8dee6, 0.8]);
        p._dr = (p._dr || 0) + D; for (let i = 0; i < 6 && p._dr > 6; i++){ p._dr -= 6; const f = Math.random(); puff(X + (px - X)*f - ux*9, H + (h - H)*f + R(-1, 1), Z + (pz - Z)*f - uz*9, { solid: 1, s0: 5*G, s1: R(13, 18)*G, life: R(0.7, 1.2), a: 0.58, tone: 0.74, vy: R(1, 6), vx: 0, vz: R(-4, 4), heat: 1.05, hl: 0.10 }); } }
    } else if (!p.arc && Math.random() < dt*46) puff(px, h, pz, { s0: 5*G, s1: 14*G, life: 0.7, a: 0.36, tone: 0.6, vy: 3, vx: 0 });
    lreq.push({ x: px, h, z: pz, range: (shell ? 90 : 80)*G, color: 0xffa050, k: 0.8, prio: 1.2 });
  }
  if (S.booms && S.booms.length){ for (const b of S.booms) burst(b.x, b.y, b.n, b.c, b.k); S.booms.length = 0; }
  for (let i = burns.length - 1; i >= 0; i--){ const b = burns[i]; b.t -= dt; if (b.t <= 0){ burns.splice(i, 1); continue; } fireAt(b.x, 6, b.z, b.size*Math.min(1, 0.4 + b.t/4), dt*0.8); }
  for (let i = flashes.length - 1; i >= 0; i--){ const f = flashes[i]; f.t += dt; if (f.t >= f.dur){ flashes.splice(i, 1); continue; } lamp(f.x, f.h, f.z, f.range, f.color, f.k*(1 - f.t/f.dur), 3); }
}
// odłamki, odciski na ziemi, cienie chmur
function syncDebris(dt){
  let n = 0, w = 0;
  for (const d of debris){ d.t += dt; if (d.t >= d.life) continue; debris[w++] = d;
    d.vy -= 190*dt; d.x += d.vx*dt; d.y += d.vy*dt; d.z += d.vz*dt; if (d.y < 0.8){ d.y = 0.8; d.vy = -d.vy*0.3; if (d.vy < 6) d.vy = 0; d.vx *= 0.45; d.vz *= 0.45; d.w *= 0.4; }
    d.rx += d.w*dt; d.ry += d.w*0.7*dt; if (d.smoke && d.vy !== 0 && Math.random() < dt*34) puff(d.x, d.y, d.z, { s0: 4*d.s, s1: 12*d.s, life: 0.9, a: 0.55, tone: 0.07, heat: 0.9, hl: 0.3, vy: 4, vx: 0 });
    const k = Math.min(1, (d.life - d.t)*2)*d.s; dummy.position.set(d.x, d.y, d.z); dummy.rotation.set(d.rx, d.ry, 0); dummy.scale.set(k, k, k); dummy.updateMatrix(); chunks.setMatrixAt(n++, dummy.matrix); }
  debris.length = w; chunks.count = n; chunks.instanceMatrix.needsUpdate = true;
  // odciski przeliczamy cztery razy na sekundę — bledną minutami, nie klatkami
  for (const d of decals) d.t += dt;
  if ((decT -= dt) <= 0){ decT = 0.25; let k = 0; for (let i = decals.length - 1; i >= 0; i--) if (decals[i].t > decals[i].life) decals.splice(i, 1);
    for (const d of decals) putDecal(marks, k++, d, d.a*Math.min(1, (d.life - d.t)/Math.min(12, d.life*0.5)));
    marks.count = k; marks.instanceMatrix.needsUpdate = marks.dec.needsUpdate = true; }
  if (genv){ let nc = 0; for (const q of drift){ q.x += q.v*dt; if (q.x > genv.x + genv.w + 600) q.x = genv.x - 600; const br = 1 + 0.12*Math.sin(time*0.11 + q.ph);
    dummy.rotation.set(0, q.ph, 0); dummy.scale.set(q.r*2.4*br, 1, q.r*1.5*br); dummy.position.set(q.x, 1, q.z); dummy.updateMatrix(); clouds.setMatrixAt(nc++, dummy.matrix); }
    clouds.count = quality >= 1 ? nc : 0; clouds.instanceMatrix.needsUpdate = true; }
}

/* -------------------------------- KLATKA --------------------------------
   v: { sw, sh, zoom, yaw, pitch, gx, gy (punkt świata na środku ekranu), menu } */
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _l = new THREE.Vector3(), _t = new THREE.Vector3();
const mix3 = (c, a, b, d, nk, dk) => c.setRGB(a[0]*(1-nk-dk) + b[0]*nk + d[0]*dk, a[1]*(1-nk-dk) + b[1]*nk + d[1]*dk, a[2]*(1-nk-dk) + b[2]*nk + d[2]*dk);
// do pomiarów (?debug): stopień jakości, wywołania rysowania i trójkąty ostatniej klatki
export const info3d = () => ({ q: quality, w: iw, h: ih, cw, ch, ms: REG.ms, ...lastInfo });
export function setQuality(q){
  quality = q; const L = LV[q]; U3.uDet.value = q > 1 ? 1 : 0; renderer.shadowMap.enabled = sun.castShadow = L.sh > 0;
  if (L.sh && sun.shadow.mapSize.x !== L.sh){ sun.shadow.mapSize.setScalar(L.sh); if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (rtScene.samples !== L.ms){ rtScene.dispose(); rtScene.samples = L.ms; }
  matFinal.uniforms.uPost.value = L.post; iw = 0;
}
/* REGULACJA. Mierzy średnią klatkę z okna półtorej sekundy bez czterech najgorszych na sto, więc pojedyncze zacięcia (model,
   nowa fala, powrót z innej karty) się nie liczą. Do 23.12.2026 patrzyła na środkową, a ta nie widzi gubienia klatek: telefon,
   który opuszczał co trzecią, miał środkową 16,7 ms i dostawał jeszcze wyższą jakość („trochę muli”). Trzy zasady:
     · zejście musi POMÓC. Gdy po nim klatka trwa tyle samo, winny jest procesor albo telefon
       trzyma 30 klatek dla oszczędności baterii: obraz wraca i przez jakiś czas zostaje w spokoju,
     · gdy jest zapas, obraz po ośmiu sekundach próbuje stopień wyżej,
     · stopień, który się nie sprawdził, jest zamknięty na dziesięć minut.                          */
const REG = { okno: [], sum: 0, cisza: 4, przed: 0, blok: 0, kara: 40, sufit: 4, sufitT: 0, lekko: 0, last: 0 };
const zapiszQ = () => { try { localStorage.setItem('front.q', quality + '|' + Date.now() + '|' + DRAB); } catch (e){} };
function reguluj(){
  const t = performance.now(), ms = t - REG.last; REG.last = t; if (NOAUTO || !FX) return;
  const G = REG, s = ms/1000; if (ms > 500){ G.okno.length = 0; G.sum = 0; G.cisza = Math.max(G.cisza, 1.5); return; }      // karta była w tle
  G.blok -= s; if (G.sufitT > 0 && (G.sufitT -= s) <= 0) G.sufit = 4;
  if (G.cisza > 0){ G.cisza -= s; return; }
  G.okno.push(ms); G.sum += ms; if (G.sum < 1600 || G.okno.length < 20) return;
  const K = G.okno.sort((a, b) => a - b), n = Math.floor(K.length*0.96); let m = 0; for (let i = 0; i < n; i++) m += K[i]/n; G.okno.length = 0; G.sum = 0; G.ms = m;
  if (G.przed){ const b = G.przed; G.przed = 0; if (m > b*0.93){ setQuality(quality + 1); G.cisza = 1; G.blok = G.kara; G.kara = Math.min(400, G.kara*2.5); return; } G.sufit = quality; G.sufitT = 600; zapiszQ(); }
  if (m > 20.5 && G.blok <= 0 && quality > (m > 45 ? 0 : 1)){ G.przed = m; G.lekko = 0; setQuality(quality - 1); G.cisza = 1; }
  else if (m < 17.5 && quality < G.sufit){ if (++G.lekko >= 5){ G.lekko = 0; setQuality(quality + 1); G.cisza = 1; zapiszQ(); } }
  else G.lekko = 0;
}
let lastInfo = {}, cw = 0, ch = 0;
export function frame3d(v, dt){
  lastInfo = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; renderer.info.reset();
  view = v; time += dt; npool = 0; nring = 0; lreq.length = 0; nbeam = 0; U3.uTime.value = time;
  for (const b of beams) b.visible = false;
  reguluj();
  const L = LV[quality], dpr = window.devicePixelRatio || 1, pole = v.sw*v.sh, k = Math.min(L.px >= 1 ? dpr : L.px, L.px, Math.sqrt(L.max/pole)), ko = quality ? Math.max(k, Math.min(dpr, OUT, Math.sqrt(4.6e6/pole))) : k;
  const w = Math.max(16, Math.round(v.sw*k)), h = Math.max(16, Math.round(v.sh*k)), W = Math.max(16, Math.round(v.sw*ko)), H = Math.max(16, Math.round(v.sh*ko));
  if (W !== cw || H !== ch){ cw = W; ch = H; renderer.setSize(W, H, false); }
  matFinal.uniforms.uSh.value = 0.38 + 0.9*Math.min(1, ko/k - 1);                  // im bardziej powiększany obraz, tym mocniejsze wyostrzenie
  if (w !== iw || h !== ih){
    iw = w; ih = h; rtScene.setSize(w, h);
    const q = k > 1.3 ? 3 : 2; for (const r of [rtA, rtB]) r.setSize(Math.ceil(w/q), Math.ceil(h/q)); for (const r of [rtC, rtD]) r.setSize(Math.ceil(w/q/3), Math.ceil(h/q/3)); for (const r of [rtAO, rtAO2]) r.setSize(Math.ceil(w/2), Math.ceil(h/2));
  }
  U3.uPx.value = 1/(v.zoom*k); dens = v.zoom*k;
  // kamera: rzut równoległy pod kątem; środek ekranu patrzy na (gx, gy)
  const cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), dx = sy*cp, dyv = -sp, dz = -cy*cp, D = 4000;
  camera.left = -v.sw/(2*v.zoom); camera.right = -camera.left; camera.top = v.sh/(2*v.zoom); camera.bottom = -camera.top;
  camera.position.set(v.gx - dx*D, -dyv*D, v.gy - dz*D); camera.up.set(0, 1, 0); camera.lookAt(v.gx, 0, v.gy); camera.updateProjectionMatrix();
  /* NIEBO. S.sky: −1 zmierzch i księżyc (haczyk finału), 0 dzień, +1 niskie,
     bursztynowe słońce ze wschodu. Scena przechodzi między nimi w kilka sekund:
     zmienia się kierunek i barwa światła, a z nimi cienie, lampy i ekspozycja. */
  sky = SKYDEV != null ? +SKYDEV : sky + ((v.menu ? 0 : (S.sky || 0)) - sky)*Math.min(1, dt*0.3);
  const nk = Math.max(0, -sky), dk = Math.max(0, sky); night = 0.16 + 0.84*nk + 0.30*dk;
  mix3(sun.color, [1, 0.885, 0.70], [0.55, 0.70, 1], [1, 0.60, 0.30], nk, dk); sun.intensity = 5.2 - 3.0*nk - 0.3*dk;
  mix3(hemi.color, [0.62, 0.76, 1], [0.36, 0.50, 0.95], [0.80, 0.62, 0.72], nk, dk); mix3(hemi.groundColor, [0.42, 0.33, 0.22], [0.10, 0.11, 0.18], [0.34, 0.22, 0.18], nk, dk); hemi.intensity = 0.95 + 0.25*nk + 0.35*dk;
  scene.environmentIntensity = 0.62 - 0.30*nk; matGlow.color.setScalar(0.55 + 0.6*nk + 0.3*dk); U3.uGlow.value = 0.70 + 0.6*nk + 0.3*dk; U3.uRim.value.setRGB(0.30, 0.40, 0.56).multiplyScalar(1 - 0.45*nk - 0.25*dk);
  matFinal.uniforms.uTint.value.set(1 - 0.10*nk + 0.03*dk, 1 - 0.01*nk - 0.02*dk, 1 + 0.12*nk - 0.06*dk); matFinal.uniforms.uExp.value = (0.98 + 0.25*nk)*(biom.i === 2 && !v.menu ? 0.86 : 1); { const T = matFinal.uniforms.uTint.value; T.x *= biom.tint[0]; T.y *= biom.tint[1]; T.z *= biom.tint[2]; } weather(v, dt);
  for (const p of [smokePts]){ const c = sun.color, i = sun.intensity*0.24; p.material.uniforms.uSun.value.set(c.r*i, c.g*i, c.b*i); const q = 0.30 + 0.25*hemi.intensity; p.material.uniforms.uAmb.value.set(hemi.color.r*q, hemi.color.g*q, hemi.color.b*q); }
  // słońce z południowego zachodu (o świcie z południowego wschodu): ściany od strony kamery są w świetle, cienie idą w bok
  _l.set(-1 + 1.75*dk, 0.98 - 0.36*dk + 0.2*nk, 0.36 + 0.40*dk).normalize();
  const rv = Math.hypot(v.sw/2, v.sh/2/sp)/v.zoom + 60, tex = 2*rv/(L.sh || 1024);
  // cel cienia przeskakuje o całe piksele mapy, żeby krawędzie cieni nie drżały przy przewijaniu
  _r.set(0, 1, 0).cross(_l).normalize(); _u.copy(_l).cross(_r); _t.set(v.gx, 0, v.gy); const ta = _t.dot(_r), tb = _t.dot(_u); _t.addScaledVector(_r, Math.round(ta/tex)*tex - ta).addScaledVector(_u, Math.round(tb/tex)*tex - tb);
  sun.target.position.copy(_t); sun.position.copy(_t).addScaledVector(_l, 2200);
  const sc = sun.shadow.camera; sc.left = -rv; sc.right = rv; sc.top = rv; sc.bottom = -rv; sc.near = 200; sc.far = 4400; sc.updateProjectionMatrix();

  syncBuildings(dt); syncUnits(dt); syncBastion(dt); syncField(dt); syncAir(dt); flushUnits(); syncShots(dt); syncDebris(dt);
  if (night > 0.3) glow(BASE_X + COLS*CELL/2, BASE_Y + ROWS*CELL/2, 420, 0x5a74b0, 0.30*nk);
  for (let i = shocks.length - 1; i >= 0; i--){ const q = shocks[i]; q.t += dt; if (q.t >= q.dur){ shocks.splice(i, 1); continue; }
    const f = q.t/q.dur, g = (1 - f)*(1 - f), c = q.c || [1.6, 1.2, 0.8];
    ring(q.x, q.z, q.r*(0.25 + 0.75*Math.sqrt(f)), c[0]*g, c[1]*g, c[2]*g); }
  rings.count = nring; rings.instanceMatrix.needsUpdate = true; if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  writePoints(addPts, P.d, dt, false); writePoints(smokePts, SM.d, dt, true);
  addPts.material.uniforms.uScale.value = smokePts.material.uniforms.uScale.value = v.zoom*k;
  pools.count = npool; pools.instanceMatrix.needsUpdate = true; if (pools.instanceColor) pools.instanceColor.needsUpdate = true;
  // najważniejsze lampy w kadrze dostają prawdziwe światło
  for (const l of lreq){ const ddx = l.x - v.gx, ddz = l.z - v.gy; l.score = l.k*l.range*l.prio/(1 + (ddx*ddx + ddz*ddz)/(900*900)); }
  lreq.sort((a, b) => b.score - a.score);
  for (let i = 0; i < NL; i++){
    const G = plights[i], q = lreq[i];
    if (!q){ G.intensity = 0; continue; }
    G.position.set(q.x, q.h + 6, q.z); G.color.set(q.color); G.distance = q.range*1.7; G.intensity = 620*q.k;
  }

  const pass = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(postScene, postCam); };
  renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
  const F = matFinal.uniforms; F.tScene.value = rtScene.texture; F.uPx.value.set(1/w, 1/h);
  if (L.post >= 1){
    const blur = (src, to, x, y) => { const q = matBlur.uniforms; q.tSrc.value = src.texture; q.uDir.value.set(x, y); pass(matBlur, to); };
    matBright.uniforms.tSrc.value = rtScene.texture; matBright.uniforms.uPx.value.set(1/rtB.width, 1/rtB.height); pass(matBright, rtB);
    blur(rtB, rtA, 1/rtA.width, 0); blur(rtA, rtB, 0, 1/rtA.height);
    blur(rtB, rtC, 1/rtC.width, 0); blur(rtC, rtD, 0, 1/rtC.height);          // szeroka łuna: ta sama poświata rozmyta jeszcze raz
    F.tBloom.value = rtB.texture; F.tWide.value = rtD.texture;
  }
  if (L.post >= 2){
    const q = matAO.uniforms; q.uView.value.set(v.sw/v.zoom, v.sh/v.zoom); q.uPx.value.set(1/w, 1/h); pass(matAO, rtAO);
    matAOb.uniforms.tSrc.value = rtAO.texture; matAOb.uniforms.uPx.value.set(1/rtAO.width, 1/rtAO.height); pass(matAOb, rtAO2); F.tAO.value = rtAO2.texture;
  }
  pass(matFinal, null);
}
/* Miniatura budynku na pasek budowy: ten sam model, to samo światło, małe płótno
   z przezroczystym tłem. Renderowana raz na typ (hud.js trzyma wynik).        */
// krzywa tonalna i zapis w ośmiu bitach: bufora półzmiennoprzecinkowego nie każda karta pozwala odczytać
let matThumb = null;
const THUMB_FRAG = `uniform sampler2D tSrc; varying vec2 vUv; void main(){ vec4 t = texture2D(tSrc, vUv); float a = clamp(t.a, 0., 1.); vec3 x = a > 0. ? t.rgb/a : vec3(0.); x = clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.); gl_FragColor = vec4(pow(x, vec3(1./2.2)), a); }`;
function shot(obj, cx, cyv, cz, half, size, kat = 40, obr = 15){
  const sc = new THREE.Scene(); sc.environment = TEX.env; sc.environmentIntensity = 0.75;
  sc.add(new THREE.HemisphereLight(0xa8c4ff, 0x6a5a48, 1.1));
  const s1 = new THREE.DirectionalLight(0xffe4be, 5.4); s1.position.set(cx - 900, cyv + 820, cz + 420); s1.target.position.set(cx, cyv, cz); sc.add(s1, s1.target);
  if (renderer.shadowMap.enabled){ s1.castShadow = true; s1.shadow.mapSize.setScalar(1024); s1.shadow.normalBias = half/110; s1.shadow.bias = -0.0006; const q = s1.shadow.camera; q.left = q.bottom = -half*1.5; q.right = q.top = half*1.5; q.near = 200; q.far = 2400; obj.traverse(o => { if (o.isMesh && o.material !== matGlow) o.castShadow = o.receiveShadow = true; }); }
  sc.add(obj);
  const yaw = obr*Math.PI/180, pitch = kat*Math.PI/180, cp = Math.cos(pitch);
  const c2 = new THREE.OrthographicCamera(-half, half, half, -half, 1, 4000);
  c2.position.set(cx - Math.sin(yaw)*cp*1500, cyv + Math.sin(pitch)*1500, cz + Math.cos(yaw)*cp*1500); c2.lookAt(cx, cyv, cz);
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4, type: THREE.HalfFloatType }), r8 = new THREE.WebGLRenderTarget(size, size), buf = new Uint8Array(size*size*4), px = U3.uPx.value, gc = matGlow.color.r, gu = U3.uGlow.value; U3.uPx.value = 2*half/size; matGlow.color.setScalar(0.8); U3.uGlow.value = 0.9;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, c2);
  matThumb = matThumb || new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: THUMB_FRAG, uniforms: { tSrc: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  matThumb.uniforms.tSrc.value = rt.texture; quad.material = matThumb; renderer.setRenderTarget(r8); renderer.render(postScene, postCam);
  renderer.readRenderTargetPixels(r8, 0, 0, size, size, buf);
  renderer.setRenderTarget(null); renderer.setClearColor(0x050704, 1); rt.dispose(); r8.dispose(); s1.dispose(); U3.uPx.value = px; matGlow.color.setScalar(gc); U3.uGlow.value = gu;
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'), id = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) id.data.set(buf.subarray((size - 1 - y)*size*4, (size - y)*size*4), y*size*4);      // tekstura ma początek u dołu
  ctx.putImageData(id, 0, 0);
  return cv;
}
export function thumb3d(type, size = 144){
  const md = buildingModel(type); if (!md || !renderer) return null;
  const W = B[type].fp[0]*CELL, D = B[type].fp[1]*CELL, g = new THREE.Group();
  g.add(new THREE.Mesh(md.lit, matLit)); if (md.glow) g.add(new THREE.Mesh(md.glow, matGlow));
  if (md.tur){ const t = new THREE.Mesh(md.tur, matLit); t.position.set(...md.piv); t.rotation.y = 0.35; g.add(t); }
  if (md.dish){ const t = new THREE.Mesh(dishModel(), matLit); t.position.set(...md.dish); t.rotation.y = 2.4; g.add(t); }
  return shot(g, W/2, md.h*0.42, D/2, Math.max(W, D)*0.60 + md.h*0.30, size);
}
/* Miniatura JEDNOSTKI — ikona do planu szturmu i do kontr na kaflach. Ta sama
   bryła co na polu, w barwie strony; wróg patrzy w lewo, nasi w prawo.        */
export function unitThumb3d(type, side, size = 72){
  if (!renderer || !U[type]) return null;
  const md = readyModel(type, side), g = new THREE.Group(), foot = isFoot(type), add = geo => { const m = new THREE.Mesh(geo, foot ? matFoot : matVeh); m.customDepthMaterial = foot ? depFoot : depVeh; g.add(m); return m; };
  add(md.lit); if (md.tur) add(md.tur).position.set(md.piv[0], md.piv[1], 0);
  g.rotation.y = side === 'e' ? Math.PI + 0.35 : -0.35;
  md.lit.computeBoundingBox(); const bb = md.lit.boundingBox, hh = UNIT_DIM[type][0];
  const half = foot ? hh*0.62 : Math.max(bb.max.x - bb.min.x, hh*1.2)*0.60;
  return shot(g, 0, hh*0.45, 0, half, size);
}
/* PORTRET NA KARTĘ: ten sam model, ale duży, widziany z wysokości żołnierza.
   Piechota stoi drużyną, bo karta wysyła drużynę, a nie jednego człowieka.    */
const DRUZYNA = { inf:3, rkt:3, ogn:2, med:2, snip:1 };
export const isSquad = t => (DRUZYNA[t] || 1) > 1;
export function unitArt3d(type, size = 288, ilu = DRUZYNA[type] || 1){
  if (!renderer || !U[type]) return null;
  const md = readyModel(type, 'p'), g = new THREE.Group(), foot = isFoot(type), hh = UNIT_DIM[type][0], n = ilu;
  for (let i = 0; i < n; i++){ const k = new THREE.Group(), add = geo => { const m = new THREE.Mesh(geo, foot ? matFoot : matVeh); m.customDepthMaterial = foot ? depFoot : depVeh; k.add(m); return m; };
    add(md.lit); if (md.tur) add(md.tur).position.set(md.piv[0], md.piv[1], 0);
    k.rotation.y = -0.62 + (n > 1 ? (i - 1)*0.16 : 0); if (n > 1) k.position.set((i - (n - 1)/2)*hh*0.62, 0, i === 1 && n === 3 ? hh*0.42 : 0); g.add(k); }
  md.lit.computeBoundingBox(); const bb = md.lit.boundingBox;
  const half = foot ? hh*(n > 1 ? 0.92 : 0.62) : Math.max(bb.max.x - bb.min.x, hh*1.2)*0.52;
  return shot(g, 0, hh*0.46, 0, half, size, foot ? 14 : 20, 8);
}
export function clear3d(){ for (const l of [streaks, wrecks, flashes, burns, decals, shocks, debris, P.d, SM.d]) l.length = 0; decT = 0; }
