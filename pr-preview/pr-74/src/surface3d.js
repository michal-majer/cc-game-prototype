/* =========================================================================
   FRONT — POWIERZCHNIE: tekstury i materiały sceny, wszystkie z kodu

   Żadnego pliku graficznego. Tekstury są WYPIEKANE raz na starcie shaderami na
   karcie graficznej (ułamek sekundy), a potem kafelkują się po świecie:
     · tSurf   — pancerz: łączenia płyt, zacieki, przetarcia (modele),
     · ziemia, trawa, skała, ściółka, asfalt — ton, wysokość i normalna (teren),
     · tPuff   — cztery kłęby dymu z normalną, więc dym ma stronę w słońcu,
     · tDecal  — leje, osmalenia, ślady gąsienic i opon,
     · liście i gałęzie (canvas) — kępy, z których stoją korony drzew.

   `surfMat` to materiał wszystkich modeli. Bryły są z prostych klocków, ale
   każda ściana niesie własny układ (u, v, szerokość, wysokość w jednostkach
   świata), więc shader wie, jak daleko do KRAWĘDZI: tam zagina normalną
   i przeciera farbę. Stąd fazowane, łapiące światło krawędzie bez jednego
   dodatkowego trójkąta.
   ========================================================================= */

import * as THREE from '../vendor/three.module.min.js';

const NOISE = `
float hh(vec2 p){ uvec2 q = uvec2(ivec2(p))*uvec2(1597334677u, 3812015801u); uint n = (q.x ^ q.y)*1597334677u; n ^= n >> 15; return float(n >> 8)/16777215.; }
float vn(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6. - 15.) + 10.);
  return mix(mix(hh(mod(i, per)), hh(mod(i + vec2(1., 0.), per)), f.x), mix(hh(mod(i + vec2(0., 1.), per)), hh(mod(i + 1., per)), f.x), f.y); }
float fbm(vec2 uv, float per, int n){ float s = 0., a = .5, t = 0.; for (int i = 0; i < 9; i++){ if (i >= n) break; s += a*vn(uv*per + float(i)*3.7, vec2(per)); t += a; a *= .5; per *= 2.; } return s/t; }
// najbliższa i druga najbliższa komórka + los komórki
vec3 worley(vec2 uv, float per){ vec2 p = uv*per, i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec2 o = vec2(float(x), float(y)), c = mod(i + o, vec2(per)); vec2 q = o + vec2(hh(c), hh(c + 71.)) - f; float d = dot(q, q);
    if (d < a){ b = a; a = d; id = hh(c + 133.); } else if (d < b) b = d; }
  return vec3(sqrt(a), sqrt(b), id); }`;
const FS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

let _quad, _sc, _cam;
function bake(renderer, w, h, frag, o = {}){
  if (!_sc){ _sc = new THREE.Scene(); _cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); _quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); _quad.frustumCulled = false; _sc.add(_quad); }
  const wrap = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  const rt = new THREE.WebGLRenderTarget(w, h, { wrapS: wrap, wrapT: wrap, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: o.aniso || 4 });
  const m = new THREE.ShaderMaterial({ vertexShader: FS, fragmentShader: 'varying vec2 vUv;' + NOISE + frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  _quad.material = m; renderer.setRenderTarget(rt); renderer.render(_sc, _cam); renderer.setRenderTarget(null); m.dispose();
  return rt.texture;
}
// warstwa terenu: ton (r), wysokość (g), nachylenie x i z (ba)
const layer = (body, str) => body + `
void main(){ float e = 1./512.; float h = H(vUv), hx = H(vUv + vec2(e, 0.)), hy = H(vUv + vec2(0., e)); vec2 n = vec2(h - hx, h - hy)*${str.toFixed(1)};
  gl_FragColor = vec4(clamp(T(vUv, h), 0., 1.), clamp(h, 0., 1.), clamp(n*.5 + .5, 0., 1.)); }`;
const L_DIRT = layer(`
float H(vec2 uv){ vec3 a = worley(uv, 17.), b = worley(uv + .37, 43.); float r = .55 + .45*fbm(uv + .1, 40., 3);
  return fbm(uv, 5., 8)*.62 + step(.80, a.z)*smoothstep(.40, .10, a.x*r)*.30 + step(.62, b.z)*smoothstep(.42, .12, b.x*r)*.13; }
float T(vec2 uv, float h){ vec3 a = worley(uv, 17.); return .16 + h*.95 + (fbm(uv + .53, 11., 7) - .5)*.75 + step(.80, a.z)*smoothstep(.40, .20, a.x)*.14; }`, 9);
const L_GRASS = layer(`
float bl(vec2 uv, float s){ vec2 w = vec2(fbm(uv + s, 6., 3), fbm(uv + s + .4, 6., 3)); vec2 p = uv + (w - .5)*.10; return vn(p*vec2(150., 34.) + s*9., vec2(150., 34.)); }
float bk(vec2 uv, float s){ vec2 w = vec2(fbm(uv + s, 5., 3), fbm(uv + s + .4, 5., 3)); vec2 p = uv + (w - .5)*.14; return vn(p*vec2(46., 170.) + s*7., vec2(46., 170.)); }
float H(vec2 uv){ float c = fbm(uv + .2, 9., 6); return clamp(max(bl(uv, .1), max(bk(uv, .63), bl(uv + .5, .37)))*.62 + c*.45 - .1, 0., 1.); }
float T(vec2 uv, float h){ return h*h*1.15 + (fbm(uv + .71, 6., 5) - .5)*.75 - .06; }`, 5);
const L_ROCK = layer(`
float H(vec2 uv){ vec2 q = uv + (vec2(fbm(uv, 7., 4), fbm(uv + .5, 7., 4)) - .5)*.09; vec3 a = worley(q, 4.), b = worley(q + .21, 11.);
  float r = 1. - abs(fbm(q, 5., 8)*2. - 1.), r2 = 1. - abs(fbm(q + .4, 13., 6)*2. - 1.); return clamp(r*.52 + r2*.20 + smoothstep(0., .05, a.y - a.x)*.10 + a.z*.13 + b.z*.07 - .06, 0., 1.); }
float T(vec2 uv, float h){ return h*.92 + (fbm(uv + .3, 6., 8) - .5)*.8 - .14; }`, 13);
const L_LITTER = layer(`
float H(vec2 uv){ vec3 a = worley(uv + (fbm(uv, 12., 3) - .5)*.05, 30.), b = worley(uv + .44, 52.); return fbm(uv, 6., 7)*.55 + (1. - a.x)*a.z*.3 + (1. - b.x)*b.z*.2; }
float T(vec2 uv, float h){ vec3 a = worley(uv + (fbm(uv, 12., 3) - .5)*.05, 30.); return h*.8 + a.z*.35 - .16 + (fbm(uv + .9, 5., 5) - .5)*.5; }`, 9);
const L_ASPHALT = layer(`
float cr(vec2 uv, float per){ vec2 q = uv + (vec2(fbm(uv, 14., 4), fbm(uv + .5, 14., 4)) - .5)*.07; vec3 a = worley(q, per); return smoothstep(.0, .05, a.y - a.x + fbm(uv + .3, 5., 3)*.16 - .055); }
float H(vec2 uv){ return clamp(fbm(uv, 90., 3)*.24 + fbm(uv, 4., 4)*.2 + cr(uv, 5.)*.5, 0., 1.); }
float T(vec2 uv, float h){ return .18 + fbm(uv, 90., 3)*.22 + (fbm(uv + .4, 4., 6) - .4)*.6 + cr(uv, 5.)*.26; }`, 6);
/* Pancerz: r — łączenia płyt (0 w szczelinie), g — brud i zacieki, b — przetarcia,
   a — ton pojedynczej płyty z nitami w rogach.                                  */
const L_SURF = `
vec2 plate(vec2 uv, vec2 n, float s, out float id){ vec2 g = uv*n; float row = floor(g.y); g.x += floor(hh(vec2(mod(row, n.y), s))*4.)*.25; vec2 c = vec2(mod(floor(g.x), n.x), mod(row, n.y)), f = fract(g); id = hh(c + s);
  if (id > .58){ f.x *= 2.; id = fract(id*7.3 + floor(f.x)*.37); f.x = fract(f.x)*.5 + .25; f.x = .5 + (f.x - .5)*2.; }
  vec2 d = min(f, 1. - f)/n; return d; }
void main(){ float i1, i2; vec2 a = plate(vUv, vec2(4., 6.), 3., i1), b = plate(vUv + .13, vec2(10., 8.), 11., i2);
  float da = min(a.x, a.y)*512., db = min(b.x, b.y)*512.;
  float line = min(smoothstep(1.2, 3.4, da), mix(1., smoothstep(.6, 2.2, db)*.35 + .65, step(.62, i1)));
  float riv = 1. - smoothstep(1.4, 2.6, length(vec2(abs(a.x*512. - 9.), abs(a.y*512. - 9.))));
  float streak = vn(vec2(vUv.x*70., vUv.y*5.), vec2(70., 5.))*.55 + fbm(vUv, 5., 6)*.6 - .08;
  float wear = fbm(vUv + .3, 22., 5)*.7 + fbm(vUv, 5., 3)*.3;
  gl_FragColor = vec4(line, clamp(streak, 0., 1.), wear, clamp(.5 + (i1 - .5)*.55 + (fbm(vUv, 60., 3) - .5)*.35 + riv*.4, 0., 1.)); }`;
/* Rzeźba pancerza jednostek: normalna z tych samych szczelin i nitów co L_SURF, żeby
   łączenie blach nie tylko było ciemniejsze, ale naprawdę łapało światło.          */
const L_ARMN = L_SURF.slice(0, L_SURF.indexOf('void main')) + `
float H(vec2 uv){ float i1, i2; vec2 a = plate(uv, vec2(4., 6.), 3., i1), b = plate(uv + .13, vec2(10., 8.), 11., i2); float da = min(a.x, a.y)*512., db = min(b.x, b.y)*512.;
  float riv = 1. - smoothstep(1.2, 3., length(vec2(abs(a.x*512. - 9.), abs(a.y*512. - 9.)))); return smoothstep(.6, 4., da)*.55 + mix(1., smoothstep(.4, 3., db), step(.62, i1))*.25 + riv*.45 + fbm(uv, 40., 4)*.10 + (i1 - .5)*.06; }
void main(){ float e = 1./512., h = H(vUv); vec2 n = vec2(h - H(vUv + vec2(e, 0.)), h - H(vUv + vec2(0., e)))*3.2; gl_FragColor = vec4(clamp(n*.5 + .5, 0., 1.), h, 1.); }`;
/* Kłęby: 2×2 odmiany. r — gęstość, gb — normalna, a — strzępy (nimi dym się rozprasza). */
const L_PUFF = `
float D(vec2 p, float s){ vec2 w = vec2(fbm(p*.5 + s, 5., 5), fbm(p*.5 + s + .37, 5., 5)) - .5; vec2 q = p + w*.42; float r = length(q)*2.15; float b = 0.;
  for (int i = 0; i < 7; i++){ float a = float(i)*.9 + s*17.; vec2 c = vec2(cos(a), sin(a))*(.12 + .13*hh(vec2(float(i), s*91.))); b = max(b, 1. - length(q - c)/(.13 + .11*hh(vec2(s*31., float(i))))); }
  return clamp(max(1. - r*1.25, b*.9)*1.15 + (fbm(p*.5 + s + .7, 9., 5) - .5)*.55, 0., 1.)*smoothstep(1., .78, length(p)*2.); }
void main(){ vec2 g = vUv*2., c = floor(g), p = fract(g) - .5; float s = (c.x + c.y*2.)*.19 + .07, e = .012; float d = D(p, s), dx = D(p + vec2(e, 0.), s), dy = D(p + vec2(0., e), s);
  vec2 n = vec2(d - dx, d - dy)*9. + p*1.5; float l = length(n); if (l > 1.) n /= l;
  gl_FragColor = vec4(d, n*.5 + .5, clamp(fbm(p*.5 + s + .2, 8., 6)*1.5 - .25, 0., 1.)); }`;
/* Odciski na ziemi, 4×2: lej, lej, osmalenie, osmalenie / gąsienica, opona, plama, żwir.
   Leje mają wypaloną rzeźbę ze słońcem od zachodu, więc nie wolno ich obracać.   */
const L_DECAL = `
float crH(vec2 p, float s){ float a = fbm(p*.5 + s, 6., 5) - .5; float r = length(p)*2. + a*.34; return r < .52 ? mix(-1., .34, smoothstep(.0, .52, r)) : .34*(1. - smoothstep(.52, .95, r)) + a*.12; }
vec4 crater(vec2 p, float s){ float e = .02, h = crH(p, s), dx = crH(p + vec2(e, 0.), s) - h, r = length(p)*2. + (fbm(p*.5 + s, 6., 5) - .5)*.34; float lit = clamp(.5 - dx*2.4, 0., 1.);
  vec3 c = mix(vec3(.035, .028, .022), vec3(.34, .25, .165), smoothstep(-.9, .4, h)*(.35 + .9*lit)); float rays = fbm(vec2(atan(p.y, p.x)*.6 + 3., s*3.), 9., 3);
  return vec4(c, smoothstep(1., .5 + rays*.3, r)*.94); }
vec4 scorch(vec2 p, float s){ float a = atan(p.y, p.x), r = length(p)*2.; float ray = vn(vec2(a*5.1 + 20., s*9.), vec2(64.))*.5 + vn(vec2(a*12.7 + 50., s*5.), vec2(99.))*.35; float d = 1. - smoothstep(.16 + ray*.35, .55 + ray*.5, r + (fbm(p*.5 + s, 8., 5) - .5)*.4);
  return vec4(vec3(.018, .015, .013) + (1. - d)*.03, d*.86); }
void main(){ vec2 g = vUv*vec2(4., 2.), c = floor(g), p = fract(g) - .5; vec4 o = vec4(0.);
  if (c.y < .5){ if (c.x < .5) o = crater(p, .13); else if (c.x < 1.5) o = crater(p, .57); else if (c.x < 2.5) o = scorch(p, .21); else o = scorch(p, .77); }
  else if (c.x < 2.){ bool tr = c.x < .5; float z = abs(p.y), w = tr ? .10 : .055, m = tr ? .33 : .36; float in1 = 1. - smoothstep(w*.75, w, abs(z - m)); float bar = tr ? smoothstep(.25, .45, abs(fract(p.x*9.) - .5)*2.) : smoothstep(.2, .6, abs(fract(p.x*13. + z*9.) - .5)*2.);
    o = vec4(vec3(.075, .055, .038), in1*(.30 + .5*bar)*(.55 + .6*fbm(p*.5 + .3, 9., 4))*smoothstep(.5, .42, abs(p.x))); }
  else if (c.x < 3.){ float d = 1. - smoothstep(.2, .8, length(p)*2. + (fbm(p*.5 + .4, 5., 5) - .5)*1.1); o = vec4(vec3(.03, .027, .026), d*.6); }
  else { vec3 w = worley(p*.5 + .5, 18.); float d = 1. - smoothstep(.3, .95, length(p)*2. + (fbm(p*.5 + .1, 5., 4) - .5)*.8); o = vec4(vec3(.27, .235, .19)*(.5 + w.z*.9), d*step(.45, w.z)*smoothstep(.45, .25, w.x)); }
  gl_FragColor = o; }`;
// normalna betonu (rgb) — pod plac bazy
const L_CONC = `float H(vec2 uv){ vec3 w = worley(uv, 9.); return fbm(uv, 24., 6)*.5 + smoothstep(0., .03, w.y - w.x + fbm(uv, 6., 3)*.3 - .1)*.35 + fbm(uv + .3, 5., 3)*.3; }
void main(){ float e = 1./512.; float h = H(vUv); vec3 n = normalize(vec3((h - H(vUv + vec2(e, 0.)))*5., (h - H(vUv + vec2(0., e)))*5., 1.)); gl_FragColor = vec4(n*.5 + .5, 1.); }`;

export const TEX = {};
export function initSurfaces(renderer){
  const a = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  TEX.surf = bake(renderer, 512, 512, L_SURF, { aniso: a });
  TEX.dirt = bake(renderer, 512, 512, L_DIRT, { aniso: a }); TEX.grass = bake(renderer, 512, 512, L_GRASS, { aniso: a });
  TEX.rock = bake(renderer, 512, 512, L_ROCK, { aniso: a }); TEX.litter = bake(renderer, 512, 512, L_LITTER, { aniso: a });
  TEX.asphalt = bake(renderer, 512, 512, L_ASPHALT, { aniso: a });
  TEX.puff = bake(renderer, 512, 512, L_PUFF, { clamp: true }); TEX.decal = bake(renderer, 1024, 512, L_DECAL, { clamp: true });
  TEX.conc = bake(renderer, 512, 512, L_CONC, { aniso: a });
  TEX.armn = bake(renderer, 512, 512, L_ARMN, { aniso: a }); TEX.mark = markTex();
  TEX.leaf = leafTex();
  TEX.env = envTex(renderer);
}

/* Kalkomanie: cyfry 0–9 z szablonu, godła obu stron, pasy, strzałki, ostrzeżenie i gwiazda. */
function markTex(){
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.textAlign = 'center'; x.textBaseline = 'middle';
  const cell = (i, f) => { x.save(); x.translate((i % 4)*128 + 64, (i >> 2)*128 + 64); x.beginPath(); x.rect(-62, -62, 124, 124); x.clip(); x.fillStyle = x.strokeStyle = '#fff'; f(); x.restore(); }, poly = L => { x.beginPath(); L.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.fill(); };
  for (let d = 0; d < 10; d++) cell(d, () => { x.font = '900 118px "Arial Narrow", Impact, "Helvetica Neue", Arial, sans-serif'; x.scale(1.12, 1.06); x.fillText(String(d), 0, 6); x.fillStyle = '#000'; x.fillRect(-4, -64, 7, 128); });   // przerwa szablonu
  cell(10, () => { poly([[0, -58], [50, -34], [50, 14], [0, 58], [-50, 14], [-50, -34]]); x.fillStyle = '#000'; poly([[0, -44], [39, -26], [39, 9], [0, 43], [-39, 9], [-39, -26]]); x.fillStyle = '#fff'; poly([[-28, 12], [0, -30], [28, 12], [14, 12], [0, -8], [-14, 12]]); poly([[-16, 24], [0, 0], [16, 24], [0, 34]]); });
  cell(11, () => { poly([[0, -60], [16, -20], [56, -34], [30, 4], [48, 44], [10, 28], [0, 60], [-10, 28], [-48, 44], [-30, 4], [-56, -34], [-16, -20]]); x.fillStyle = '#000'; x.beginPath(); x.arc(0, 2, 15, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 2, 7, 0, 7); x.fill(); });
  cell(12, () => { for (let i = -3; i < 4; i++) poly([[i*36 - 22, 64], [i*36 - 4, 64], [i*36 + 40, -64], [i*36 + 22, -64]]); });
  cell(13, () => { for (const o of [-34, 0, 34]) poly([[-46, o + 18], [0, o - 18], [46, o + 18], [46, o + 30], [0, o - 4], [-46, o + 30]]); });
  cell(14, () => { poly([[0, -52], [56, 46], [-56, 46]]); x.fillStyle = '#000'; poly([[0, -30], [38, 36], [-38, 36]]); x.fillStyle = '#fff'; x.fillRect(-5, -12, 10, 28); x.fillRect(-5, 21, 10, 9); });
  cell(15, () => { const L = []; for (let i = 0; i < 10; i++){ const a = -1.5708 + i*0.62832, r = i % 2 ? 24 : 58; L.push([Math.cos(a)*r, Math.sin(a)*r]); } poly(L); });
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
/* Liście: kępa listowia (lewa połowa) i gałąź świerku (prawa). Krawędzie są
   strzępiaste, bo to one robią sylwetkę korony.                               */
function leafTex(){
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S*2; const x = c.getContext('2d', { willReadFrequently: true });
  let sd = 7; const r = () => { sd = (sd*16807) % 2147483647; return sd/2147483647; }, g = v => { v = Math.max(0, Math.min(255, v)); return `rgb(${v},${v},${v})`; }; x.lineCap = 'round';
  const cell = (i, f) => { x.save(); x.beginPath(); x.rect((i & 1)*S, (i >> 1)*S, S, S); x.clip(); x.translate((i & 1)*S, (i >> 1)*S); f(); x.restore(); };
  // 0: kępa liści. Jasność losowa, nie od środka: ciemny brzeg karty robiłby z korony łuski.
  cell(0, () => { for (let i = 0; i < 520; i++){ const k = i/520, a = r()*6.283, d = Math.sqrt(r())*(112 - 30*k), ln = 9 + r()*8, wd = ln*(0.40 + r()*0.14), v = 74 + 118*k + (r() - 0.5)*66;
    x.save(); x.translate(S/2 + Math.cos(a)*d, S/2 + Math.sin(a)*d); x.rotate(a + (r() - 0.5)*2.2); x.fillStyle = g(v); x.beginPath(); x.moveTo(-ln, 0); x.quadraticCurveTo(0, -wd*1.5, ln, 0); x.quadraticCurveTo(0, wd*1.5, -ln, 0); x.fill();
    x.fillStyle = g(v + 34); x.beginPath(); x.moveTo(-ln, 0); x.quadraticCurveTo(0, -wd*1.4, ln, 0); x.fill(); x.restore(); } });      // połowa blaszki łapie światło
  // 1: gałąź jodłowa: oś od nasady (dół) do czubka, gałązki na boki, na nich igły
  cell(1, () => { const nd = (x0, y0, x1, y1, L, v) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), n = Math.max(3, l/3.2 | 0), ux = dx/l, uy = dy/l;
      for (let i = 0; i <= n; i++){ const t = i/n, px = x0 + dx*t, py = y0 + dy*t, q = L*(1 - t*0.45)*(0.8 + r()*0.4); for (const s of [-1, 1]){ x.strokeStyle = g(v + t*60 + (r() - 0.5)*44); x.lineWidth = 2.6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (ux*0.72 - uy*s*0.70)*q, py + (uy*0.72 + ux*s*0.70)*q); x.stroke(); } } };
    for (let k = 0; k < 13; k++){ const t = k/13, y = S - 14 - t*206, L = (26 + 84*Math.sin(Math.min(1, t*1.5 + 0.30)*2.05))*(1 - t*0.62)*(0.86 + r()*0.24); for (const s of [-1, 1]) nd(S/2, y, S/2 + s*L*0.94, y - L*0.52, 15 - t*5, 58 + t*56 + r()*20); }
    nd(S/2, S - 4, S/2, 20, 14, 120); });
  // 2: źdźbła; 3: zioła z kwiatostanami
  const blade = (x0, h, lean, w, v0, v1) => { const gr = x.createLinearGradient(0, S, 0, S - h); gr.addColorStop(0, g(v0)); gr.addColorStop(1, g(v1)); x.fillStyle = gr; x.beginPath(); x.moveTo(x0 - w, S); x.quadraticCurveTo(x0 + lean*0.3 - w*0.7, S - h*0.6, x0 + lean, S - h); x.quadraticCurveTo(x0 + lean*0.3 + w*0.7, S - h*0.6, x0 + w, S); x.fill(); };
  cell(2, () => { for (let i = 0; i < 64; i++){ const k = i/64, q = (r() - 0.5)*2; blade(S/2 + q*74, (150 + r()*96)*(1 - Math.abs(q)*0.35), q*50 + (r() - 0.5)*46, 4.2 + r()*2.6, 56 + 40*k, 120 + 100*k + r()*30); } });
  cell(3, () => { for (let i = 0; i < 30; i++){ const q = (r() - 0.5)*2; blade(S/2 + q*70, 90 + r()*80, q*46 + (r() - 0.5)*30, 4 + r()*2, 60, 150 + r()*50); }
    for (let i = 0; i < 9; i++){ const q = (r() - 0.5)*1.7, h = 150 + r()*80, tx = S/2 + q*70 + q*24, ty = S - h; blade(S/2 + q*70, h, q*24, 2.2, 90, 170); x.fillStyle = g(225 + r()*30); for (let k = 0; k < 9; k++){ x.beginPath(); x.arc(tx + (r() - 0.5)*13, ty + r()*30 - 4, 3 + r()*2.4, 0, 7); x.fill(); } } });
  // przezroczyste piksele dostają średnią jasność: inaczej filtrowanie robi z brzegów czarną obwódkę
  const im = x.getImageData(0, 0, S*2, S*2), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i+3] < 250){ const a = d[i+3]/255; for (let k = 0; k < 3; k++) d[i+k] = a > 0.02 ? d[i+k]*a + 138*(1 - a) : 138; }
  const fl = new Uint8Array(d.length), W = S*8; for (let y = 0; y < S*2; y++) fl.set(d.subarray(y*W, (y + 1)*W), (S*2 - 1 - y)*W);
  const t = new THREE.DataTexture(fl, S*2, S*2, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// otoczenie do odbić: niebo z jasnym horyzontem i słońcem od zachodu, ziemia od spodu
function envTex(renderer){
  const sc = new THREE.Scene(), g = new THREE.SphereGeometry(50, 32, 20);
  sc.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP; void main(){ vec3 d = normalize(vP); float y = d.y; vec3 sky = mix(vec3(1.05, .93, .78), vec3(.30, .43, .66), smoothstep(0., .55, y)); vec3 gr = mix(vec3(.30, .24, .18), vec3(.11, .09, .075), smoothstep(0., -.5, y));
      vec3 c = mix(gr, sky, smoothstep(-.03, .03, y)); float s = max(0., dot(d, normalize(vec3(-1., .72, .18)))); c += vec3(5., 3.9, 2.5)*pow(s, 40.) + vec3(.7, .5, .3)*pow(s, 5.);
      float cl = sin(d.x*7. + d.z*3.)*sin(d.z*8. - d.x*2.); c += smoothstep(.2, .9, cl)*smoothstep(.1, .5, y)*.35; gl_FragColor = vec4(c, 1.); }` })));
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(sc, 0.02); pm.dispose(); return rt.texture;
}

/* ------------------------------ MATERIAŁ MODELI -------------------------- */
export const U3 = {                       // wspólne wielkości shaderów
  uPx: { value: 1 },                      // ile jednostek świata ma piksel ekranu
  uDet: { value: 1 },                     // 1 — pełne poszycie (nity, zacieki, warstwy skały), 0 — same szwy: telefon bez zapasu mocy
  uTime: { value: 0 }, uBio: { value: 0 },          // kraina: 0 dolina, 1 pustynia, 2 zima
  uDust: { value: new THREE.Color(0x8a7256) },
  uGlow: { value: 1 }, uRim: { value: new THREE.Color(0.30, 0.40, 0.56) },   // jednostki: moc lamp i światło nieba na obrysie
};
const VHEAD = `
attribute vec4 aE; attribute vec4 aS; varying vec4 vE; varying vec4 vS; varying vec3 vWp;
`;
const VBODY = `
  vE = aE; vS = aS;
  { vec4 w4 = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    w4 = instanceMatrix*w4;
  #endif
    vWp = (modelMatrix*w4).xyz; }
`;
const FHEAD = `
varying vec4 vE; varying vec4 vS; varying vec3 vWp; uniform sampler2D tSurf; uniform float uPx, uTime, uDet; uniform vec3 uDust, uRim; float gEd, gEu, gEv, gGr, gBolt; vec2 gSm;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
#ifdef BUILDING
uniform float uBuild;
#endif
`;
/* POSZYCIE. Ściana wie, jaka jest duża (vE.zw), więc shader sam dzieli ją na
   płyty: szew z fazą, nity w narożnikach, każda płyta w odrobinę innym tonie.
   Podział wynika z wymiarów, dlatego szwy zawsze kończą się na krawędzi, a nie
   w pół płyty. Beton dostaje deskowanie i otwory po ściągach. Po ścianach ciekną
   zacieki, w zakamarkach (vS.w — cień wypieczony w siatce) zbiera się brud.   */
const FCOL = `
#include <color_fragment>
{ float kp = max(vS.z, 0.), ao = vS.w, stone = step(.9, vS.x)*step(kp, .01); vec4 dt = texture2D(tSurf, mix(vE.xy*.0235 + fract(vE.zw*.137), vWp.xz*.031 + vWp.y*vec2(.019, .027), stone)); gGr = dt.g; vec3 c = diffuseColor.rgb;
  if (stone*uDet > .5) c *= mix(1., .70 + .55*smoothstep(.35, .70, dt.b) + .25*(texture2D(tSurf, vec2(vWp.x + vWp.z, vWp.y*3.)*.011).g - .5), stone);          // kamień: warstwy i odpryski
  float conc = step(.9, vS.x)*step(.05, kp), pl = step(.9, kp), up = dot(normalize(vNormal), (viewMatrix*vec4(0., 1., 0., 0.)).xyz)*(gl_FrontFacing ? 1. : -1.), wall = 1. - smoothstep(.25, .6, abs(up));
  c *= mix(1., .74 + .52*dt.a, .30 + .70*kp)*mix(1., .72 + .28*dt.r, kp);
  // szwy płyt
  vec2 wh = vE.zw, pit = mix(vec2(9.5, 7.5), vec2(13., 11.), conc), cs = mix(wh/max(vec2(1.), floor(wh/pit + .5)), pit, step(5e3, wh)), q = vE.xy/cs, id = floor(q), f = fract(q); gBolt = 0.; gSm = vec2(0.);
  float use = max(pl, conc)*step(6.5, min(wh.x, wh.y)), h0 = h21(id + floor(wh*.31)), lw = max(.20, uPx*.85), fd = clamp(.55/uPx, 0., 1.);
  vec2 dd = min(f, 1. - f)*cs; float jo = step(.5, h21(vec2(floor(id.x*.5 + (f.x > .5 ? .5 : 0.)), id.y*3.1 + wh.x)));                   // co drugi szew pionowy znika: płyty mają różne długości
  if (mod(id.x + (f.x > .5 ? 1. : 0.), 2.) > .5 && conc < .5) dd.x += jo*99.;
  vec2 sm = (1. - smoothstep(lw*.45, lw, dd))*use, hl = (smoothstep(lw*.8, lw*1.3, dd) - smoothstep(lw*1.6, lw*2.6, dd))*use;
  sm.x *= step(1.5, wh.x/cs.x); sm.y *= step(1.5, wh.y/cs.y);
  gSm = sm*fd*sign(f - .5);
  c *= 1. + (h0 - .5)*.20*use; c *= 1. - .52*max(sm.x, sm.y)*fd*(1. - .35*conc); c *= 1. + .20*max(hl.x, hl.y)*fd*pl;
  if (use*uDet > .5 && uPx < .4){ float bo = length(min(f, 1. - f)*cs - mix(vec2(1.05), cs*vec2(.22), conc)), br = mix(.25, .32, conc), bf = use*clamp(1.6 - uPx*4., 0., 1.); gBolt = (1. - smoothstep(br*.7, br*1.1, bo))*bf;
  c *= 1. - .55*(smoothstep(br*1.7, br, bo) - gBolt)*bf - .32*gBolt*conc; c *= 1. + .28*gBolt*pl; }
  // zacieki po ścianach i rdza tam, gdzie woda stoi
  if (uDet*max(pl, conc) > .5){ float al = vWp.x*.86 + vWp.z, st = texture2D(tSurf, vec2(al*.050, vWp.y*.0045 + .3)).b, s2 = texture2D(tSurf, vec2(al*.021 + .4, vWp.y*.0070)).g;
  float run = smoothstep(.50, .74, st)*wall*max(pl, conc); c *= 1. - .30*run; c = mix(c, c*vec3(.92, .66, .46), smoothstep(.62, .86, s2)*wall*pl*.55);
  c = mix(c, c*vec3(.70, .72, .70), smoothstep(.52, .78, texture2D(tSurf, vWp.xz*.011).g)*(1. - wall)*max(pl, conc)*.7); }
  float low = 1. - smoothstep(0., 15., vWp.y);
  c *= 1. - .24*smoothstep(.5, .9, dt.g);
  float gr = smoothstep(.26, 1., (1. - ao)*1.1 + (dt.g - .5)*.5); c *= (1. - .40*gr)*(1. + .10*max(pl, conc));
  c = mix(c, uDust, clamp(low*low*.50*(.4 + dt.g), 0., .5)*(1. - .62*(1. - wall)*max(pl, conc)));
  float bw = max(.36, uPx*1.0), du = min(vE.x, vE.z - vE.x), dv = min(vE.y, vE.w - vE.y);
  gEu = (1. - smoothstep(bw*.45, bw, du))*step(bw*2.6, vE.z); gEv = (1. - smoothstep(bw*.45, bw, dv))*step(bw*2.6, vE.w); gEd = max(gEu, gEv);
  c = mix(c, c*1.34 + .018, gEd*(.25 + .60*smoothstep(.42, .62, dt.b))*(1. - vS.x*.45));
  diffuseColor.rgb = c; }
`;
// cień wypieczony w siatce przygasza światło nieba, a trochę i słońce
const FAO = `
{ float ao = vS.w; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao*min(1., ao + .15); reflectedLight.directDiffuse *= .52 + .48*ao; reflectedLight.directSpecular *= .3 + .7*ao; }
`;
/* KRYSZTAŁ: światło siedzi w środku. Rdzeń i czubek żarzą się mocniej, grań łapie
   błysk, a w głębi widać żyły, które wolno pulsują.                           */
const FORE = `
{ float cr = 1. - step(.5, vS.x), fr = pow(1. - clamp(normalize(normal).z, 0., 1.), 2.2), t = clamp(vWp.y/15., 0., 1.);
  float ve = texture2D(tSurf, vec2(vWp.x*.8 + vWp.z, vWp.y*1.7)*.028).b, v2 = texture2D(tSurf, vec2(vWp.z - vWp.x*.6, vWp.y*.8)*.017 + .37).g;
  float puls = .88 + .12*sin(uTime*1.7 + vWp.x*.045 + vWp.z*.061);
  totalEmissiveRadiance *= cr*puls*(.06 + .42*t*t + .75*fr + 1.7*smoothstep(.56, .78, ve)*(1. - t*.6) + .45*smoothstep(.5, .8, v2) + 1.2*gEd);
  diffuseColor.rgb *= mix(1., .42 + .75*t + .35*v2, cr); }
`;
// ŚNIEG na tym, co leży w terenie: biel kładzie się na ściankach zwróconych w górę
const FSNOW = `
{ vec3 up = (viewMatrix*vec4(0., 1., 0., 0.)).xyz; float sn = step(1.5, uBio)*smoothstep(.45, .75, dot(normalize(vNormal), up) + (gGr - .5)*.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .85, .92), sn*.9); if (uBio > .5 && uBio < 1.5) diffuseColor.rgb *= vec3(1.30, 1.06, .80); }
`;
const FNORM = `
#include <normal_fragment_maps>
// Pochodne MUSZĄ stać poza warunkiem: w gałęzi, której nie liczy cały czworokąt pikseli, ich wynik
// jest nieokreślony, a karta oddaje śmieci (białe plamy na krawędziach, zrzut z 22.12.2026).
{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vE.xy), s1 = dFdy(vE.xy); float dt2 = s0.x*s1.y - s1.x*s0.y;
  vec3 T = q0*s1.y - q1*s0.y, Bt = q1*s0.x - q0*s1.x; float lT = dot(T, T), lB = dot(Bt, Bt);
  if (gEd + abs(gSm.x) + abs(gSm.y) > .001 && abs(dt2) > 1e-9 && lT > 1e-18 && lB > 1e-18){ float sg = sign(dt2);
    normal = normalize(normal + (T*inversesqrt(lT)*sg*((vE.x < vE.z*.5 ? -1. : 1.)*gEu - gSm.x*.6) + Bt*inversesqrt(lB)*sg*((vE.y < vE.w*.5 ? -1. : 1.)*gEv - gSm.y*.6))*.75); } }
`;
/* Ostatnia bramka: poświata rozlewa każdy piksel, więc żaden nie wychodzi z materiału
   nieskończony ani błędny. Test na bitach, bo kompilator karty wycina `isnan`.        */
export const GUARD = `bool zly(vec3 c){ return any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u))); }
`;
const FOUT = `
{ vec3 vn = normalize(normal); float up = clamp(dot(vn, (viewMatrix*vec4(0., 1., 0., 0.)).xyz)*.5 + .5, 0., 1.), fr = pow(1. - clamp(vn.z, 0., 1.), 2.6); outgoingLight += uRim*fr*(.15 + .55*up)*vS.w*.7; }
if (zly(outgoingLight)) outgoingLight = diffuseColor.rgb*.25; outgoingLight = min(outgoingLight, vec3(12.));
#ifdef BUILDING
  if (vWp.y > uBuild) discard;
#endif
#include <opaque_fragment>
`;
// wirujące części (wentylatory, anteny): środek obrotu stoi w aE.xy, prędkość w −aS.z
const SPIN = `
vec2 spin(vec2 p, vec2 c){ float a = -uTime*aS.z*7. + aE.x, s = sin(a), k = cos(a); p -= c; return c + vec2(p.x*k + p.y*s, p.y*k - p.x*s); }
`;
/* OSŁONA BASTIONU (ex.osl): ściany świecą lodowym błękitem (granat to barwa naszych), po murze idzie w górę fala i widać siatkę
   sześciokątów, a w miejscu trafienia rozchodzi się krąg. uOsl — moc 0–1, uTraf — sześć ostatnich trafień:
   punkt w świecie i wiek 0–1. Jasność trzyma się pod progiem poświaty, bo inaczej błękit wypala się do bieli. */
const OSL_N = 6;
const FOSL_H = `uniform float uOsl; uniform vec4 uTraf[${OSL_N}];
float plaster(vec2 p){ const vec2 r = vec2(1., 1.7320508); vec2 a = mod(p, r) - r*.5, b = mod(p - r*.5, r) - r*.5, g = abs(dot(a, a) < dot(b, b) ? a : b); return .5 - max(g.x, dot(g, r*.5)); }
`;
const FOSL = `#include <emissivemap_fragment>
if (uOsl > .001){ vec3 on = normalize(normal); float ou = dot(on, (viewMatrix*vec4(0., 1., 0., 0.)).xyz), of = pow(1. - clamp(on.z, 0., 1.), 1.5), sc = (1. - .35*smoothstep(30., 90., vWp.y))*(1. - .62*smoothstep(.55, .85, ou));
  float he = plaster(mix(vec2(vWp.x + vWp.z, vWp.y), vWp.xz, step(.6, ou))/9.), lw = max(.035, uPx*.11), li = 1. - smoothstep(lw, lw*2.2, he);
  float f = fract(vWp.y*.014 - uTime*.6), wa = smoothstep(0., .12, f)*(1. - smoothstep(.12, .75, f));
  diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(.3, .5, .2))*vec3(.50, .98, 1.30), .72*uOsl*sc);
  totalEmissiveRadiance += vec3(.035, .40, .70)*uOsl*sc*(.24 + .55*of + .34*wa + li*(.26 + .75*wa));
  for (int i = 0; i < ${OSL_N}; i++){ float w = uTraf[i].w; if (w >= 1.) continue; float d = distance(vWp, uTraf[i].xyz), g = (1. - w)*(1. - w), kr = (d - 6. - 34.*w)/4.5;
    totalEmissiveRadiance += vec3(.16, .72, 1.)*g*(exp(-kr*kr)*(.55 + 1.1*li) + 1.3*exp(-d*d*.012)*g); } }`;
export function surfMat(o = {}, ex = {}){
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  m.defines = { ...m.defines, ...(ex.build ? { BUILDING: 1 } : {}) };
  m.userData.uBuild = { value: 1e4 };
  if (ex.osl){ m.userData.uOsl = { value: 0 }; m.userData.uTraf = { value: Array.from({ length: OSL_N }, () => new THREE.Vector4(0, 0, 0, 1)) }; }
  m.onBeforeCompile = s => {
    s.uniforms.uTime = ex.still ? { value: 0 } : U3.uTime; s.uniforms.uRim = U3.uRim; s.uniforms.uDet = U3.uDet; s.uniforms.tSurf = { value: TEX.surf }; s.uniforms.uPx = U3.uPx; s.uniforms.uDust = U3.uDust; s.uniforms.uBuild = m.userData.uBuild; s.uniforms.uBio = U3.uBio;
    if (ex.osl){ s.uniforms.uOsl = m.userData.uOsl; s.uniforms.uTraf = m.userData.uTraf; }
    s.vertexShader = VHEAD + 'uniform float uTime;' + SPIN + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; if (aS.z < -.01) objectNormal.xz = spin(objectNormal.xz, vec2(0.));').replace('#include <begin_vertex>', 'vec3 transformed = position; if (aS.z < -.01) transformed.xz = spin(transformed.xz, aE.xy);')
      .replace('#include <project_vertex>', VBODY + '#include <project_vertex>');
    s.fragmentShader = (ex.snow ? 'uniform float uBio;' : '') + (ex.osl ? FOSL_H : '') + FHEAD + GUARD + s.fragmentShader.replace('#include <color_fragment>', FCOL + (ex.snow ? FSNOW : '')).replace('#include <opaque_fragment>', FOUT)
      .replace('#include <aomap_fragment>', FAO)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vS.x + (gGr - .5)*.30 - gEd*.14 - gBolt*.12 + (1. - vS.w)*.15, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vS.y;')
      .replace('#include <normal_fragment_maps>', FNORM)
      .replace('#include <emissivemap_fragment>', ex.build ? '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(3.2, 1.5, .35)*(1. - smoothstep(0., 2.2, uBuild - vWp.y)); if (!gl_FrontFacing) diffuseColor.rgb *= .25;' : ex.ore ? FORE : ex.osl ? FOSL : '#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => 'surf' + JSON.stringify(ex);
  return m;
}
/* ŚWIATŁA BUDYNKÓW. Mały prostokąt to OKNO: rama, szprosy, żaluzje, lampa pod
   sufitem, a za dnia odbicie nieba w szybie; część pokoi jest ciemna. Reszta
   (lampy, żar, neony) świeci równo. aS.w to los ściany, aS.z < 0 — lampa miga. */
export function glowMat(){
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U3.uTime; s.uniforms.uGlow = U3.uGlow; s.uniforms.uPx = U3.uPx; s.uniforms.tSurf = { value: TEX.surf };
    s.vertexShader = 'attribute vec4 aE; attribute vec4 aS; varying vec4 vE; varying vec4 vS; varying vec4 vQ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vE = aE; vS = aS; vQ = vec4(position, (normalMatrix*normal).z);');
    s.fragmentShader = 'varying vec4 vE; varying vec4 vS; varying vec4 vQ; uniform sampler2D tSurf; uniform float uTime, uGlow, uPx;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { vec3 c = diffuseColor.rgb; float lo = min(vE.z, vE.w), hi = max(vE.z, vE.w), h = vS.w; if (vS.z < -.01) c *= .16 + 1.5*pow(.5 + .5*sin(uTime*2.6 + h*40.), 10.);
      if (vS.x > 3.5){ float b = texture2D(tSurf, vec2(vQ.x + vQ.z, vQ.y*1.3 - uTime*2.4)*.055).b, n = max(0., vQ.w); c *= (.16 + .75*n*n)*(.55 + 1.9*smoothstep(.55, .72, b)); c += vec3(.35, .42, .45)*pow(1. - n, 3.); }          // słój: płyn z bąblami za szkłem
      else if (vS.x > 2.5){ float a = texture2D(tSurf, vQ.xz*.022 + uTime*.006).b, b = texture2D(tSurf, vQ.zx*.047 - uTime*.011).g; c *= .10 + 1.9*smoothstep(.42, .72, a*.65 + b*.45); }                                   // żar: skorupa i pęknięcia, przez które świeci
      else if (lo > 2.05 && hi < 9.5 && hi > 2.9 && abs(vS.x - 1.) > .04){ vec2 q = vE.xy/vE.zw, d = min(vE.xy, vE.zw - vE.xy); float day = clamp((1.2 - uGlow)/.5, 0., 1.), w = max(.16, uPx*.45);
        float fr = 1. - smoothstep(.30, .30 + w, min(d.x, d.y)), mu = max((1. - smoothstep(.10, .10 + w, abs(vE.x - vE.z*.5)))*step(3.4, vE.z), (1. - smoothstep(.10, .10 + w, abs(vE.y - vE.w*.64)))*step(3.4, vE.w));
        float lit = h > .82 ? .10 : h > .60 ? .55 : .95, bl = step(.45, fract(h*7.))*step(.28 + .5*fract(h*13.), q.y); c *= lit*(.50 + .85*q.y*q.y); c *= 1. - bl*(.35 + .30*step(.5, fract(vE.y*1.5))*clamp(1.3 - uPx*2., 0., 1.));
        vec3 sky = mix(vec3(.10, .14, .18), vec3(.46, .56, .66), smoothstep(.35, .75, q.y*.7 + q.x*.45 + (h - .5)*.25)); float red = step(c.g*3., c.r); c = mix(c, c*mix(.42, .80, red) + sky*mix(.50, .16, red), day*.85);
        c *= 1. - .92*max(fr, mu*.9); }
      else if (vS.x > 1.5){ vec2 n = max(vec2(1.), floor(vE.zw/vec2(4.6, 5.2) + .5)), cs = vE.zw/n, f = fract(vE.xy/cs), id = floor(vE.xy/cs), d = min(f, 1. - f)*cs, q = vE.xy/vE.zw; float w = max(.16, uPx*.45), r = fract(sin(dot(id + h*17., vec2(12.98, 78.23)))*43758.5), day = clamp((1.2 - uGlow)/.5, 0., 1.);   // świetlik: szprosy, każda szyba łapie inny kawałek nieba
        vec3 sky = mix(vec3(.13, .19, .25), vec3(.62, .76, .88), smoothstep(.25, .85, f.y*.45 + f.x*.25 + r*.5)); c = mix(c*(.35 + .5*r), sky*.72, day*.86); c *= 1. - .88*(1. - smoothstep(.22, .22 + w, min(d.x, d.y))); }
      else if (vS.x > .95){ float x = vE.x*.55 + h*20., k = fract(x), r = fract(sin(floor(x)*91.7)*43758.5), q = vE.y/vE.w; c *= (.30 + .85*q*q)*(1. - .62*step(.55, r)*step(.12, k)*step(k, .88)*step(q, .35 + .6*r)); }   // szczelina pod bramą: widać sylwetki w środku
      diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => 'glowB';
  return m;
}
/* ---------------------------- MATERIAŁ JEDNOSTEK ---------------------------
   Modele z units3d.js. Ruch części liczy się w shaderze, z trzech wektorów na
   egzemplarz, więc trzysta jednostek to dalej kilkanaście wywołań rysowania:
     piechota  iA: faza kroku, wykrok, skręt tułowia, odrzut   iB: broń przy oku, klęczy, przeładowuje
     kadłub    iA: droga lewej i prawej gąsienicy, skręt kół, rozłożenie podpór
     wieża     iA: odrzut lufy 1 i 2, podniesienie lufy, obrót luf kartacza
     pojazdy   iB: przechył w przód i na bok, ugięcie zawieszenia
     wszystkie iC: los egzemplarza, rozjaśnienie, uszkodzenia, śmierć (0–1)
   Rodzaje części (aA.x): 1 ogniwo gąsienicy, 2 koło, 3 koło skrętne, 5 lufy
   kartacza, 6 antena, 7 obrót wokół pionu, 8 lufa, 9 podpora; piechur: 10 udo,
   11 goleń, 12 stopa, 13 biodra, 20 tułów, 21 głowa, 22 ręce z bronią.
   Ten sam kod liczy cień, więc cień nóg i gąsienic rusza się razem z nimi.    */
const POSE = `
attribute vec4 aA;
#ifdef USE_INSTANCING
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;
#else
  #define iA vec4(0.)
  #ifdef FOOT
    #define iB vec4(1., 0., 0., 0.)
  #else
    #define iB vec4(0.)
  #endif
  #define iC vec4(.37, 1., 0., 0.)
#endif
uniform float uTime;
vec2 rt(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(v.x*c - v.y*s, v.x*s + v.y*c); }
void rz(inout vec3 p, inout vec3 n, vec2 o, float a){ p.xy = rt(p.xy - o, a) + o; n.xy = rt(n.xy, a); }
void ry(inout vec3 p, inout vec3 n, vec2 o, float a){ p.xz = rt(p.xz - o, -a) + o; n.xz = rt(n.xz, -a); }
void rx(inout vec3 p, inout vec3 n, vec2 o, float a){ p.yz = rt(p.yz - o, a) + o; n.yz = rt(n.yz, a); }
void pose(inout vec3 p, inout vec3 n){
  float k = floor(aA.x + .001);
#ifdef FOOT
  float ph = iA.x, am = iA.y, aim = iB.x, rc = iA.w, dead = iC.w, tm = uTime + iC.x*40., kl = iB.y*(1. - min(1., am*2.4))*(1. - dead), rl = iB.z*(1. - dead), st = aim*(1. - min(1., am*2.4))*(1. - dead)*(1. - kl), cyc = ph/6.28319;
  float fs = fract(cyc*2.)*.5, drop = 6.2*(1. - cos(am*(1. - 4.*fs))) + st*.42 + kl*2.9 + dead*.8;
  if (k < 12.5){
    /* KROK: noga podporowa cofa się ze stałą prędkością (stopa stoi w miejscu na ziemi),
       druga zgina kolano i wraca do przodu. W pozycji strzeleckiej stoi się w rozkroku.  */
    float f = fract(cyc + (aA.y > 0. ? 0. : .5)), th, kn, g = (f - .5)*2.;
    if (f < .5){ th = am*(1. - 4.*f); kn = -.10*am; } else { th = -am*cos(g*3.14159); kn = -am*2.2*sin(g*3.14159); }
    // klęk: jedno kolano na ziemi, druga noga zgięta z przodu
    th += kl*(aA.y > 0. ? -.05 : 1.38); kn += kl*(aA.y > 0. ? -1.42 : -1.38);
    th += st*(aA.y > 0. ? -.30 : .48) + dead*(aA.y > 0. ? .95 : .2); kn += st*(aA.y > 0. ? -.24 : -.72) - dead*(aA.y > 0. ? 1.5 : .45);
    if (k > 11.5) rz(p, n, vec2(-.1, 1.), -(th + kn)*(1. - dead) - (f > .5 ? am*.5*sin(g*3.14159) : 0.));
    if (k > 10.5) rz(p, n, vec2(.2, 3.5), kn);
    rz(p, n, vec2(0., 6.2), th);
  } else if (k > 19.5){
    float br = sin(tm*1.9), calm = 1. - min(1., am*2.4);
    if (k > 21.5){ p.x -= rc*1.15 + rl*.5; p.y -= rl*.9; rz(p, n, vec2(0., 9.7), aA.y*(1. - aim)*(1. - dead) - rl*.62 + rc*.10 + br*.022*calm + dead*1.2 + sin(ph*2.)*.05*am); }
    else if (k > 20.5){ ry(p, n, vec2(.1, 0.), (1. - aim)*calm*(sin(tm*.43) + sin(tm*.71 + 2.))*.38 + sin(ph)*.12*am); rz(p, n, vec2(0., 10.6), dead*.6 - rc*.03 - rl*.34); }
    p.y += br*.07*calm*smoothstep(6.5, 10., p.y);
    rz(p, n, vec2(0., 6.6), -am*.24 - st*.10 - rl*.10 + rc*.09 + dead*.55); rx(p, n, vec2(6.6, 0.), sin(ph)*.07*am);
    ry(p, n, vec2(0.), iA.z - sin(ph)*.24*am);
  }
  p.y -= drop;
#else
  if (k > .5 && k < 1.5) p.xy += aA.yz*fract((p.z < 0. ? iA.x : iA.y)/aA.w);
  else if (k > 1.5 && k < 3.5){ rz(p, n, aA.yz, -(p.z < 0. ? iA.x : iA.y)/aA.w); if (k > 2.5) ry(p, n, vec2(aA.y, fract(aA.x)*100. - 50.), iA.z); }
  else {
    if (k > 4.5 && k < 5.5) rx(p, n, aA.yz, iA.w);
    if (k > 5.5 && k < 6.5){ float h = max(0., p.y - aA.y); p.x += h*h*.012*sin(uTime*2.3 + iC.x*30. + h*.12) - h*h*.10*iB.x; p.z += h*h*.007*sin(uTime*1.7 + iC.x*50.) + h*h*.08*iB.y; }
    if (k > 6.5 && k < 7.5) ry(p, n, aA.yz, uTime*aA.w*step(iC.w, .05));
    if (k > 7.5 && k < 8.5){ p.x -= aA.w < 1. ? iA.x : aA.w < 2. ? iA.y : 0.; rz(p, n, aA.yz, iA.z + fract(aA.w)); }   // ułamek: podniesienie lufy w spoczynku
    if (k > 8.5) rz(p, n, aA.yz, iA.w*aA.w);
    p.y += iB.z; rz(p, n, vec2(0., 3.), iB.x); rx(p, n, vec2(3., 0.), iB.y);
  }
#endif
}
`;
const U_VHEAD = 'attribute vec4 aE; attribute vec4 aS; varying vec4 vE; varying vec4 vS; varying vec4 vI; varying vec3 vWp; varying vec3 vOp;' + POSE;
const U_FHEAD = `
varying vec4 vE; varying vec4 vS; varying vec4 vI; varying vec3 vWp; varying vec3 vOp; uniform sampler2D tSurf, tArm, tMark; uniform float uGlow; uniform vec3 uDust, uRim; float gR, gM, gK; vec2 gN; vec3 gEm;
`;
const U_COL = `
#include <color_fragment>
{ vec3 c = diffuseColor.rgb; float kp = max(vS.z, 0.), gl = step(vS.z, -.01), ao = vS.w, dec = step(.5, vE.w); gR = vS.x; gM = vS.y; gK = kp;
  vec2 suv = mix(vE.xy*.052, vOp.xz*.052, dec) + fract(vI.x*vec2(7.31, 3.77)); vec4 dt = texture2D(tSurf, suv); gN = texture2D(tArm, suv).rg*2. - 1.;
  vec2 no = fract(vI.x*vec2(3.1, 5.7)); float nz = clamp((texture2D(tSurf, vOp.xz*.014 + no).b + texture2D(tSurf, vOp.xy*vec2(.014, .018) + no.yx).b - 1.)*1.5 + .5, 0., 1.);      // plamy na całą bryłę: sadza, żar
  // kalkomania: numer boczny losuje się na egzemplarz (pola 21 i 22 to dziesiątki i jedności)
  float q = floor(vE.w + .5) - 1., num = floor(10. + fract(vI.x*17.3)*89.); q = q > 20.5 ? mod(num, 10.) : q > 19.5 ? floor(num*.1) : q; float mk = texture2D(tMark, (vec2(mod(q, 4.), 3. - floor(q*.25)) + clamp(vE.xy, .02, .98))*.25).r*dec;
  // blacha: ton płyt, ciemne szczeliny, jaśniejsza góra
  c *= mix(1., .82 + .36*dt.a, kp)*mix(1., .58 + .42*dt.r, kp*.9)*mix(.84, 1.10, smoothstep(1., 15., vOp.y));
  c = mix(c, vec3(.78, .78, .74), mk*(.95 - .5*smoothstep(.52, .66, dt.b)));
  // brud siada w zakamarkach, farba schodzi z krawędzi do gołej stali
  float gr = smoothstep(.30, .95, (1. - ao)*1.1 + (dt.g - .5)*.55)*(1. - gl); c *= 1. - .50*gr; gR += .22*gr; gM *= 1. - .5*gr;
  float w = vE.z*step(.04, kp)*smoothstep(.40, .60, dt.b + .04*ao); c = mix(c, vec3(.46, .47, .49), w*.72); gM = mix(gM, .88, w*.8); gR = mix(gR, .34, w*.7);
  float low = 1. - smoothstep(0., 7.5, vWp.y + (dt.g - .5)*8.); c = mix(c, uDust*.62, low*.50*(1. - gl)); gR = mix(gR, .95, low*.6); gM *= 1. - low*.7;
  // uszkodzenia: sadza rozchodzi się łatami; wrak jest spalony i przez chwilę się żarzy
  float dm = smoothstep(.0, .14, nz*.75 + dt.g*.25 - 1.02 + vI.z*.66); c *= 1. - .82*dm; gR = mix(gR, .92, dm); gM *= 1. - .8*dm;
  float bd = min(1., vI.w*9.); c = mix(c, vec3(.030, .026, .024)*(.55 + dt.a) + vec3(.11, .040, .014)*smoothstep(.5, .7, dt.b)*.8, bd); gR = mix(gR, .9, bd); gM *= 1. - .7*bd;
  /* RANGA (część całkowita losu): 1 — jasna, polerowana stal, 2 — złoto. Barwi się tylko pancerz, który nie
     nosi koloru strony, więc nasi dalej są niebiescy, a wróg czerwony.                                       */
  float rg = floor(vI.x)*(1. - bd); if (rg > .5){ float mx = max(c.r, max(c.g, c.b)), sat = (mx - min(c.r, min(c.g, c.b)))/(mx + .01), pl = (1. - smoothstep(.42, .62, sat))*smoothstep(.02, .10, mx)*(1. - gl)*(1. - dec);
    vec3 st = rg > 1.5 ? vec3(1.05, .66, .17)*(.30 + mx*1.7) : vec3(.86, .94, 1.04)*(.26 + mx*1.5); c = mix(c, st, pl*(rg > 1.5 ? .78 : .62)); gM = mix(gM, .72, pl*.7); gR = mix(gR, .34, pl*.6); }
  gEm = diffuseColor.rgb*max(-vS.z, 0.)*uGlow*(1. + .8*rg)*(1. - bd) + c*max(0., vI.y - 1.)*.7;
#ifndef FOOT
  // żar: świeci w szczelinach płyt i w kilku przepalonych miejscach, stygnie od żółtego do ciemnej czerwieni
  float ht = max(0., 1. - vI.w*2.1), em = (smoothstep(.56, .80, nz)*smoothstep(.70, .25, dt.r) + smoothstep(.68, .98, nz)*.32)*bd*ht; gEm += vec3(2.6, .62*ht, .05*ht)*em;
#endif
  diffuseColor.rgb = c*(1. - gl)*vI.y; }
`;
const U_NORM = `
#include <normal_fragment_maps>
{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vE.xy), s1 = dFdy(vE.xy); float dt2 = s0.x*s1.y - s1.x*s0.y; vec3 T = q0*s1.y - q1*s0.y, Bt = q1*s0.x - q0*s1.x; float lT = dot(T, T), lB = dot(Bt, Bt);
  if (abs(dt2) > 1e-9 && lT > 1e-18 && lB > 1e-18){ float sg = sign(dt2); normal = normalize(normal + (T*inversesqrt(lT)*sg*gN.x + Bt*inversesqrt(lB)*sg*gN.y)*gK*.9*(1. - vE.z)); } }
`;
const U_AO = `
{ float ao = vS.w; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao*min(1., ao + .15); reflectedLight.directDiffuse *= .40 + .60*ao; reflectedLight.directSpecular *= .25 + .75*ao; }
`;
// obrys w świetle nieba: odkleja sylwetkę od gruntu, mocniej od góry
const U_OUT = `
{ vec3 vn = normalize(normal); float up = clamp(dot(vn, normalize((viewMatrix*vec4(0., 1., 0., 0.)).xyz))*.5 + .5, 0., 1.), fr = pow(1. - clamp(vn.z, 0., 1.), 2.6); outgoingLight += (uRim + (vI.x > 2. ? vec3(.62, .38, .06) : vI.x > 1. ? vec3(.10, .20, .30) : vec3(0.)))*fr*(.25 + .75*up)*vS.w*(1. - min(1., vI.w*9.)*.8); }
if (zly(outgoingLight)) outgoingLight = diffuseColor.rgb*.25; outgoingLight = min(outgoingLight, vec3(12.));
#include <opaque_fragment>
`;
const poseIn = 'vec3 transformed = position; { vec3 nn = normal; pose(transformed, nn); }';
export function unitMat(foot){
  const m = new THREE.MeshStandardMaterial({ vertexColors: true }); if (foot) m.defines = { ...m.defines, FOOT: 1 };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tSurf: { value: TEX.surf }, tArm: { value: TEX.armn }, tMark: { value: TEX.mark }, uGlow: U3.uGlow, uDust: U3.uDust, uRim: U3.uRim, uTime: U3.uTime });
    s.vertexShader = U_VHEAD + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 poseP = position, objectNormal = normal; pose(poseP, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = poseP;')
      .replace('#include <project_vertex>', `vE = aE; vS = aS; vI = iC; vOp = position;
      #ifdef FOOT
        vI.w *= .035;                                        // poległy piechur przygasa, ale się nie zwęgla
      #endif
      { vec4 w4 = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        w4 = instanceMatrix*w4;
      #endif
        vWp = (modelMatrix*w4).xyz; }
      #include <project_vertex>`);
    s.fragmentShader = U_FHEAD + GUARD + s.fragmentShader.replace('#include <color_fragment>', U_COL).replace('#include <normal_fragment_maps>', U_NORM).replace('#include <aomap_fragment>', U_AO).replace('#include <opaque_fragment>', U_OUT)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR + (texture2D(tSurf, vOp.xz*.05 + vOp.yy*.03).g - .5)*.26, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(gM, 0., 1.);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEm;');
  };
  m.customProgramCacheKey = () => 'unit' + (foot ? 'F' : 'V');
  return m;
}
export function unitDepth(foot){
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); if (foot) m.defines = { ...m.defines, FOOT: 1 };
  m.onBeforeCompile = s => { s.uniforms.uTime = U3.uTime; s.vertexShader = POSE + s.vertexShader.replace('#include <begin_vertex>', poseIn); };
  m.customProgramCacheKey = () => 'unitd' + (foot ? 'F' : 'V');
  return m;
}
/* LISTOWIE: normalne są już policzone „od środka korony", więc nie wolno ich
   odwracać na tylnych stronach kart; wiatr kołysze czubkami.                  */
export function leafMat(){
  const m = new THREE.MeshLambertMaterial({ map: TEX.leaf, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true });
  m.onBeforeCompile = s => { s.uniforms.uTime = U3.uTime; s.uniforms.uBio = U3.uBio; s.uniforms.uRim = U3.uRim;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float ph = instanceMatrix[3].x*.013 + instanceMatrix[3].z*.021; float k = position.y*position.y*.0011; transformed.x += sin(uTime*1.3 + ph)*k + sin(uTime*3.1 + ph*2. + position.y)*k*.3; transformed.z += cos(uTime*1.1 + ph)*k*.6; }
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n { vec3 up = (viewMatrix*vec4(0., 1., 0., 0.)).xyz; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74, .80, .88), step(1.5, uBio)*smoothstep(-.1, .6, dot(normalize(vNormal), up))*.82); }')
      // z daleka mipmapa zjada listki: próg rośnie razem z poziomem, żeby korona nie łysiała
      .replace('#include <alphatest_fragment>', '{ vec2 px = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv)))*512.; diffuseColor.a *= 1. + .34*max(0., log2(max(px.x, px.y))); }\n#include <alphatest_fragment>')
      // liść przepuszcza słońce (żółtawy blask pod światło), a sylwetkę obrysowuje niebo
      .replace('#include <opaque_fragment>', '{ float nv = clamp(normalize(vNormal).z, 0., 1.), fr = pow(1. - nv, 2.); vec3 up = (viewMatrix*vec4(0., 1., 0., 0.)).xyz; float u = dot(normalize(vNormal), up)*.5 + .5; outgoingLight += diffuseColor.rgb*vec3(1.10, 1.0, .40)*fr*u*.55 + uRim*fr*u*.16; }\n#include <opaque_fragment>')
      .replace('void main() {', 'uniform float uBio; uniform vec3 uRim;\nvoid main() {'); };
  return m;
}

/* --------------------------------- TEREN ---------------------------------
   Jedna mapa sterująca na cały świat (piksel co 4 jednostki): trawa, skała,
   ściółka i odległość od osi drogi. Resztę liczy shader: warstwy mieszają się
   WYSOKOŚCIĄ (trawa wyrasta między kamieniami, a nie prześwituje), strome
   zbocza odsłaniają skałę, a środkiem traktu biegnie popękany asfalt.        */
export function groundMat(ctrl){
  const tex = new THREE.DataTexture(ctrl.data, ctrl.w, ctrl.h, THREE.RGBAFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tCtl: { value: tex }, tDirt: { value: TEX.dirt }, tGrass: { value: TEX.grass }, tRock: { value: TEX.rock }, tLitter: { value: TEX.litter }, tAsph: { value: TEX.asphalt },
      uMap: { value: new THREE.Vector4(ctrl.x, ctrl.y, 1/(ctrl.w*ctrl.step), 1/(ctrl.h*ctrl.step)) }, uB: { value: new THREE.Vector4(ctrl.x, ctrl.y, ctrl.x + ctrl.w*ctrl.step, ctrl.y + ctrl.h*ctrl.step) }, uRoad: { value: ctrl.road }, uFade: { value: ctrl.fade }, uBio: U3.uBio });
    s.vertexShader = 'varying vec3 vGw; varying vec3 vGn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGw = (modelMatrix*vec4(position, 1.)).xyz; vGn = normal;');
    s.fragmentShader = `varying vec3 vGw; varying vec3 vGn; uniform sampler2D tCtl, tDirt, tGrass, tRock, tLitter, tAsph; uniform vec4 uMap, uB; uniform vec2 uRoad; uniform float uFade; uniform float uBio; vec2 gN; float gR;
    ` + s.fragmentShader.replace('#include <map_fragment>', `
    { vec2 w = vGw.xz; vec4 c = texture2D(tCtl, (w - uMap.xy)*uMap.zw);
      float mac = texture2D(tDirt, w*.00083).g, mac2 = texture2D(tLitter, w*.0019 + .3).g;
      vec4 d = texture2D(tDirt, w*.0072), d2 = texture2D(tDirt, w.yx*.0031 + .37), g = texture2D(tGrass, w*.0125), l = texture2D(tLitter, w*.0105), a = texture2D(tAsph, w*.0068);
      vec2 rw = vGn.y > .86 ? w : (abs(vGn.x) > abs(vGn.z) ? vec2(w.y, vGw.y*1.3 + w.x*.4) : vec2(w.x, vGw.y*1.3 + w.y*.4)); vec4 r = texture2D(tRock, rw*.0066);
      float slope = 1. - smoothstep(.74, .90, vGn.y + (mac2 - .5)*.10);
      float wr = max(c.g, slope), wg = c.r*(1. - wr), wl = c.b*(1. - wr), wd = max(0., 1. - c.r - c.b)*(1. - wr);
      // mieszanie wysokością: wygrywa ta warstwa, która w tym miejscu wystaje
      vec4 hv = vec4(wd*1.25 + d.g*.55, wg*1.25 + g.g*.6, wr*1.3 + r.g*.5, wl*1.25 + l.g*.5)*step(vec4(.004), vec4(wd, wg, wr, wl)); float top = max(max(hv.x, hv.y), max(hv.z, hv.w)) - .16; vec4 b = max(hv - top, 0.); b /= dot(b, vec4(1.));
      vec3 cd = mix(vec3(.082, .054, .034), vec3(.415, .292, .186), clamp(d.r*.62 + d2.r*.34 - .02, 0., 1.)); cd *= .56 + .92*mac; cd = mix(cd, cd*vec3(.70, .72, .78), smoothstep(.50, .70, mac2)*.8);
      vec3 cg = mix(vec3(.028, .040, .012), vec3(.205, .228, .070), g.r); cg = mix(cg, cg*vec3(1.26, 1.05, .76), smoothstep(.42, .66, mac)); cg *= .75 + .6*mac2;
      vec3 cr = mix(vec3(.040, .033, .027), vec3(.315, .268, .212), r.r); cr *= .72 + .62*mac2; cr = mix(cr, cr*vec3(1.12, .92, .74), smoothstep(.4, .7, mac)); float st = sin(vGw.y*.55 + (d.g - .5)*3.4 + mac*9.); cr *= 1. + .11*st*slope; vec3 cl = mix(vec3(.030, .026, .014), vec3(.170, .138, .068), l.r);
      if (uBio > 1.5){ vec3 sn = mix(vec3(.40, .46, .56), vec3(.80, .85, .92), clamp(.35 + d2.r*.5 + g.r*.3, 0., 1.))*(.86 + .26*mac); cg = sn; cl = mix(cl, sn, .82); cr = mix(cr*vec3(.85, .92, 1.05), sn, (1. - slope)*.75); cd = mix(cd*vec3(.80, .86, .98), sn, smoothstep(.40, .62, mac2*.6 + d2.g*.45)*.86); }
      else if (uBio > .5){ float du = .5 + .5*sin(dot(w, vec2(.055, .025)) + mac*16. + (d2.g - .5)*5.); cg = mix(vec3(.330, .225, .122), vec3(.600, .440, .262), clamp(g.r*.35 + d2.r*.45 + du*.24, 0., 1.))*(.80 + .36*mac); cl = cg*.78; cd *= vec3(1.42, 1.22, 1.0); cr *= vec3(1.62, 1.18, .82); }
      vec3 col = cd*b.x + cg*b.y + cr*b.z + cl*b.w; gN = (d.ba*2. - 1. + (d2.ab*2. - 1.)*.4)*b.x*1.0 + (g.ba*2. - 1.)*b.y*.9 + (r.ba*2. - 1.)*b.z*1.25 + (l.ba*2. - 1.)*b.w*.9; gR = .96 - b.z*.12;
      // droga: odległość od osi w jednostkach; asfalt urywa się nierówno, miejscami go brak
      float ds = c.a*160., edge = (d2.g - .5)*15. + (d.g - .5)*9., as = 1. - smoothstep(uRoad.x - 1.2, uRoad.x + .8, ds + edge*.8); as *= smoothstep(.0, .05, .60 - mac2 + (d.g - .5)*.20) ;
      float rut = (1. - smoothstep(3.2, 6., abs(ds - uRoad.x - 11. + edge*.12))) + (1. - smoothstep(3., 5.5, abs(ds - uRoad.x - 27. + edge*.12)))*.8; col *= 1. - .34*rut*b.x*(.5 + .6*d.r);
      vec3 ca = mix(vec3(.030, .031, .033), vec3(.165, .160, .150), a.r); float ln = (1. - smoothstep(.7, 1.2, ds))*step(.42, fract(w.x/44.))*smoothstep(.30, .52, a.r + (d.g - .5)*.8); ca = mix(ca, vec3(.62, .50, .20), ln*.75);
      float sh = (1. - smoothstep(.6, 1.2, abs(ds - uRoad.x + 5.)))*smoothstep(.32, .55, a.r + (d2.g - .5)*.8); ca = mix(ca, vec3(.52, .52, .48), sh*.55);
      ca = mix(ca, cd*.9, smoothstep(.50, .74, d2.g + (d.g - .5)*.5)*.75);
      col = mix(col, ca, as); gN = mix(gN, (a.ba*2. - 1.)*.8, as); gR = mix(gR, .80, as);
      // brzeg świata: teren gaśnie w ciemność, jak nieodkryta część mapy
      vec2 e2 = min(w - uB.xy, uB.zw - w); float e = clamp(min(e2.x, e2.y)/uFade + (mac2 - .5)*.35, 0., 1.); col *= .012 + .988*e*e*(3. - 2.*e);
      diffuseColor.rgb = col; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { vec3 Tx = (viewMatrix*vec4(1., 0., 0., 0.)).xyz, Tz = (viewMatrix*vec4(0., 0., 1., 0.)).xyz; normal = normalize(normal + (Tx*gN.x + Tz*gN.y)*.95); }');
  };
  m.userData.tex = tex;
  return m;
}
