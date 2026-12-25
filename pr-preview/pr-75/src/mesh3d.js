/* =========================================================================
   FRONT — MODELE 3D Z KODU

   Każdy obiekt pola to siatka złożona w kodzie z klocków: prostopadłościan,
   wieloboczny graniastosłup, rura, kula, belka. Żadnych plików z modelami.
   Szczegół powierzchni (płyty, nity, brud, fazowane krawędzie) dokłada shader
   z surface3d.js, więc tutaj liczy się SYLWETKA: gąsienice z kołami, pochyłe
   pancerze, przypory, żurawie, wentylatory, rury.

   Wierzchołek niesie dwie rzeczy ponad kolor:
     aE — położenie na ścianie i jej wymiary (u, v, szer., wys.) → krawędzie i szwy
          płyt; w części wirującej: środek obrotu,
     aS — szorstkość, metaliczność, ile płyt pancernych (ujemne = prędkość wirowania)
          i wypieczony cień otoczenia (metoda `ao`). W siatce świecącej: rodzaj
          światła (okno, świetlik, brama, żar, słój, migająca lampa) i los szyby.

   Drobnicę na wolnych miejscach dachów i placów (wentylatory, skrzynie, beczki)
   rozstawia samo `dress`; bryła rejestruje dach (`roofs`) i miejsca zajęte (`keep`).

   Jeden obiekt = siatka OŚWIETLANA i ŚWIECĄCA (okna, lampy, żar). Wieżyczki mają
   trzecią: działo, które obraca się za celem. Jednostki, harwester i samoloty
   powstają osobno, z gładszych brył (kit3d.js i units3d.js).

   Układ: x w prawo (na wschód, ku wrogowi), z ku graczowi (na południe), y w górę.
   Kamera patrzy z południowego zachodu, więc widać dachy oraz ściany południowe
   i zachodnie — szczegóły warto stawiać na nich.
   ========================================================================= */

import * as THREE from '../vendor/three.module.min.js';
import { CELL, B } from './config.js';

// [szorstkość, metal, płyty]
const MATS = { paint: [0.50, 0.28, 1], plate: [0.42, 0.55, 1], metal: [0.34, 0.90, 0.25], dark: [0.62, 0.50, 0.35], conc: [0.93, 0, 0.12], cloth: [0.97, 0, 0], rubber: [0.86, 0.05, 0], glass: [0.07, 0.35, 0], stone: [0.95, 0, 0], ore: [0.12, 0.10, 0], blink: [0, 0, -1], pane: [2, 0, 0], door: [1, 0, 0], zar: [3, 0, 0], jar: [4, 0, 0] };
// gęstość siatki skał i podziału ścian: telefon dostaje rzadszą (ustawia scena przed pierwszym modelem)
let ROCKD = 1.7, TK = 1;
export const setDetail = lo => { ROCKD = lo ? 1.15 : 1.7; TK = lo ? 1.5 : 1; };
const FREE = 1e4;                              // wymiar „bez krawędzi" (gładkie boki rur i kul)
const _c = new THREE.Color();
export class MB {
  constructor(gain = 1){ this.p = []; this.n = []; this.c = []; this.e = []; this.s = []; this.gain = gain; this.M = MATS.paint; this.o = null; this.sp = null; this.w = 1; this.keep = []; this.roofs = []; this.sd = 7; }
  mat(k){ this.M = MATS[k]; return this; }
  // przestaw początek układu (i obróć wokół pionu) dla podzespołu
  at(x, y, z, a = 0){ this.o = [x, y, z, Math.cos(a), Math.sin(a)]; return this; }
  end(){ this.o = null; return this; }
  // co dalej, wiruje wokół (x, z) w miejscu, z prędkością k; bez argumentów — koniec
  spin(x, z, k = 1){ this.sp = x == null ? null : [x, z, k]; return this; }
  rnd(){ this.sd = (this.sd*16807) % 2147483647; return this.sd/2147483647; }
  _v(a, nx, ny, nz, col, u, v, w, h){
    _c.set(col); const o = this.o, g = this.gain;
    if (o){ this.p.push(o[0] + a[0]*o[3] + a[2]*o[4], o[1] + a[1], o[2] - a[0]*o[4] + a[2]*o[3]); this.n.push(nx*o[3] + nz*o[4], ny, -nx*o[4] + nz*o[3]); }
    else { this.p.push(a[0], a[1], a[2]); this.n.push(nx, ny, nz); }
    this.c.push(_c.r*g, _c.g*g, _c.b*g); if (this.sp) this.e.push(this.sp[0], this.sp[1], FREE, FREE); else this.e.push(u, v, w, h); this.s.push(this.M[0], this.M[1], this.sp ? -this.sp[2] : this.M[2], this.w);
  }
  // trójkąt i czworokąt o płaskiej normalnej; `mid` — środek bryły, ściana ma patrzeć OD niego
  tri(a, b, c, col, mid, E){
    let ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (!E){ const L = Math.hypot(ux, uy, uz) || 1, d = (ux*vx + uy*vy + uz*vz)/L; E = [[900, 900], [900 + L, 900], [900 + d, 900 + l/L], FREE, FREE]; }
    let [ea, eb, ec] = E;
    if (mid && nx*((a[0]+b[0]+c[0])/3 - mid[0]) + ny*((a[1]+b[1]+c[1])/3 - mid[1]) + nz*((a[2]+b[2]+c[2])/3 - mid[2]) < 0){
      let t = b; b = c; c = t; t = eb; eb = ec; ec = t; nx = -nx; ny = -ny; nz = -nz;
    }
    this._v(a, nx, ny, nz, col, ea[0], ea[1], E[3], E[4]); this._v(b, nx, ny, nz, col, eb[0], eb[1], E[3], E[4]); this._v(c, nx, ny, nz, col, ec[0], ec[1], E[3], E[4]); return this;
  }
  quad(a, b, c, d, col, mid){
    const w = Math.max(Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]), Math.hypot(c[0]-d[0], c[1]-d[1], c[2]-d[2])), h = Math.max(Math.hypot(d[0]-a[0], d[1]-a[1], d[2]-a[2]), Math.hypot(c[0]-b[0], c[1]-b[1], c[2]-b[2]));
    if (this.gain !== 1) this.w = this.rnd();                                   // los okna: kto ma zgaszone światło, a kto żaluzje
    const A = [0, 0], Bb = [w, 0], C = [w, h], D = [0, h];
    this.tri(a, b, c, col, mid, [A, Bb, C, w, h]); this.tri(a, c, d, col, mid, [A, C, D, w, h]);
    return this;
  }
  // prostopadłościan: narożnik (x,y,z), wymiary w (x) · h (y) · d (z); it — zwężenie góry z każdej strony
  box(x, y, z, w, h, d, col, top, it = 0){
    const x1 = x+w, y1 = y+h, z1 = z+d, m = [x+w/2, y+h/2, z+d/2], a = x+it, b = x1-it, c = z+it, e = z1-it;
    this.quad([a,y1,e], [b,y1,e], [b,y1,c], [a,y1,c], top == null ? col : top, m);
    this.quad([x,y,z1], [x1,y,z1], [b,y1,e], [a,y1,e], col, m);
    this.quad([x1,y,z], [x,y,z], [a,y1,c], [b,y1,c], col, m);
    this.quad([x1,y,z1], [x1,y,z], [b,y1,c], [b,y1,e], col, m);
    this.quad([x,y,z], [x,y,z1], [a,y1,e], [a,y1,c], col, m);
    return this;
  }
  // graniastosłup z profilu bocznego [[x,y]…] (wypukły), rozciągnięty od z0 do z1
  prism(pts, z0, z1, col, top){
    let mx = 0, my = 0; for (const q of pts){ mx += q[0]; my += q[1]; } mx /= pts.length; my /= pts.length; const m = [mx, my, (z0+z1)/2], n = pts.length;
    for (let i = 0; i < n; i++){ const a = pts[i], b = pts[(i+1) % n], up = Math.abs(b[0]-a[0]) > Math.abs(b[1]-a[1])*0.9 && (a[1]+b[1])/2 > my;
      this.quad([a[0],a[1],z0], [a[0],a[1],z1], [b[0],b[1],z1], [b[0],b[1],z0], up && top != null ? top : col, m); }
    for (let i = 1; i < n-1; i++) for (const z of [z0, z1]) this.tri([pts[0][0],pts[0][1],z], [pts[i][0],pts[i][1],z], [pts[i+1][0],pts[i+1][1],z], col, m);
    return this;
  }
  // graniastosłup z rzutu z góry [[x,z]…] (wypukły); k — skala górnego obrysu wokół (cx,cz)
  loft(pts, y0, y1, k, col, top, cx = 0, cz = 0){
    const n = pts.length, T = pts.map(q => [cx + (q[0]-cx)*k, cz + (q[1]-cz)*k]); let mx = 0, mz = 0; for (const q of pts){ mx += q[0]; mz += q[1]; } const m = [mx/n, (y0+y1)/2, mz/n];
    for (let i = 0; i < n; i++){ const j = (i+1) % n; this.quad([pts[i][0],y0,pts[i][1]], [pts[j][0],y0,pts[j][1]], [T[j][0],y1,T[j][1]], [T[i][0],y1,T[i][1]], col, m); }
    for (let i = 1; i < n-1; i++) this.tri([T[0][0],y1,T[0][1]], [T[i][0],y1,T[i][1]], [T[i+1][0],y1,T[i+1][1]], top == null ? col : top, [m[0], y0, m[2]]);
    return this;
  }
  // rura między punktami (gładki bok, denka z krawędzią); r0→r1
  tube(a, b, r0, col, seg = 10, r1 = r0, cap = col){
    const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2], l = Math.hypot(dx, dy, dz) || 1, D = [dx/l, dy/l, dz/l];
    let U = Math.abs(D[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const dt = U[0]*D[0] + U[1]*D[1] + U[2]*D[2]; U = [U[0]-D[0]*dt, U[1]-D[1]*dt, U[2]-D[2]*dt]; const ul = Math.hypot(...U); U = U.map(v => v/ul);
    const V = [D[1]*U[2]-D[2]*U[1], D[2]*U[0]-D[0]*U[2], D[0]*U[1]-D[1]*U[0]], sl = (r0-r1)/l, nl = Math.hypot(1, sl), q = 6.28319/seg;
    const dir = t => { const c = Math.cos(t), s = Math.sin(t); return [U[0]*c+V[0]*s, U[1]*c+V[1]*s, U[2]*c+V[2]*s]; }, P = (o, n, r) => [o[0]+n[0]*r, o[1]+n[1]*r, o[2]+n[2]*r];
    for (let i = 0; i < seg; i++){ const n0 = dir(i*q), n1 = dir((i+1)*q), w = r0*q, u0 = 900 + i*w, u1 = u0 + w;
      const N = n => [(n[0]+D[0]*sl)/nl, (n[1]+D[1]*sl)/nl, (n[2]+D[2]*sl)/nl], g0 = N(n0), g1 = N(n1), A = P(a,n0,r0), Bb = P(a,n1,r0), C = P(b,n1,r1), E = P(b,n0,r1);
      this._v(A, ...g0, col, u0, 0, FREE, l); this._v(Bb, ...g1, col, u1, 0, FREE, l); this._v(C, ...g1, col, u1, l, FREE, l); if (r1 > 0.01){ this._v(A, ...g0, col, u0, 0, FREE, l); this._v(C, ...g1, col, u1, l, FREE, l); this._v(E, ...g0, col, u0, l, FREE, l); }
      if (cap !== false && r1 > 0.05){ this._v(b, ...D, cap, 900, r1, FREE, FREE); this._v(E, ...D, cap, 900 + w, 0, FREE, FREE); this._v(C, ...D, cap, 900, 0, FREE, FREE); }
      if (cap !== false && r0 > 0.05){ const G = D.map(v => -v); this._v(a, ...G, cap, 900, r0, FREE, FREE); this._v(Bb, ...G, cap, 900, 0, FREE, FREE); this._v(A, ...G, cap, 900 + w, 0, FREE, FREE); }
    }
    return this;
  }
  cyl(cx, y, cz, r, h, col, seg = 12, rt = r, top){ return this.tube([cx, y, cz], [cx, y+h, cz], r, col, seg, rt, top == null ? col : top); }
  // gardziel: wieniec o promieniach ro i ri, ściana schodząca w głąb i dno (dno na żar albo ciemne)
  throat(cx, y, cz, ro, ri, dp, col, seg = 20, e, gl, k = 0.9){
    const q = 6.28319/seg, P = (r, a, h) => [cx + Math.cos(a)*r, h, cz + Math.sin(a)*r];
    for (let i = 0; i < seg; i++){ const a = i*q, b = a+q; this.quad(P(ro, a, y), P(ro, b, y), P(ri, b, y), P(ri, a, y), col, [cx, y-50, cz]); this.quad(P(ri, a, y), P(ri, b, y), P(ri*k, b, y-dp), P(ri*k, a, y-dp), 0x2e2a28, [cx + Math.cos(a)*ro*9, y, cz + Math.sin(a)*ro*9]); if (!e) this.tri(P(ri*k, a, y-dp), P(ri*k, b, y-dp), [cx, y-dp, cz], DK, [cx, y-50, cz]); }
    if (e){ e.mat('zar').cyl(cx, y-dp-0.3, cz, ri*k, 0.3, gl, seg); e.mat('paint'); } return this;
  }
  // kula (gładka); sy spłaszcza, half — tylko górna połowa
  ball(cx, cy, cz, r, col, seg = 10, rings = 6, sy = 1, half = false){
    const R = half ? rings/2 : rings, P = (i, j) => { const th = j*Math.PI/rings, ph = i*6.28319/seg, n = [Math.sin(th)*Math.cos(ph), Math.cos(th), Math.sin(th)*Math.sin(ph)]; const l = Math.hypot(n[0], n[1]/sy, n[2]); return [[cx + n[0]*r, cy + n[1]*r*sy, cz + n[2]*r], [n[0]/l, n[1]/sy/l, n[2]/l], 900 + i*6.28319/seg*r, 900 + th*r]; };
    const put = (...L) => { for (const q of L) this._v(q[0], ...q[1], col, q[2], q[3], FREE, FREE); };
    for (let j = 0; j < R; j++) for (let i = 0; i < seg; i++){ const a = P(i, j), b = P(i, j+1), c = P(i+1, j+1), d = P(i+1, j); if (j > 0) put(a, c, b, a, d, c); else put(a, c, b); }
    return this;
  }
  // worek z piaskiem: elipsoida o spłaszczonych bokach, osie wzdłuż x (rx), y (ry), z (rz)
  sack(cx, cy, cz, rx, ry, rz, col, seg = 8, rings = 5){
    const f = (v, k) => Math.sign(v)*Math.pow(Math.abs(v), k), P = (i, j) => { const th = j*Math.PI/rings, ph = i*6.28319/seg, a = f(Math.sin(th), 0.62), n = [Math.sin(th)*Math.cos(ph)/rx, Math.cos(th)/ry, Math.sin(th)*Math.sin(ph)/rz], l = Math.hypot(...n); return [[cx + a*f(Math.cos(ph), 0.62)*rx, cy + f(Math.cos(th), 0.75)*ry, cz + a*f(Math.sin(ph), 0.62)*rz], n.map(v => v/l), 900 + i*rx*0.7, 900 + j]; };
    const put = (...L) => { for (const q of L) this._v(q[0], ...q[1], col, q[2], q[3], FREE, FREE); };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++){ const a = P(i, j), b = P(i, j+1), c = P(i+1, j+1), d = P(i+1, j); if (j < rings-1) put(a, c, b); if (j > 0) put(a, d, c); }
    return this;
  }
  /* GŁAZ: kula obcięta losowymi płaszczyznami. Ścianki są płaskie jak w łupanej
     skale, a normalna na graniach przechodzi łagodnie, więc krawędź łapie światło. */
  rock(cx, cy, cz, r, col, sd, sy = 0.75, seg = 7, rings = 5){
    let q = (sd*7919 + 131) % 2147483647; const rn = () => { q = (q*16807) % 2147483647; return q/2147483647; }; for (let i = 0; i < 5; i++) rn();
    const PL = []; for (let i = 0; i < 13; i++){ const y = 1 - 2*(i + rn())/13, a = i*2.39996 + rn()*1.1, k = Math.sqrt(Math.max(0, 1 - y*y)); PL.push([Math.cos(a)*k, y, Math.sin(a)*k, 0.66 + rn()*0.30]); }
    const S = Math.round(seg*ROCKD), T = Math.round(rings*ROCKD), sx = 0.88 + rn()*0.24, sz = 2 - sx;
    const P = (i, j) => { const th = j*Math.PI/T, ph = (i % S + (j % 2)*0.5)*6.28319/S, d = [Math.sin(th)*Math.cos(ph), Math.cos(th), Math.sin(th)*Math.sin(ph)]; let m = 1.12; const L = PL.map(p => { const c = p[0]*d[0] + p[1]*d[1] + p[2]*d[2], v = c > 0.12 ? p[3]/c : 9; if (v < m) m = v; return v; });
      let nx = 0, ny = 0, nz = 0; PL.forEach((p, n) => { const w = Math.exp((m - L[n])*46); nx += p[0]*w; ny += p[1]*w; nz += p[2]*w; }); const g = Math.exp((m - 1.12)*46); nx = (nx + d[0]*g)/sx; ny = (ny + d[1]*g)/sy; nz = (nz + d[2]*g)/sz; const l = Math.hypot(nx, ny, nz) || 1;
      return [[cx + d[0]*m*r*sx, cy + d[1]*m*r*sy, cz + d[2]*m*r*sz], [nx/l, ny/l, nz/l], 900 + ph*r, 900 + th*r]; };
    const put = (...L) => { for (const v of L) this._v(v[0], ...v[1], col, v[2], v[3], FREE, FREE); };
    for (let j = 0; j < T; j++) for (let i = 0; i < S; i++){ const a = P(i, j), b = P(i, j+1), c = P(i+1, j+1), d = P(i+1, j); if (j % 2){ if (j < T-1) put(a, c, b); put(a, d, c); } else { if (j > 0) put(a, d, b); if (j < T-1) put(d, c, b); } }
    return this;
  }
  /* KRYSZTAŁ: nieregularny słup o n ścianach, ramiona na różnej wysokości i
     ścięty czubek — każda ścianka ma własną grań do rozświetlenia.            */
  crystal(x, z, r, h, tx, tz, A, B, n = 6){
    const rr = Array.from({ length: n }, () => 0.78 + this.rnd()*0.42), hh = rr.map(() => h*(0.54 + this.rnd()*0.20)), ox = (this.rnd() - 0.5)*r*0.9, oz = (this.rnd() - 0.5)*r*0.9, q = 6.28319/n, a0 = this.rnd()*2;
    const P = (i, k, y, u = 0) => { i %= n; const a = a0 + i*q; return [x + tx*y + Math.cos(a)*r*k*rr[i] + ox*u, y, z + tz*y + Math.sin(a)*r*k*rr[i] + oz*u]; }, c = [x + tx*h*0.4, h*0.4, z + tz*h*0.4], T = i => P(i, 0.17, h*(1 - 0.05*((i % n) % 3)), 1);
    for (let i = 0; i < n; i++){ const j = (i+1) % n; this.quad(P(i, 0.72, -1), P(j, 0.72, -1), P(j, 1, hh[j]), P(i, 1, hh[i]), i % 2 ? A[0] : A[1], c); this.quad(P(i, 1, hh[i]), P(j, 1, hh[j]), T(j), T(i), i % 2 ? B[0] : B[1], c); }
    for (let i = 1; i < n-1; i++) this.tri(T(0), T(i), T(i+1), B[0], c);
    return this;
  }
  // belka o kwadratowym przekroju między dwoma punktami
  beam(a, b, t, col){
    const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2], l = Math.hypot(dx, dy, dz) || 1;
    let ux = -dz, uy = 0, uz = dx; let ul = Math.hypot(ux, uz);
    if (ul < 1e-4){ ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;
    const vx = (dy*uz - dz*uy)/l, vy = (dz*ux - dx*uz)/l, vz = (dx*uy - dy*ux)/l, h = t/2;
    const c = (p, s, q) => [p[0] + (ux*s + vx*q)*h, p[1] + (uy*s + vy*q)*h, p[2] + (uz*s + vz*q)*h], m = [(a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2];
    for (const [s0, q0, s1, q1] of [[-1,-1,1,-1], [1,-1,1,1], [1,1,-1,1], [-1,1,-1,-1]]) this.quad(c(a, s0, q0), c(a, s1, q1), c(b, s1, q1), c(b, s0, q0), col, m);
    this.quad(c(b,-1,-1), c(b,1,-1), c(b,1,1), c(b,-1,1), col, m); this.quad(c(a,-1,-1), c(a,1,-1), c(a,1,1), c(a,-1,1), col, m);
    return this;
  }
  get empty(){ return !this.p.length; }
  // podział dużych ścian, żeby wypieczony cień miał gdzie usiąść; najdłuższy bok na pół, więc szwy się schodzą
  tess(T){ for (const _ of this.tessG(T)); return this; }
  *tessG(T){
    const src = [this.p, this.n, this.c, this.e, this.s], K = [3, 3, 3, 4, 4], out = [[], [], [], [], []], N = this.p.length/3, st = [];
    for (let t = 0; t < N; t += 3){ if (t % 1200 === 1197) yield; st.push([0, 1, 2].map(i => src.map((a, q) => a.slice((t+i)*K[q], (t+i+1)*K[q]))));
      while (st.length){ const [a, b, c] = st.pop(), l = (p, q) => Math.hypot(p[0][0]-q[0][0], p[0][1]-q[0][1], p[0][2]-q[0][2]), ab = l(a, b), bc = l(b, c), ca = l(c, a), M = Math.max(ab, bc, ca), mid = (p, q) => p.map((v, k) => v.map((x, i) => (x + q[k][i])/2));
        if (M <= T || Math.min(ab, bc, ca) < 0.7){ for (const v of [a, b, c]) for (let k = 0; k < 5; k++) out[k].push(...v[k]); continue; }
        if (M === ab){ const q = mid(a, b); st.push([a, q, c], [q, b, c]); } else if (M === bc){ const q = mid(b, c); st.push([a, b, q], [a, q, c]); } else { const q = mid(c, a); st.push([a, b, q], [q, b, c]); } } }
    [this.p, this.n, this.c, this.e, this.s] = out; return this;
  }
  /* CIEŃ OTOCZENIA wypieczony w wierzchołkach: bryłę wpisujemy w siatkę
     sześcianów, a z każdego wierzchołka idą promienie. Dzięki temu wnęki, styki
     ze ścianą i to, co stoi pod okapem, są ciemne także na telefonie.          */
  ao(T, reach){ for (const _ of this.aoG(T, reach)); return this; }
  // to samo po kawałku: oddaje sterowanie co kilkaset wierzchołków, żeby duży model dało się liczyć w tle (grzejTwierdze)
  *aoG(T, reach){
    if (T) yield* this.tessG(T*TK); yield;
    const P = this.p, N = this.n, S = this.s, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++){ const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    const dim = Math.max(hi[0]-lo[0], hi[1]-lo[1], hi[2]-lo[2]), vx = Math.max(0.3, dim/72), R = reach || Math.min(20, Math.max(4, dim*0.2)), iv = 1/vx, ox = lo[0]-vx, oy = lo[1]-vx, oz = lo[2]-vx, nx = Math.ceil((hi[0]-lo[0])*iv)+3, ny = Math.ceil((hi[1]-lo[1])*iv)+3, nz = Math.ceil((hi[2]-lo[2])*iv)+3, g = new Uint8Array(nx*ny*nz);
    yield; for (let t = 0; t < P.length; t += 9){ if (t % 18000 === 17991) yield; const ux = P[t+3]-P[t], uy = P[t+4]-P[t+1], uz = P[t+5]-P[t+2], wx = P[t+6]-P[t], wy = P[t+7]-P[t+1], wz = P[t+8]-P[t+2], n = Math.min(90, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz))*iv*1.2)) || 1;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n-i; j++) g[(((P[t+2] + (uz*i + wz*j)/n - oz)*iv | 0)*ny + ((P[t+1] + (uy*i + wy*j)/n - oy)*iv | 0))*nx + ((P[t] + (ux*i + wx*j)/n - ox)*iv | 0)] = 1; }
    const D = 26, dir = []; for (let i = 0; i < D; i++){ const y = 1 - (i+0.5)*2/D, r = Math.sqrt(1-y*y), a = i*2.39996; dir.push([Math.cos(a)*r, y, Math.sin(a)*r]); }
    const seen = new Map(); yield;
    for (let v = 0; v < P.length/3; v++){ if (v % 400 === 399) yield; if (S[v*4+2] < 0) continue; const x = P[v*3], y = P[v*3+1], z = P[v*3+2], a = N[v*3], b = N[v*3+1], c = N[v*3+2], key = Math.round(x*4)*73856093 ^ Math.round(y*4)*19349663 ^ Math.round(z*4)*83492791 ^ Math.round(a*5)*2971 ^ Math.round(b*5)*6101 ^ Math.round(c*5)*9929; let ao = seen.get(key);
      if (ao == null){ let oc = 0, sw = 0; const x0 = x + a*vx*1.1, y0 = y + b*vx*1.1, z0 = z + c*vx*1.1;
        for (let i = 0; i < D; i++){ const d = dir[i], w = a*d[0] + b*d[1] + c*d[2]; if (w < 0.18) continue; sw += w;
          for (let t = vx*0.9; t < R; t += vx*1.15){ const py = y0 + d[1]*t; if (py < 0){ oc += w*0.55*(1 - t/R); break; } const q = (x0 + d[0]*t - ox)*iv, r = (py - oy)*iv, s = (z0 + d[2]*t - oz)*iv; if (q < 0 || r < 0 || s < 0 || q >= nx || r >= ny || s >= nz){ if (d[1] >= 0) break; continue; } if (g[((s | 0)*ny + (r | 0))*nx + (q | 0)]){ oc += w*(1 - 0.8*t/R); break; } } }
        ao = Math.max(0.12, 1 - 1.05*oc/(sw || 1)); seen.set(key, ao); }
      S[v*4+3] = ao; }
    return this;
  }
  geometry(){
    const g = new THREE.BufferGeometry(), F = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    F('position', this.p, 3); F('normal', this.n, 3); F('color', this.c, 3); F('aE', this.e, 4); F('aS', this.s, 4);
    return g;
  }
}

/* --------------------------- PODZESPOŁY I PALETA -------------------------
   Nasza baza: piaskowoszary pancerz, ciemna stal, beton, żółto-czarne pasy
   ostrzegawcze i błękit strony. Kolor akcentu A z tabeli B (pas pod dachem)
   mówi, co to za budynek.                                                    */
const W0 = 0x7c7566, W1 = 0x9d9482, W2 = 0xbab09a, S0 = 0x2b3138, S1 = 0x444c55, S2 = 0x666f79, S3 = 0x8d979f, DK = 0x15181b, CN = 0x807d75, CD = 0x5d5b56, HZ = 0xe2a61c, BL = 0x2a6cc4, BL2 = 0x58a0f0, WH = 0xd4d6d2, RU = 0x74452a;
const WARM = 0xffc46a, HOT = 0xff8a30;
// płyta pod budynkiem: krawężnik, pas ostrzegawczy, odwodnienie i słupki w narożnikach
const slab = (m, W, D) => { m.mat('conc').box(1.2, 0, 1.2, W-2.4, 0.9, D-2.4, 0x4c4a46, CD, 0.3).box(2, 0.9, 2, W-4, 0.9, D-4, CD, CN, 0.4); m.mat('dark'); const n = Math.round((W-8)/4); for (let i = 0; i < n; i++) m.box(4 + i*(W-8)/n, 1.8, D-6.2, (W-8)/n*0.62, 0.15, 1.1, HZ); m.box(4, 1.75, D-8.6, W-8, 0.12, 0.8, DK);
  m.mat('paint'); for (const [x, z] of [[4, 4], [W-4, 4], [4, D-4], [W-4, D-4]]) m.cyl(x, 1.8, z, 0.7, 2.8, HZ, 10, 0.7, S1).cyl(x, 3, z, 0.75, 0.6, DK, 10); };
// rząd okien w ciemnej ramie, z parapetem i daszkiem: na ścianie południowej (z = zs) albo zachodniej (x = xw)
const winS = (m, e, x, y, z, n, w, h, gap, col = WARM) => { const L = n*(w+gap)-gap; m.mat('dark').box(x-1, y-1, z-0.2, L+2, h+2, 1, S0, S1); m.mat('plate').box(x-1.6, y-1.8, z-0.2, L+3.2, 0.9, 2.2, S3, W1); m.box(x-1.6, y+h+0.9, z-0.2, L+3.2, 0.7, 2.6, S2, S3); for (let i = 1; i < n; i++) m.box(x + i*(w+gap) - gap/2 - 0.45, y-1, z, 0.9, h+2, 1.5, S1, S2); for (let i = 0; i < n; i++){ const a = x + i*(w+gap); e.quad([a, y, z+0.95], [a+w, y, z+0.95], [a+w, y+h, z+0.95], [a, y+h, z+0.95], col, [a, y, z-9]); } };
const winW = (m, e, x, y, z, n, w, h, gap, col = WARM) => { const L = n*(w+gap)-gap; m.mat('dark').box(x-0.8, y-1, z-1, 1, h+2, L+2, S0, S1); m.mat('plate').box(x-2, y-1.8, z-1.6, 2.2, 0.9, L+3.2, S3, W1); m.box(x-2.4, y+h+0.9, z-1.6, 2.6, 0.7, L+3.2, S2, S3); for (let i = 1; i < n; i++) m.box(x-1.3, y-1, z + i*(w+gap) - gap/2 - 0.45, 1.5, h+2, 0.9, S1, S2); for (let i = 0; i < n; i++){ const a = z + i*(w+gap); e.quad([x-0.95, y, a], [x-0.95, y, a+w], [x-0.95, y+h, a+w], [x-0.95, y+h, a], col, [x+9, y, a]); } };
const hazS = (m, x, y, z, w, h = 1.6) => { m.mat('dark'); const n = Math.max(2, Math.round(w/3)); for (let i = 0; i < n; i++) m.box(x + i*w/n, y, z, w/n, h, 0.7, i % 2 ? DK : HZ); m.mat('plate'); };
// wentylator w obudowie (łopaty wirują w shaderze), klimatyzator, rura z kolankami, balustrada, maszt
const fan = (m, x, y, z, r) => { m.mat('plate').cyl(x, y, z, r*1.12, 0.9, S1, 18, r*1.06, S1).cyl(x, y, z, r, 1.7, S2, 18, r, DK);
  m.mat('metal'); const n = 12; for (let i = 0; i < n; i++){ const a = i*6.28319/n, b = (i+1)*6.28319/n; m.beam([x + Math.cos(a)*r*0.98, y+2.5, z + Math.sin(a)*r*0.98], [x + Math.cos(b)*r*0.98, y+2.5, z + Math.sin(b)*r*0.98], 0.7, S3); }
  const o = m.o; if (!o) m.spin(x, z, 1); m.mat('metal').cyl(x, y+1.6, z, r*0.24, 0.9, S3, 10, r*0.14); for (let i = 0; i < 5; i++){ const a = i*1.25664, c = Math.cos(a), s = Math.sin(a), k = r*0.22, L = r*0.84; m.quad([x+c*k+s*k*0.7, y+1.8, z+s*k-c*k*0.7], [x+c*L+s*k, y+1.8, z+s*L-c*k], [x+c*L-s*k, y+2.4, z+s*L+c*k], [x+c*k-s*k*0.7, y+2.4, z+s*k+c*k*0.7], S3, [x, y-30, z]); } m.spin();
  m.mat('metal').beam([x-r, y+2.7, z], [x+r, y+2.7, z], 0.32, S1).beam([x, y+2.7, z-r], [x, y+2.7, z+r], 0.32, S1); m.mat('plate'); };
const ac = (m, x, y, z, w = 8, d = 6, h = 4) => { m.mat('dark').box(x+0.5, y, z+0.5, w-1, 0.7, d-1, S0); m.mat('plate').box(x, y+0.6, z, w, h-0.6, d, S3, S2, 0.3); fan(m, x+w/2, y+h, z+d/2, Math.min(w, d)*0.36); m.mat('dark'); for (let i = 1.4; i < h-0.6; i += 0.95){ m.box(x+0.8, y+i, z+d, w-1.6, 0.45, 0.4, S0); m.box(x-0.4, y+i, z+0.8, 0.4, 0.45, d-1.6, S0); } m.mat('metal').tube([x+w-1, y+1.6, z+d], [x+w-1, y+1.6, z+d+1.6], 0.45, 0xb9703c, 6).tube([x+w-1, y+1.6, z+d+1.6], [x+w-1, y, z+d+1.6], 0.45, 0xb9703c, 6); m.mat('plate'); };
const pipe = (m, pts, r, col = S3) => { m.mat('metal'); for (let i = 0; i < pts.length-1; i++) m.tube(pts[i], pts[i+1], r, col, 10); for (let i = 1; i < pts.length-1; i++) m.ball(...pts[i], r*1.35, col, 10, 6);
  for (let i = 0; i < pts.length-1; i++){ const a = pts[i], b = pts[i+1], l = Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]) || 1, n = Math.floor(l/9); for (let k = 0; k <= n; k++){ const q = (l > r*4 ? r*1.8 + (l - r*3.6)*(n ? k/n : 0.5) : l/2)/l, u = 0.35/l, at = t => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]; m.tube(at(q-u), at(q+u), r*1.38, S2, 8); } } m.mat('plate'); };
const rail = (m, x, y, z, w, d, sides = 'swne') => { m.mat('metal'); const c = S3, h = 3.4, L = (x0, z0, x1, z1) => { const l = Math.hypot(x1-x0, z1-z0), n = Math.max(1, Math.round(l/8)); m.beam([x0, y+h, z0], [x1, y+h, z1], 0.5, HZ); m.beam([x0, y+h*0.5, z0], [x1, y+h*0.5, z1], 0.35, c); for (let i = 0; i <= n; i++){ const k = i/n; m.beam([x0+(x1-x0)*k, y, z0+(z1-z0)*k], [x0+(x1-x0)*k, y+h, z0+(z1-z0)*k], 0.45, c); } };
  if (sides.includes('s')) L(x, z+d, x+w, z+d); if (sides.includes('w')) L(x, z, x, z+d); if (sides.includes('n')) L(x, z, x+w, z); if (sides.includes('e')) L(x+w, z, x+w, z+d); m.mat('plate'); };
const mast = (m, e, x, y, z, h, lamp = 0xff4030) => { m.mat('metal').cyl(x, y, z, 0.9, h*0.5, S3, 6, 0.7); m.cyl(x, y+h*0.5, z, 0.5, h*0.5, S3, 6, 0.3); for (const k of [0.55, 0.72, 0.88]) m.beam([x-4*(1.2-k), y+h*k, z], [x+4*(1.2-k), y+h*k, z], 0.4, S3); m.mat('dark').box(x-1.6, y, z-1.6, 3.2, 1.4, 3.2, S0, S1, 0.3); m.mat('metal'); if (h > 16) for (let i = 0; i < 3; i++){ const a = 0.5 + i*2.094; m.beam([x, y+h*0.62, z], [x + Math.cos(a)*h*0.16, y, z + Math.sin(a)*h*0.16], 0.18, S2); } if (h > 20) m.mat('dark').tube([x, y+h*0.66, z], [x-1.1, y+h*0.69, z+0.9], 0.4, S2, 14, 1.7, 0x596064);
  if (lamp){ e.mat('blink').box(x-0.9, y+h, z-0.9, 1.8, 1.8, 1.8, lamp); e.mat('paint'); } m.mat('plate'); };
const flagP = (m, x, y, z, h) => { m.mat('metal').cyl(x, y, z, 0.6, h, S3, 6, 0.4); m.mat('cloth').quad([x+0.4, y+h-7.6, z+0.2], [x+12, y+h-6.8, z+1.4], [x+12, y+h-0.4, z+0.6], [x+0.4, y+h-0.6, z], BL, [x, y+h, z-20]).quad([x+0.4, y+h-7.6, z-0.1], [x+12, y+h-6.8, z+1.1], [x+12, y+h-0.4, z+0.3], [x+0.4, y+h-0.6, z-0.3], BL, [x, y+h, z+20]); m.mat('plate'); };
const bags = (m, cx, cz, rx, rz, a0, a1, y = 0, rows = 2) => { m.mat('cloth'); for (let k = 0; k < rows; k++){ const n = Math.round(Math.abs(a1-a0)*Math.max(rx, rz)/6.4) - (k % 2); for (let i = 0; i <= n; i++){ const a = a0 + (a1-a0)*(i + (k % 2)*0.5)/Math.max(1, n); m.at(cx + Math.cos(a)*rx, y + k*2.3, cz + Math.sin(a)*rz, -a + 1.5708).sack(((i*7 + k*3) % 5 - 2)*0.12, 1.25, ((i*5 + k) % 3 - 1)*0.16, 3.4, 1.42, 1.95, [0x7f7357, 0x6f644b, 0x8a7d60, 0x776b50][(i*3 + k*5) % 4]).end(); } } m.mat('plate'); };
const barrels = (m, L, col) => { m.mat('paint'); for (const [x, z, y = 1.8] of L){ m.cyl(x, y, z, 2.1, 5.6, col, 10, 2.1, S2); m.cyl(x, y+1.7, z, 2.25, 0.5, S1, 10); m.cyl(x, y+3.5, z, 2.25, 0.5, S1, 10); } m.mat('plate'); };
const box3 = (m, x, y, z, w = 7, h = 5, d = 5, c = 0x5c6b46) => { m.mat('paint').box(x, y, z, w, h, d, c, c); m.mat('dark').box(x+w*0.3, y, z-0.2, 0.8, h+0.2, d+0.4, S0).box(x+w*0.66, y, z-0.2, 0.8, h+0.2, d+0.4, S0); m.mat('plate'); };
/* HALA: wspólny korpus budynków — cokół, ściana z przyporami, pas akcentu,
   attyka i zagłębiony dach. Z niej składają się prawie wszystkie budowle.     */
function hall(m, x, z, w, d, h, A, o = {}){
  const y = o.y == null ? 1.8 : o.y, c = o.c || W1, cl = o.cl || W2, cd = o.cd || W0, rf = o.rf || 0x767c7e, st = o.step || 13, t = y+h, e = m.lum;
  m.mat('conc').box(x-1.8, y, z-1.8, w+3.6, 1.5, d+3.6, CD, CN, 0.3).box(x-1.0, y+1.5, z-1.0, w+2, 1.6, d+2, CD, CN, 0.6);
  m.mat('plate').box(x, y+2.8, z, w, h-2.8, d, c, rf); m.mat('dark').box(x-0.35, y+3, z-0.2, w+0.55, 1, d+0.55, S0);
  m.mat('plate'); const ns = Math.max(1, Math.round(w/st)), nw = Math.max(1, Math.round(d/st)), ph = h*0.80;
  // przypory: stopa, trzon, głowica
  for (let i = 0; i <= ns; i++){ const px = x + i*(w-3.4)/ns; m.box(px, y+2.8, z+d-0.4, 3.4, ph, 2.4, cd, cl, 0.5); m.mat('dark').box(px-0.4, y+2.6, z+d-0.4, 4.2, 1.8, 2.9, S1, S2, 0.3); m.mat('plate').box(px, y+2.2+ph, z+d-0.4, 3.4, 1.1, 2.7, cl, cl, 0.3); }
  for (let i = 0; i <= nw; i++){ const pz = z + i*(d-3.4)/nw; m.box(x-2, y+2.8, pz, 2.4, ph, 3.4, cd, cl, 0.5); m.mat('dark').box(x-2.5, y+2.6, pz-0.4, 2.9, 1.8, 4.2, S1, S2, 0.3); m.mat('plate').box(x-2.3, y+2.2+ph, pz, 2.7, 1.1, 3.4, cl, cl, 0.3); }
  // attyka z czapą i narożnikami, w środku zagłębiony dach z chodnikiem po obwodzie
  for (const [a, b, q, r] of [[x-1, z+d-1.8, w+2, 2.8], [x-1, z-1, w+2, 2.8], [x-1, z-1, 2.8, d+2], [x+w-1.8, z-1, 2.8, d+2]]) m.box(a, t-1.6, b, q, 3.4, r, cl, cl, 0.3);
  m.mat('metal'); for (const [a, b, q, r] of [[x-1.3, z+d-1.9, w+2.6, 3.2], [x-1.3, z-1.3, w+2.6, 3.2], [x-1.3, z-1.3, 3.2, d+2.6], [x+w-1.9, z-1.3, 3.2, d+2.6]]) m.box(a, t+1.8, b, q, 0.55, r, S2, S3, 0.2);
  m.mat('plate'); for (const [a, b] of [[x-1.7, z-1.7], [x+w-2.3, z-1.7], [x-1.7, z+d-2.3], [x+w-2.3, z+d-2.3]]) m.box(a, t-2.4, b, 4, 5.4, 4, cd, cl, 0.4);
  if (w > 18 && d > 18){ m.mat('conc'); const L = 2.2, q = 1.8; m.box(x+q, t, z+q, w-q*2, 0.35, L, 0x8b8a84).box(x+q, t, z+d-q-L, w-q*2, 0.35, L, 0x8b8a84).box(x+q, t, z+q+L, L, 0.35, d-q*2-L*2, 0x8b8a84).box(x+w-q-L, t, z+q+L, L, 0.35, d-q*2-L*2, 0x8b8a84); m.mat('plate'); }
  if (A != null){ m.mat('paint').box(x-0.5, t-5.2, z+d-0.3, w+1, 2, 1.1, A); m.box(x-0.9, t-5.2, z-0.5, 1.1, 2, d+1, A); m.mat('dark').box(x-0.4, t-5.8, z+d-0.3, w+0.8, 0.5, 0.9, DK).box(x-0.7, t-5.8, z-0.4, 0.9, 0.5, d+0.8, DK); m.mat('plate'); }
  // rynny z czyszczakami i skrzynka przyłącza
  m.mat('metal'); for (const [a, b] of [[x+w-0.4, z+d+1.4], [x-1.6, z+0.4]]){ m.tube([a, y, b], [a, t-1.8, b], 0.62, S2, 8); m.tube([a, y, b], [a, y+2, b], 0.95, S1, 8); m.tube([a, t-2.6, b], [a, t-1.6, b], 1.1, S1, 8); }
  if (e && h > 11){ for (const i of [0, ns]) if (w > 24 || !i){ const px = x + i*(w-3.4)/ns + 1.7; m.mat('dark').box(px-0.9, y+ph-1.2, z+d+1.6, 1.8, 0.8, 1.6, S0); e.box(px-0.6, y+ph-1.6, z+d+2, 1.2, 0.5, 1, 0xffd9a0); } }
  m.mat('plate'); m.roofs.push([x+3.6, z+3.6, w-7.2, d-7.2, t+0.35]); m.keep.push([x-2.5, z-2, x+w+2, z+d+3]);
  return t;                                                                   // poziom dachu
}
// brama garażowa: rama z pasami, żaluzja uchylona na szczelinę światła, dwie lampy, odboje i rampa
const gate = (m, e, x, z, w, h, y = 1.8) => { m.mat('dark').box(x-2, y, z-0.4, w+4, h+3, 2, S0, S1); m.mat('plate').box(x, y+h*0.30, z+0.6, w, h*0.70, 1.2, S2); m.mat('metal'); for (let q = h*0.34; q < h; q += 1.6) m.box(x, y+q, z+1.7, w, 0.75, 0.5, S3); m.box(x, y+h*0.28, z+0.8, w, 0.9, 1.6, HZ); e.mat('door').box(x+0.4, y+0.4, z+1.3, w-0.8, h*0.28, 0.6, 0xffa040); e.mat('paint'); hazS(m, x-2, y+h+1.2, z+1.4, w+4);
  m.mat('plate').box(x-2.6, y+h+2.9, z-0.4, w+5.2, 0.8, 4.6, S1, S2); for (const s of [0, 1]){ const a = s ? x+w+0.4 : x-2.4; m.mat('plate').box(a, y, z+1.2, 2, h+1.2, 1.4, S1, S2, 0.2); m.mat('dark'); for (let q = 0; q < 4; q++) m.box(a-0.1, y+0.6+q*1.5, z+1.4, 2.2, 0.75, 1.4, q % 2 ? DK : HZ); e.box(a+0.4, y+h+2.3, z+2.6, 1.3, 0.55, 1.1, 0xffe2b0); m.mat('paint').cyl(a+1, y, z+6.4, 0.85, 3.4, HZ, 10, 0.85, S1).cyl(a+1, y+1.5, z+6.4, 0.9, 0.7, DK, 10); }
  m.mat('conc').box(x-1, y-0.2, z+1.6, w+2, 0.5, 6, CD, 0x6b6963); m.keep.push([x-3, z, x+w+3, z+20]); m.mat('plate'); };
/* DROBNICA. Dach i plac wokół budynku zapełniają się same: siatka zaznacza, gdzie
   już coś stoi, a w wolne miejsca trafiają czerpnie, kanały, włazy, zbiorniki,
   skrzynie i beczki. Losowanie ma stałe ziarno, więc budynek wygląda zawsze tak
   samo, a przejścia przed bramami zostają puste (lista `keep`).               */
const ROOF = [
  [5, 5, (m, e, x, z, y) => { m.mat('plate').box(x+0.4, y, z+0.4, 4, 2.6, 4, S3, S2, 0.25); m.mat('dark'); for (let i = 0; i < 3; i++) m.box(x+0.8, y+0.5+i*0.65, z+4.3, 3.2, 0.35, 0.35, S0).box(x+0.15, y+0.5+i*0.65, z+0.8, 0.35, 0.35, 3.2, S0); }],
  [3, 3, (m, e, x, z, y) => { m.mat('metal').cyl(x+1.5, y, z+1.5, 0.75, 2.2, S2, 10).cyl(x+1.5, y+2.2, z+1.5, 1.5, 0.9, S3, 12, 0.7); }],
  [14, 4, (m, e, x, z, y) => { m.mat('plate').box(x+0.5, y+0.7, z+0.8, 12.4, 2, 2.4, 0x9aa3a8, 0xa9b1b4, 0.15); m.mat('dark'); for (let i = 0; i < 5; i++) m.box(x+1+i*2.8, y, z+0.65, 0.45, 2.9, 2.7, S1); m.mat('plate').box(x+11.4, y, z+0.5, 2.4, 3.6, 3, S3, S2, 0.3); }],
  [4, 14, (m, e, x, z, y) => { m.mat('plate').box(x+0.8, y+0.7, z+0.5, 2.4, 2, 12.4, 0x9aa3a8, 0xa9b1b4, 0.15); m.mat('dark'); for (let i = 0; i < 5; i++) m.box(x+0.65, y, z+1+i*2.8, 2.7, 2.9, 0.45, S1); m.mat('plate').box(x+0.5, y, z+0.3, 3, 3.6, 2.4, S3, S2, 0.3); }],
  [6, 6, (m, e, x, z, y) => { m.mat('dark').box(x+0.4, y, z+0.4, 5, 0.9, 5, S0, S1, 0.2); m.mat('plate').box(x+1, y+0.8, z+1, 3.8, 0.7, 3.8, S2, S3, 0.3); m.mat('metal').beam([x+2, y+1.8, z+4], [x+3.8, y+1.8, z+4], 0.35, HZ); }],
  [12, 5, (m, e, x, z, y) => { m.mat('metal'); [S3, 0xb9703c, S2].forEach((c, i) => m.tube([x+0.4, y+1.1, z+1+i*1.4], [x+11.6, y+1.1, z+1+i*1.4], 0.5, c, 8)); m.mat('dark'); for (const q of [2, 6, 10]) m.box(x+q, y, z+0.3, 0.7, 0.9, 4, S1); }],
  [9, 5, (m, e, x, z, y) => { m.mat('paint').tube([x+1, y+2.2, z+2.4], [x+8, y+2.2, z+2.4], 1.7, 0xb7b9b2, 16); m.ball(x+1, y+2.2, z+2.4, 1.7, 0xb7b9b2, 12, 8).ball(x+8, y+2.2, z+2.4, 1.7, 0xb7b9b2, 12, 8); m.mat('dark'); for (const q of [2.4, 6]) m.box(x+q, y, z+0.8, 0.8, 1.7, 3.2, S1).tube([x+q, y+2.2, z+2.4], [x+q+0.7, y+2.2, z+2.4], 1.8, S1, 16); }],
  [3, 3, (m, e, x, z, y) => { m.mat('dark').box(x+0.8, y, z+0.8, 1.6, 1, 1.6, S0); m.mat('metal').cyl(x+1.6, y+1, z+1.6, 0.22, 9, S3, 5, 0.08); }],
  [4, 4, (m, e, x, z, y) => { m.mat('paint').box(x+0.5, y+0.3, z+0.5, 2.8, 3.6, 2, 0x8a9088, S2, 0.15); m.mat('dark').box(x+0.9, y+1.2, z+2.45, 1.9, 2, 0.2, S0); e.box(x+1.1, y+3.3, z+2.5, 0.5, 0.35, 0.2, 0x7dffa0); }],
  [5, 5, (m, e, x, z, y) => { m.mat('metal').cyl(x+2.4, y, z+2.4, 0.5, 2.2, S2, 8); m.mat('dark').tube([x+2.6, y+2.4, z+2.4], [x+1.4, y+3.8, z+3.2], 0.5, S2, 16, 2.0, 0x596064); m.mat('metal').beam([x+2, y+3.2, z+2.8], [x+0.6, y+4.8, z+3.8], 0.25, S1); }],
];
const YARD = [
  [10, 7, (m, e, x, z, y) => { box3(m, x+0.6, y, z+0.6, 8.4, 5, 5, 0x5c6b46); if (m.rnd() > 0.4) box3(m, x+1.8, y+5, z+1, 5.6, 3.6, 4.2, 0x6b5a3a); }],
  [6, 6, (m, e, x, z, y) => barrels(m, [[x+1.8, z+1.8, y], [x+4.3, z+2.2, y], [x+2.8, z+4.4, y]].slice(0, 2 + (m.rnd() > 0.4)), m.rnd() > 0.5 ? 0x3f6a86 : 0x9a5a2c)],
  [8, 7, (m, e, x, z, y) => { m.mat('stone'); for (let i = 0; i < 4; i++) m.box(x+0.5+i*1.8, y+0.7, z+0.4, 1.4, 0.5, 6, 0x8a6f4c); m.box(x+0.5, y, z+0.5, 6.8, 0.7, 0.8, 0x6e5638).box(x+0.5, y, z+5.4, 6.8, 0.7, 0.8, 0x6e5638); m.mat('cloth'); for (let i = 0; i < 6; i++) m.sack(x+1.9+(i % 3)*2.1, y+2, z+2+(i > 2)*2.8, 1.05, 0.85, 1.4, i % 2 ? 0x7f7357 : 0x6f644b, 7, 4); }],
  [6, 5, (m, e, x, z, y) => { const c = 0x7a5c38; m.mat('stone').tube([x+0.6, y+2.4, z+2.4], [x+1.2, y+2.4, z+2.4], 2.4, c, 18).tube([x+4.2, y+2.4, z+2.4], [x+4.8, y+2.4, z+2.4], 2.4, c, 18); m.mat('rubber').tube([x+1.2, y+2.4, z+2.4], [x+4.2, y+2.4, z+2.4], 1.8, 0x1c1e20, 16); m.mat('metal').tube([x+0.4, y+2.4, z+2.4], [x+5, y+2.4, z+2.4], 0.5, S3, 8); }],
  [15, 7, (m, e, x, z, y) => { m.mat('metal'); for (let r = 0; r < 3; r++) for (let i = 0; i < 4-r; i++) m.tube([x+0.8, y+1+r*1.5, z+1.2+i*1.8+r*0.9], [x+14, y+1+r*1.5, z+1.2+i*1.8+r*0.9], 0.88, r % 2 ? 0x7f6a56 : 0x8d979f, 9, 0.88, DK); m.mat('dark'); for (const q of [3, 11]) m.box(x+q, y, z+0.1, 0.8, 2.2, 0.5, S1).box(x+q, y, z+7.2, 0.8, 2.2, 0.5, S1); }],
  [4, 4, (m, e, x, z, y) => { m.mat('conc').box(x+0.8, y, z+0.8, 2.6, 1.1, 2.6, CD, CN, 0.4); m.mat('metal').cyl(x+2.1, y+1, z+2.1, 0.5, 14, S2, 8, 0.32).beam([x+2.1, y+14.6, z+2.1], [x-0.8, y+15, z+4], 0.5, S2); m.mat('dark').box(x-2.4, y+14.4, z+3.4, 2.8, 0.7, 1.6, S0); e.box(x-2.2, y+14.1, z+3.6, 2.3, 0.35, 1.2, 0xffe2b0); }],
  [10, 6, (m, e, x, z, y) => { m.mat('dark').box(x+0.8, y, z+0.8, 8, 0.8, 4.2, S0); m.mat('paint').box(x+0.6, y+0.8, z+0.6, 8.4, 4, 4.6, 0xb8902c, 0x9c7a26, 0.3); m.mat('dark'); for (let i = 0; i < 5; i++) m.box(x+1.4+i*0.8, y+1.6, z+5.1, 0.45, 2.4, 0.3, DK); m.box(x+6, y+1.6, z+5.1, 2.2, 1.6, 0.3, S0); e.box(x+6.4, y+2.5, z+5.3, 0.4, 0.3, 0.2, 0x7dffa0); m.mat('metal').cyl(x+7.4, y+4.6, z+1.8, 0.45, 2.4, S1, 8, 0.45, DK); }],
  [6, 6, (m, e, x, z, y) => { m.mat('rubber'); for (const [a, b, q] of [[2, 2, 0], [2, 2, 1.3], [2, 2, 2.6], [4.2, 4, 0], [4.2, 4, 1.3]]) m.cyl(x+a, y+q, z+b, 1.75, 1.2, DK, 14, 1.75, 0x2a2c2e).cyl(x+a, y+q+0.1, z+b, 0.8, 1.15, S1, 10); }],
];
function clutter(m, e, L, x, z, w, d, y, den){
  const C = 1.5, nx = Math.floor(w/C), nz = Math.floor(d/C); if (nx < 2 || nz < 2) return; const oc = new Uint8Array(nx*nz);
  const mark = (a, b, c, f) => { for (let j = Math.max(0, Math.floor((b-z)/C)); j <= Math.min(nz-1, Math.floor((f-z)/C)); j++) for (let i = Math.max(0, Math.floor((a-x)/C)); i <= Math.min(nx-1, Math.floor((c-x)/C)); i++) oc[j*nx+i] = 1; };
  for (const P of [m.p, e.p]) for (let t = 0; t < P.length; t += 9){ const y0 = Math.min(P[t+1], P[t+4], P[t+7]), y1 = Math.max(P[t+1], P[t+4], P[t+7]); if (y1 < y+0.5 || y0 > y+12) continue; mark(Math.min(P[t], P[t+3], P[t+6])-0.7, Math.min(P[t+2], P[t+5], P[t+8])-0.7, Math.max(P[t], P[t+3], P[t+6])+0.7, Math.max(P[t+2], P[t+5], P[t+8])+0.7); }
  if (y < 3) for (const k of m.keep) mark(...k);
  let left = Math.round(w*d/den); for (let k = 0; k < left*14 && left > 0; k++){ const q = L[Math.floor(m.rnd()*L.length)], a = Math.ceil(q[0]/C), b = Math.ceil(q[1]/C); if (a > nx || b > nz) continue; const i = Math.floor(m.rnd()*(nx-a+1)), j = Math.floor(m.rnd()*(nz-b+1)); let ok = true; for (let v = j; v < j+b && ok; v++) for (let u = i; u < i+a; u++) if (oc[v*nx+u]){ ok = false; break; }
    if (!ok) continue; const X = x+i*C, Z = z+j*C; mark(X-1, Z-1, X+a*C+0.5, Z+b*C+0.5); q[2](m, e, X, Z, y); left--; }
  m.mat('plate');
}
const dress = (m, e, W, D, den = 420) => { for (const r of m.roofs) clutter(m, e, ROOF, r[0], r[1], r[2], r[3], r[4], 95); if (W) clutter(m, e, YARD, 4, 4, W-8, D-11, 1.8, den); };

const BLD3 = {
  hq(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 8, 36, 88, 56, 21, A);
    winW(m, e, 6, 9, 44, 3, 5, 5, 5); winW(m, e, 6, 9, 74, 2, 5, 5, 5); gate(m, e, 44, 93, 20, 13); winS(m, e, 14, 10, 94, 3, 5, 5, 3.4); winS(m, e, 74, 10, 94, 3, 4, 5, 3);
    // wieża dowodzenia: trzon, przeszklona głowica wysunięta nad trzon, dach z pasem strony
    m.loft([[34, 42], [70, 42], [74, 48], [74, 72], [70, 78], [34, 78], [30, 72], [30, 48]], t, t+17, 0.86, W1, W2, 52, 60);
    m.loft([[36, 44], [68, 44], [74, 50], [74, 70], [68, 76], [36, 76], [30, 70], [30, 50]], t+17, t+20, 1.10, S1, S2, 52, 60);
    m.mat('glass').loft([[35, 43], [69, 43], [76, 49], [76, 71], [69, 77], [35, 77], [28, 71], [28, 49]], t+20, t+28, 0.93, 0x16222c, S0, 52, 60); m.mat('plate');
    winS(m, e, 38, t+22, 75.6, 5, 4, 4, 2.2, 0xaee0ff); winW(m, e, 30, t+22, 51, 3, 4, 4, 2.2, 0xaee0ff);
    m.loft([[33, 41], [71, 41], [78, 48], [78, 72], [71, 79], [33, 79], [26, 72], [26, 48]], t+28, t+32, 0.88, 0x857d6c, S1, 52, 60);
    m.mat('metal'); { const Q = [[68.4, 76.4], [35.4, 76.4], [29.4, 70.4], [29.4, 49.6], [35.4, 43.6]]; for (let i = 0; i < 4; i++){ const a = Q[i], b = Q[i+1], n = Math.round(Math.hypot(b[0]-a[0], b[1]-a[1])/5) || 1; m.beam([a[0], t+34.4, a[1]], [b[0], t+34.4, b[1]], 0.5, HZ); for (let k = 0; k <= n; k++) m.beam([a[0]+(b[0]-a[0])*k/n, t+32, a[1]+(b[1]-a[1])*k/n], [a[0]+(b[0]-a[0])*k/n, t+34.4, a[1]+(b[1]-a[1])*k/n], 0.4, S3); } }
    m.mat('paint').box(35, t+32, 47, 4.6, 0.5, 26, BL); m.box(64.4, t+32, 47, 4.6, 0.5, 26, BL); m.mat('plate');
    // drugi stopień: pokój łączności, na nim obrotowa antena ścianowa, obok kopuła radiolokatora
    m.loft([[43, 48], [59, 48], [62, 51], [62, 65], [59, 68], [43, 68], [40, 65], [40, 51]], t+32, t+38.5, 0.92, W1, W2, 51, 58); winS(m, e, 44, t+34.4, 67.3, 3, 3.4, 2.2, 1.6, 0xaee0ff); m.mat('dark').loft([[42, 50], [60, 50], [60, 66], [42, 66]], t+38.5, t+39.4, 0.9, S1, S0, 51, 58);
    m.mat('metal').cyl(51, t+39.2, 58, 2.6, 3, S2, 14, 1.8); m.spin(51, 58, 0.14); m.cyl(51, t+42, 58, 1.7, 1.4, S3, 12); m.mat('plate'); for (let k = 0; k < 7; k++) m.box(40.5 + k*3, t+43.2, 57.2, 2.8, 6.4 - Math.abs(k-3)*0.9, 0.7, 0x8f979a, 0xa9b1b4); m.mat('metal').beam([41, t+44, 58.4], [61, t+44, 58.4], 0.7, S1).beam([41, t+47.4, 58.4], [61, t+47.4, 58.4], 0.6, S1).beam([51, t+43, 58], [51, t+45, 53], 0.7, S1); m.mat('dark').box(49.8, t+44, 52, 2.4, 1.6, 1.8, HZ); m.spin();
    m.mat('plate').cyl(33.5, t+32, 53, 4.4, 1.6, S1, 18, 4); m.mat('paint').ball(33.5, t+34.4, 53, 3.9, 0xaeb3b0, 20, 12); m.mat('plate').cyl(69, t+32, 70, 2.6, 2.4, S1, 14); m.mat('dark').tube([69, t+36, 70], [66.6, t+36.6, 73], 2.1, S0, 14, 2.4, S1); e.tube([66.6, t+36.6, 73], [66.4, t+36.65, 73.2], 1.9, 0xfff0cc, 14);
    mast(m, e, 86, t, 44, 40); mast(m, e, 80, t, 44, 28, 0); flagP(m, 15, t, 87, 30); ac(m, 12, t, 42, 10, 8); ac(m, 12, t, 54, 10, 8); ac(m, 80, t, 74, 10, 8);
    pipe(m, [[24, t+1, 46], [24, t+1, 84], [40, t+1, 84]], 0.9); m.mat('conc').box(16, 1.8, 10, 36, 1.4, 18, CD, 0x76736b); m.mat('paint').cyl(34, 3.2, 19, 7.6, 0.2, HZ, 22, 7.6, 0x4b4d50); box3(m, 62, 1.8, 14, 9, 6, 6); box3(m, 72, 1.8, 16, 8, 5, 6, 0x4d6482); barrels(m, [[86, 16], [86, 21.4], [91, 18]], BL);
    for (const x of [40.5, 65.8]) e.box(x, 17.5, 96, 1.6, 1.6, 1.2, 0xffe6b0);
    return { lights: [[54, 14, 106, 120, 0xffc98a, 1.0], [20, 30, 60, 90, 0xffd9a8, 0.5]], h: 62 };
  },
  power(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 5, 24, 20, 22, 14, A, { step: 10 }); winS(m, e, 9, 7, 47.6, 2, 4, 4, 3, 0xffe08a); winW(m, e, 3.4, 7, 29, 2, 4, 4, 5, 0xffe08a); fan(m, 11, t, 31, 4.2); fan(m, 19, t, 39, 4.2);
    // chłodnia: hiperboloida z trzech pasów, żar w gardzieli
    m.mat('conc').cyl(38, 1.8, 30, 11.4, 10, 0x9a968b, 20, 8.8); m.cyl(38, 11.8, 30, 8.8, 12, 0xa8a498, 20, 7.8); m.cyl(38, 23.8, 30, 7.8, 9, 0xb5b0a4, 24, 9, false).throat(38, 32.8, 30, 9, 7.9, 6, 0xb5b0a4, 24, e, HOT); m.mat('paint').cyl(38, 28.4, 30, 8.75, 2.2, A, 24, 9.0, false); m.mat('metal').cyl(38, 24, 30, 8.1, 0.7, S2, 24, 8.1, false); for (let i = 0; i < 9; i++) m.box(28.1 - Math.max(0, 3-i)*0.9, 3 + i*3.3, 29.2, 1.2, 0.35, 1.8, S3);
    m.mat('plate'); for (let i = 0; i < 8; i++){ const a = i*0.785; m.beam([38+Math.cos(a)*12, 1.8, 30+Math.sin(a)*12], [38+Math.cos(a)*9, 12, 30+Math.sin(a)*9], 1.2, S2); }
    pipe(m, [[25, 9, 40], [30, 9, 40], [31, 9, 36]], 1.7); pipe(m, [[25, 5, 28], [30, 5, 28]], 1.4);
    m.box(8, 1.8, 7, 9, 8, 9, S2, S3, 0.4); m.mat('metal'); for (const x of [10, 12.5, 15]) m.cyl(x, 9.8, 11.5, 0.9, 4.4, 0xb9703c, 8, 0.5); m.mat('plate').box(19, 1.8, 7, 7, 7, 9, S2, S3, 0.4); barrels(m, [[45, 45], [40, 47]], HZ);
    return { lights: [[26, 10, 50, 70, 0xffc86a, 0.8], [38, 36, 30, 60, 0xff9a40, 0.6]], smoke: [[38, 35, 30]], h: 34 };
  },
  refinery(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 8, 46, 50, 46, 20, A); gate(m, e, 14, 93, 18, 14); winS(m, e, 39, 9, 94, 2, 5, 5, 3); winW(m, e, 6, 9, 54, 2, 5, 5, 6); winW(m, e, 6, 9, 78, 1, 6, 5, 6);
    // lej na rudę z żarem, taśma i kruszarka
    m.box(12, 1.8, 14, 26, 11, 22, S2, S1, -2.4); for (const [a, b, q, r] of [[10.4, 12.4, 29.2, 2.2], [10.4, 35.4, 29.2, 2.2], [10.4, 12.4, 2.2, 25], [37.4, 12.4, 2.2, 25]]) m.box(a, 12.4, b, q, 1.6, r, S2, S3, 0.2); m.mat('dark').box(12, 12.6, 14, 26, 0.3, 22, DK); for (let i = 0; i < 22; i++){ const x = 14.6 + (i % 6)*4 + m.rnd()*2, z = 16.6 + Math.floor(i/6)*5 + m.rnd()*2.4, k = 1 - Math.hypot(x-25, z-25)/20, q = i % 3 ? m.mat('ore') : e.mat('zar'); q.at(0, 11.8, 0).crystal(x, z, 1.7 + m.rnd()*1.2, 3.6 + k*5.5, (m.rnd()-0.5)*0.24, (m.rnd()-0.5)*0.24, i % 3 ? [0xe08a14, 0xb86408] : [0x9a4c06, 0x7a3804], i % 3 ? [0xffc24a, 0xf0a020] : [0xffa428, 0xe08414], 5); q.end(); } e.mat('paint'); m.mat('plate'); hazS(m, 10, 9, 38.4, 30, 2.2); m.beam([38, 14, 25], [58, 34, 40], 4.4, S1); m.beam([38, 16.4, 25], [58, 36.4, 40], 1.2, HZ); m.beam([50, 1.8, 34], [52, 28, 36], 1.6, S2); m.beam([46, 1.8, 26], [50, 26, 34], 1.6, S2);
    // kominy z obejmami i płomień pochodni
    m.mat('metal').cyl(20, t, 58, 4.6, 34, S2, 18, 3.6, false).throat(20, t+34, 58, 3.6, 2.9, 3, S2, 18, e, 0xff9030); m.mat('metal').cyl(20, t+10, 58, 4.7, 0.9, S3, 18).cyl(20, t+19, 58, 4.4, 0.9, S3, 18); m.mat('metal'); for (let i = 0; i < 10; i++) m.box(15.3 + i*0.1, t+2+i*3.1, 57.2, 0.9, 0.35, 1.8, S3); m.mat('paint').cyl(20, t+24, 58, 4.3, 3, 0xb8382a, 14, 4.2, DK).cyl(20, t+30, 58, 4.2, 2, WH, 14, 4, DK); m.mat('metal').cyl(32, t, 56, 3, 22, S3, 12, 2.4, DK); m.mat('plate'); fan(m, 44, t, 58, 5); ac(m, 40, t, 72, 11, 9);
    // zbiorniki: walce z pierścieniami, balustradą i drabinką
    for (const [x, z, r, h] of [[79, 34, 16, 32], [81, 76, 13, 22]]){ m.mat('paint').cyl(x, 1.8, z, r, h, 0xb7b9b2, 26, r, S2); m.cyl(x, 1.8+h, z, r, 3, 0xa7aaa4, 26, r*0.55, S2); for (let y = 6; y < h; y += 7) m.cyl(x, y, z, r+0.35, 0.7, S2, 26); m.cyl(x, h-3.2, z, r+0.3, 2.6, A, 26); m.mat('metal'); for (let i = 0; i < 12; i++){ const a = i*0.5236; m.beam([x+Math.cos(a)*(r-0.8), 1.8+h, z+Math.sin(a)*(r-0.8)], [x+Math.cos(a)*(r-0.8), 5.4+h, z+Math.sin(a)*(r-0.8)], 0.45, S3); const b = a+0.5236; m.beam([x+Math.cos(a)*(r-0.8), 5.4+h, z+Math.sin(a)*(r-0.8)], [x+Math.cos(b)*(r-0.8), 5.4+h, z+Math.sin(b)*(r-0.8)], 0.5, HZ); } m.cyl(x, 4.8+h, z, 1.6, 2, S3, 10); }
    pipe(m, [[58, 10, 60], [68, 10, 60], [68, 10, 72]], 1.5); pipe(m, [[58, 13, 54], [64, 13, 54], [64, 30, 44], [68, 30, 40]], 1.3, 0xb07a3c); pipe(m, [[80, 6, 50], [80, 6, 64]], 1.8); e.box(78, 41, 33, 2, 2, 2, 0x7dffb0);
    return { lights: [[24, 12, 104, 110, 0xff9a4a, 1.0], [25, 20, 25, 90, 0xffb040, 0.7]], smoke: [[32, 46, 56]], h: 58 };
  },
  barracks(m, e, W, D, A){
    slab(m, W, D);
    m.mat('conc').box(4.6, 1.8, 15.6, 42.8, 2.6, 31.8, CD, CN, 0.5); m.mat('plate').box(6, 4.4, 17, 40, 5.4, 29, W1);
    // blaszany dach łukowy z żebrami
    const N = 12, P = i => { const a = Math.PI*i/N; return [31.5 - Math.cos(a)*15.4, 9.6 + Math.sin(a)*10.4]; };
    for (let i = 0; i < N; i++){ const [z0, y0] = P(i), [z1, y1] = P(i+1); m.mat('metal').quad([5, y0, z0], [47, y0, z0], [47, y1, z1], [5, y1, z1], i % 4 === 3 ? S2 : 0x7b858c, [26, 0, 31.5]); }
    for (const x of [6, 14.4, 22.8, 31.2, 39.6]) for (let i = 0; i < N; i++){ const [z0, y0] = P(i), [z1, y1] = P(i+1); m.beam([x+1, y0+0.3, z0], [x+1, y1+0.3, z1], 1.1, S1); }
    for (const x of [6.2, 45.8]) for (let i = 0; i < N; i++){ const [z0, y0] = P(i), [z1, y1] = P(i+1); m.mat('plate').tri([x, 9.6, 31.5], [x, y0, z0], [x, y1, z1], W0, [26, 9, 31.5]); }
    m.mat('paint').box(18, 19.4, 27, 16, 1, 9, BL); m.box(5.4, 9, 45.6, 41.2, 1.6, 1.2, A); m.box(5, 9, 16, 1, 1.6, 31, A); m.mat('plate');
    gate(m, e, 20, 46, 12, 7.6); winS(m, e, 9, 5.4, 46, 1, 6, 3.2, 0); winS(m, e, 37.4, 5.4, 46, 1, 6, 3.2, 0); winW(m, e, 5, 5.4, 22, 2, 6, 3.4, 8);
    flagP(m, 43, 1.8, 10, 27); box3(m, 7, 1.8, 6, 8, 5, 6); box3(m, 16, 1.8, 7, 7, 4, 5, 0x6b5a3a); box3(m, 9, 6.8, 6.6, 6, 3.4, 4.6, 0x6b5a3a); bags(m, 34, 10, 7, 3, 3.3, 6.1); m.cyl(12, 18.4, 31, 1.3, 5, S1, 8, 1.3, DK);
    return { lights: [[26, 9, 58, 70, 0xffc98a, 0.8]], h: 22 };
  },
  rocket(m, e, W, D, A){
    slab(m, W, D); m.mat('conc').box(6, 1.8, 8, 40, 2, 46, CD, 0x6e6b64, 0.6);
    for (const x of [8, 42]) for (const z of [11, 50]) m.beam([x, 3.8, z], [x, 46, z], 2.2, S2);                                       // portal wieży
    for (const y of [14, 25, 36, 46]){ m.beam([8, y, 11], [42, y, 11], 1.5, S2); m.beam([8, y, 11], [8, y, 50], 1.5, S2); m.beam([42, y, 11], [42, y, 50], 1.5, S2); if (y > 40) m.beam([8, y, 50], [42, y, 50], 1.5, S2); }
    for (const [y0, y1] of [[4, 14], [14, 25], [25, 36], [36, 46]]){ m.beam([8, y0, 11], [8, y1, 50], 0.9, S3); m.beam([8, y0, 50], [8, y1, 11], 0.9, S3); m.beam([8, y0, 11], [42, y1, 11], 0.9, S3); }
    for (const [x, z] of [[18, 22], [33, 22], [25.5, 40]]){ m.mat('dark').cyl(x, 3.8, z, 5.4, 2.4, S0, 14, 4.8); m.mat('paint').cyl(x, 6.2, z, 3.8, 26, 0xc9ccc6, 16); m.cyl(x, 12, z, 3.95, 2.4, A, 16); m.cyl(x, 32.2, z, 3.8, 3, S0, 16); m.cyl(x, 35.2, z, 3.8, 9.6, A, 16, 0.3); for (let i = 0; i < 4; i++){ const a = i*1.571 + 0.785; m.beam([x+Math.cos(a)*3.6, 7, z+Math.sin(a)*3.6], [x+Math.cos(a)*7, 6.6, z+Math.sin(a)*7], 1.3, S1); } m.mat('metal').tube([x, 24, z], [x, 24, 11], 0.6, S3, 6); }
    const t = hall(m, 6, 64, 40, 30, 14, A); gate(m, e, 18, 95, 14, 9); winS(m, e, 9, 8, 95.4, 1, 5, 4, 0); winS(m, e, 38, 8, 95.4, 1, 5, 4, 0); winW(m, e, 4.4, 8, 72, 2, 5, 4, 6); ac(m, 10, t, 70); fan(m, 34, t, 78, 5.4); m.mat('paint').box(21, t, 70, 8, 0.4, 18, BL); m.mat('plate');
    for (const x of [7, 41]) e.box(x, 47.4, 10, 2, 2, 2, 0xff4030); return { lights: [[26, 10, 106, 70, 0xffc98a, 0.8], [26, 30, 30, 60, 0xd0b0ff, 0.4]], h: 52 };
  },
  bunker(m, e, W, D, A, t){
    slab(m, W, D); bags(m, 26, 27, 20, 18, 0, 6.28, 1.8, 2);
    const oct = (r, k = 0.3927) => Array.from({ length: 8 }, (_, i) => [26 + Math.cos(i*0.7854 + k)*r, 27 + Math.sin(i*0.7854 + k)*r]);
    m.mat('conc').loft(oct(15), 1.8, 8.6, 0.86, 0x86837a, 0x98958b, 26, 27); m.mat('dark').loft(oct(12.2), 6.2, 7.6, 1.06, DK, DK, 26, 27); m.mat('plate').loft(oct(9), 8.6, 10, 0.94, S1, S2, 26, 27); m.mat('paint').loft(oct(13), 8.55, 8.75, 0.99, A, A, 26, 27);
    e.box(22, 5.4, 41.2, 8, 1, 0.6, 0xffb050);
    // obrotowa wieżyczka z dwiema lufami (układ: obrót w (0,0), lufa do +x)
    t.mat('dark').cyl(0, -0.4, 0, 7, 1.4, S0, 20, 6.6); t.mat('plate').loft([[-7, -4.6], [2, -6], [6, -3.6], [6, 3.6], [2, 6], [-7, 4.6]], 1, 6, 0.74, W1, W2).loft([[-4.4, -3], [1.4, -3], [1.4, 3], [-4.4, 3]], 6, 7.2, 0.8, S1, S2, -1.5, 0); t.mat('paint').box(-5.4, 5.9, -2, 3, 0.4, 4, BL);
    t.mat('dark').box(4.6, 1.4, -3.4, 3.2, 3.8, 6.8, S0, S1, 0.4); t.mat('metal'); for (const z of [-2, 2]){ t.tube([6, 3.3, z], [20, 3.7, z], 0.75, S1, 10); for (let q = 0; q < 5; q++) t.tube([8.5 + q*2.1, 3.38 + q*0.06, z], [9.4 + q*2.1, 3.4 + q*0.06, z], 1.15, S2, 10); t.tube([19.4, 3.7, z], [22, 3.76, z], 1.2, S0, 10); }
    for (const s of [-1, 1]){ t.mat('paint').box(-3.4, 1.8, s*6.4 - 1.3, 5, 3.2, 2.6, 0x5c6b46, 0x6b7a52, 0.15); t.mat('metal').tube([1.4, 3.6, s*6.2], [4.8, 3.6, s*3.4], 0.55, 0xb98a34, 8); } t.mat('dark').box(0.4, 7.2, 1.2, 2.2, 1.6, 1.8, S0); e.at(0, 0, 0); e.end(); t.mat('metal').cyl(-4.6, 7, -1.8, 0.16, 7, S3, 5, 0.06);
    return { lights: [[30, 8, 44, 50, 0xffd9a0, 0.5]], h: 18, piv: [26, 10, 27] };
  },
  rnest(m, e, W, D, A, t){
    slab(m, W, D); bags(m, 26, 27, 20, 18, 0, 6.28, 1.8, 2);
    m.mat('conc').cyl(26, 1.8, 27, 14, 6.4, 0x86837a, 20, 12.4, 0x98958b); m.mat('paint').cyl(26, 8.1, 27, 11.6, 0.3, A, 20); m.mat('plate').cyl(26, 8.2, 27, 8, 2.4, S1, 16, 7);
    t.mat('plate').box(-5, 0, -4, 9, 5, 8, W0, W1, 0.6); for (const s of [-1, 1]){ t.mat('paint').box(-9, 3, s*8 - 4, 19, 8, 8, W1, W2, 0.4); t.box(-8, 11, s*8 - 1.4, 10, 0.5, 2.8, BL); t.mat('dark'); for (const y of [4.2, 7.6]) for (const z of [-3, 0.4]) t.box(10, y, s*8 + z, 0.6, 2.6, 2.6, DK); for (const y of [4.7, 8.1]) for (const z of [-2.5, 0.9]) t.mat('paint').box(10.4, y, s*8 + z, 0.8, 1.6, 1.6, A); }
    t.mat('dark'); for (const s of [-1, 1]){ t.box(-9.6, 4, s*8 - 3, 0.9, 6, 6, S0); for (const x of [-6, 0, 6]) t.box(x, 2.8, s*8 - 4.2, 0.8, 8.5, 8.4, S1); t.mat('metal').tube([-3, 1.6, s*3.6], [2, 5.4, s*4.6], 0.8, S3, 10); t.mat('dark'); }
    t.mat('metal').cyl(0, 5, 0, 1.6, 5.4, S2, 12, 1.2); t.mat('plate').box(-1.6, 10.4, -3.6, 3.2, 3.8, 7.2, S2, S3, 0.3); t.mat('glass').box(1.6, 11.2, -2.6, 0.5, 2.2, 5.2, 0x1c4a5c); t.mat('metal').spin(0, 0, 0.3).box(-0.5, 15.4, -3.4, 1, 1.8, 6.8, 0x8f979a).spin().cyl(0, 14, 0, 0.5, 1.8, S2, 8);
    return { lights: [[36, 14, 30, 50, 0xd0b0ff, 0.5]], h: 26, piv: [26, 10.6, 27] };
  },
  workshop(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 6, 11, 92, 33, 17, A, { step: 11 }); gate(m, e, 12, 45, 24, 12); gate(m, e, 44, 45, 24, 12); winS(m, e, 77, 9, 45.4, 3, 4, 5, 2); winW(m, e, 4.4, 9, 18, 3, 5, 5, 3);
    for (const x of [16, 40, 64]){ m.mat('plate').box(x, t, 17, 17, 3, 20, S2, S1, 0.8); e.mat('pane').box(x+2.4, t+2.8, 19.4, 12.2, 0.5, 15.2, 0x9fd0ee); e.mat('paint'); m.mat('dark').box(x+8, t+3, 19, 1, 0.7, 16, S0); m.mat('plate'); }
    ac(m, 84, t, 15, 9, 8); fan(m, 88, t, 32, 5); m.mat('paint').box(34.6, t+0.2, 14, 4, 0.4, 26, BL); m.mat('plate');
    // suwnica przed bramami
    for (const x of [8, 94]) m.beam([x, 1.8, 48.6], [x, 21, 48.6], 1.8, HZ); m.beam([6, 21, 48.6], [97, 21, 48.6], 2, HZ); m.box(58, 18, 46.6, 7, 4, 4.4, S1, S2, 0.4); m.mat('metal').beam([61.5, 18, 48.6], [61.5, 11, 48.6], 0.5, S3); m.mat('rubber'); for (const [x, y] of [[72, 1.8], [72, 4], [76.6, 1.8]]) m.cyl(x, y, 49, 2.4, 2, DK, 12, 2.4, S1);
    return { lights: [[27, 10, 58, 90, 0xffb86a, 1.0], [70, 24, 28, 70, 0xcfe8ff, 0.35]], h: 25 };
  },
  factory(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 6, 26, 92, 66, 23, A, { step: 13 });
    // dach pilasty: połacie ze świetlikami
    for (let i = 0; i < 4; i++){ const z = 28.5 + i*15.4; m.mat('plate');
      m.quad([9, t, z+14.6], [80, t, z+14.6], [80, t+9, z+3], [9, t+9, z+3], W0, [44, t-20, z+8]); m.quad([9, t, z], [80, t, z], [80, t+9, z+3], [9, t+9, z+3], S2, [44, t, z+20]);
      e.mat('pane').quad([12, t+2.0, z+12.75], [77, t+2.0, z+12.75], [77, t+6.4, z+6.95], [12, t+6.4, z+6.95], 0x86c4ec, [44, t-20, z+6]); e.mat('paint'); m.mat('metal'); for (const [y, q] of [[1.6, 13.2], [6.7, 6.5]]) m.beam([11.4, t+y, z+q], [77.6, t+y, z+q], 0.8, S2); for (let x = 12; x < 78; x += 13) m.beam([x, t+1.7, z+13], [x, t+6.6, z+6.7], 0.9, S1); m.beam([9, t+9.1, z+3], [80, t+9.1, z+3], 1.3, S2);
      for (const x of [9, 80]) m.mat('plate').tri([x, t, z], [x, t, z+14.6], [x, t+9, z+3], W1, [44, t+3, z+7]); }
    gate(m, e, 32, 93, 40, 17); winS(m, e, 11, 9, 93.6, 2, 5, 6, 3); winS(m, e, 81, 9, 93.6, 2, 5, 6, 3); winW(m, e, 4.4, 9, 34, 3, 5, 6, 6); winW(m, e, 4.4, 9, 70, 2, 5, 6, 6);
    for (const [x, z, h] of [[89, 36, 36], [89, 49, 28]]){ m.mat('metal').cyl(x, t, z, 4.8, h, S2, 14, 3.8, DK); m.mat('paint').cyl(x, t+h-7, z, 4.3, 3, 0xb8382a, 14, 4.2); m.mat('metal').cyl(x, t+h*0.5, z, 4.9, 0.8, S1, 14); } m.mat('plate'); fan(m, 89, t, 64, 5.4); fan(m, 89, t, 78, 5.4);
    m.box(12, 1.8, 6, 22, 9, 13, S2, S1, 0.6); fan(m, 18, 10.8, 12.5, 4.6); fan(m, 28, 10.8, 12.5, 4.6); pipe(m, [[34, 7, 12], [44, 7, 12], [44, 7, 25]], 1.8); box3(m, 56, 1.8, 8, 10, 6, 7, 0x4d6482); box3(m, 68, 1.8, 9, 10, 6, 7); box3(m, 61, 7.8, 8.4, 9, 5, 6, 0x6b5a3a); m.mat('paint').box(44, t-2, 90.4, 16, 0.6, 3, BL);
    return { lights: [[52, 14, 106, 130, 0xffb86a, 1.1], [30, 40, 60, 90, 0xbfe0ff, 0.4]], smoke: [[89, 61, 36], [89, 53, 49]], h: 60 };
  },
  /* LOTNISKO (baza wyprawy): pas z oznaczeniami, hangar łukowy, wieża i samolot przed startem */
  lotnisko(m, e, W, D, A){
    slab(m, W, D); const HD = 0x3d4143, bial = 0xd9dad2;
    m.mat('conc').box(5, 1.8, 56, 94, 0.5, 40, HD, 0x45494b); m.mat('paint'); for (const z of [58.4, 92.6]) m.box(7, 2.3, z, 90, 0.15, 1, HZ); for (let i = 0; i < 6; i++) m.box(24 + i*12, 2.3, 75, 7, 0.15, 1.8, bial); for (let i = 0; i < 6; i++) m.box(9, 2.3, 62 + i*4.8, 10, 0.15, 2.4, bial);
    for (let i = 0; i < 8; i++) for (const z of [55.6, 95.6]) e.box(8 + i*12.4, 2.2, z, 1.3, 1, 1.3, i % 7 ? 0xbfe6ff : 0x7dffb0);
    // hangar: łuk z żebrami, w świetle bramy widać ciepłe wnętrze
    const N = 12, P = i => { const a = Math.PI*i/N; return [32 - Math.cos(a)*25, 7 + Math.sin(a)*19]; };
    m.mat('conc').box(5.4, 1.8, 7, 53.2, 2.4, 42, CD, CN, 0.4); m.mat('plate').box(7, 4.2, 9, 50, 3, 38, W1); for (let i = 0; i < N; i++){ const [x0, y0] = P(i), [x1, y1] = P(i+1); m.mat('metal').quad([x0, y0, 8], [x0, y0, 47], [x1, y1, 47], [x1, y1, 8], i % 3 === 1 ? S2 : 0x7f898f, [32, 0, 28]); for (const z of [9, 21.6, 34.2, 46.6]) m.beam([x0, y0+0.3, z], [x1, y1+0.3, z], 1.2, S1); m.mat('plate').tri([32, 7, 46.4], [x0, y0, 46.4], [x1, y1, 46.4], W0, [32, 8, 20]); m.tri([32, 7, 8.4], [x0, y0, 8.4], [x1, y1, 8.4], W0, [32, 8, 30]); }
    gate(m, e, 16, 47, 32, 13); m.mat('paint').box(20, 26.2, 16, 24, 0.5, 9, BL); m.mat('plate');
    // wieża kontroli z przeszkloną głowicą
    m.loft([[72, 16], [84, 16], [84, 28], [72, 28]], 1.8, 27, 0.84, W1, W2, 78, 22); m.mat('paint').box(71.6, 14, 27.4, 12.8, 2, 1, A); m.mat('glass').loft([[71, 15], [85, 15], [88, 18], [88, 26], [85, 29], [71, 29], [68, 26], [68, 18]], 27, 34, 1.12, 0x16222c, S0, 78, 22); winS(m, e, 71.6, 28.6, 30.2, 4, 2.6, 3.4, 0.9, 0xaee0ff); m.mat('plate').loft([[69, 13], [87, 13], [90, 17], [90, 27], [87, 31], [69, 31], [66, 27], [66, 17]], 34.4, 37, 0.86, S2, S1, 78, 22); mast(m, e, 80, 37, 20, 18);
    // samolot na pasie: kadłub, skośne skrzydła, statecznik
    m.at(66, 6, 78, 0); m.mat('paint').tube([-17, 0, 0], [12, 0, 0], 2.5, 0x6f7d86, 12); m.tube([12, 0, 0], [21, -0.4, 0], 2.4, 0x59666f, 12, 0.4); for (const s of [-1, 1]){ m.quad([5, 0.2, s*2], [-5, 0.2, s*16], [-10, 0.2, s*16], [-8, 0.2, s*2], 0x7d8b94, [0, -9, 0]); m.quad([-12, 0.5, s*2], [-17, 0.5, s*8], [-19.5, 0.5, s*8], [-17, 0.5, s*2], 0x7d8b94, [-14, -9, 0]); m.quad([-10, 1.6, s*0.4], [-17, 9.4, s*0.4], [-19.4, 9.4, s*0.4], [-17, 1.6, s*0.4], BL, [-14, 4, -s*9]); } m.mat('glass').ball(6, 2.1, 0, 2, 0x1c4a5c, 12, 8); e.tube([-17.2, 0, 0], [-17.8, 0, 0], 1.7, 0xffa040, 10); m.end(); m.mat('plate');
    box3(m, 88, 1.8, 40, 8, 5, 6); box3(m, 78, 1.8, 42, 7, 4, 5, 0x4d6482); barrels(m, [[66, 40], [66, 45.4], [71, 42]], BL);
    return { lights: [[32, 10, 58, 90, 0xffc98a, 0.9], [78, 32, 34, 60, 0xaee0ff, 0.4]], h: 38 };
  },
  radar(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 8, 62, 36, 32, 14, A); winS(m, e, 13, 8, 95.4, 4, 5, 4, 2.4, 0x8ff0ff); winW(m, e, 6.4, 8, 70, 2, 5, 4, 7, 0x8ff0ff); ac(m, 30, t, 66, 10, 8); ac(m, 30, t, 80, 10, 8); mast(m, e, 14, t, 68, 22); m.mat('paint').box(12, t, 76, 13, 0.4, 5, BL);
    m.mat('conc').box(8, 1.8, 12, 36, 2.4, 36, CD, CN, 0.6); for (const [x, z] of [[14, 18], [38, 18], [14, 42], [38, 42]]) m.mat('plate').beam([x, 4, z], [26 + (x-26)*0.36, 38, 30 + (z-30)*0.36], 2, S2);
    for (const y of [13, 22, 31]){ const k = 1 - (y/38)*0.62, a = 12*k; for (const s of [-1, 1]){ m.beam([26-a, y, 30+s*a], [26+a, y, 30+s*a], 1.1, S3); m.beam([26+s*a, y, 30-a], [26+s*a, y, 30+a], 1.1, S3); } const k2 = 1 - ((y-9)/38)*0.62, b = 12*k2; m.beam([26-b, y-9, 30+b], [26+a, y, 30+a], 0.8, S3); m.beam([26-b, y-9, 30-b], [26-a, y, 30+a], 0.8, S3); }
    m.cyl(26, 37, 30, 6.4, 3, S1, 16, 7.4, S2); rail(m, 19, 40, 23, 14, 14);
    return { lights: [[26, 9, 106, 70, 0x8ff0ff, 0.7], [26, 50, 30, 60, 0x4de8f0, 0.4]], dish: [26, 40, 30], h: 62 };
  },
  reactor(m, e, W, D, A){
    slab(m, W, D);
    m.mat('conc').cyl(52, 1.8, 56, 42, 5, CD, 32, 41, CN); m.mat('plate').cyl(52, 6.8, 56, 36, 10, W1, 32, 34, S1); m.mat('paint').cyl(52, 13.4, 56, 35.2, 2, A, 32, 34.8, S1);
    for (let i = 0; i < 12; i++){ const a = i*0.5236 + 0.26; m.mat('plate').at(52 + Math.cos(a)*36, 6.8, 56 + Math.sin(a)*36, -a).box(-2, 0, -2.6, 6, 12, 5.2, W0, W2, 1).end(); }
    m.mat('plate').ball(52, 15, 56, 28, 0x8d979c, 40, 18, 0.92, true); m.mat('dark'); for (const b of [0.42, 0.86]) for (let k = 0; k < 40; k++){ const P = q => [52 + Math.cos(q)*Math.cos(b)*28.3, 15 + Math.sin(b)*26.1, 56 + Math.sin(q)*Math.cos(b)*28.3]; m.beam(P(k*0.15708), P((k+1)*0.15708), 0.8, S2); } for (let i = 0; i < 8; i++){ const a = i*0.7854 + 0.39, b = 0.64, x = 52 + Math.cos(a)*Math.cos(b)*28.2, y = 15 + Math.sin(b)*26, z = 56 + Math.sin(a)*Math.cos(b)*28.2; m.at(x, y, z, -a).prism([[-2.6, -1.4], [0.6, -1.4], [-1.2, 2.2], [-3.6, 2.2]], -2.4, 2.4, S1, S2).end(); e.at(x, y, z, -a).box(-0.9, -0.5, -1.4, 1.3, 1, 2.8, 0xd8ff5a).end(); } for (let i = 0; i < 8; i++){ const a = i*0.7854; for (let k = 0; k < 6; k++){ const b = k*0.24, c = (k+1)*0.24, P = q => [52 + Math.cos(a)*Math.cos(q)*28.4, 15 + Math.sin(q)*26.2, 56 + Math.sin(a)*Math.cos(q)*28.4]; m.beam(P(b), P(c), 1.2, S1); } }
    m.mat('plate').cyl(52, 39.6, 56, 6, 3.4, S1, 16, 5.4, S0); e.mat('jar').ball(52, 42.4, 56, 3.4, 0xd8ff5a, 16, 8, 0.7, true); e.mat('paint');
    for (let i = 0; i < 9; i++){ const a = 0.52 + i*0.29; e.at(52 + Math.cos(a)*35.6, 9, 56 + Math.sin(a)*35.6, -a).box(-0.4, 0, -2, 0.5, 2.6, 4, 0xd8ff5a).end(); }
    for (const x of [15, 89]){ m.mat('conc').cyl(x, 1.8, 18, 11, 12, 0x9a968b, 20, 8.6); m.cyl(x, 13.8, 18, 8.6, 14, 0xa8a498, 24, 8.8, false).throat(x, 27.8, 18, 8.8, 7.6, 6, 0xa8a498, 24, e, 0xffb040); m.mat('paint').cyl(x, 24, 18, 8.9, 2, A, 24, 9, false); pipe(m, [[x, 5, 26], [x + (x < 52 ? 12 : -12), 5, 36]], 2.2); }
    m.mat('plate').box(36, 1.8, 6, 32, 9, 16, S2, S1, 0.8); fan(m, 44, 10.8, 14, 5); fan(m, 60, 10.8, 14, 5); winW(m, e, 35.4, 5, 10, 2, 3, 3, 2, 0xd8ff5a);
    return { lights: [[52, 20, 106, 150, 0xdfff7a, 1.0], [20, 30, 60, 90, 0xfff2a0, 0.5]], smoke: [[15, 30, 18], [89, 30, 18]], h: 46 };
  },
  lab(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 8, 34, 36, 60, 21, A, { step: 10, c: 0xa9aca8, cl: 0xc6c9c4, cd: S2 }); winS(m, e, 12, 9, 95.4, 4, 5, 6, 2.6, 0xc8ff8a); winW(m, e, 6.4, 9, 42, 3, 5, 6, 4.6, 0xc8ff8a); winW(m, e, 6.4, 9, 74, 2, 5, 6, 4.6, 0xc8ff8a);
    // szklana kopuła i słoje z próbkami na dachu
    m.mat('plate').cyl(26, t, 74, 13, 3, S1, 24, 12.4); m.mat('glass').ball(26, t+2.4, 74, 11.6, 0x2a4a34, 24, 12, 0.86, true); m.mat('metal'); for (let i = 0; i < 4; i++){ const a = i*0.785; for (let k = 0; k < 8; k++){ const P = q => [26 + Math.cos(a)*Math.cos(q)*11.9, t+2.4 + Math.sin(q)*10.2, 74 + Math.sin(a)*Math.cos(q)*11.9]; m.beam(P(k*0.3927), P((k+1)*0.3927), 0.6, S3); } } e.ball(26, t+3, 74, 6, 0xa8f070, 12, 6, 0.8, true);
    for (const x of [14, 26, 38]){ m.mat('plate').cyl(x, t, 46, 4.6, 2, S1, 14); e.mat('jar').cyl(x, t+2, 46, 3.4, 9, 0x9cf060, 18); e.mat('paint'); m.mat('metal'); for (let i = 0; i < 4; i++){ const a = 0.4 + i*1.571; m.beam([x + Math.cos(a)*3.8, t+2, 46 + Math.sin(a)*3.8], [x + Math.cos(a)*3.8, t+11, 46 + Math.sin(a)*3.8], 0.5, S3); } m.mat('plate').cyl(x, t+11, 46, 4.6, 2.4, S2, 14, 3.6); }
    pipe(m, [[14, t+14, 46], [14, t+16, 46], [38, t+16, 46], [38, t+13, 46]], 0.9); mast(m, e, 40, t, 40, 24, 0xa8f070); m.mat('plate').box(10, 1.8, 8, 14, 10, 16, 0xa9aca8, S1, 0.6); fan(m, 17, 11.8, 16, 5); m.mat('paint').cyl(36, 1.8, 16, 6, 16, WH, 18, 6, S2).cyl(36, 13, 16, 6.2, 2, A, 18); pipe(m, [[36, 6, 22], [36, 6, 33]], 1.4);
    return { lights: [[26, 34, 60, 100, 0xb8ff80, 0.8], [26, 10, 106, 60, 0xd8ffb0, 0.5]], h: 50 };
  },
  arty(m, e, W, D, A, t){
    slab(m, W, D); m.mat('conc').cyl(52, 1.8, 54, 34, 1.6, CD, 32, 33, 0x716e67); bags(m, 52, 54, 42, 40, 0.6, 5.7, 1.8, 2);
    m.mat('paint').cyl(52, 3.4, 54, 22, 0.4, HZ, 32, 22, 0x4b4d50); m.mat('plate').cyl(52, 3.4, 54, 16, 4.6, S1, 24, 14.6, S2);
    box3(m, 12, 1.8, 76, 14, 7, 9, 0x5c6b46); box3(m, 14, 8.8, 77, 11, 5, 7, 0x6b5a3a); m.mat('metal'); for (let i = 0; i < 6; i++) m.cyl(68 + i*4.4, 1.8, 92 - (i % 2)*3, 1.7, 9, 0xb98a34, 10, 1.7).cyl(68 + i*4.4, 10.8, 92 - (i % 2)*3, 1.7, 3.4, S1, 10, 0.2);
    const h = hall(m, 8, 8, 26, 20, 12, A, { step: 9 }); mast(m, e, 14, h, 14, 18); ac(m, 20, h, 12);
    m.mat('metal'); for (let i = 0; i < 30; i++){ const a = i*0.20944; m.at(52 + Math.cos(a)*18.6, 3.6, 54 + Math.sin(a)*18.6, -a).box(-0.8, 0, -1.1, 1.6, 0.9, 2.2, S2, S3, 0.2).end(); }
    // wieża: korpus z fazami, osłona lufy, właz, odciągi, kosz z amunicją z tyłu
    t.mat('dark').cyl(0, -0.6, 0, 15, 1.4, S0, 28, 14.6); t.mat('plate').loft([[-20, -9], [-16, -13], [7, -14.4], [17, -8], [17, 8], [7, 14.4], [-16, 13], [-20, 9]], 0.6, 6, 1.03, W0, W1, -2, 0).loft([[-20.6, -9.3], [-16.5, -13.4], [7.2, -14.8], [17.5, -8.2], [17.5, 8.2], [7.2, 14.8], [-16.5, 13.4], [-20.6, 9.3]], 6, 14.6, 0.74, W1, W2, -3, 0);
    t.mat('paint').box(-15, 14.5, -4, 11, 0.45, 8, BL); t.mat('plate').box(-26.5, 2.4, -8, 7, 7.6, 16, S1, S2, 0.6); t.mat('dark'); for (let i = 0; i < 6; i++) t.box(-27, 3.4, -7 + i*2.6, 0.7, 5.6, 0.9, S3); t.mat('paint').box(-26.7, 1.6, -8.4, 7.2, 1, 16.8, A);
    for (const s of [-1, 1]){ t.mat('plate').box(-10, 3, s*13.6 - 1.4, 12, 6, 2.8, S2, S3, 0.4); t.mat('dark'); for (let i = 0; i < 5; i++) t.box(-9 + i*2.1, 4, s*15.1 - 0.2, 1.2, 4, 0.5, S0); t.mat('metal').tube([9, 4, s*10], [22, 11, s*4.6], 1.0, S3, 10).tube([9, 4, s*10], [15, 7.2, s*7.5], 1.7, S1, 12); }
    t.mat('plate').cyl(2, 13.6, 5.4, 3, 2.2, S1, 18, 2.7, S2); t.mat('dark').box(3.4, 14.4, 3.8, 1.6, 1.5, 3.2, DK); t.mat('metal').cyl(-13, 14, -8, 0.2, 13, S3, 5, 0.08); fan(t, -9, 14, -6.6, 2.6);
    t.mat('dark').loft([[11, -6.6], [21, -5], [21, 5], [11, 6.6]], 3, 14.5, 0.86, S0, S1, 15, 0); t.mat('metal').tube([13, 8, 0], [33, 16.6, 0], 4.4, S2, 20, 3.8).tube([30, 15.3, 0], [57, 26.9, 0], 2.9, S1, 18, 2.4); for (const q of [0.12, 0.4, 0.7]) t.tube([31 + 26*q, 15.7 + 11.2*q, 0], [32.2 + 26*q, 16.2 + 11.2*q, 0], 3.5 - q*0.5, S0, 18);
    t.tube([53.6, 25.4, 0], [61, 28.6, 0], 3.7, S0, 16, 3.5).tube([57, 26.9, 0], [58.4, 27.5, 0], 4.3, S2, 16); for (const s of [-1.9, 1.9]) t.tube([14, 12.4, s], [32, 20.2, s], 1.0, S3, 10); t.mat('paint').tube([40, 19.7, 0], [43, 21, 0], 2.95, A, 18); t.mat('plate');
    return { lights: [[50, 12, 70, 90, 0xffc08a, 0.7]], h: 38, piv: [52, 8, 54] };
  },
  heavy(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 6, 28, 92, 64, 31, A, { step: 15, c: S2, cl: W1, cd: S1, rf: S0 });
    gate(m, e, 27, 93, 50, 24); winS(m, e, 11, 11, 93.6, 2, 4, 7, 2.6); winS(m, e, 83, 11, 93.6, 2, 4, 7, 2.6); winW(m, e, 4.4, 11, 36, 3, 5, 6, 8); winW(m, e, 4.4, 22, 36, 4, 5, 3, 8, 0xff9a50);
    // rozsuwany dach nad linią montażową: żar pieca w szczelinie
    for (const s of [0, 1]) m.box(12 + s*42, t, 36, 38, 4, 44, S1, W0, 1.2); e.mat('zar').box(49.6, t+0.6, 38, 5, 0.6, 40, 0xff7020); e.mat('paint'); for (const s of [0, 1]) for (let z = 40; z < 78; z += 9) m.mat('dark').box(14 + s*42, t+4, z, 34, 0.8, 1.6, S0); m.mat('paint').box(16, t+4.2, 42, 10, 0.5, 32, BL).box(78, t+4.2, 42, 10, 0.5, 32, BL); m.mat('plate');
    // suwnica bramowa z ładunkiem
    for (const x of [2.6, 98]) { m.beam([x, 1.8, 97], [x, 46, 90], 3, HZ); m.beam([x, 1.8, 84], [x, 46, 90], 2.2, HZ); } m.beam([1, 47, 90], [103, 47, 90], 4, HZ); m.box(46, 41.4, 85, 13, 8.4, 10, S1, S2, 0.6); fan(m, 52.5, 49.8, 90, 3.2); hazS(m, 46.4, 43, 95, 12); m.mat('metal'); for (const x of [49, 56]) m.beam([x, 42, 90], [x, 34, 90], 0.6, S3); m.mat('plate').box(45, 30.6, 87, 15, 3.6, 7, W1, W2, 0.4);
    for (const x of [14, 90]){ m.mat('metal').cyl(x, t, 33, 5.4, 30, S1, 16, 4.4, DK); m.mat('paint').cyl(x, t+22, 33, 5, 3.4, 0xb8382a, 16, 4.8); m.mat('metal').cyl(x, t+8, 33, 5.6, 1, S3, 16); } m.mat('plate').box(30, 1.8, 6, 44, 12, 16, S1, S0, 1); for (const x of [39, 52, 65]) fan(m, x, 13.8, 14, 5); pipe(m, [[74, 9, 13], [88, 9, 13], [88, 9, 27]], 2.2); pipe(m, [[30, 9, 13], [16, 9, 13], [16, 9, 27]], 2.2);
    return { lights: [[52, 16, 108, 150, 0xff8a40, 1.3], [52, 44, 60, 110, 0xff7a30, 0.7]], smoke: [[14, 65, 33], [90, 65, 33]], h: 68 };
  },
  // SILOS: betonowa studnia, głowica wystaje z rozsuniętej klapy, obok kratownica z czerwonym światłem
  silo(m, e, W, D, A){
    slab(m, W, D);
    m.mat('conc').cyl(56, 1.8, 54, 42, 6, CD, 32, 39, CN); m.mat('plate').cyl(56, 7.8, 54, 30, 5, S1, 32, 28, DK); for (let i = 0; i < 24; i++){ const a = i*0.2618; m.mat('dark').at(56 + Math.cos(a)*34, 7.6, 54 + Math.sin(a)*34, -a).box(-2, 0, -4.3, 4, 0.7, 8.6, i % 2 ? DK : HZ).end(); }
    m.mat('plate'); for (const s of [-1, 1]){ m.loft([[56+s*17, 26], [56+s*38, 32], [56+s*40, 54], [56+s*38, 76], [56+s*17, 82]], 11, 17, 0.95, S2, S1, 56+s*30, 54); m.mat('paint').box(56 + s*30 - 5, 17, 44, 10, 0.5, 20, A); m.mat('dark'); for (const q of [35, 41, 67, 73]) m.box(56 + s*28 - 9, 16.9, q, 18, 1, 1.6, S1, S2, 0.2);
      for (let q = 0; q < 6; q++) m.box(56 + s*17.4 - 0.8, 11.5, 32 + q*8, 1.6, 4.6, 3.6, q % 2 ? DK : HZ); m.mat('metal'); for (const q of [38, 70]){ m.tube([56 + s*21, 10, q], [56 + s*34, 13, q], 1.5, S1, 12).tube([56 + s*16, 9, q], [56 + s*22, 10.3, q], 0.8, S3, 10); } m.mat('plate'); }
    m.mat('dark').cyl(56, 11.6, 54, 15, 1.6, S0, 24, 15, DK); e.mat('zar').cyl(56, 13, 54, 13.6, 0.3, 0xff5a24, 24); e.mat('paint'); m.mat('metal'); for (let i = 0; i < 12; i++){ const a = i*0.5236; m.beam([56 + Math.cos(a)*9.6, 13.6, 54 + Math.sin(a)*9.6], [56 + Math.cos(a)*14.6, 13.6, 54 + Math.sin(a)*14.6], 0.8, S1); }
    m.mat('paint').cyl(56, 12, 54, 10, 32, 0xccd0cb, 24); m.cyl(56, 22, 54, 10.2, 3, S0, 24); m.cyl(56, 38, 54, 10.2, 2, 0xb8382a, 24); m.cyl(56, 44, 54, 10, 14, 0xb8382a, 24, 5.4); m.cyl(56, 58, 54, 5.4, 9, S0, 24, 0.4);
    m.mat('plate'); for (const [x, z] of [[84, 16], [95, 16], [84, 27], [95, 27]]) m.beam([x, 1.8, z], [x, 60, z], 1.7, S2); for (let y = 10; y <= 60; y += 10){ for (const z of [16, 27]) m.beam([84, y, z], [95, y, z], 1.1, S3); for (const x of [84, 95]) m.beam([x, y, 16], [x, y, 27], 1.1, S3); m.beam([84, y-9, 27], [95, y, 27], 0.8, S3); m.beam([84, y-9, 16], [84, y, 27], 0.8, S3); } m.box(82, 60, 14, 15, 2, 15, S1, S2);
    m.beam([84, 48, 26], [65, 48, 46], 2.6, HZ); m.beam([84, 30, 26], [65, 30, 46], 2.6, HZ); e.box(88, 62, 20, 3, 3, 3, 0xff3a24);
    const t = hall(m, 7, 74, 26, 22, 13, A, { step: 9 }); winS(m, e, 11, 7, 97, 3, 4, 4, 2.4, 0xff9a70); winW(m, e, 5.4, 7, 80, 2, 4, 4, 3, 0xff9a70); ac(m, 11, t, 78); mast(m, e, 28, t, 78, 16);
    return { lights: [[56, 22, 100, 120, 0xff7a50, 0.9], [88, 64, 24, 70, 0xff3a24, 0.7]], h: 70 };
  },
};

const cache = {};
// → { lit, glow (geometrie), tur + piv (obrotowe działo), lights, smoke, h, dish }
export function buildingModel(type){
  if (cache[type]) return cache[type];
  const d = B[type], fn = BLD3[type]; if (!d || !fn) return null;
  const m = new MB().mat('plate'), e = new MB(2.6), t = new MB().mat('plate'), W = d.fp[0]*CELL, D = d.fp[1]*CELL; m.lum = e; for (let i = 0; i < type.length; i++) m.sd = m.sd*31 + type.charCodeAt(i) & 0xffffff | 1;
  const meta = fn(m, e, W, D, parseInt(d.col.slice(1), 16), t) || {}; dress(m, e, W, D); m.ao(9); if (!t.empty) t.ao(6);
  return cache[type] = { lit: m.geometry(), glow: e.empty ? null : e.geometry(), tur: t.empty ? null : t.geometry(), piv: meta.piv || null, lights: meta.lights || [], smoke: meta.smoke || [], h: meta.h || 30, dish: meta.dish || null };
}


/* ZRZUT: skrzynia z zaopatrzeniem na spadochronie. Trzy siatki — skrzynia,
   zielona latarnia (żeby dało się ją znaleźć) i czasza z linkami, którą scena
   chowa po wylądowaniu.                                                      */
let _crate;
const chute = (m, y, r, h, a, b, n = 12) => { m.mat('cloth'); for (let i = 0; i < n; i++){ const t0 = i*6.28319/n, t1 = (i+1)*6.28319/n; let pr = [r, y], c = i % 2 ? a : b; for (const [k, q] of [[0.88, 0.42], [0.62, 0.78], [0.22, 1]]){ const rr = r*k, yy = y + h*q; m.quad([Math.cos(t0)*pr[0], pr[1], Math.sin(t0)*pr[0]], [Math.cos(t1)*pr[0], pr[1], Math.sin(t1)*pr[0]], [Math.cos(t1)*rr, yy, Math.sin(t1)*rr], [Math.cos(t0)*rr, yy, Math.sin(t0)*rr], c, [0, y - h, 0]); pr = [rr, yy]; } } };
export function crateModel(){
  if (_crate) return _crate;
  const m = new MB(), e = new MB(2.8), c = new MB();
  m.mat('paint').box(-7.4, 1, -7.4, 14.8, 9.6, 14.8, 0x5d6b45, 0x74835a, 0.3); m.mat('dark').box(-8, 0, -8, 16, 1.4, 16, S0); for (const q of [-4.6, 3]){ m.box(-7.8, 1, q, 15.6, 10, 1.6, S1); m.box(q, 1, -7.8, 1.6, 10, 15.6, S1); } m.mat('metal'); for (const [x, z] of [[-7.8, -7.8], [6, -7.8], [-7.8, 6], [6, 6]]) m.box(x, 0.8, z, 1.8, 10.4, 1.8, S3);
  e.box(-1.5, 10.8, -1.5, 3, 2.4, 3, 0x58ff96); for (const [x, z] of [[-8.1, -8.1], [6.6, -8.1], [-8.1, 6.6], [6.6, 6.6]]) e.box(x, 4, z, 1.5, 1.2, 1.5, 0x58ff96);
  chute(c, 30, 18, 10, 0xe4dfcf, 0xc4552e); c.mat('cloth'); for (let i = 0; i < 6; i++){ const a = i*1.047; c.beam([Math.cos(a)*5, 10, Math.sin(a)*5], [Math.cos(a)*17, 30, Math.sin(a)*17], 0.35, 0xcfc8b4); }
  return _crate = { lit: m.geometry(), glow: e.geometry(), chute: c.geometry() };
}
/* LOTNICTWO I GŁOWICA (rozkazy generała). Samolot leci dziobem do +x, w dwóch
   barwach; skoczek to żołnierz pod czaszą; głowica stoi pionowo, dziobem w dół. */
const _air = {};
// czasza skoczka z linkami; sam skoczek to piechur z units3d.js
export function chuteModel(){
  if (_air.para) return _air.para;
  const m = new MB(); chute(m, 27, 13.5, 8, 0xd8e2ea, 0x3f7fd0); for (let i = 0; i < 6; i++){ const a = i*1.047; m.beam([Math.cos(a)*1.6, 9.6, Math.sin(a)*2.4], [Math.cos(a)*12.8, 27, Math.sin(a)*12.8], 0.28, 0xcfd6d8); }
  return _air.para = m.geometry();
}
export function missileModel(){
  if (_air.mis) return _air.mis;
  const m = new MB(), e = new MB(3.4);
  m.mat('paint').cyl(0, 24, 0, 9, 42, 0xccd0cb, 20); m.cyl(0, 34, 0, 9.2, 4, S0, 20); m.cyl(0, 52, 0, 9.2, 2.4, 0xb8382a, 20); m.cyl(0, 6, 0, 4.6, 18, 0xb8382a, 20, 9); m.cyl(0, -2, 0, 0.3, 8, S0, 20, 4.6);
  m.mat('plate'); for (let i = 0; i < 4; i++){ const a = i*1.571; m.at(0, 0, 0, a).prism([[8, 52], [18, 60], [18, 70], [8, 68]], -0.7, 0.7, S1, S2).end(); } m.mat('dark').cyl(0, 66, 0, 7, 4, S0, 16, 8); e.cyl(0, 70, 0, 6.4, 9, 0xffb060, 14, 2);
  return _air.mis = { lit: m.geometry(), glow: e.geometry() };
}
// zawał na drodze: bloki, głazy, zasieki i dwie czerwone lampy; scena rozciąga go na szerokość traktu
let _barr;
export function barricadeModel(){
  if (_barr) return _barr;
  const m = new MB(), e = new MB(2.4); m.mat('stone');
  [[-4, -30, 8], [3, -14, 9], [-2, 2, 8], [4, 18, 9], [-3, 32, 8], [9, -22, 6], [10, 8, 6], [-10, -8, 6], [-9, 24, 6], [0, -40, 5], [1, 41, 5]].forEach(([x, z, r], i) => m.rock(x, r*0.35, z, r, i % 2 ? 0x837b6d : 0x6d675c, i + 2, 0.8));
  m.mat('conc'); for (const [x, z, a] of [[-12, -18, 0.3], [-13, 6, -0.2], [-12, 30, 0.15]]) m.at(x, 0, z, a).prism([[-3, 0], [3, 0], [1.4, 3], [1, 9], [-1, 9], [-1.4, 3]], -7, 7, CD, CN).end();
  m.mat('metal'); m.beam([-8, 2, -36], [10, 10, -20], 1.8, RU).beam([8, 2, 36], [-10, 11, 16], 1.8, RU).beam([-11, 3, -6], [11, 9, 8], 1.8, RU);
  for (const z of [-38, 38]){ m.mat('metal').cyl(0, 0, z, 1, 15, S2, 8); m.mat('dark').box(-2.2, 14, z - 2.2, 4.4, 1, 4.4, S0); e.box(-1.6, 15, z - 1.6, 3.2, 2.6, 3.2, 0xff4030); }
  return _barr = { lit: m.geometry(), glow: e.geometry() };
}
// światła harvestera: reflektory i bursztynowy kogut na kabinie
/* ------------------------- OBIEKTY TERENU (instancje) -------------------
   Roślina to pień i KARTY z teksturą (TEX.leaf): kępa liści, gałąź jodłowa albo
   źdźbła. Karta ma nasadę `o`, oś `y` (nasada → czubek) i szerokość `x`. Normalne
   nie idą w poprzek karty, tylko od środka bryły `c`, więc korona cieniuje się jak
   kłąb listowia, a nie jak plik papierowych prostokątów. Kolor niesie wypieczony
   cień: przy nasadzie (`v0`) ciemno, na czubku (`v1`) jasno.                      */
const LEAFLO = () => TK > 1;
function leafGeo(list){
  const p = [], n = [], u = [], c = [], q = new THREE.Vector3(), N = new THREE.Vector3();
  for (const k of list){
    const R = k.bend ? 2 : 1, cu = (k.cell & 1)*0.5, cv = k.cell > 1 ? 0 : 0.5; _c.set(k.col);
    const V = (s, t) => { q.copy(k.o).addScaledVector(k.x, s*0.5).addScaledVector(k.y, t); if (k.bend) q.y -= k.bend*t*t;
      N.copy(q).sub(k.c).normalize().addScaledVector(k.n || UP, k.n ? 0.9 : 0.12).normalize(); if (N.y < -0.25) N.y = -0.25; const v = k.v0 + (k.v1 - k.v0)*t;
      p.push(q.x, q.y, q.z); n.push(N.x, N.y, N.z); u.push(cu + (s*0.5 + 0.5)*0.5, cv + t*0.5); c.push(_c.r*v, _c.g*v, _c.b*v); };
    for (let r = 0; r < R; r++){ const a = r/R, b = (r + 1)/R; V(-1, a); V(1, a); V(1, b); V(-1, a); V(1, b); V(-1, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
const UP = new THREE.Vector3(0, 1, 0), rnd01 = sd => { let s = sd*7919 % 2147483646 + 1; const r = () => { s = (s*16807) % 2147483647; return s/2147483647; }; for (let i = 0; i < 9; i++) r(); return r; };
// korona liściasta: kłęby listowia wokół jednego środka; karty leżą na ich powierzchni jak łuski
function crown(R, H, n, col, sd, lobes = 6, ry = 0.82){
  const L = [], r = rnd01(sd), G = new THREE.Vector3(0, H - R*0.25, 0), C = new THREE.Vector3(), d = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), o = new THREE.Vector3(), t = new THREE.Vector3(); if (LEAFLO()) n = Math.round(n*0.6);
  for (let l = 0; l < lobes; l++){
    const la = l*2.4 + r()*0.8, lq = l ? R*(0.50 + r()*0.14) : 0, q = R*(l ? 0.44 + r()*0.14 : 0.58); C.set(Math.cos(la)*lq, H + (l ? (r() - 0.6)*R*0.55 : R*0.36), Math.sin(la)*lq);
    for (let i = 0; i < n; i++){
      const y = 1 - 2*(i + 0.5)/n, a = i*2.39996 + l*1.3, w = Math.sqrt(1 - y*y); d.set(Math.cos(a)*w, y, Math.sin(a)*w); t.copy(C).sub(G).normalize();
      if (l && d.dot(t) < -0.35) continue;                                                              // karta schowana w środku korony
      if (d.y < -0.75) continue; const sz = q*(1.15 + r()*0.5)*(LEAFLO() ? 1.2 : 1);
      d.x += (r() - 0.5)*0.7; d.y += (r() - 0.5)*0.5 + 0.10; d.z += (r() - 0.5)*0.7; d.normalize(); X.copy(UP).cross(d); if (X.lengthSq() < 0.02) X.set(1, 0, 0); X.normalize(); Y.copy(d).cross(X); const z = r()*6.28, cz = Math.cos(z), sz2 = Math.sin(z), X2 = X.clone().multiplyScalar(cz).addScaledVector(Y, sz2), Y2 = Y.clone().multiplyScalar(cz).addScaledVector(X, -sz2);
      o.copy(d).multiplyScalar(q*(0.62 + 0.22*r())); o.y *= ry; o.add(C);
      const hi = (o.y - (H - R*0.6))/(R*1.5), far = o.distanceTo(G)/(R*1.15), v = 0.34 + 0.40*Math.max(0, Math.min(1, hi)) + 0.30*Math.min(1, far)*Math.max(0.3, Math.min(1, hi + 0.4)) + (r() - 0.5)*0.22;
      L.push({ o: o.clone().addScaledVector(Y2, -sz*0.5), x: X2.multiplyScalar(sz), y: Y2.multiplyScalar(sz), c: C.clone().lerp(G, 0.35), v0: v, v1: v, col: shade2(col, hi), cell: 0 });
    } }
  return L;
}
// wierzchołki korony cieplejsze, spód chłodniejszy
const _c2 = new THREE.Color(), shade2 = (col, k) => _c2.set(col).lerp(k > 0.55 ? _warmL : _coolL, Math.min(0.5, Math.abs(k - 0.55)*0.6)).getHex(), _warmL = new THREE.Color(0xb8b04a), _coolL = new THREE.Color(0x3f6a4a);
// świerk: okółki gałęzi od ziemi po czubek, dolne zwisają, górne sterczą, na końcu jeden pęd
function spruce(col){
  const L = [], r = rnd01(5), T = LEAFLO() ? 7 : 9;
  for (let t = 0; t < T; t++){ const f = t/T, y = 5 + f*26, R = 10.6*Math.pow(1 - f, 0.82) + 1.2, n = Math.round((LEAFLO() ? 6 : 7) - 2.4*f);
    for (let i = 0; i < n; i++){ const a = (i + (t % 2)*0.5 + (r() - 0.5)*0.35)*6.283/n, q = R*(0.88 + r()*0.24), d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), up = -0.36 + 0.62*f + (r() - 0.5)*0.1, v = 0.62 + 0.42*f + (r() - 0.5)*0.12;
      L.push({ o: new THREE.Vector3(d.x*0.3, y + 1.6 + (r() - 0.5), d.z*0.3), x: new THREE.Vector3(-d.z, (r() - 0.5)*0.3, d.x).multiplyScalar(q*(0.82 + 0.14*f)), y: new THREE.Vector3(d.x*q, up*q, d.z*q), c: new THREE.Vector3(0, y - R*0.55, 0), n: new THREE.Vector3(d.x*0.55, 0.85, d.z*0.55), bend: LEAFLO() ? 0 : q*0.16*(1 - f), v0: v*0.42, v1: v*1.22, col, cell: 1 }); } }
  for (const a of [0.2, 1.25, 2.3]) L.push({ o: new THREE.Vector3(0, 27.5, 0), x: new THREE.Vector3(Math.cos(a)*3.4, 0, Math.sin(a)*3.4), y: new THREE.Vector3(0, 9.5, 0), c: new THREE.Vector3(0, 24, 0), v0: 0.7, v1: 1.35, col, cell: 1 });
  return L;
}
// kępa trawy: wachlarz kart wychylonych na zewnątrz, u ziemi ciemna
function tuft(col, sd, n, R, H){
  const L = [], r = rnd01(sd), dn = new THREE.Vector3(0, -40, 0);
  for (let i = 0; i < n; i++){ const a = i*2.39996 + r(), q = R*Math.sqrt((i + 0.3)/n), h = H*(1.1 - 0.45*q/R)*(0.8 + r()*0.4), b = a + 1.57 + (r() - 0.5)*1.4; L.push({ o: new THREE.Vector3(Math.cos(a)*q, -0.3, Math.sin(a)*q), x: new THREE.Vector3(Math.cos(b), 0, Math.sin(b)).multiplyScalar(h*1.5), y: new THREE.Vector3(Math.cos(a)*h*0.35*q/R, h, Math.sin(a)*h*0.35*q/R), c: dn, v0: 0.42, v1: 1.15 + r()*0.2, col, cell: i % 5 === 4 ? 3 : 2 }); }
  return L;
}
let _props;
export function propModels(){
  if (_props) return _props;
  const g = fn => { const m = new MB(); fn(m); return m.ao(0).geometry(); };
  return _props = {
    pine: { lit: g(m => m.mat('stone').cyl(0, 0, 0, 1.4, 30, 0x4a3626, 7, 0.25)), leaf: leafGeo(spruce(0x7f9a62)) },
    tree: { lit: g(m => { m.mat('stone').cyl(0, 0, 0, 2.1, 13, 0x4d3c2b, 7, 1.0); for (const [x, y, z] of [[5, 17, 2], [-5, 16, -2], [1, 18, -5], [-1, 15, 5]]) m.beam([0, 8.5, 0], [x, y, z], 0.9, 0x4a3a2a); }), leaf: leafGeo(crown(12.5, 18.5, 15, 0x86994a, 11, 7)) },
    bush: { leaf: leafGeo(crown(5.8, 2.6, 12, 0x88944e, 5, 4, 0.72)) },
    // trawa i zioła: kępy na łąkach i pod lasem
    tuft: { leaf: leafGeo(tuft(0x93a152, 3, LEAFLO() ? 5 : 10, 5.4, 5.6)) },
    reed: { leaf: leafGeo(tuft(0xb0a262, 8, LEAFLO() ? 4 : 7, 4.6, 7.4)) },
    // spalone drzewo: nagi, czarny pień z kikutami gałęzi
    snag: { lit: g(m => { const T = 0x2a231e; m.mat('stone').cyl(0, 0, 0, 2.0, 18, T, 7, 0.5); for (const [y, x2, y2, z2, w] of [[10, 5.4, 17, 1.4, 0.8], [8, -4.6, 13.4, -3.2, 0.8], [13, -1.4, 21, 3.4, 0.6], [6, 2.4, 10, -4.6, 0.7], [15, 2.6, 21.5, -2, 0.5]]) m.beam([0, y, 0], [x2, y2, z2], w, T); m.beam([5.4, 17, 1.4], [7.6, 18.4, 4], 0.4, T).beam([5.4, 17, 1.4], [6.4, 21, 0], 0.4, T).beam([-4.6, 13.4, -3.2], [-7.4, 14, -2.4], 0.4, T).beam([-4.6, 13.4, -3.2], [-5, 17, -5], 0.4, T); }) },
    rock: { lit: g(m => { m.mat('stone').rock(0, 1.8, 0, 6, 0x6f675b, 1, 0.72, 7, 5); m.rock(4.4, 0.8, 2.4, 3.2, 0x5f584d, 4, 0.7, 5, 3); m.rock(-3.8, 0.6, 3.4, 2.3, 0x5f584d, 9, 0.7, 5, 3); }) },
    cliff: { lit: g(m => { m.mat('stone').rock(0, 4, 0, 11, 0x6a6257, 3, 1.05, 9, 6); m.rock(8, 2, 4, 6.4, 0x5f584d, 7, 0.9, 6, 4); m.rock(-7, 1.4, 5, 5.4, 0x6f675b, 12, 0.8, 5, 4); m.rock(-3, 9, -3, 5, 0x746b5e, 5, 0.9, 5, 4); }) },
    /* DOMY przy drodze (ground.CHAR.dom): cały z dziurą w dachu, wypalony bez dachu i sam komin ze ścianą. Front na południe (+z). */
    dom1: { lit: g(m => { const T = 0xa89a80, T2 = 0xb8aa8e; m.mat('conc').box(-21, 0, -14, 42, 2, 28, CD, CN); m.mat('stone').box(-20, 2, -13, 40, 17, 26, T, T2); m.mat('paint').prism([[-22.5, 18.4], [22.5, 18.4], [14, 32], [-14, 32]], -15.5, 15.5, 0x7a4430, 0x8c5238); m.mat('stone').box(9, 24, -8, 5, 13, 5, 0x6f5a4c, 0x3a322c);
      m.mat('dark'); for (const x of [-15, -4.5, 10]) m.box(x, 7, 12.9, 5.5, 7, 0.5, S0); m.box(3, 2, 12.9, 5.4, 11, 0.5, 0x3a2c22); m.box(-20.4, 7, -4, 0.5, 7, 6, S0); m.box(19.9, 7, -4, 0.5, 7, 6, S0); m.box(-10, 24.6, 9, 9, 5, 5.4, 0x14110f); m.mat('stone').rock(-24, 0.5, 11, 3.4, 0x8a7d68, 3, 0.6, 5, 3); }) },
    dom2: { lit: g(m => { const T = 0x8d8270, T2 = 0x5a5046; m.mat('conc').box(-23, 0, -15, 46, 1.6, 30, CD, CN); m.mat('stone').box(-22, 1.6, -14, 44, 21, 3, T, T2).box(-22, 1.6, -11, 3, 16, 23, T, T2).box(19, 1.6, -11, 3, 9, 17, T, T2).box(-19, 1.6, 9.5, 11, 13, 2.8, T, T2).box(-3, 1.6, 9.5, 9, 6, 2.8, T, T2).box(10, 1.6, 9.5, 6, 10, 2.8, T, T2);
      m.mat('dark').box(-12, 9, -14.4, 6, 7, 3.6, 0x14110f).box(5, 9, -14.4, 6, 7, 3.6, 0x14110f).box(-18, 1.7, -10, 36, 0.4, 19, 0x2c2620); m.mat('stone').beam([-18, 19, -11], [6, 3, 6], 1.5, 0x2a221c).beam([-6, 21, -11], [14, 4, 2], 1.5, 0x33291f).beam([8, 20, -11], [12, 2, 9], 1.4, 0x2a221c); m.rock(2, 2, 2, 6, 0x82765f, 5, 0.5, 6, 4).rock(-10, 2, 3, 4.6, 0x6f6553, 8, 0.5, 6, 3).rock(24, 0.6, 8, 5, 0x82765f, 2, 0.5, 6, 3).rock(14, 0.4, 17, 3.4, 0x6f6553, 6, 0.5, 5, 3); }) },
    dom3: { lit: g(m => { const T = 0x7f7363; m.mat('conc').box(-18, 0, -13, 36, 1.4, 26, CD, 0x4c4842); m.mat('stone').box(-17, 1.4, -12, 34, 7, 2.6, T, 0x574d42).box(-17, 1.4, -9.4, 2.6, 12, 14, T, 0x574d42).box(4, 1.4, -10, 8, 30, 7, 0x74594a, 0x2f2722).box(3, 31, -11, 10, 2, 9, 0x5f4a3e);
      m.beam([-14, 2, 6], [6, 5, -4], 1.4, 0x2a221c).beam([-12, 2, -6], [10, 3, 8], 1.4, 0x33291f); m.rock(-6, 1, 2, 6.4, T, 4, 0.45, 6, 4).rock(9, 0.8, 6, 5, 0x6f6553, 7, 0.45, 6, 3).rock(-14, 0.4, 13, 4, T, 9, 0.5, 5, 3); }) },
    hedge: { lit: g(m => { m.mat('metal'); for (const [a, b] of [[[-5, 0, -4], [5, 8.6, 4]], [[5, 0, -4], [-5, 8.6, 4]], [[0, 0, 5.6], [0, 8.6, -5.6]]]) m.beam(a, b, 1.5, RU); m.mat('conc').box(-6.4, 0, -5, 3, 1.4, 3, CD).box(3.6, 0, -5, 3, 1.4, 3, CD); }) },
    bags: { lit: g(m => bags(m, 0, 8, 15, 8, 3.6, 5.8, 0, 3)) },
    // jersey: betonowe zapory; drut: kozły z zasiekami
    jersey: { lit: g(m => { m.mat('conc'); for (const [z, a] of [[-9.6, 0.1], [0, -0.06], [9.8, 0.16]]) m.at(0, 0, z, a).prism([[-2.8, 0], [2.8, 0], [1.4, 2.6], [1, 7], [-1, 7], [-1.4, 2.6]], -4.5, 4.5, CD, CN).end(); m.mat('dark').box(-1.2, 5, -4, 0.5, 1.4, 8, HZ); }) },
    wire: { lit: g(m => { for (const x of [-11, 0, 11]){ m.mat('stone').beam([x-2.4, 0, -2.4], [x+2.4, 5, 2.4], 0.8, 0x5c4638).beam([x-2.4, 0, 2.4], [x+2.4, 5, -2.4], 0.8, 0x5c4638); } m.mat('metal'); let q = null; for (let i = 0; i <= 44; i++){ const a = i*0.9, P = [-12 + i*0.545, 3 + Math.sin(a)*2.4, Math.cos(a)*2.4]; if (q) m.beam(q, P, 0.26, S3); q = P; } }) },
    /* RUDA TO UPRAWA: metalowa kuweta z czterema świecącymi korytami, w których
       rosną kryształy. Scena stawia ich tyle, ile żyła ma zasobów.              */
    plot: { lit: g(m => { m.mat('conc').box(-24, 0, -24, 48, 1.2, 48, CD, 0x4c4a45, 0.4); m.mat('dark').box(-21, 1.2, -21, 42, 0.5, 42, S0, 0x2a2521); m.mat('plate'); for (const [x, z, w, d] of [[-23, -23, 46, 2.6], [-23, 20.4, 46, 2.6], [-23, -23, 2.6, 46], [20.4, -23, 2.6, 46]]) m.box(x, 1.2, z, w, 2, d, S2, S3, 0.3); for (const [x, z] of [[-23.4, -23.4], [18.8, -23.4], [-23.4, 18.8], [18.8, 18.8]]) m.box(x, 1.2, z, 4.6, 4.2, 4.6, W0, W2, 0.5); pipe(m, [[-22, 4.4, -18], [-22, 4.4, 18]], 0.7); pipe(m, [[22, 4.4, -18], [22, 4.4, 18]], 0.7); }) },
    plotGlow: (() => { const e = new MB(1.5); for (let i = 0; i < 4; i++) e.box(-19, 1.75, -18 + i*11, 38, 0.3, 2.6, 0xb8741a); for (const [x, z] of [[-22, -22], [20.2, -22], [-22, 20.2], [20.2, 20.2]]) e.box(x, 5.4, z, 1.8, 1, 1.8, 0xffc24a); return e.geometry(); })(),
    shard: g(m => { m.sd = 11; m.mat('ore'); const A = [0xd98410, 0xb86408], B2 = [0xffc24a, 0xf0a020]; for (const q of [[0, 0, 2.3, 12.6, 0.04, 0.02, 6], [2.7, 1.1, 1.45, 7.6, 0.24, 0.10, 6], [-2.1, -1.7, 1.35, 6.4, -0.26, -0.16, 6], [-0.9, 2.5, 1.1, 5, -0.12, 0.32, 5], [1.6, -2.3, 0.9, 4.2, 0.20, -0.34, 5], [3.4, -0.9, 0.7, 3, 0.42, -0.1, 5]]) m.crystal(...q.slice(0, 6), A, B2, q[6]); }),
    gem: g(m => { m.sd = 23; m.mat('ore'); const A = [0x7a34d8, 0x5a1fb4], B2 = [0xcf96ff, 0xa862f4]; for (const q of [[0, 0, 2.3, 12.6, 0.04, 0.02, 6], [2.7, 1.1, 1.45, 7.6, 0.24, 0.10, 6], [-2.1, -1.7, 1.35, 6.4, -0.26, -0.16, 6], [-0.9, 2.5, 1.1, 5, -0.12, 0.32, 5], [1.6, -2.3, 0.9, 4.2, 0.20, -0.34, 5]]) m.crystal(...q.slice(0, 6), A, B2, q[6]); m.mat('stone').rock(-3.4, 0.2, 1.4, 1.7, 0x4a4050, 5, 0.7, 4, 3).rock(3, 0.1, -2.6, 1.4, 0x544858, 8, 0.7, 4, 3); }),
    flag: g(m => { m.mat('conc').cyl(0, 0, 0, 7, 1.8, CD, 14, 6, CN); m.mat('metal').cyl(0, 1.8, 0, 0.8, 31, 0xb4c0cc, 8, 0.5).ball(0, 33.2, 0, 1.2, HZ, 8, 6); m.mat('cloth'); let q = null; for (let i = 0; i <= 6; i++){ const x = 0.6 + i*2.4, z = Math.sin(i*1.1)*1.1*(i/6 + 0.3); if (q) for (const s of [0.12, -0.12]) m.quad([q[0], 22 + (i-1)*0.12, q[1]+s], [x, 22 + i*0.12, z+s], [x, 31.8 - i*0.16, z+s], [q[0], 31.8 - (i-1)*0.16, q[1]+s], 0xffffff, [x, 27, z - s*90]); q = [x, z]; } }),
  };
}

/* --------------------------- CELE NA DROGACH ----------------------------
   Każdy rodzaj celu to inna budowla, bo każdy daje co innego: mini-sztab
   kredyty, most moc, skład kratki, wieża radar, bateria osłabia ich fale.
   Barwę właściciela niesie osobna flaga (scena), więc bryła jest neutralna.
   (0,0) to maszt flagi; budowla stoi na północ od osi drogi, obok traktu.    */
const OBJ3 = {
  sztab(m, e){
    m.mat('conc').box(-47, 0, -31, 54, 1.8, 42, CD, CN, 0.5); const t = hall(m, -42, -26, 42, 29, 14, HZ, { step: 10 }); winS(m, e, -38, 8, 4.4, 3, 5, 4, 3.4); winW(m, e, -43.6, 8, -21, 2, 5, 4, 7); gate(m, e, -14, 4, 9, 8);
    m.loft([[-34, -21], [-14, -21], [-12, -18], [-12, -5], [-14, -2], [-34, -2], [-36, -5], [-36, -18]], t, t+9, 0.9, W0, W1, -24, -11); m.mat('glass').loft([[-34, -21], [-14, -21], [-11, -17], [-11, -6], [-14, -2], [-34, -2], [-37, -6], [-37, -17]], t+9, t+14, 0.95, 0x16222c, S0, -24, -11); winS(m, e, -32, t+10.4, -2.4, 4, 3, 2.6, 1.6, 0xaee0ff); m.mat('plate').loft([[-35, -22], [-13, -22], [-10, -18], [-10, -5], [-13, -1], [-35, -1], [-38, -5], [-38, -18]], t+14, t+17, 0.9, W2, S1, -24, -11); mast(m, e, -5, t, -20, 26); ac(m, -10, t, -10, 8, 6); bags(m, -20, 8, 30, 8, 0.4, 2.7, 0, 2);
    return [[-18, 12, 16, 110, 0xffc98a, 1.0], [-40, 26, -10, 70, 0xffd9a8, 0.5]]; },
  most(m, e){                                                              // przęsło mostu: jezdnia, kratownice, przyczółki
    m.mat('conc'); for (const x of [-40, 31]) m.box(x, 0, -17, 9, 6, 34, CD, CN, 0.8); m.box(-34, 3, -12.6, 68, 2.4, 25.2, 0x4d4d4b, 0x5a5a57); m.mat('paint'); for (let x = -30; x < 30; x += 9) m.box(x, 5.4, -0.5, 5, 0.15, 1, HZ);
    m.mat('plate'); for (const z of [-13.4, 13.4]){ m.beam([-34, 6, z], [34, 6, z], 2, S2); m.beam([-26, 19, z], [26, 19, z], 2, S2); const P = i => [-34 + i*8.5, i % 2 ? 19 : 6, z]; for (let i = 0; i < 8; i++) m.beam(P(i), P(i+1), 1.5, i % 2 ? S3 : S2); for (let i = 1; i < 8; i += 2) m.beam([-34 + i*8.5, 6, z], [-34 + i*8.5, 19, z], 1, S3); } for (const x of [-25.5, -8.5, 8.5, 25.5]) m.beam([x, 19, -13.4], [x, 19, 13.4], 1.3, S2);
    for (const x of [-37, 35]) for (const z of [-15, 13]){ m.mat('plate').box(x-1, 6, z-1, 4, 6, 4, W0, W1, 0.4); m.mat('metal').cyl(x+1, 12, z+1, 1.1, 0.8, S1, 10).cyl(x+1, 14.6, z+1, 1.5, 0.7, S1, 10, 0.6); e.cyl(x+1, 12.8, z+1, 0.85, 1.8, 0x4de8f0, 10); } return [[0, 14, 0, 90, 0x7de8f0, 0.7]]; },
  sklad(m, e){
    m.mat('conc').box(-32, 0, -22, 52, 1.2, 30, CD, CN, 0.4); const C = [0x37628c, 0x8a4a2a, 0x47694a, 0x9a8a5a];
    [[-29, 1.2, -18, 0], [-29, 1.2, -6, 1], [-10, 1.2, -18, 2], [-21, 10.2, -13, 3]].forEach(([x, y, z, i]) => { m.mat('paint').box(x, y, z, 18, 9, 10, C[i], C[i]); m.mat('dark'); for (let q = 1; q < 17; q += 1.7) m.box(x+q, y+0.8, z+10, 0.7, 7.4, 0.35, S0); for (const a of [0, 17.2]) for (const b of [0, 9.2]) m.box(x+a, y, z+b, 0.8, 9.1, 0.8, S1); });
    box3(m, 5, 1.2, -16, 11, 6, 8); box3(m, 7, 7.2, -15, 8, 5, 6, 0x6b5a3a); barrels(m, [[7, 0, 1.2], [12, 1, 1.2], [9.4, 4.6, 1.2]], 0xb8382a); m.mat('plate').box(-8, 1.2, -4, 10, 4, 6, HZ, S1, 0.4); m.beam([2.4, 1.2, -1], [2.4, 13, -1], 1.2, S1); mast(m, e, -30, 1.2, 5, 14, 0x7dffa0); return [[-10, 12, 4, 70, 0xb8ffc0, 0.6]]; },
  wieza(m, e){
    m.mat('conc').box(-14, 0, -14, 28, 2, 28, CD, CN, 0.6); m.mat('plate'); for (const [x, z] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) m.beam([x, 2, z], [x*0.45, 44, z*0.45], 1.8, S2);
    for (const y of [12, 22, 32]){ const a = 10*(1 - (y/44)*0.55), b = 10*(1 - ((y-10)/44)*0.55); for (const s of [-1, 1]){ m.beam([-a, y, s*a], [a, y, s*a], 1, S3); m.beam([s*a, y, -a], [s*a, y, a], 1, S3); } m.beam([-b, y-10, b], [a, y, a], 0.8, S3); m.beam([-b, y-10, -b], [-a, y, a], 0.8, S3); }
    m.box(-8, 43, -8, 16, 2, 16, S1, S2); m.box(-6, 45, -6, 12, 6.4, 12, W1, S1, 0.6); winS(m, e, -4.4, 47, 5.8, 3, 2.2, 2.4, 1.2, 0xd0b0ff); winW(m, e, -5.8, 47, -4.4, 3, 2.2, 2.4, 1.2, 0xd0b0ff); rail(m, -8, 45, -8, 16, 16, 'sw'); m.mat('metal').cyl(0, 51.4, 0, 0.8, 8, S3, 8, 0.4); m.mat('plate').at(3, 53, 2, 0.6).cyl(0, 0, 0, 0.8, 2, S3, 6).ball(0, 4, 0, 3.4, WH, 14, 8, 0.5).end(); e.box(-1.1, 59.4, -1.1, 2.2, 2.2, 2.2, 0xc9a2e8); return [[0, 50, 0, 110, 0xc9a2e8, 0.8]]; },
  bateria(m, e){
    bags(m, 0, 0, 25, 21, 0.6, 5.7, 0, 2); m.mat('conc').cyl(0, 0, 0, 14, 1.4, CD, 24, 13.4, CN); m.mat('plate').cyl(0, 1.4, 0, 9, 3, S1, 20, 8); m.loft([[-10, -7], [4, -8], [9, -4], [9, 4], [4, 8], [-10, 7]], 4.4, 11, 0.78, W0, W1); m.mat('metal').tube([6, 8, 0], [36, 20, 0], 2, S1, 14, 1.6).tube([6, 8, 0], [20, 13.6, 0], 2.8, S2, 14, 2.4).tube([34, 19.2, 0], [39, 21.2, 0], 2.7, S0, 12); for (let i = 0; i < 4; i++) m.cyl(-17, 0, -8 + i*4, 1.5, 7, 0xb98a34, 10).cyl(-17, 7, -8 + i*4, 1.5, 2.6, S1, 10, 0.2); box3(m, -20, 0, 8, 8, 5, 6); e.box(-9, 11, -1.1, 2.2, 1.6, 2.2, 0xff8a3a); return [[0, 12, 6, 80, 0xffb070, 0.7]]; },
};
const ocache = {};
export function objectiveModel(kind){
  if (ocache[kind]) return ocache[kind];
  const m = new MB(), e = new MB(2.6), lights = (m.lum = e, OBJ3[kind] || OBJ3.sztab)(m, e) || []; dress(m, e); m.ao(9);
  return ocache[kind] = { lit: m.geometry(), glow: e.geometry(), lights };
}
// czasza radaru (obraca się) i snop reflektora (stożek światła, addytywny)
let _dish, _beam;
export function dishModel(){
  if (_dish) return _dish;
  const m = new MB(), a = 0.62, C = Math.cos(a), S = Math.sin(a), R = 19; m.mat('plate').cyl(0, 0, 0, 3.4, 6, S1, 12, 2.6); m.box(-3, 5, -4, 6, 6, 8, S2, S3, 0.6);
  // paraboloida: pierścienie w układzie czaszy, przechylone o `a` ku +x; obie strony
  const P = (r, t) => { const y = r*r/R*0.42, x0 = Math.cos(t)*r, z = Math.sin(t)*r; return [2 + x0*C*0 + y*C + -Math.cos(t)*r*S, 11 + y*S + Math.cos(t)*r*C, z]; };
  const n = 24, rg = [0, 5, 10, 14.5, 19]; m.mat('paint'); for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++){ const t0 = i*6.28319/n, t1 = (i+1)*6.28319/n, q = [P(rg[j], t0), P(rg[j+1], t0), P(rg[j+1], t1), P(rg[j], t1)]; m.quad(...q, i % 2 ? 0xc3c7c4 : 0xb2b7b5, [-60*C, 11 - 60*S, 0]); m.quad(...q.map(v => [v[0] - 0.7*C, v[1] - 0.7*S, v[2]]), S2, [60*C, 11 + 60*S, 0]); }
  m.mat('metal'); const F = [2 + 13*C, 11 + 13*S, 0]; for (const t of [0.5, 2.6, 4.7]) m.beam(P(18, t), F, 0.6, S3); m.ball(...F, 1.8, 0xb8382a, 10, 6);
  return _dish = m.geometry();
}
export function beamModel(){
  if (_beam) return _beam;
  // stożek wzdłuż +x: wierzchołek w lampie, rozchyla się; jasność w wierzchołkach gaśnie z odległością
  const m = new MB(), n = 14, L = 1, R0 = 0.012, R1 = 0.15;
  for (let i = 0; i < n; i++){ const a = i*6.2832/n, b = (i + 1)*6.2832/n; const p = (t, r) => [0, Math.cos(t)*r, Math.sin(t)*r], q = (t, r) => [L, Math.cos(t)*r, Math.sin(t)*r]; m.quad(p(a, R0), p(b, R0), q(b, R1), q(a, R1), 0xffffff, [0.5, 0, 0]); }
  const g = m.geometry(), c = g.attributes.color, pos = g.attributes.position; for (let i = 0; i < c.count; i++){ const k = Math.pow(1 - pos.getX(i), 1.5); c.setXYZ(i, k, k, k); }
  return _beam = g;
}

/* ------------------------------ TWIERDZA --------------------------------
   Mury z przyporami, baszty z obrotowymi działami, brama od strony gracza
   (zachód), donżon z godłem i hala z kominami. `half` to połowa długości murów
   wzdłuż z; (0,0) wypada w środku lica zachodniego muru, czyli w b.x / b.y.   */
const F0 = 0x211c1f, F1 = 0x3f383c, F2 = 0x5f565a, F3 = 0x81767a, F4 = 0xa3979a, FC = 0x736a65, FD = 0x4b4542, FR = 0xb02218, BONE = 0xe6ddcb, ERED = 0xff5038;
/* GODŁO WROGA: ośmioramienna gwiazda z graniami, na czerwonej tarczy. Rysowana w
   układzie lokalnym: x w bok, y w górę, patrzy w stronę +z.                   */
const crest = (m, e, x, y, z, R) => { m.mat('dark'); const seg = 24; for (let i = 0; i < seg; i++){ const a = i*6.28319/seg, b = (i+1)*6.28319/seg, P = (r, t, q) => [x + Math.cos(t)*r, y + Math.sin(t)*r, z + q]; m.mat('metal').quad(P(R*1.04, a, 0.9), P(R*1.04, b, 0.9), P(R*0.92, b, 1.2), P(R*0.92, a, 1.2), F4, [x, y, z-30]); m.quad(P(R*1.04, a, 0.9), P(R*1.04, b, 0.9), P(R*1.08, b, -0.6), P(R*1.08, a, -0.6), F3, [x, y, z]); m.mat('paint').tri(P(R*0.92, a, 0.8), P(R*0.92, b, 0.8), [x, y, z+0.8], FR, [x, y, z-30]); }
  m.mat('paint'); for (let i = 0; i < 8; i++){ const a = i*0.7854 + 1.5708, r = i % 2 ? R*0.62 : R*0.98, T = [x + Math.cos(a)*r, y + Math.sin(a)*r, z+1], Q = s => [x + Math.cos(a + s*0.3927)*R*0.33, y + Math.sin(a + s*0.3927)*R*0.33, z+1.1], C = [x, y, z+2.4]; m.tri(T, Q(1), C, BONE, [x, y, z-30]).tri(T, Q(-1), C, 0xb8ad9b, [x, y, z-30]); }
  e.at(x, y, z).box(-R*0.13, -R*0.13, 2, R*0.26, R*0.26, 0.6, ERED).end(); m.mat('plate'); };
// chorągiew na ścianie: czerwone płótno z jasnym szewronem, na drążku
const banner = (m, x, y, z, w, h) => { m.mat('metal').tube([x-w/2-1, y, z+0.8], [x+w/2+1, y, z+0.8], 0.55, F4, 8); m.mat('cloth'); const n = 5; for (let i = 0; i < n; i++){ const f = k => 0.5 + Math.sin(k*1.9)*0.45*(k/n), y0 = y - h*i/n, y1 = y - h*(i+1)/n; m.quad([x-w/2, y0, z+f(i)], [x+w/2, y0, z+f(i)], [x+w/2, y1, z+f(i+1)], [x-w/2, y1, z+f(i+1)], i % 2 ? FR : 0xa31e15, [x, y, z-30]); } for (const s of [-1, 1]) m.tri([x + s*w/2, y-h, z+0.6], [x, y-h, z+0.6], [x + s*w/2, y-h-w*0.4, z+0.9], FR, [x, y, z-30]);
  m.mat('paint'); for (const s of [-1, 1]) m.quad([x + s*w*0.36, y-h*0.62, z+1.15], [x, y-h*0.40, z+1.15], [x, y-h*0.56, z+1.15], [x + s*w*0.36, y-h*0.78, z+1.15], BONE, [x, y, z-30]); m.mat('plate'); };
const slit = (m, e, x, y, z, w, h) => { m.mat('dark').box(x-w/2-0.9, y-0.8, z-0.3, w+1.8, h+1.6, 0.9, F0); m.mat('plate').box(x-w/2-1.4, y+h+0.7, z-0.3, w+2.8, 0.9, 2.3, F3, F4, 0.2).box(x-w/2-1.4, y-1.5, z-0.3, w+2.8, 0.8, 1.6, F3, F4); e.quad([x-w/2, y, z+0.75], [x+w/2, y, z+0.75], [x+w/2, y+h, z+0.75], [x-w/2, y+h, z+0.75], ERED, [x, y, z-30]); };
/* MUR w układzie lokalnym: biegnie wzdłuż x od 0 do len, lico patrzy w stronę +z,
   grubość d idzie w −z. Przęsła na zmianę: strzelnica z lufą, płyta pancerna,
   czerpnia z rurami; co przęsło skarpa, na górze zęby i chodnik.              */
function wall(m, e, ox, oz, a, len, d, k0 = 0){
  const A = () => m.at(ox, 0, oz, a), E = () => e.at(ox, 0, oz, a), n = Math.max(1, Math.round(len/23)), L = len/n; A(); E();
  m.mat('conc').box(0, 0, -d, len, 5, d+2, FD, FC, 0.8); m.mat('plate').box(0, 5, -d+1, len, 20, d-1.6, F2, F1); m.mat('dark').box(0, 5, -0.8, len, 1, 0.9, F0); m.mat('paint').box(0, 21.6, -0.8, len, 1.6, 1, FR); m.mat('plate').box(0, 24.2, -d-0.4, len, 4.2, d+1.4, F3, F2, 0.4); m.mat('conc').box(0, 28.35, -d+2, len, 0.35, d-5.4, 0x5a5350);
  m.mat('metal').tube([0, 8.2, 0.5], [len, 8.2, 0.5], 0.7, F4, 8).tube([0, 10, 0.3], [len, 10, 0.3], 0.45, 0x8a5a34, 8);
  for (let i = 0; i <= n; i++){ const x = Math.min(len-2.6, Math.max(2.6, i*L)), c = [x, 8, -6]; m.mat('plate').quad([x-2.6, 0, 6], [x+2.6, 0, 6], [x+2.2, 22.6, 1.4], [x-2.2, 22.6, 1.4], F1, c).quad([x-2.6, 0, -1], [x-2.6, 0, 6], [x-2.2, 22.6, 1.4], [x-2.2, 22.6, -1], F1, c).quad([x+2.6, 0, -1], [x+2.6, 0, 6], [x+2.2, 22.6, 1.4], [x+2.2, 22.6, -1], F1, c); m.box(x-3, 22.4, -1, 6, 2.2, 3.4, F3, F4, 0.4); m.mat('conc').box(x-3.6, 0, -1, 7.2, 2.4, 8, FD, FC, 0.6); }
  for (let i = 0; i < n; i++){ const x = i*L, c = x + L/2, w = L-7.5, t = (i + k0) % 3; m.mat('plate');
    if (t === 0){ slit(m, e, c, 14, -0.5, w*0.62, 2.2); m.mat('metal').tube([c, 15, 0], [c, 14.6, 5.4], 0.8, F0, 10, 0.65).tube([c, 14.7, 4.4], [c, 14.55, 6], 1.05, F1, 10); m.mat('plate').box(c-w*0.31, 11.2, -0.4, w*0.62, 1.4, 1.2, F3); }
    else if (t === 1){ m.box(c-w/2, 7.4, -0.6, w, 13.4, 1.9, F3, F4, 0.7); m.mat('dark').box(c-w/2+1.6, 9.4, 0.9, w-3.2, 1.6, 0.7, F1); m.mat('paint').box(c-w/2+1.6, 17, 0.9, w-3.2, 1.3, 0.65, FR); m.mat('metal'); for (const s of [-1, 1]) m.cyl(c + s*(w/2-1.6), 12.6, 1.3, 0.8, 2.6, F4, 8); }
    else { m.mat('dark').box(c-w*0.36, 11.4, -0.6, w*0.72, 8, 1, F0); m.mat('metal'); for (let q = 0; q < 5; q++) m.box(c-w*0.36, 12.2+q*1.45, 0, w*0.72, 0.5, 1, F3); m.tube([c+w*0.43, 5, 1], [c+w*0.43, 21, 1], 0.8, 0x8a5a34, 8); m.mat('dark').box(c-1.1, 20, 0, 2.2, 1, 2.4, F0); e.box(c-0.8, 19.6, 0.6, 1.6, 0.4, 1.4, 0xffb070); }
    for (const q of [0.25, 0.75]){ const u = x + L*q; m.mat('plate').box(u-3.4, 28.2, -3.4, 6.8, 5.2, 3.6, F3, F4, 0.5); m.mat('dark').box(u-0.5, 29.8, -0.2, 1, 2.4, 0.5, F0); if ((i + k0) % 2) m.mat('paint').box(u-3, 33.3, -3, 6, 0.4, 2.8, FR); }
    if ((i + k0) % 4 === 1){ m.mat('metal').cyl(c, 28.6, -d+4, 0.6, 5, F3, 8); m.mat('dark').tube([c, 34.2, -d+3], [c, 33.4, -d+5.4], 1.9, F0, 14, 2.2, F1); e.tube([c, 33.4, -d+5.4], [c, 33.33, -d+5.6], 1.7, 0xffe0b0, 14); } else if ((i + k0) % 4 === 3) box3(m, c-3, 28.7, -d+3, 6, 3.6, 4, 0x54483a); }
  m.end(); e.end(); m.mat('plate');
}
const fcache = {};
/* Twierdza to najdroższy model w grze (na telefonie ponad pół sekundy), a potrzebna jest w pierwszej klatce bitwy.
   Dlatego powstaje po kawałku, zanim gracz zacznie: game.js woła grzejTwierdze, gdy na wierzchu jest mapa wyprawy.
   Kto zacznie bitwę wcześniej, ten dolicza od razu tylko resztę.                                                 */
const fHh = half => Math.max(130, Math.round(half/8)*8), wToku = {};
const krokT = Hh => { const g = wToku[Hh] || (wToku[Hh] = twierdza(Hh)), r = g.next(); if (r.done){ fcache[Hh] = r.value; delete wToku[Hh]; } return r.done; };
export function fortressModel(half){ const Hh = fHh(half); while (!fcache[Hh]) krokT(Hh); return fcache[Hh]; }
export function grzejTwierdze(half, ms){ const Hh = fHh(half), t = performance.now() + ms; while (!fcache[Hh] && performance.now() < t) krokT(Hh); return !!fcache[Hh]; }
function* twierdza(Hh){
  const m = new MB(), e = new MB(2.8), L = Hh*2, z0 = -Hh, x1 = 196, W90 = -1.5708, lights = [], smoke = [], fires = [], guns = []; m.lum = e; m.sd = 97; m.mat('plate');
  const oct = (cx, cz, r) => { const k = r*0.4142; return [[cx-k, cz-r], [cx+k, cz-r], [cx+r, cz-k], [cx+r, cz+k], [cx+k, cz+r], [cx-k, cz+r], [cx-r, cz+k], [cx-r, cz-k]]; };
  /* BASZTA: skarpa, trzon z pilastrami, galeria strzelnicza na wspornikach, korona zębów */
  const tower = (cx, cz, gun, R = 22, H = 46, fl = true) => {
    m.mat('conc').loft(oct(cx, cz, R+4), 0, 7, 0.9, FD, FC, cx, cz); m.mat('plate').loft(oct(cx, cz, R), 7, H-12, 0.86, F2, F2, cx, cz); m.mat('dark').loft(oct(cx, cz, R*0.90), H-12, H-6, 1, F0, F0, cx, cz); m.mat('plate').loft(oct(cx, cz, R*0.88), H-6.2, H-2, 1.18, F3, F2, cx, cz).loft(oct(cx, cz, R*1.05), H-2, H+2.4, 0.97, F4, F1, cx, cz); m.mat('paint').loft(oct(cx, cz, R*0.955), H*0.48, H*0.48+2.6, 0.985, FR, FR, cx, cz);
    for (let i = 0; i < 8; i++){ const a = i*0.7854, x = r => cx + Math.cos(a)*r, z = r => cz + Math.sin(a)*r, at = (r, y) => m.at(x(r), y, z(r), -a);
      m.mat('plate'); at(R*0.93, 5).box(-3, 0, -2.4, 6.4, H-16, 4.8, F1, F3, 1).end(); m.mat('dark'); at(R*0.97, 4).box(-3, 0, -3, 6.8, 2.4, 6, F1, F2, 0.5).end();
      const b = a + 0.3927, k = R*0.924, w = R*0.5; if (H > 30){ e.at(cx + Math.cos(b)*k*0.915, H-10.6, cz + Math.sin(b)*k*0.915, -b).box(-0.3, 0, -w/2, 0.5, 2.2, w, ERED).end(); m.mat('plate').at(cx + Math.cos(b)*k*0.95, H-7.6, cz + Math.sin(b)*k*0.95, -b).box(-1.4, 0, -w/2-1.4, 3, 1, w+2.8, F3, F4).end(); }
      m.at(cx + Math.cos(b)*R*0.95, H+2.2, cz + Math.sin(b)*R*0.95, -b).box(-1.8, 0, -R*0.26, 3.6, 4.6, R*0.52, F3, F4, 0.5).end(); }
    if (fl) for (const a of [Math.PI, Math.PI/2]){ m.at(cx + Math.cos(a)*(R*0.93+3.2), 0, cz + Math.sin(a)*(R*0.93+3.2), -a + Math.PI/2); banner(m, 0, H-14, 0, R*0.36, H*0.42); m.end(); }
    if (gun){ guns.push([cx, H+3, cz]); m.mat('dark').cyl(cx, H+2, cz, R*0.72, 1, F0, 28, R*0.7, F1); } else { m.mat('plate').cyl(cx, H+2, cz, R*0.42, 3.4, F1, 18, R*0.36); fan(m, cx + R*0.42, H+2.3, cz - R*0.36, R*0.2); mast(m, e, cx, H+5, cz, 22); }
    lights.push([cx - R, 20, cz + R + 8, 110, 0xff4a36, 0.9]); fires.push([cx, H+2, cz]);
  };
  // dziedziniec: płyty betonu, droga od bramy, pasy
  m.mat('conc'); for (let x = 14; x < x1-14; x += 24) for (let z = z0+12; z < Hh-14; z += 24){ const q = 0x3d3936 + Math.floor(m.rnd()*5)*0x040404; m.box(x, 0, z, Math.min(23.6, x1-13-x), 0.7 + m.rnd()*0.25, Math.min(23.6, Hh-13-z), q, q + 0x0a0908, 0.3); }
  m.mat('dark').box(2, 0.4, -12.5, 52, 0.9, 25, 0x2c2a29, 0x343130); m.mat('paint'); for (const z of [-11.4, 10.4]) m.box(4, 1.25, z, 48, 0.12, 1, 0xb08a20); for (let x = 8; x < 50; x += 9) m.box(x, 1.25, -0.5, 5, 0.12, 1, 0x8c857c); m.keep.push([-10, -15, 58, 15]);
  // mury: lico patrzy na zachód (front i mur wschodni od środka) albo na południe
  wall(m, e, 0, z0+24, W90, Hh-50, 18); wall(m, e, 0, 26, W90, Hh-50, 18, 1); wall(m, e, x1-16, z0+20, W90, L-40, 15, 2); wall(m, e, 20, z0+15, 0, x1-30, 15, 1); wall(m, e, 20, Hh, 0, x1-30, 15);
  yield; tower(8, z0+10, true); yield; tower(x1-9, z0+10, false, 19, 40); tower(8, Hh-10, true); tower(x1-9, Hh-10, false, 19, 40);
  yield;
  // BRAMA: dwie wieżyce, wrota z zastrzałami, nad nimi blok z godłem i rząd lamp
  for (const s of [-1, 1]) tower(6, s*25, false, 13.5, 50, false);
  m.mat('plate').box(-5, 29, -16, 26, 6, 32, F3, F2, 0.6).box(-3, 35, -15, 22, 15, 30, F2, F3, 1.4).box(-4, 49, -14, 24, 2.6, 28, F4, F2, 0.4); m.mat('dark').box(-2, 0, -13.6, 5, 30, 27.2, F0);
  m.at(-2, 0, 0, W90); for (const s of [-1, 1]){ m.mat('plate').box(s < 0 ? -13 : 0.4, 0.6, 0.2, 12.6, 28, 1.6, F2, F3, 0.3); m.mat('metal'); const a = s*1.4, b = s*12; for (const y of [2.4, 14.4, 26.4]) m.beam([a, y, 2.2], [b, y, 2.2], 1.5, F3); for (const y of [2.4, 14.4]){ m.beam([a, y, 2.2], [b, y+12, 2.2], 1.1, F3); m.beam([b, y, 2.2], [a, y+12, 2.2], 1.1, F3); } m.beam([a, 1.4, 2.2], [a, 27.6, 2.2], 1.5, F3).beam([b, 1.4, 2.2], [b, 27.6, 2.2], 1.5, F3); }
  m.mat('dark'); for (let y = 1; y < 28; y += 3) m.box(-0.7, y, 2.4, 1.4, 1.6, 1.4, HZ); hazS(m, -14, 28.6, 3.2, 28, 2.2); m.end(); m.at(-3.4, 0, 0, W90); e.at(-3.4, 0, 0, W90); { const o = m.o, q = e.o; crest(m, { at: (x, y, z) => { e.at(q[0] - z, q[1] + y, q[2] + x, W90); return e; } }, 0, 42, 0.4, 6.6); m.o = o; } m.end(); e.end(); for (const z of [-11, -4, 3, 10]) e.box(-5.6, 30.4, z, 0.8, 1.6, 3, 0xff8a48);
  for (const s of [-1, 1]){ m.mat('conc').at(-14, 0, s*18, 0).prism([[-3, 0], [3, 0], [1.4, 3], [1, 8], [-1, 8], [-1.4, 3]], -6, 6, FD, FC).end(); m.mat('dark').cyl(-21, 0, s*12, 0.8, 7, F1, 10); e.mat('blink').ball(-21, 8, s*12, 1.2, 0xff4030, 8, 6); e.mat('paint'); }
  yield;
  // kuźnia: hala z kominami i żarem w gardzielach
  { const t = hall(m, 112, -98, 62, 44, 22, FR, { c: F2, cl: F4, cd: F1, rf: F1 }); winS(m, e, 118, 10, -53, 7, 4, 6, 4, ERED); winW(m, e, 110.4, 10, -90, 3, 4, 6, 6, ERED); for (const [x, z, r, h] of [[158, -84, 7, 44], [140, -86, 6, 34], [124, -84, 5, 26]]){ m.mat('metal').cyl(x, t, z, r, h, F2, 20, r*0.8, false).throat(x, t+h, z, r*0.8, r*0.66, 4, F3, 20, e, 0xff6a20); m.mat('metal'); for (const q of [0.25, 0.5]) m.cyl(x, t+h*q, z, r*(1-q*0.2)+0.25, 1, F4, 20); m.mat('paint').cyl(x, t+h-9, z, r*0.87, 3.4, FR, 20); smoke.push([x, t + h + 2, z]); } m.mat('plate'); fan(m, 122, t, -64, 5.4); fan(m, 138, t, -64, 5.4); fan(m, 154, t, -64, 5.4); }
  if (Hh > 150){ const t = hall(m, 118, Hh-74, 52, 38, 18, FR, { c: F2, cl: F4, cd: F1, rf: F1 }); gate(m, e, 132, Hh-35, 22, 12); ac(m, 124, t, Hh-66, 12, 10); ac(m, 148, t, Hh-66, 12, 10); for (const [x, z] of [[98, Hh-60], [98, Hh-44]]){ m.mat('paint').cyl(x, 0.8, z, 6.4, 16, 0x8a8480, 22, 6.4, F2).cyl(x, 12, z, 6.6, 2.4, FR, 22); m.mat('metal').cyl(x, 5, z, 6.6, 0.8, F3, 22).cyl(x, 16.8, z, 2, 1.4, F3, 12); } m.mat('plate'); }
  // lądowisko z obrysem lamp
  { const x = 62, z = z0 + 48, r = 22; m.mat('conc').cyl(x, 0, z, r+2, 1.6, FD, 32, r+1.4, 0x3a3634); m.mat('paint').cyl(x, 1.6, z, r-1, 0.2, 0xb08a20, 32).cyl(x, 1.7, z, r-3, 0.2, 0x3a3634, 32); m.box(x-9, 1.9, z-9, 4, 0.2, 18, BONE).box(x+5, 1.9, z-9, 4, 0.2, 18, BONE).box(x-5, 1.9, z-2, 10, 0.2, 4, BONE); for (let i = 0; i < 10; i++){ const a = i*0.6283; m.mat('dark').cyl(x + Math.cos(a)*r, 1.6, z + Math.sin(a)*r, 0.9, 0.8, F0, 8); e.mat('blink').cyl(x + Math.cos(a)*r, 2.4, z + Math.sin(a)*r, 0.65, 0.6, 0xff5a3a, 8); } e.mat('paint'); m.keep.push([x-r-3, z-r-3, x+r+3, z+r+3]); }
  // wyrzutnia rakiet na dziedzińcu: trzy pociski na pochylniach
  { const x = 46, z = Hh - 58; m.mat('conc').box(x-20, 0, z-14, 40, 1.8, 28, FD, FC, 0.6); m.mat('plate').box(x-14, 1.8, z-11, 26, 4, 22, F1, F2, 0.8); for (const q of [-7, 0, 7]){ m.mat('metal').beam([x-14, 7, z+q], [x+12, 18, z+q], 2.2, F3).beam([x+8, 5, z+q], [x+8, 16, z+q], 1.6, F2); m.mat('paint').tube([x-12, 9.8, z+q], [x+10, 19.1, z+q], 2, 0xb7afa6, 14).tube([x+10, 19.1, z+q], [x+17, 22.1, z+q], 2, FR, 14, 0.15); m.mat('dark').tube([x-13, 9.4, z+q], [x-12, 9.8, z+q], 1.4, F0, 12, 2); } m.mat('plate'); }
  yield;
  // DONŻON: cokół, dwie kondygnacje ze skarpami, balkon, wieżyczki narożne, mostek z anteną
  m.mat('conc').box(48, 0, -40, 90, 3.4, 82, FD, FC, 0.6).box(52, 3.4, -36, 82, 5, 74, FD, FC, 0.8); m.mat('plate').box(56, 8, -32, 74, 36, 66, F2, F1, 3.4); m.mat('paint').box(56.4, 36.4, -31.4, 73, 1.8, 65, FR, FR, 0.4); m.mat('plate').box(55, 43, -33, 76, 5.4, 68, F3, F2, 0.8); m.box(65, 48, -23, 56, 20, 48, F2, F1, 2.6); m.mat('dark').box(66, 56, -22.2, 54, 6, 46.4, F0); m.mat('plate').box(63.6, 66, -24.4, 58.8, 4.6, 50.8, F4, F2, 0.6);
  for (let i = 0; i < 6; i++){ const x = 58 + i*13.4, c = [x+2.4, 20, 0]; m.mat('plate').quad([x, 8, 38], [x+4.8, 8, 38], [x+4.4, 43, 31.6], [x+0.4, 43, 31.6], F1, c).quad([x, 8, 32], [x, 8, 38], [x+0.4, 43, 31.6], [x+0.4, 43, 28], F1, c); m.box(x-0.4, 41, 28, 5.6, 2.4, 5, F3, F4, 0.4); }
  for (let i = 0; i < 6; i++){ const z = -31 + i*12, c = [90, 20, z+2.4]; m.mat('plate').quad([51.6, 8, z], [51.6, 8, z+4.8], [58, 43, z+4.4], [58, 43, z+0.4], F1, c).quad([57, 8, z+4.8], [51.6, 8, z+4.8], [58, 43, z+4.4], [61, 43, z+4.4], F1, c); m.box(56, 41, z-0.4, 5, 2.4, 5.6, F3, F4, 0.4); }
  // wąskie, wysokie okna w ościeżach; na ścianie zachodniej i południowej
  for (const y of [13, 25]) for (let i = 0; i < 5; i++){ const x = 67.2 + i*13.4, z = -23.8 + i*12, q = (y-8)/36*3.4; if (i !== 2){ m.mat('dark').box(x-2.6, y-1, 33.4-q, 5.2, 9.4, 1.2, F0); e.quad([x-1.3, y, 34.75-q], [x+1.3, y, 34.75-q], [x+1.3, y+7.4, 34.75-q], [x-1.3, y+7.4, 34.75-q], ERED, [x, y, 0]); } m.mat('dark').box(55.5+q, y-1, z-2.6, 1.2, 9.4, 5.2, F0); e.quad([55.3+q, y, z-1.3], [55.3+q, y, z+1.3], [55.3+q, y+7.4, z+1.3], [55.3+q, y+7.4, z-1.3], ERED, [90, y, z]); }
  m.mat('dark').box(87.4, 8, 33.6, 13.4, 16, 3.4, F0); m.mat('plate').box(86, 24, 33.6, 16, 2.4, 6, F3, F4, 0.4); e.mat('door').box(89, 8.6, 36.6, 10.2, 13.4, 0.6, 0xff7a40); e.mat('paint'); m.mat('conc').box(84, 0, 40, 20, 5, 8, FD, FC).box(84, 0, 48, 20, 2.4, 5, FD, FC); m.at(0, 0, 38, 0); banner(m, 73.8, 42, 0, 9, 25); banner(m, 114, 42, 0, 9, 25); m.end();
  yield;
  // mostek: przeszklone pasmo i godło na obu widocznych ścianach
  for (let i = 0; i < 9; i++) e.quad([69.5 + i*5.4, 57, 24.5], [73.5 + i*5.4, 57, 24.5], [73.5 + i*5.4, 61, 24.5], [69.5 + i*5.4, 61, 24.5], ERED, [90, 57, 0]); for (let i = 0; i < 7; i++) e.quad([65.7, 57, -18 + i*5.8], [65.7, 57, -13.6 + i*5.8], [65.7, 61, -13.6 + i*5.8], [65.7, 61, -18 + i*5.8], ERED, [90, 57, 0]);
  { const T = (ox, oz, a) => ({ at: (x, y, z) => { const c = Math.cos(a), s = Math.sin(a); e.at(ox + x*c + z*s, y, oz - x*s + z*c, a); return e; } }); m.at(54.6, 0, 1, W90); crest(m, T(54.6, 1, W90), 0, 47, 0.8, 10); m.end(); m.at(93, 0, 35.6, 0); crest(m, T(93, 35.6, 0), 0, 47, 0.8, 10); m.end(); }
  for (const [x, z] of [[58, -30], [128, -30], [58, 32], [128, 32]]){ m.mat('plate').loft(oct(x, z, 7), 34, 44, 1.3, F1, F1, x, z).loft(oct(x, z, 9), 44, 56, 0.96, F2, F1, x, z).loft(oct(x, z, 9.6), 56, 59, 0.94, F4, F2, x, z); m.mat('paint').loft(oct(x, z, 8.2), 59, 68, 0.12, FR, FR, x, z); for (const a of [Math.PI, Math.PI/2, Math.PI*0.75]) e.at(x + Math.cos(a)*8.3, 49, z + Math.sin(a)*8.3, -a).box(-0.2, 0, -1.6, 0.5, 3, 3.2, ERED).end(); mast(m, e, x, 66, z, 9); }
  m.mat('plate').loft(oct(93, 1, 16), 70, 80, 0.8, F3, F2, 93, 1).loft(oct(93, 1, 14), 80, 82.6, 0.94, F4, F1, 93, 1); m.mat('metal').cyl(93, 82, 1, 3, 9, F4, 14, 1.6).spin(93, 1, 0.12); m.mat('plate').box(82, 90, 0, 22, 7, 1.6, F3, F4, 0.4); m.mat('paint').box(82.4, 92.4, 1.4, 21.2, 1.4, 0.6, FR); m.spin(); m.mat('metal').cyl(93, 97, 1, 0.6, 14, F4, 8, 0.2); e.mat('blink').box(92, 111, 0, 2, 2, 2, 0xff4030); e.mat('paint'); ac(m, 104, 70.6, 8, 12, 10); fan(m, 76, 70.6, 14, 4.6); fan(m, 76, 70.6, -12, 4.6);
  m.roofs.push([68, -20, 50, 42, 70.7]); m.keep.push([46, -42, 140, 56]);
  lights.push([94, 18, 60, 170, 0xff5a40, 1.2], [40, 30, 0, 220, 0xd9281c, 0.7]); fires.push([94, 70, 0], [130, 28, -76]);
  yield; dress(m, e); clutter(m, e, YARD, 24, z0+22, x1-46, L-44, 1, 620); yield; yield* m.aoG(15); yield;
  return { lit: m.geometry(), glow: e.geometry(), lights, smoke, fires, guns, h: 118, half: Hh };
}
// działo baszty (obrotowe): lufy do +x, scena obraca je za celem
let _fg;
export function fortGun(){
  if (_fg) return _fg; const m = new MB(); m.mat('dark').cyl(0, 0, 0, 14, 2, F0, 28, 13.4); m.mat('plate').loft([[-14, -6], [-10, -10], [5, -11], [13, -6], [13, 6], [5, 11], [-10, 10], [-14, 6]], 2, 6, 1.03, F1, F2).loft([[-14.4, -6.2], [-10.3, -10.3], [5.2, -11.3], [13.4, -6.2], [13.4, 6.2], [5.2, 11.3], [-10.3, 10.3], [-14.4, 6.2]], 6, 13, 0.72, F2, F3, -1, 0);
  m.mat('paint').box(-9, 12.9, -5, 9, 0.5, 10, FR); m.mat('plate').box(-18, 3, -6, 5, 6.4, 12, F1, F2, 0.5); m.mat('dark'); for (let i = 0; i < 4; i++) m.box(-18.5, 4, -5 + i*2.8, 0.7, 4.6, 1, F3); for (const s of [-1, 1]) m.box(-6, 5, s*10.6 - 0.8, 9, 4.6, 1.8, F1, F3, 0.3);
  m.mat('dark').loft([[8, -7], [16, -5.6], [16, 5.6], [8, 7]], 3, 12.6, 0.86, F0, F1, 12, 0); m.mat('metal'); for (const s of [-1, 1]){ const z = s*3.4; m.tube([13, 7.6, z], [24, 8, z], 2.6, F2, 16, 2.3).tube([22, 7.9, z], [38, 8.5, z], 1.7, F0, 14, 1.5).tube([35, 8.4, z], [40, 8.6, z], 2.5, F1, 14).tube([37, 8.5, z], [37.8, 8.5, z], 2.8, F3, 14); } m.mat('plate').cyl(-4, 12.6, -5.4, 2.4, 1.8, F1, 14, 2.1); m.mat('metal').cyl(-9, 12.4, 5, 0.25, 12, F4, 5, 0.08);
  m.ao(6); return _fg = m.geometry();
}
// przyczółek: namioty, worki i flaga — skąd wychodzą fale, gdy bastion nie jest celem
let _out;
export function outpostModel(){
  if (_out) return _out;
  const m = new MB(), e = new MB(2.6); m.lum = e; m.sd = 41; m.mat('conc'); for (const [x, z, w, d] of [[-8, -52, 62, 34], [2, -17, 52, 34], [-6, 18, 60, 36]]) m.box(x, 0, z, w, 0.8, d, FD, 0x5c5550, 0.4);
  bags(m, -10, 0, 34, 46, 1.9, 4.4, 0, 3);
  // namioty: płótno na pałąkach, odciągi, świetlna szpara wejścia
  for (const [x, z] of [[0, -35], [10, 0], [4, 36]]){ const N = 9, P = i => { const a = Math.PI*i/N; return [z - Math.cos(a)*12, 1 + Math.pow(Math.sin(a), 0.8)*15]; };
    m.mat('cloth'); for (let i = 0; i < N; i++){ const [a, b] = P(i), [c, d] = P(i+1); m.quad([x, b, a], [x+34, b, a], [x+34, d, c], [x, d, c], i % 2 ? 0x5a3a36 : 0x694640, [x+17, 0, z]); m.tri([x, 1, z], [x, b, a], [x, d, c], 0x4c302c, [x+17, 5, z]); for (const q of [x+0.4, x+11.4, x+22.4, x+33.4]) m.beam([q, b+0.2, a], [q, d+0.2, c], 0.9, 0x3c2824); }
    m.mat('dark').box(x-0.6, 1, z-4, 0.8, 10, 8, F0); e.mat('door').quad([x-0.75, 1, z-2.6], [x-0.75, 1, z+2.6], [x-0.75, 9, z+2.6], [x-0.75, 9, z-2.6], 0xff7a40, [x+9, 4, z]); e.mat('paint'); m.mat('cloth').box(x+12, 14.6, z-3, 10, 1.6, 6, FR, 0xc4382c, 0.4); m.mat('metal'); for (const s of [-1, 1]) for (const q of [4, 17, 30]) m.beam([x+q, 11, z + s*10], [x+q, 0.8, z + s*16], 0.25, F4); }
  // wieżyczka obserwacyjna i maszt z chorągwią
  for (const [x, z] of [[-14, -46], [-6, -46], [-14, -38], [-6, -38]]) m.mat('metal').beam([x, 0, z], [x*0.6-4, 30, z*0.6-16.8], 1.3, F2); m.mat('plate').box(-15, 30, -47, 10, 1.4, 10, F1, F2).box(-15, 31.4, -47, 10, 4, 1, F3).box(-15, 31.4, -38, 10, 4, 1, F3).box(-15, 31.4, -47, 1, 4, 10, F3); m.mat('metal'); for (const x of [-14.6, -5.6]) for (const z of [-46.6, -37.6]) m.beam([x, 31, z], [x, 41, z], 0.8, F3); m.mat('plate').box(-16.4, 41, -48.4, 12.8, 1.2, 12.8, FR, 0x8c1d15, 0.4); mast(m, e, -10, 42, -42, 14); m.mat('dark').tube([-15, 36, -42], [-17.6, 35.4, -42], 1.8, F0, 12, 2.2, F1); e.tube([-17.6, 35.4, -42], [-17.8, 35.35, -42], 1.8, 0xffe0b0, 12);
  m.mat('metal').cyl(-14, 0, 30, 0.8, 34, 0xb4c0cc, 8); m.mat('cloth').box(-13, 24, 29.8, 15, 9, 0.5, FR); m.mat('paint').box(-9.6, 26.8, 29.6, 8, 1.4, 0.9, BONE); m.mat('plate');
  clutter(m, e, YARD, -6, -52, 62, 106, 0.8, 330); m.ao(9);
  return _out = { lit: m.geometry(), glow: e.geometry(), lights: [[10, 16, 20, 160, 0xd9281c, 1.0]], smoke: [], fires: [], guns: [], h: 36 };
}
