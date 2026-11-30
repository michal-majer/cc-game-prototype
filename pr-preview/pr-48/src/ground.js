/* =========================================================================
   FRONT — TEREN MALOWANY PRZEZ KOD

   Mapa nie jest układana z kafli. Każdy piksel gruntu jest liczony z dwóch
   miar, które render i tak ma: odległości od najbliższego traktu (trackT)
   i odległości od osi pola (outerT), zaburzonych szumem. Z nich wychodzi
   rodzaj gruntu — ubita ziemia, trawa, zarośla, las, skała — a ton w obrębie
   rodzaju daje drugi szum i ziarno. Granic między rodzajami nie widać, bo ich
   nie ma: jest strefa przejścia postrzępiona na pojedynczych pikselach.

   Na gotowy grunt idą OBIEKTY rysowane pojedynczo: drzewa i świerki w lesie,
   krzaki i głazy na poboczu, leje, zapory i wraki na trakcie (gęściej im
   bliżej bastionu). Wszystko po funkcji mieszającej z pozycji, więc ta sama
   misja wygląda tak samo po każdym wejściu.

   Wynik to kilka dużych płócien (do 1024 px), które render kładzie jako
   sprite'y — raz na misję, nie co klatkę.
   ========================================================================= */

import { CELL } from './config.js';

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
// Deterministyczne mieszanie po pozycji: ta sama misja wygląda tak samo po każdym wejściu.
function hash2(a, b){
  let n = (Math.imul(a|0, 73856093) ^ Math.imul(b|0, 19349663)) >>> 0;
  n ^= n >>> 13; n = Math.imul(n, 1274126177) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
}
const rnd = (a, b) => (hash2(a, b) % 4096) / 4096;
// Szum z interpolacją: wartości w węzłach rzadkiej kraty, wygładzone między nimi.
function vnoise(x, y){
  const xi = Math.floor(x), yi = Math.floor(y), xf = x-xi, yf = y-yi;
  const u = xf*xf*(3-2*xf), v = yf*yf*(3-2*yf);
  const g = (a, b) => (hash2(a, b) % 1024) / 1024;
  const a = g(xi,yi), b = g(xi+1,yi), c = g(xi,yi+1), d = g(xi+1,yi+1);
  return (a*(1-u)+b*u)*(1-v) + (c*(1-u)+d*u)*v;
}

const G = 4;                       // krok rzadkiej kraty pól (trackT, szumy)
const u32 = (r, g, b) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
const pal = list => new Uint32Array(list.map(h => { const n = parseInt(h.slice(1), 16); return u32(n >> 16 & 255, n >> 8 & 255, n & 255); }));
// sześć tonów na rodzaj gruntu, od cienia do światła
const DIRT  = pal(['#4f4033', '#62503f', '#75604b', '#877058', '#998065', '#ab9173']);
const GRASS = pal(['#3d4f2c', '#4a5e34', '#566d3c', '#637c45', '#708b4e', '#7f9b58']);
const SCRUB = pal(['#3c4329', '#4a5031', '#585d39', '#676a42', '#76774b', '#868555']);
const WOOD  = pal(['#23331f', '#2a3d25', '#31472b', '#385131', '#405b37', '#48663e']);
const ROCK  = pal(['#474b4e', '#565b5f', '#666c70', '#767d82', '#878e93', '#99a0a5']);

// Rodzaj gruntu w punkcie — ta sama reguła co w pętli pikseli, dla rozstawiania obiektów.
function matAt(env, x, y){
  if (inYard(env, x, y, 18)) return 'plac';
  const n = vnoise(x/338, y/338)*0.82 + vnoise(x/135, y/135)*0.18 - 0.5;
  if (env.trackT(x, y) + n*0.85 < 0.95) return 'ziemia';
  const v = env.outerT(y) + n*0.80;
  if (v < 0.84) return 'trawa';
  if (v < 0.96) return 'krzaki';
  return vnoise(x/260 + 91, y/260 + 57) > 0.58 ? 'kamien' : 'las';
}
/* WYSOKOŚĆ TERENU. Pole gry jest płaskie — drogi, baza i twierdza leżą na zerze,
   bo tam chodzą jednostki i tam leży nakładka z informacją. Wszystko POZA tym
   się wznosi: między drogami łagodne garby (trakty biegną dolinami), na
   obrzeżach pola prawdziwe wzgórza. Od strony kamery (południe) niżej, żeby
   wzgórze nie zasłaniało drogi, która biegnie za nim.                        */
const smooth = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t*t*(3 - 2*t); };
function flatK(env, x, y){            // 0 w płaskich prostokątach (plac bazy, twierdza), 1 z dala od nich
  let k = 1;
  for (const f of env.flats || []){
    const dx = Math.max(f.x - x, 0, x - (f.x + f.w)), dy = Math.max(f.y - y, 0, y - (f.y + f.h));
    k = Math.min(k, smooth(Math.hypot(dx, dy)/70));
  }
  return k;
}
function riseOf(env, t, x, y){
  const n = vnoise(x/230 + 3, y/230 + 8)*0.62 + vnoise(x/74 + 11, y/74 + 2)*0.38;
  const hill = smooth((t - 1.75)/2.4)*(8 + 30*n);                 // garby między drogami
  const rim  = smooth((env.outerT(y) - 0.92)/0.55)*(26 + 86*n);   // wzgórza na obrzeżu
  return (hill + rim)*(y > env.axisY ? 0.5 : 1);
}
export function heightAt(env, x, y){
  if (!env.relief) return 0;
  const k = flatK(env, x, y); if (k <= 0) return 0;
  const t = env.trackT(x, y); if (t < 1.75 && env.outerT(y) < 0.92) return 0;
  return riseOf(env, t, x, y)*k;
}
const inYard = (env, x, y, m) => x > env.yard.x - m && x < env.yard.x + env.yard.w + m && y > env.yard.y - m && y < env.yard.y + env.yard.h + m;

/* ------------------------------ obiekty --------------------------------- */
const ell = (c, x, y, rx, ry, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.2832); c.fill(); };
const poly = (c, pts, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i+1]); c.closePath(); c.fill(); };
const line = (c, x1, y1, x2, y2, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };

function tree(c, x, y, r, h){
  ell(c, x + r*0.6, y + r*0.55, r*0.95, r*0.5, 'rgba(0,0,0,.40)');
  const t = (h >>> 5) % 3;
  if (h & 1){                                    // liściaste: trzy kręgi, światło z lewej-góry
    const A = ['#2a4630', '#2f4728', '#33482a'][t], Bc = ['#3a6440', '#476636', '#4e663f'][t], Cc = ['#578848', '#6c9045', '#7b9057'][t];
    ell(c, x, y, r, r*0.92, A); ell(c, x - r*0.18, y - r*0.2, r*0.74, r*0.68, Bc); ell(c, x - r*0.36, y - r*0.4, r*0.40, r*0.36, Cc);
    c.fillStyle = Cc; for (let i = 0; i < 5; i++) c.fillRect(x + (rnd(h, i) - 0.5)*r*1.3, y + (rnd(i, h) - 0.6)*r*1.2, 1.4, 1.2);
  } else {                                       // świerk: trzy piętra, lewa połać w świetle
    const A = ['#1d3829', '#20402b', '#233a26'][t], Bc = ['#32604a', '#38694b', '#3f6342'][t];
    line(c, x, y + r*0.6, x, y + r*0.2, 2, '#2a2016');
    for (let i = 0; i < 3; i++){
      const w = r*(0.95 - i*0.24), yy = y + r*0.45 - i*r*0.52;
      poly(c, [x - w, yy, x, yy - r*0.95, x + w, yy], A); poly(c, [x - w, yy, x, yy - r*0.95, x - w*0.08, yy], Bc);
    }
  }
}
function bush(c, x, y, r, h){
  ell(c, x + r*0.5, y + r*0.4, r, r*0.5, 'rgba(0,0,0,.32)');
  const A = (h & 4) ? '#405a33' : '#4c663a', Bc = (h & 4) ? '#5a7e48' : '#6f8a4e';
  ell(c, x, y, r, r*0.74, A); ell(c, x - r*0.4, y - r*0.1, r*0.6, r*0.52, A); ell(c, x - r*0.2, y - r*0.24, r*0.56, r*0.4, Bc);
}
function rock(c, x, y, r, h){
  ell(c, x + r*0.5, y + r*0.45, r, r*0.5, 'rgba(0,0,0,.36)');
  const k = (h >>> 9 & 3)*0.07;
  poly(c, [x - r, y + r*0.3, x - r*(0.7 + k), y - r*0.5, x - r*0.1, y - r*(0.8 + k), x + r*0.7, y - r*0.45, x + r, y + r*0.25, x + r*0.3, y + r*0.6], '#6f767c');
  poly(c, [x - r*(0.7 + k), y - r*0.5, x - r*0.1, y - r*(0.8 + k), x + r*0.2, y - r*0.2, x - r*0.5, y], '#b3bcc4');
  poly(c, [x + r*0.2, y - r*0.2, x + r*0.7, y - r*0.45, x + r, y + r*0.25, x + r*0.3, y + r*0.6], '#4c5258');
}
function crater(c, x, y, r){
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(12,10,8,.9)'); g.addColorStop(.6, 'rgba(26,21,16,.75)'); g.addColorStop(1, 'rgba(40,33,25,0)');
  c.fillStyle = g; c.beginPath(); c.ellipse(x, y, r, r*0.7, 0, 0, 6.2832); c.fill();
  c.strokeStyle = 'rgba(130,112,86,.55)'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(x, y, r*0.82, r*0.56, 0, 0.3, 2.4); c.stroke();
  c.strokeStyle = 'rgba(8,7,6,.5)'; c.beginPath(); c.ellipse(x, y, r*0.82, r*0.56, 0, 3.5, 5.6); c.stroke();
}
// jeż przeciwpancerny: trzy skrzyżowane kształtowniki
function hedgehog(c, x, y, s){
  ell(c, x + 2, y + s*0.7, s, s*0.3, 'rgba(0,0,0,.4)');
  for (const [a, b] of [[-1, -1, 1, 1], [1, -1, -1, 1], [0, -1.2, 0, 1]].map(v => [[x + v[0]*s, y + v[1]*s*0.8], [x + v[2]*s, y + v[3]*s*0.8]])){
    line(c, a[0], a[1], b[0], b[1], 2.6, '#191512'); line(c, a[0] - 0.4, a[1] - 0.4, b[0] - 0.4, b[1] - 0.4, 1.2, '#6b5444');
  }
}
function sandbags(c, x, y, h){
  for (let i = 0; i < 5; i++){
    const bx = x + (i - 2)*5.2, by = y + Math.abs(i - 2)*1.6 * ((h & 8) ? 1 : -1);
    ell(c, bx + 1, by + 1.6, 3.6, 2.2, 'rgba(0,0,0,.4)'); ell(c, bx, by, 3.6, 2.3, i % 2 ? '#b09a6a' : '#9a8656'); ell(c, bx - 0.8, by - 0.7, 1.8, 0.8, '#c9b784');
  }
}
function wreck(c, x, y, h){
  ell(c, x, y + 3, 16, 7, 'rgba(8,7,6,.55)');
  c.save(); c.translate(x, y); c.rotate(((h >>> 6) % 100)/100*1.2 - 0.6);
  c.fillStyle = '#16130f'; c.fillRect(-12, -1, 24, 6);
  poly(c, [-11, 0, -12, -4, -7, -6, 8, -6, 12, -3, 11, 0], '#2a2520'); poly(c, [-7, -6, 8, -6, 10, -4, -10, -4], '#3a332b');
  c.fillStyle = '#26211c'; c.fillRect(-5, -10, 10, 5); line(c, 3, -8, 13, -4, 1.8, '#15120f');
  c.fillStyle = '#5a3a26'; c.fillRect(-9, -3, 4, 1.4); c.fillRect(2, -5, 3, 1);
  c.restore();
}

/* Rozstawienie obiektów — JEDNA reguła dla malowanych znaczków i dla brył 3D.
   Zwraca, co stoi w danym prostokącie świata: rodzaj, pozycję, rozmiar i ziarno. */
function* placements(env, x0, y0, x1, y1, PAD = 44){
  const T = 26;
  const gx0 = Math.floor((x0 - PAD)/T), gx1 = Math.ceil((x1 + PAD)/T);
  const gy0 = Math.floor((y0 - PAD)/T), gy1 = Math.ceil((y1 + PAD)/T);
  const span = Math.max(1, env.endX - env.startX);
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++){
    const hh = hash2(gx*3 + 11, gy*5 + 29), roll = hh % 100;
    const x = gx*T + T/2 + (((hh >>> 17) % 100)/100 - 0.5)*T*0.8, y = gy*T + T/2 + (((hh >>> 23) % 100)/100 - 0.5)*T*0.8;
    const sz = ((hh >>> 11) % 100)/100;
    switch (matAt(env, x, y)){
      case 'las':    if (roll < 66) yield { k: 'tree', x, y, r: 9 + sz*8, h: hh }; else if (roll < 78) yield { k: 'bush', x, y, r: 4 + sz*3, h: hh }; break;
      case 'kamien': if (roll < 36) yield { k: 'rock', x, y, r: 5 + sz*8, h: hh }; else if (roll < 48) yield { k: 'tree', x, y, r: 8 + sz*5, h: hh & ~1 }; break;
      case 'krzaki': if (roll < 30) yield { k: 'bush', x, y, r: 4 + sz*4, h: hh }; else if (roll < 40) yield { k: 'tree', x, y, r: 8 + sz*6, h: hh }; else if (roll < 46) yield { k: 'rock', x, y, r: 3 + sz*4, h: hh }; break;
      case 'trawa': {
        // ZAGAJNIKI między drogami: drzewa stoją kępami (szum), nie rozsypane równo,
        // i trzymają się z dala od traktu — tam ma być widać walkę.
        const grove = env.trackT(x, y) > 1.45 && vnoise(x/120 + 40, y/120 + 9) > 0.56;
        if (grove && roll < 46) yield { k: 'tree', x, y, r: 8 + sz*7, h: hh };
        else if (roll < (grove ? 60 : 7)) yield { k: 'bush', x, y, r: 3 + sz*3, h: hh };
        else if (roll > 96) yield { k: 'rock', x, y, r: 2.5 + sz*3, h: hh };
        break;
      }
      case 'ziemia': {
        if (x < env.startX + 2*CELL || x > env.endX - 30) break;
        const far = Math.min(1, (x - env.startX)/span), ch = 3 + 11*far;      // im bliżej bastionu, tym gęściej
        if (roll < ch) yield { k: 'crater', x, y, r: 6 + sz*9, h: hh };
        else if (roll < ch*1.5) yield { k: 'hedge', x, y, r: 4.5 + sz*2, h: hh };
        else if (roll < ch*1.8) yield { k: 'bags', x, y, r: 1, h: hh };
        else if (roll < ch*1.95 && far > 0.25) yield { k: 'wreck', x, y, r: 1, h: hh };
        break;
      }
    }
  }
}
// `only` — lista rodzajów do namalowania (scena 3D maluje same leje; reszta stoi jako bryły)
function stamps(c, env, ox, oy, w, h){
  c.save(); c.translate(-ox, -oy);
  for (const p of placements(env, ox, oy, ox + w, oy + h)){
    if (env.only && !env.only.includes(p.k)) continue;
    switch (p.k){
      case 'tree': tree(c, p.x, p.y, p.r, p.h); break;
      case 'bush': bush(c, p.x, p.y, p.r, p.h); break;
      case 'rock': rock(c, p.x, p.y, p.r, p.h); break;
      case 'crater': crater(c, p.x, p.y, p.r); break;
      case 'hedge': hedgehog(c, p.x, p.y, p.r); break;
      case 'bags': sandbags(c, p.x, p.y, p.h); break;
      case 'wreck': wreck(c, p.x, p.y, p.h); break;
    }
  }
  c.restore();
}
/* To samo rozstawienie jako lista brył dla sceny 3D: rodzaj modelu, pozycja,
   skala (z promienia znaczka) i obrót. Leje zostają namalowane na gruncie.    */
export function groundProps(env){
  const M = env.margin, out = [];
  for (const p of placements(env, env.x - M, env.y - M, env.x + env.w + M, env.y + env.h + M, 0)){
    if (p.k === 'crater') continue;
    const rot = (p.h % 628)/100, h = heightAt(env, p.x, p.y);
    if (p.k === 'tree') out.push({ k: ((p.h & 1) && h < 40) ? 'tree' : 'pine', x: p.x, y: p.y, s: p.r/10.5, r: rot, h });
    else if (p.k === 'bush') out.push({ k: 'bush', x: p.x, y: p.y, s: p.r/5, r: rot, h });
    else if (p.k === 'rock') out.push({ k: 'rock', x: p.x, y: p.y, s: p.r/6*(1 + h/90), r: rot, h });
    else if (p.k === 'hedge') out.push({ k: 'hedge', x: p.x, y: p.y, s: p.r/5, r: rot, h: 0 });
    else out.push({ k: p.k, x: p.x, y: p.y, s: 1, h: 0, r: p.k === 'bags' ? ((p.h & 8) ? 0 : Math.PI) + (rot % 1 - 0.5)*0.8 : rot });
  }
  return out;
}

/* env: { x, y, w, h — prostokąt świata · margin — zapas dookoła ·
          trackT(x,y), outerT(y) — miary z renderu · startX, endX — początek
          i koniec traktu · yard — prostokąt placu bazy (bez obiektów) }      */
export function paintGround(env){
  const M = env.margin, F = env.fade || M, X0 = Math.floor(env.x - M), Y0 = Math.floor(env.y - M);
  const W = Math.ceil(env.w + 2*M), H = Math.ceil(env.h + 2*M);
  const cw = Math.ceil(W/G) + 2, chh = Math.ceil(H/G) + 2;
  const TT = new Float32Array(cw*chh), TR = new Float32Array(cw*chh), OV = new Float32Array(cw*chh),
        MM = new Float32Array(cw*chh), RK = new Float32Array(cw*chh), HH = new Float32Array(cw*chh);
  for (let j = 0; j < chh; j++){
    const y = Y0 + j*G, ov = env.outerT(y);
    for (let i = 0; i < cw; i++){
      const x = X0 + i*G, k = j*cw + i;
      const n = vnoise(x/338, y/338)*0.82 + vnoise(x/135, y/135)*0.18 - 0.5;
      let t = env.trackT(x, y);
      if (inYard(env, x, y, 26)) t = Math.min(t, 0.2);          // baza stoi na ubitej ziemi
      TR[k] = t; TT[k] = t + n*0.85; OV[k] = ov + n*0.80;
      MM[k] = vnoise(x/64 + 7, y/64 + 3)*0.62 + vnoise(x/21 + 31, y/21 + 17)*0.38;
      RK[k] = vnoise(x/260 + 91, y/260 + 57);
      HH[k] = heightAt(env, x, y);
    }
  }
  const out = [], CH = 1024;
  for (let oy = 0; oy < H; oy += CH) for (let ox = 0; ox < W; ox += CH){
    const w = Math.min(CH, W - ox), h = Math.min(CH, H - oy);
    const cv = mk(w, h), c = cv.getContext('2d'), id = c.createImageData(w, h), d = new Uint32Array(id.data.buffer);
    for (let py = 0; py < h; py++){
      const wy = oy + py, gy = wy/G, j = gy | 0, fy = gy - j;
      const edgeY = Math.min(wy, H - 1 - wy);
      for (let px = 0; px < w; px++){
        const wx = ox + px, gx = wx/G, i = gx | 0, fx = gx - i, k = j*cw + i;
        const a = (1 - fx)*(1 - fy), b = fx*(1 - fy), e = (1 - fx)*fy, f = fx*fy;
        let hsh = (Math.imul(wx + X0, 374761393) + Math.imul(wy + Y0, 668265263)) | 0;
        hsh = Math.imul(hsh ^ (hsh >>> 13), 1274126177); const g = ((hsh ^ (hsh >>> 16)) & 1023)/1023;   // ziarno piksela
        const tt = TT[k]*a + TT[k+1]*b + TT[k+cw]*e + TT[k+cw+1]*f + (g - 0.5)*0.07;
        const mm = MM[k]*a + MM[k+1]*b + MM[k+cw]*e + MM[k+cw+1]*f;
        // rzeźba: drobny szum potraktowany jak wysokość, cieniowany od zachodu —
        // płaski grunt dostaje fałdy, które czyta się jak teren, nie jak tapetę
        const relief = ((MM[k] - MM[k+1]) + (MM[k+cw] - MM[k]))*9;
        let P, s;
        if (tt < 0.95){
          P = DIRT; s = 2.3 + (mm - 0.5)*4.4 + (g - 0.5)*1.7;
          const tr = TR[k]*a + TR[k+1]*b + TR[k+cw]*e + TR[k+cw+1]*f;
          if ((Math.abs(tr - 0.26) < 0.035 || Math.abs(tr - 0.47) < 0.03) && mm > 0.36) s -= 1.3;   // koleiny
          if (tt > 0.86) s -= 0.9;                                                                 // brzeg traktu
        } else {
          const v = OV[k]*a + OV[k+1]*b + OV[k+cw]*e + OV[k+cw+1]*f + (g - 0.5)*0.06;
          if (v < 0.84){
            P = GRASS; s = 2.4 + (mm - 0.5)*4.8 + (g - 0.5)*1.9;
            if (tt < 1.07 && g > 0.42) { P = SCRUB; s -= 0.4; }       // wydeptana trawa przy trakcie
            else if (g > 0.988) s += 2.2;                              // pojedyncze źdźbła w świetle
          } else if (v < 0.96){ P = SCRUB; s = 2.2 + (mm - 0.5)*4.6 + (g - 0.5)*2; }
          else if ((RK[k]*a + RK[k+1]*b + RK[k+cw]*e + RK[k+cw+1]*f) > 0.58){ P = ROCK; s = 2.2 + (mm - 0.5)*5 + (g - 0.5)*2.2; }
          else { P = WOOD; s = 2.4 + (mm - 0.5)*4.4 + (g - 0.5)*1.8; }
          // wyniosłości odsłaniają skałę — im wyżej, tym więcej
          const hh = HH[k]*a + HH[k+1]*b + HH[k+cw]*e + HH[k+cw+1]*f;
          if (hh > 44 + (g - 0.5)*34 + (mm - 0.5)*30){ P = ROCK; s = 2.0 + (mm - 0.5)*5 + (g - 0.5)*2.2; }
        }
        s += relief;
        let col = P[s < 0 ? 0 : s > 5 ? 5 : s | 0];
        // zapas dookoła świata gaśnie w czerń — mapa nie urywa się nożem
        const edge = Math.min(edgeY, wx, W - 1 - wx);
        if (edge < F){
          const q = 0.12 + 0.88*(edge/F)*(edge/F);
          col = u32((col & 255)*q | 0, (col >> 8 & 255)*q | 0, (col >> 16 & 255)*q | 0);
        }
        d[py*w + px] = col;
      }
    }
    c.putImageData(id, 0, 0);
    stamps(c, env, X0 + ox, Y0 + oy, w, h);
    // obiekty w zapasie też gasną
    if (ox === 0 || oy === 0 || ox + w >= W || oy + h >= H){
      c.save(); c.translate(-ox, -oy);
      for (const [x, y, ww, hh2, x1, y1, x2, y2] of [[0, 0, W, F, 0, 0, 0, F], [0, H - F, W, F, 0, H, 0, H - F], [0, 0, F, H, 0, 0, F, 0], [W - F, 0, F, H, W, 0, W - F, 0]]){
        const gr = c.createLinearGradient(x1, y1, x2, y2); gr.addColorStop(0, 'rgba(6,8,10,.9)'); gr.addColorStop(1, 'rgba(6,8,10,0)');
        c.fillStyle = gr; c.fillRect(x, y, ww, hh2);
      }
      c.restore();
    }
    out.push({ canvas: cv, x: X0 + ox, y: Y0 + oy });
  }
  return out;
}

/* Plac bazy: betonowe płyty pod siatką, asfaltowa opaska dookoła i żółte
   szewrony przy wyjeździe na trakt. Osobne płótno, bo siatka ROŚNIE w trakcie
   kampanii (kolumny za zajęte cele) — wtedy przemalowujemy plac, nie mapę.   */
export function paintPlaza(cols, rows){
  const P = 12, W = cols*CELL + P*2, H = rows*CELL + P*2;
  const cv = mk(W, H), c = cv.getContext('2d');
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.roundRect(3, 4, W - 3, H - 3, 5); c.fill();
  c.fillStyle = '#353a41'; c.beginPath(); c.roundRect(0, 0, W - 3, H - 3, 5); c.fill();
  c.fillStyle = '#434951'; c.beginPath(); c.roundRect(2, 2, W - 7, H - 7, 4); c.fill();
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++){
    const x = P + q*CELL, y = P + r*CELL, t = (hash2(q + 900, r + 900) % 5);
    c.fillStyle = ['#5b636b', '#5f676f', '#575f67', '#626a72', '#59616a'][t]; c.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
    c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(x + 1, y + 1, CELL - 2, 1); c.fillRect(x + 1, y + 1, 1, CELL - 2);
    c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x + 1, y + CELL - 2, CELL - 2, 1); c.fillRect(x + CELL - 2, y + 1, 1, CELL - 2);
    c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(x + CELL/2, y + 3, 1, CELL - 6);
    // narożne znaczniki działki
    c.fillStyle = 'rgba(232,178,58,.30)';
    for (const [cx, cy] of [[x + 3, y + 3], [x + CELL - 8, y + 3], [x + 3, y + CELL - 4], [x + CELL - 8, y + CELL - 4]]) c.fillRect(cx, cy, 5, 1);
  }
  // szewrony na wschodniej opasce: tędy wyjeżdża armia
  for (let y = 4; y < H - 12; y += 12){ c.fillStyle = '#c9a227'; c.beginPath(); c.moveTo(W - 11, y); c.lineTo(W - 6, y + 4); c.lineTo(W - 11, y + 8); c.lineTo(W - 13, y + 8); c.lineTo(W - 8, y + 4); c.lineTo(W - 13, y); c.fill(); }
  // ziarno betonu
  const id = c.getImageData(0, 0, W, H), p = id.data;
  for (let i = 0; i < p.length; i += 4){ if (!p[i+3]) continue; const n = (hash2(i, 13) % 17) - 8; p[i] = Math.max(0, Math.min(255, p[i] + n)); p[i+1] = Math.max(0, Math.min(255, p[i+1] + n)); p[i+2] = Math.max(0, Math.min(255, p[i+2] + n)); }
  c.putImageData(id, 0, 0);
  return { canvas: cv, pad: P };
}
