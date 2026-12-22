/* =========================================================================
   FRONT — MODELE 3D Z KODU

   Każdy obiekt pola to siatka złożona w kodzie z klocków: prostopadłościan,
   wieloboczny graniastosłup, rura, kula, belka. Żadnych plików z modelami.
   Szczegół powierzchni (płyty, nity, brud, fazowane krawędzie) dokłada shader
   z surface3d.js, więc tutaj liczy się SYLWETKA: gąsienice z kołami, pochyłe
   pancerze, przypory, żurawie, wentylatory, rury.

   Wierzchołek niesie trzy rzeczy ponad kolor:
     aE — położenie na ścianie i jej wymiary (u, v, szer., wys.) → krawędzie,
     aS — szorstkość, metaliczność, ile płyt pancernych, noga piechura (±1).

   Jeden obiekt = siatka OŚWIETLANA i ŚWIECĄCA (okna, lampy, żar). Pojazdy mają
   trzecią i czwartą: WIEŻĘ, która obraca się za celem.

   Układ: x w prawo (na wschód, ku wrogowi), z ku graczowi (na południe), y w górę.
   Kamera patrzy z południowego zachodu, więc widać dachy oraz ściany południowe
   i zachodnie — szczegóły warto stawiać na nich.
   ========================================================================= */

import * as THREE from '../vendor/three.module.min.js';
import { CELL, B } from './config.js';

// [szorstkość, metal, płyty]
const MATS = { paint: [0.50, 0.28, 1], plate: [0.42, 0.55, 1], metal: [0.34, 0.90, 0.25], dark: [0.62, 0.50, 0.35], conc: [0.93, 0, 0.12], cloth: [0.97, 0, 0], rubber: [0.86, 0.05, 0], glass: [0.07, 0.35, 0], stone: [0.95, 0, 0], ore: [0.16, 0.10, 0] };
const FREE = 1e4;                              // wymiar „bez krawędzi" (gładkie boki rur i kul)
const _c = new THREE.Color();
export class MB {
  constructor(gain = 1){ this.p = []; this.n = []; this.c = []; this.e = []; this.s = []; this.gain = gain; this.M = MATS.paint; this.limb = 0; this.o = null; }
  mat(k){ this.M = MATS[k]; return this; }
  leg(k){ this.limb = k; return this; }
  // przestaw początek układu (i obróć wokół pionu) dla podzespołu
  at(x, y, z, a = 0){ this.o = [x, y, z, Math.cos(a), Math.sin(a)]; return this; }
  end(){ this.o = null; return this; }
  _v(a, nx, ny, nz, col, u, v, w, h){
    _c.set(col); const o = this.o, g = this.gain;
    if (o){ this.p.push(o[0] + a[0]*o[3] + a[2]*o[4], o[1] + a[1], o[2] - a[0]*o[4] + a[2]*o[3]); this.n.push(nx*o[3] + nz*o[4], ny, -nx*o[4] + nz*o[3]); }
    else { this.p.push(a[0], a[1], a[2]); this.n.push(nx, ny, nz); }
    this.c.push(_c.r*g, _c.g*g, _c.b*g); this.e.push(u, v, w, h); this.s.push(this.M[0], this.M[1], this.M[2], this.limb);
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
    this._v(a, nx, ny, nz, col, ea[0], ea[1], E[3], E[4]); this._v(b, nx, ny, nz, col, eb[0], eb[1], E[3], E[4]); this._v(c, nx, ny, nz, col, ec[0], ec[1], E[3], E[4]);
  }
  quad(a, b, c, d, col, mid){
    const w = Math.max(Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]), Math.hypot(c[0]-d[0], c[1]-d[1], c[2]-d[2])), h = Math.max(Math.hypot(d[0]-a[0], d[1]-a[1], d[2]-a[2]), Math.hypot(c[0]-b[0], c[1]-b[1], c[2]-b[2]));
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
      if (r1 > 0.05){ this._v(b, ...D, cap, 900, r1, FREE, FREE); this._v(E, ...D, cap, 900 + w, 0, FREE, FREE); this._v(C, ...D, cap, 900, 0, FREE, FREE); }
      if (r0 > 0.05){ const G = D.map(v => -v); this._v(a, ...G, cap, 900, r0, FREE, FREE); this._v(Bb, ...G, cap, 900, 0, FREE, FREE); this._v(A, ...G, cap, 900 + w, 0, FREE, FREE); }
    }
    return this;
  }
  cyl(cx, y, cz, r, h, col, seg = 12, rt = r, top){ return this.tube([cx, y, cz], [cx, y+h, cz], r, col, seg, rt, top == null ? col : top); }
  // kula (gładka); sy spłaszcza, half — tylko górna połowa
  ball(cx, cy, cz, r, col, seg = 10, rings = 6, sy = 1, half = false){
    const R = half ? rings/2 : rings, P = (i, j) => { const th = j*Math.PI/rings, ph = i*6.28319/seg, n = [Math.sin(th)*Math.cos(ph), Math.cos(th), Math.sin(th)*Math.sin(ph)]; const l = Math.hypot(n[0], n[1]/sy, n[2]); return [[cx + n[0]*r, cy + n[1]*r*sy, cz + n[2]*r], [n[0]/l, n[1]/sy/l, n[2]/l], 900 + i*6.28319/seg*r, 900 + th*r]; };
    const put = (...L) => { for (const q of L) this._v(q[0], ...q[1], col, q[2], q[3], FREE, FREE); };
    for (let j = 0; j < R; j++) for (let i = 0; i < seg; i++){ const a = P(i, j), b = P(i, j+1), c = P(i+1, j+1), d = P(i+1, j); if (j > 0) put(a, c, b, a, d, c); else put(a, c, b); }
    return this;
  }
  // głaz: wielościan z poszarpanym promieniem, płaskie ścianki
  rock(cx, cy, cz, r, col, sd, sy = 0.75, seg = 7, rings = 5){
    const h = (i, j) => { const v = Math.sin((i % seg)*12.9898 + j*78.233 + sd*37.719)*43758.5453; return v - Math.floor(v); }, m = [cx, cy, cz];
    const P = (i, j) => { const th = j*Math.PI/rings, ph = (i + (j % 2)*0.5)*6.28319/seg, q = r*(j === 0 || j === rings ? 0.86 : 0.74 + 0.42*h(i, j)); return [cx + Math.sin(th)*Math.cos(ph)*q, cy + Math.cos(th)*q*sy, cz + Math.sin(th)*Math.sin(ph)*q]; };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++){ if (j === 0) this.tri(P(0, 0), P(i, 1), P(i+1, 1), col, m); else if (j === rings-1) this.tri(P(i, j), P(0, rings), P(i+1, j), col, m); else { this.tri(P(i, j), P(i, j+1), P(i+1, j+1), col, m); this.tri(P(i, j), P(i+1, j+1), P(i+1, j), col, m); } }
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
const slab = (m, W, D) => { m.mat('conc').box(2, 0, 2, W-4, 1.8, D-4, CD, CN, 0.5); m.mat('dark').box(3.4, 1.8, D-6.2, W-6.8, 0.25, 1.2, HZ); };
// rząd okien w ciemnej ramie: na ścianie południowej (z = zs) albo zachodniej (x = xw)
const winS = (m, e, x, y, z, n, w, h, gap, col = WARM) => { m.mat('dark').box(x-1, y-1, z-0.2, n*(w+gap)-gap+2, h+2, 1, DK, S1); for (let i = 0; i < n; i++) e.box(x + i*(w+gap), y, z+0.5, w, h, 0.5, col); m.mat('plate'); };
const winW = (m, e, x, y, z, n, w, h, gap, col = WARM) => { m.mat('dark').box(x-0.8, y-1, z-1, 1, h+2, n*(w+gap)-gap+2, DK, S1); for (let i = 0; i < n; i++) e.box(x-1, y, z + i*(w+gap), 0.5, h, w, col); m.mat('plate'); };
const hazS = (m, x, y, z, w, h = 1.6) => { m.mat('dark'); const n = Math.max(2, Math.round(w/3)); for (let i = 0; i < n; i++) m.box(x + i*w/n, y, z, w/n, h, 0.7, i % 2 ? DK : HZ); m.mat('plate'); };
// wentylator w obudowie, klimatyzator, rura z kolankami, balustrada, drabina, maszt
const fan = (m, x, y, z, r) => { m.mat('plate').cyl(x, y, z, r, 1.8, S2, 14, r, DK); m.mat('metal').cyl(x, y+1.5, z, r*0.28, 0.8, S3, 8); for (let i = 0; i < 4; i++){ const a = i*0.785; m.beam([x-Math.cos(a)*r*0.86, y+1.95, z-Math.sin(a)*r*0.86], [x+Math.cos(a)*r*0.86, y+1.95, z+Math.sin(a)*r*0.86], 0.5, S1); } m.mat('plate'); };
const ac = (m, x, y, z, w = 8, d = 6, h = 4) => { m.mat('plate').box(x, y, z, w, h, d, S3, S2, 0.3); fan(m, x+w/2, y+h, z+d/2, Math.min(w, d)*0.36); m.mat('dark'); for (let i = 1; i < h-0.6; i += 1.1) m.box(x+0.8, y+i, z+d, w-1.6, 0.4, 0.3, S0); m.mat('plate'); };
const pipe = (m, pts, r, col = S3) => { m.mat('metal'); for (let i = 0; i < pts.length-1; i++) m.tube(pts[i], pts[i+1], r, col, 8); for (let i = 1; i < pts.length-1; i++) m.ball(...pts[i], r*1.35, col, 8, 4); m.mat('plate'); };
const rail = (m, x, y, z, w, d, sides = 'swne') => { m.mat('metal'); const c = S3, h = 3.4, L = (x0, z0, x1, z1) => { const l = Math.hypot(x1-x0, z1-z0), n = Math.max(1, Math.round(l/8)); m.beam([x0, y+h, z0], [x1, y+h, z1], 0.5, HZ); m.beam([x0, y+h*0.5, z0], [x1, y+h*0.5, z1], 0.35, c); for (let i = 0; i <= n; i++){ const k = i/n; m.beam([x0+(x1-x0)*k, y, z0+(z1-z0)*k], [x0+(x1-x0)*k, y+h, z0+(z1-z0)*k], 0.45, c); } };
  if (sides.includes('s')) L(x, z+d, x+w, z+d); if (sides.includes('w')) L(x, z, x, z+d); if (sides.includes('n')) L(x, z, x+w, z); if (sides.includes('e')) L(x+w, z, x+w, z+d); m.mat('plate'); };
const mast = (m, e, x, y, z, h, lamp = 0xff4030) => { m.mat('metal').cyl(x, y, z, 0.9, h*0.5, S3, 6, 0.7); m.cyl(x, y+h*0.5, z, 0.5, h*0.5, S3, 6, 0.3); for (const k of [0.55, 0.72, 0.88]) m.beam([x-4*(1.2-k), y+h*k, z], [x+4*(1.2-k), y+h*k, z], 0.4, S3); if (lamp) e.box(x-0.9, y+h, z-0.9, 1.8, 1.8, 1.8, lamp); m.mat('plate'); };
const flagP = (m, x, y, z, h) => { m.mat('metal').cyl(x, y, z, 0.6, h, S3, 6, 0.4); m.mat('cloth').quad([x+0.4, y+h-7.6, z+0.2], [x+12, y+h-6.8, z+1.4], [x+12, y+h-0.4, z+0.6], [x+0.4, y+h-0.6, z], BL, [x, y+h, z-20]).quad([x+0.4, y+h-7.6, z-0.1], [x+12, y+h-6.8, z+1.1], [x+12, y+h-0.4, z+0.3], [x+0.4, y+h-0.6, z-0.3], BL, [x, y+h, z+20]); m.mat('plate'); };
const bags = (m, cx, cz, rx, rz, a0, a1, y = 0, rows = 2) => { m.mat('cloth'); for (let k = 0; k < rows; k++){ const n = Math.round(Math.abs(a1-a0)*Math.max(rx, rz)/6.4) - (k % 2); for (let i = 0; i <= n; i++){ const a = a0 + (a1-a0)*(i + (k % 2)*0.5)/Math.max(1, n); m.at(cx + Math.cos(a)*rx, y + k*2.3, cz + Math.sin(a)*rz, -a + 1.5708).box(-3.3, 0, -1.7, 6.6, 2.5, 3.4, (i + k) % 3 ? 0x9c8a62 : 0x847350, 0xb09d72, 0.7).end(); } } m.mat('plate'); };
const barrels = (m, L, col) => { m.mat('paint'); for (const [x, z, y = 1.8] of L){ m.cyl(x, y, z, 2.1, 5.6, col, 10, 2.1, S2); m.cyl(x, y+1.7, z, 2.25, 0.5, S1, 10); m.cyl(x, y+3.5, z, 2.25, 0.5, S1, 10); } m.mat('plate'); };
const box3 = (m, x, y, z, w = 7, h = 5, d = 5, c = 0x5c6b46) => { m.mat('paint').box(x, y, z, w, h, d, c, c); m.mat('dark').box(x+w*0.3, y, z-0.2, 0.8, h+0.2, d+0.4, S0).box(x+w*0.66, y, z-0.2, 0.8, h+0.2, d+0.4, S0); m.mat('plate'); };
/* HALA: wspólny korpus budynków — cokół, ściana z przyporami, pas akcentu,
   attyka i zagłębiony dach. Z niej składają się prawie wszystkie budowle.     */
function hall(m, x, z, w, d, h, A, o = {}){
  const y = o.y == null ? 1.8 : o.y, c = o.c || W1, cl = o.cl || W2, cd = o.cd || W0, rf = o.rf || 0x585f64, st = o.step || 13;
  m.mat('conc').box(x-1.2, y, z-1.2, w+2.4, 2.8, d+2.4, CD, CN, 0.6);
  m.mat('plate').box(x, y+2.8, z, w, h-2.8, d, c, rf);
  const ns = Math.max(1, Math.round(w/st)), nw = Math.max(1, Math.round(d/st));
  for (let i = 0; i <= ns; i++){ const px = x + i*(w-3.4)/ns; m.box(px, y+2.8, z+d-0.4, 3.4, h*0.80, 2.4, cd, cl, 0.5); }
  for (let i = 0; i <= nw; i++){ const pz = z + i*(d-3.4)/nw; m.box(x-2, y+2.8, pz, 2.4, h*0.80, 3.4, cd, cl, 0.5); }
  const t = y+h; for (const [a, b, q, r] of [[x-1, z+d-1.8, w+2, 2.8], [x-1, z-1, w+2, 2.8], [x-1, z-1, 2.8, d+2], [x+w-1.8, z-1, 2.8, d+2]]) m.box(a, t-1.6, b, q, 3.8, r, cl, cl, 0.4);
  if (A != null){ m.mat('paint').box(x-0.5, t-5.2, z+d-0.3, w+1, 2, 1.1, A); m.box(x-0.9, t-5.2, z-0.5, 1.1, 2, d+1, A); m.mat('plate'); }
  return t;                                                                   // poziom dachu
}
// brama garażowa: rama, żaluzja uchylona na szczelinę światła, pas ostrzegawczy nad nią
const gate = (m, e, x, z, w, h, y = 1.8) => { m.mat('dark').box(x-2, y, z-0.4, w+4, h+3, 2, S0, S1); m.mat('plate').box(x, y+h*0.30, z+0.6, w, h*0.70, 1.2, S2); for (let q = h*0.34; q < h; q += 2) m.box(x, y+q, z+1.7, w, 0.7, 0.5, S3); e.box(x+0.4, y+0.4, z+1.3, w-0.8, h*0.28, 0.6, 0xffb050); hazS(m, x-2, y+h+1.2, z+1.4, w+4); m.mat('conc').box(x-1, y-0.2, z+1.6, w+2, 0.5, 6, CD, 0x6b6963); m.mat('plate'); };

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
    m.loft([[33, 41], [71, 41], [78, 48], [78, 72], [71, 79], [33, 79], [26, 72], [26, 48]], t+28, t+32, 0.88, W2, S1, 52, 60);
    m.mat('paint').box(36, t+32, 46, 5, 0.5, 28, BL); m.box(63, t+32, 46, 5, 0.5, 28, BL); m.mat('plate');
    m.cyl(52, t+32, 60, 8, 3, S2, 16, 7.4); m.mat('metal').cyl(52, t+35, 60, 2.2, 5, S3, 10, 1.6); m.mat('plate').cyl(52, t+40, 60, 3, 4, W2, 14, 9, S1); // antena łącza
    mast(m, e, 86, t, 44, 40); mast(m, e, 80, t, 44, 28, 0); flagP(m, 15, t, 87, 30); ac(m, 12, t, 42, 10, 8); ac(m, 12, t, 54, 10, 8); ac(m, 80, t, 74, 10, 8);
    pipe(m, [[24, t+1, 46], [24, t+1, 84], [40, t+1, 84]], 0.9); m.mat('conc').box(16, 1.8, 10, 36, 1.4, 18, CD, 0x76736b); m.mat('paint').cyl(34, 3.2, 19, 7.6, 0.2, HZ, 22, 7.6, 0x4b4d50); box3(m, 62, 1.8, 14, 9, 6, 6); box3(m, 72, 1.8, 16, 8, 5, 6, 0x4d6482); barrels(m, [[86, 16], [86, 21.4], [91, 18]], BL);
    for (const x of [40.5, 65.8]) e.box(x, 17.5, 96, 1.6, 1.6, 1.2, 0xffe6b0);
    return { lights: [[54, 14, 106, 120, 0xffc98a, 1.0], [20, 30, 60, 90, 0xffd9a8, 0.5]], h: 62 };
  },
  power(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 5, 24, 20, 22, 14, A, { step: 10 }); winS(m, e, 9, 7, 47.6, 2, 4, 4, 3, 0xffe08a); winW(m, e, 3.4, 7, 29, 2, 4, 4, 5, 0xffe08a); fan(m, 11, t, 31, 4.2); fan(m, 19, t, 39, 4.2);
    // chłodnia: hiperboloida z trzech pasów, żar w gardzieli
    m.mat('conc').cyl(38, 1.8, 30, 11.4, 10, 0x9a968b, 20, 8.8); m.cyl(38, 11.8, 30, 8.8, 12, 0xa8a498, 20, 7.8); m.cyl(38, 23.8, 30, 7.8, 9, 0xb5b0a4, 20, 9, DK); m.mat('paint').cyl(38, 28.4, 30, 8.9, 2.2, A, 20, 9.1, DK); e.cyl(38, 32.9, 30, 6.4, 0.3, HOT, 16);
    m.mat('plate'); for (let i = 0; i < 8; i++){ const a = i*0.785; m.beam([38+Math.cos(a)*12, 1.8, 30+Math.sin(a)*12], [38+Math.cos(a)*9, 12, 30+Math.sin(a)*9], 1.2, S2); }
    pipe(m, [[25, 9, 40], [30, 9, 40], [31, 9, 36]], 1.7); pipe(m, [[25, 5, 28], [30, 5, 28]], 1.4);
    m.box(8, 1.8, 7, 9, 8, 9, S2, S3, 0.4); m.mat('metal'); for (const x of [10, 12.5, 15]) m.cyl(x, 9.8, 11.5, 0.9, 4.4, 0xb9703c, 8, 0.5); m.mat('plate').box(19, 1.8, 7, 7, 7, 9, S2, S3, 0.4); barrels(m, [[45, 45], [40, 47]], HZ);
    return { lights: [[26, 10, 50, 70, 0xffc86a, 0.8], [38, 36, 30, 60, 0xff9a40, 0.6]], smoke: [[38, 35, 30]], h: 34 };
  },
  refinery(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 8, 46, 50, 46, 20, A); gate(m, e, 14, 93, 18, 14); winS(m, e, 39, 9, 94, 2, 5, 5, 3); winW(m, e, 6, 9, 54, 2, 5, 5, 6); winW(m, e, 6, 9, 78, 1, 6, 5, 6);
    // lej na rudę z żarem, taśma i kruszarka
    m.box(12, 1.8, 14, 26, 11, 22, S2, S1, -2.4); e.box(13, 12.6, 15, 24, 0.5, 20, 0xffa428); hazS(m, 10, 9, 38.4, 30, 2.2); m.beam([38, 14, 25], [58, 34, 40], 4.4, S1); m.beam([38, 16.4, 25], [58, 36.4, 40], 1.2, HZ); m.beam([50, 1.8, 34], [52, 28, 36], 1.6, S2); m.beam([46, 1.8, 26], [50, 26, 34], 1.6, S2);
    // kominy z obejmami i płomień pochodni
    m.mat('metal').cyl(20, t, 58, 4.6, 34, S2, 14, 3.6, DK); m.mat('paint').cyl(20, t+24, 58, 4.3, 3, 0xb8382a, 14, 4.2, DK).cyl(20, t+30, 58, 4.2, 2, WH, 14, 4, DK); m.mat('metal').cyl(32, t, 56, 3, 22, S3, 12, 2.4, DK); e.cyl(20, t+34, 58, 2.6, 1, 0xffb040, 10, 1.6); m.mat('plate'); fan(m, 44, t, 58, 5); ac(m, 40, t, 72, 11, 9);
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
    t.mat('plate').loft([[-6, -5], [3, -6], [7, -3.4], [7, 3.4], [3, 6], [-6, 5]], 0, 5.4, 0.72, W1, W2); t.mat('paint').box(-5, 5.3, -2.6, 5, 0.4, 5.2, BL); t.mat('metal'); for (const z of [-2, 2]){ t.tube([5, 2.8, z], [21, 3.4, z], 0.95, S1, 10); t.tube([18.6, 3.3, z], [22, 3.45, z], 1.4, S0, 10); } t.mat('dark').box(4, 1, -3, 4, 3.6, 6, S0, S1, 0.4);
    return { lights: [[30, 8, 44, 50, 0xffd9a0, 0.5]], h: 18, piv: [26, 10, 27] };
  },
  rnest(m, e, W, D, A, t){
    slab(m, W, D); bags(m, 26, 27, 20, 18, 0, 6.28, 1.8, 2);
    m.mat('conc').cyl(26, 1.8, 27, 14, 6.4, 0x86837a, 20, 12.4, 0x98958b); m.mat('paint').cyl(26, 8.1, 27, 11.6, 0.3, A, 20); m.mat('plate').cyl(26, 8.2, 27, 8, 2.4, S1, 16, 7);
    t.mat('plate').box(-5, 0, -4, 9, 5, 8, W0, W1, 0.6); for (const s of [-1, 1]){ t.mat('paint').box(-9, 3, s*8 - 4, 19, 8, 8, W1, W2, 0.4); t.box(-8, 11, s*8 - 1.4, 10, 0.5, 2.8, BL); t.mat('dark'); for (const y of [4.2, 7.6]) for (const z of [-3, 0.4]) t.box(10, y, s*8 + z, 0.6, 2.6, 2.6, DK); for (const y of [4.7, 8.1]) for (const z of [-2.5, 0.9]) t.mat('paint').box(10.4, y, s*8 + z, 0.8, 1.6, 1.6, A); }
    t.mat('metal').cyl(0, 5, 0, 1.4, 7, S3, 8); t.mat('plate').box(-1.4, 11, -3.4, 2.8, 3.2, 6.8, S2, S3, 0.3);
    return { lights: [[36, 14, 30, 50, 0xd0b0ff, 0.5]], h: 26, piv: [26, 10.6, 27] };
  },
  workshop(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 6, 11, 92, 33, 17, A, { step: 11 }); gate(m, e, 12, 45, 24, 12); gate(m, e, 44, 45, 24, 12); winS(m, e, 77, 9, 45.4, 3, 4, 5, 2); winW(m, e, 4.4, 9, 18, 3, 5, 5, 3);
    for (const x of [16, 40, 64]){ m.mat('plate').box(x, t, 17, 17, 3, 20, S2, S1, 0.8); e.box(x+2.4, t+2.8, 19.4, 12.2, 0.5, 15.2, 0x9fd0ee); m.mat('dark').box(x+8, t+3, 19, 1, 0.7, 16, S0); m.mat('plate'); }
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
      e.quad([12, t+2.0, z+12.6], [77, t+2.0, z+12.6], [77, t+5.4, z+8.2], [12, t+5.4, z+8.2], 0x86c4ec, [44, t-20, z+6]); for (let x = 24; x < 76; x += 13) m.mat('dark').beam([x, t+1.7, z+13], [x, t+5.9, z+7.8], 0.9, S0);
      for (const x of [9, 80]) m.mat('plate').tri([x, t, z], [x, t, z+14.6], [x, t+9, z+3], W1, [44, t+3, z+7]); }
    gate(m, e, 32, 93, 40, 17); winS(m, e, 11, 9, 93.6, 2, 5, 6, 3); winS(m, e, 81, 9, 93.6, 2, 5, 6, 3); winW(m, e, 4.4, 9, 34, 3, 5, 6, 6); winW(m, e, 4.4, 9, 70, 2, 5, 6, 6);
    for (const [x, z, h] of [[89, 36, 36], [89, 49, 28]]){ m.mat('metal').cyl(x, t, z, 4.8, h, S2, 14, 3.8, DK); m.mat('paint').cyl(x, t+h-7, z, 4.3, 3, 0xb8382a, 14, 4.2); m.mat('metal').cyl(x, t+h*0.5, z, 4.9, 0.8, S1, 14); } m.mat('plate'); fan(m, 89, t, 64, 5.4); fan(m, 89, t, 78, 5.4);
    m.box(12, 1.8, 6, 22, 9, 13, S2, S1, 0.6); fan(m, 18, 10.8, 12.5, 4.6); fan(m, 28, 10.8, 12.5, 4.6); pipe(m, [[34, 7, 12], [44, 7, 12], [44, 7, 25]], 1.8); box3(m, 56, 1.8, 8, 10, 6, 7, 0x4d6482); box3(m, 68, 1.8, 9, 10, 6, 7); box3(m, 61, 7.8, 8.4, 9, 5, 6, 0x6b5a3a); m.mat('paint').box(44, t-2, 90.4, 16, 0.6, 3, BL);
    return { lights: [[52, 14, 106, 130, 0xffb86a, 1.1], [30, 40, 60, 90, 0xbfe0ff, 0.4]], smoke: [[89, 61, 36], [89, 53, 49]], h: 60 };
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
    m.mat('metal').ball(52, 15, 56, 28, 0x99a2a6, 32, 16, 0.92, true); m.mat('dark'); for (let i = 0; i < 8; i++){ const a = i*0.7854; for (let k = 0; k < 6; k++){ const b = k*0.24, c = (k+1)*0.24, P = q => [52 + Math.cos(a)*Math.cos(q)*28.4, 15 + Math.sin(q)*26.2, 56 + Math.sin(a)*Math.cos(q)*28.4]; m.beam(P(b), P(c), 1.2, S1); } }
    m.mat('plate').cyl(52, 39.6, 56, 6, 3.4, S1, 16, 5.4, S0); e.cyl(52, 42.8, 56, 3.6, 0.8, 0xd8ff5a, 14);
    for (let i = 0; i < 9; i++){ const a = 0.52 + i*0.29; e.at(52 + Math.cos(a)*35.6, 9, 56 + Math.sin(a)*35.6, -a).box(-0.4, 0, -2, 0.8, 2.6, 4, 0xd8ff5a).end(); }
    for (const x of [15, 89]){ m.mat('conc').cyl(x, 1.8, 18, 11, 12, 0x9a968b, 20, 8.6); m.cyl(x, 13.8, 18, 8.6, 14, 0xa8a498, 20, 8.8, DK); m.mat('paint').cyl(x, 24, 18, 8.9, 2, A, 20, 9); e.cyl(x, 27.6, 18, 6, 0.4, 0xffd070, 14); pipe(m, [[x, 5, 26], [x + (x < 52 ? 12 : -12), 5, 36]], 2.2); }
    m.mat('plate').box(36, 1.8, 6, 32, 9, 16, S2, S1, 0.8); fan(m, 44, 10.8, 14, 5); fan(m, 60, 10.8, 14, 5); winW(m, e, 35.4, 5, 10, 2, 3, 3, 2, 0xd8ff5a);
    return { lights: [[52, 20, 106, 150, 0xdfff7a, 1.0], [20, 30, 60, 90, 0xfff2a0, 0.5]], smoke: [[15, 30, 18], [89, 30, 18]], h: 46 };
  },
  lab(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 8, 34, 36, 60, 21, A, { step: 10, c: 0xa9aca8, cl: 0xc6c9c4, cd: S2 }); winS(m, e, 12, 9, 95.4, 4, 5, 6, 2.6, 0xc8ff8a); winW(m, e, 6.4, 9, 42, 3, 5, 6, 4.6, 0xc8ff8a); winW(m, e, 6.4, 9, 74, 2, 5, 6, 4.6, 0xc8ff8a);
    // szklana kopuła i słoje z próbkami na dachu
    m.mat('plate').cyl(26, t, 74, 13, 3, S1, 24, 12.4); m.mat('glass').ball(26, t+2.4, 74, 11.6, 0x2a4a34, 24, 12, 0.86, true); m.mat('metal'); for (let i = 0; i < 4; i++){ const a = i*0.785; for (let k = 0; k < 8; k++){ const P = q => [26 + Math.cos(a)*Math.cos(q)*11.9, t+2.4 + Math.sin(q)*10.2, 74 + Math.sin(a)*Math.cos(q)*11.9]; m.beam(P(k*0.3927), P((k+1)*0.3927), 0.6, S3); } } e.ball(26, t+3, 74, 6, 0xa8f070, 12, 6, 0.8, true);
    for (const x of [14, 26, 38]){ m.mat('plate').cyl(x, t, 46, 4.6, 2, S1, 14); e.cyl(x, t+2, 46, 3.4, 9, 0x9cf060, 12); m.mat('plate').cyl(x, t+11, 46, 4.6, 2.4, S2, 14, 3.6); }
    pipe(m, [[14, t+14, 46], [14, t+16, 46], [38, t+16, 46], [38, t+13, 46]], 0.9); mast(m, e, 40, t, 40, 24, 0xa8f070); m.mat('plate').box(10, 1.8, 8, 14, 10, 16, 0xa9aca8, S1, 0.6); fan(m, 17, 11.8, 16, 5); m.mat('paint').cyl(36, 1.8, 16, 6, 16, WH, 18, 6, S2).cyl(36, 13, 16, 6.2, 2, A, 18); pipe(m, [[36, 6, 22], [36, 6, 33]], 1.4);
    return { lights: [[26, 34, 60, 100, 0xb8ff80, 0.8], [26, 10, 106, 60, 0xd8ffb0, 0.5]], h: 50 };
  },
  arty(m, e, W, D, A, t){
    slab(m, W, D); m.mat('conc').cyl(52, 1.8, 54, 34, 1.6, CD, 32, 33, 0x716e67); bags(m, 52, 54, 42, 40, 0.6, 5.7, 1.8, 2);
    m.mat('paint').cyl(52, 3.4, 54, 22, 0.4, HZ, 32, 22, 0x4b4d50); m.mat('plate').cyl(52, 3.4, 54, 16, 4.6, S1, 24, 14.6, S2);
    box3(m, 12, 1.8, 76, 14, 7, 9, 0x5c6b46); box3(m, 14, 8.8, 77, 11, 5, 7, 0x6b5a3a); m.mat('metal'); for (let i = 0; i < 6; i++) m.cyl(68 + i*4.4, 1.8, 92 - (i % 2)*3, 1.7, 9, 0xb98a34, 10, 1.7).cyl(68 + i*4.4, 10.8, 92 - (i % 2)*3, 1.7, 3.4, S1, 10, 0.2);
    const h = hall(m, 8, 8, 26, 20, 12, A, { step: 9 }); mast(m, e, 14, h, 14, 18); ac(m, 20, h, 12);
    t.mat('plate').loft([[-20, -12], [8, -14], [18, -7], [18, 7], [8, 14], [-20, 12]], 0, 14, 0.78, W1, W2, -2, 0); t.mat('paint').box(-16, 13.9, -4, 14, 0.5, 8, BL); t.box(-19.6, 4, -10.6, 0.8, 5, 21, A); t.mat('dark').box(12, 3, -5, 9, 9, 10, S0, S1, 1);
    t.mat('metal').tube([14, 8, 0], [56, 27, 0], 3.2, S1, 16, 2.4); t.tube([14, 8, 0], [34, 17, 0], 4.2, S2, 16, 3.6); t.tube([52, 25.2, 0], [59, 28.4, 0], 4, S0, 14); t.tube([14, 13, 0], [30, 20, 0], 1.6, S3, 10); t.mat('plate'); fan(t, -10, 11, 9, 0.1);
    return { lights: [[50, 12, 70, 90, 0xffc08a, 0.7]], h: 38, piv: [52, 8, 54] };
  },
  heavy(m, e, W, D, A){
    slab(m, W, D);
    const t = hall(m, 6, 28, 92, 64, 31, A, { step: 15, c: S2, cl: W1, cd: S1, rf: S0 });
    gate(m, e, 27, 93, 50, 24); winS(m, e, 11, 11, 93.6, 2, 4, 7, 2.6); winS(m, e, 83, 11, 93.6, 2, 4, 7, 2.6); winW(m, e, 4.4, 11, 36, 3, 5, 6, 8); winW(m, e, 4.4, 22, 36, 4, 5, 3, 8, 0xff9a50);
    // rozsuwany dach nad linią montażową: żar pieca w szczelinie
    for (const s of [0, 1]) m.box(12 + s*42, t, 36, 38, 4, 44, S1, W0, 1.2); e.box(49.6, t+0.6, 38, 5, 0.6, 40, 0xff7020); for (const s of [0, 1]) for (let z = 40; z < 78; z += 9) m.mat('dark').box(14 + s*42, t+4, z, 34, 0.8, 1.6, S0); m.mat('paint').box(16, t+4.2, 42, 10, 0.5, 32, BL).box(78, t+4.2, 42, 10, 0.5, 32, BL); m.mat('plate');
    // suwnica bramowa z ładunkiem
    for (const x of [2.6, 98]) { m.beam([x, 1.8, 97], [x, 46, 90], 3, HZ); m.beam([x, 1.8, 84], [x, 46, 90], 2.2, HZ); } m.beam([1, 47, 90], [103, 47, 90], 4, HZ); m.box(46, 42, 85, 13, 7, 10, S1, S2, 0.6); m.mat('metal'); for (const x of [49, 56]) m.beam([x, 42, 90], [x, 34, 90], 0.6, S3); m.mat('plate').box(45, 30.6, 87, 15, 3.6, 7, W1, W2, 0.4);
    for (const x of [14, 90]){ m.mat('metal').cyl(x, t, 33, 5.4, 30, S1, 16, 4.4, DK); m.mat('paint').cyl(x, t+22, 33, 5, 3.4, 0xb8382a, 16, 4.8); m.mat('metal').cyl(x, t+8, 33, 5.6, 1, S3, 16); } m.mat('plate').box(30, 1.8, 6, 44, 12, 16, S1, S0, 1); for (const x of [39, 52, 65]) fan(m, x, 13.8, 14, 5); pipe(m, [[74, 9, 13], [88, 9, 13], [88, 9, 27]], 2.2); pipe(m, [[30, 9, 13], [16, 9, 13], [16, 9, 27]], 2.2);
    return { lights: [[52, 16, 108, 150, 0xff8a40, 1.3], [52, 44, 60, 110, 0xff7a30, 0.7]], smoke: [[14, 65, 33], [90, 65, 33]], h: 68 };
  },
  // SILOS: betonowa studnia, głowica wystaje z rozsuniętej klapy, obok kratownica z czerwonym światłem
  silo(m, e, W, D, A){
    slab(m, W, D);
    m.mat('conc').cyl(56, 1.8, 54, 42, 6, CD, 32, 39, CN); m.mat('plate').cyl(56, 7.8, 54, 30, 5, S1, 32, 28, DK); for (let i = 0; i < 24; i++){ const a = i*0.2618; m.mat('dark').at(56 + Math.cos(a)*34, 7.6, 54 + Math.sin(a)*34, -a).box(-2, 0, -4.3, 4, 0.7, 8.6, i % 2 ? DK : HZ).end(); }
    m.mat('plate'); for (const s of [-1, 1]){ m.loft([[56+s*17, 26], [56+s*38, 32], [56+s*40, 54], [56+s*38, 76], [56+s*17, 82]], 11, 17, 0.95, S2, S1, 56+s*30, 54); m.mat('paint').box(56 + s*30 - 5, 17, 44, 10, 0.5, 20, A); m.mat('plate'); }
    m.mat('dark').cyl(56, 11.6, 54, 15, 1.6, S0, 24, 15, DK); e.cyl(56, 13, 54, 13.6, 0.3, 0xff5a24, 24);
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
  const m = new MB().mat('plate'), e = new MB(2.6), t = new MB().mat('plate'), meta = fn(m, e, d.fp[0]*CELL, d.fp[1]*CELL, parseInt(d.col.slice(1), 16), t) || {};
  return cache[type] = { lit: m.geometry(), glow: e.empty ? null : e.geometry(), tur: t.empty ? null : t.geometry(), piv: meta.piv || null, lights: meta.lights || [], smoke: meta.smoke || [], h: meta.h || 30, dish: meta.dish || null };
}

/* ------------------------------ JEDNOSTKI -------------------------------
   Przodem do +x. Kadłub i WIEŻA to osobne siatki; wieża ma początek układu
   w osi obrotu, a `piv` mówi, gdzie ta oś siedzi na kadłubie. Barwa strony jest
   w kolorach bryły: gracz stalowo-niebieski, wróg grafit z karminem.          */
const TEAM = {
  p: { main: 0x74796f, lite: 0x8f9386, dark: 0x454b4f, team: 0x1a5cbc, teamL: 0x4a94ea, mark: 0x6cc0ff, helm: 0x3a72ba, cloth: 0x5f6a70 },
  e: { main: 0x5a5052, lite: 0x75696b, dark: 0x332c2e, team: 0xae1f16, teamL: 0xe04a3c, mark: 0xff6252, helm: 0xb0342a, cloth: 0x63483f },
};
const GUN = 0x23272c, TRK = 0x25241f, LAMP = 0xfff0c8;
// gąsienica: pas o ściętym profilu, koła na zewnątrz, płyty osłony u góry; s = strona (−1/+1)
function track(m, T, x0, x1, zc, w, h, n, s, skirt = true){
  const L = x1 - x0, zo = zc + s*w/2;
  m.mat('rubber').prism([[x0+h*0.42, 0], [x1-h*0.55, 0], [x1, h*0.46], [x1-h*0.12, h*0.86], [x1-h*0.5, h], [x0+h*0.4, h], [x0, h*0.6], [x0+h*0.06, h*0.34]], zc-w/2, zc+w/2, TRK, 0x33312b);
  m.mat('metal'); for (let i = 0; i <= Math.round(L/2.2); i++){ const x = x0 + h*0.4 + i*(L - h*0.95)/Math.round(L/2.2); m.box(x-0.35, h-0.1, zc-w/2-0.15, 0.7, 0.45, w+0.3, 0x3d3a33); } for (const [a, b] of [[0.9, 0.62], [0.72, 0.32], [0.98, 0.9]]) m.box(x1-h*(1-a)*1.4-0.5, h*b*0.7, zc-w/2-0.2, 0.8, 0.8, w+0.4, 0x3d3a33);
  for (let i = 0; i < n; i++){ const x = x0 + h*0.62 + i*(L - h*1.3)/(n-1), r = i === 0 || i === n-1 ? h*0.30 : h*0.35, y = i === 0 || i === n-1 ? h*0.52 : h*0.37; m.mat('dark').tube([x, y, zo-s*0.4], [x, y, zo+s*0.5], r, 0x4a4b49, 12, r, 0x6b6c68); m.mat('metal').tube([x, y, zo], [x, y, zo+s*0.85], r*0.36, S3, 8); }
  if (skirt){ m.mat('paint'); const k = Math.max(2, Math.round(L/8)); for (let i = 0; i < k; i++) m.box(x0+0.6 + i*(L-2.4)/k, h*0.56, zo + (s > 0 ? 0.2 : -1), (L-2.4)/k-0.5, h*0.52, 0.8, i % 2 ? T.main : T.lite); }
}
const wheel = (m, x, z, r, w, s) => { m.mat('rubber').tube([x, r, z-s*w/2], [x, r, z+s*w/2], r, 0x1d1c1a, 14, r*0.96, 0x26241f); m.mat('metal').tube([x, r, z+s*w/2-0.1], [x, r, z+s*(w/2+0.3)], r*0.52, S3, 10, r*0.42); m.mat('dark').tube([x, r, z+s*w/2], [x, r, z+s*(w/2+0.6)], r*0.18, S0, 6); };
const lamps = (m, e, x, y, z, w = 1.6, h = 1.2) => { for (const s of [-1, 1]){ m.mat('dark').box(x-0.8, y-0.3, s*z-w/2-0.3, 1.2, h+0.6, w+0.6, S0); e.box(x+0.2, y, s*z-w/2, 0.4, h, w, LAMP); } };
const tails = (e, x, y, z) => { for (const s of [-1, 1]) e.box(x-0.3, y, s*z-0.8, 0.3, 0.9, 1.6, 0xff4030); };
const ant = (m, x, y, z, h, lean = -2) => { m.mat('metal').tube([x, y, z], [x+lean, y+h, z], 0.22, S3, 5, 0.1); };
function body(m, T, e, rocket){
  // nogi (osobno, bo maszerują), tułów w kamizelce, hełm z wizjerem, plecak
  for (const s of [-1, 1]){ m.leg(s); m.mat('cloth').tube([0.1, 5.9, s*1.45], [0.3, 3.0, s*1.55], 1.35, T.cloth, 8, 1.1); m.tube([0.3, 3.1, s*1.55], [-0.1, 0.9, s*1.55], 1.05, T.cloth, 8, 0.85); m.mat('rubber').box(-1.1, 0, s*1.55-1, 3.1, 1.3, 2, GUN, GUN, 0.2); m.mat('paint').box(0.7, 2.6, s*1.55-0.9, 0.9, 1.5, 1.8, T.dark, T.dark, 0.2); } m.leg(0);
  m.mat('cloth').loft([[-1.5, -2.4], [1.4, -2.4], [1.9, 0], [1.4, 2.4], [-1.5, 2.4]], 5.4, 7, 1.08, T.cloth); m.mat('paint').loft([[-1.9, -2.7], [1.7, -2.7], [2.4, 0], [1.7, 2.7], [-1.9, 2.7]], 6.8, 9.6, 0.94, T.main, T.lite); m.box(1.5, 7.2, -1.7, 1, 1.9, 3.4, T.team, T.teamL, 0.2);
  for (const s of [-1, 1]) m.ball(-0.1, 9.1, s*3.2, 1.45, T.team, 8, 5, 0.85); m.box(-3.9, 6.2, -1.8, 2.1, 3.7, 3.6, T.dark, T.main, 0.3); m.mat('metal').tube([-3.4, 9.6, 1], [-3.9, 14.2, 1], 0.14, S3, 4);
  m.mat('paint').ball(0.1, 11.4, 0, 1.95, T.helm, 12, 8, 0.96); m.cyl(0.1, 10.4, 0, 2.15, 0.7, T.dark, 12); e.box(1.55, 10.9, -1.15, 0.55, 0.9, 2.3, T.mark);
  if (rocket){ m.mat('cloth').tube([0, 8.9, 3.1], [1.8, 8.4, 3.9], 0.85, T.cloth, 6).tube([1.8, 8.4, 3.9], [2.6, 10, 3.4], 0.8, T.cloth, 6).tube([0, 8.9, -3.1], [2.6, 7.7, -1.4], 0.85, T.cloth, 6).tube([2.6, 7.7, -1.4], [4.4, 9.8, 2.6], 0.75, T.cloth, 6); }
  else { m.mat('cloth').tube([0, 8.8, 3.1], [1.6, 6.6, 3.6], 0.85, T.cloth, 6).tube([1.6, 6.6, 3.6], [3, 7, 2.4], 0.75, T.cloth, 6).tube([0, 8.8, -3.1], [2.4, 6.8, -1.9], 0.85, T.cloth, 6).tube([2.4, 6.8, -1.9], [5, 7.4, 1.4], 0.75, T.cloth, 6); }
}
const UNIT3 = {
  inf(m, T, e){ body(m, T, e, false); m.mat('metal').box(0.8, 6.6, 1.5, 5, 1.5, 1.1, GUN, 0x353b42); m.tube([5.6, 7.5, 2.05], [9, 7.6, 2.05], 0.34, GUN, 6); m.box(2.9, 5.2, 1.65, 1, 1.6, 0.8, GUN); m.box(2.2, 8, 1.7, 2, 0.8, 0.7, S1); m.box(-1.2, 6.5, 1.6, 2, 1.1, 0.9, 0x353b42); },
  rkt(m, T, e){ body(m, T, e, true); m.mat('metal').tube([-5.6, 10.6, 3.2], [7, 11.3, 3.2], 1.25, 0x3f464a, 10); m.tube([6.4, 11.25, 3.2], [8.2, 11.35, 3.2], 1.7, T.team, 10, 1.9, DK); m.tube([-6.8, 10.5, 3.2], [-5.4, 10.6, 3.2], 1.9, GUN, 10, 1.4); m.box(0.6, 12, 2.9, 2.4, 1.5, 0.9, S1); e.box(8.25, 10.8, 2.7, 0.3, 1.1, 1.1, 0xffb060); },
  // SNAJPER: długi karabin z lunetą i dwójnogiem, na plecach siatka maskująca w barwie strony
  snip(m, T, e){ body(m, T, e, false); m.mat('metal').tube([0.6, 7.7, 2.05], [6, 7.8, 2.05], 0.62, 0x353b42, 7); m.tube([6, 7.8, 2.05], [15.5, 8, 2.05], 0.36, GUN, 7); m.tube([15.2, 8, 2.05], [17, 8.05, 2.05], 0.62, GUN, 7); m.tube([1.6, 9.2, 2.05], [4.8, 9.3, 2.05], 0.55, S1, 8, 0.7); e.box(4.85, 8.9, 1.7, 0.3, 0.8, 0.7, T.mark); for (const s of [-1, 1]) m.beam([10, 7.8, 2.05], [11.4, 4.4, 2.05 + s*1.6], 0.3, S1);
    m.mat('cloth').box(-4.5, 5, -2.9, 0.8, 6.4, 5.8, T.team, T.dark, 0.2); m.cyl(0.1, 11.2, 0, 2.7, 0.4, T.dark, 12); for (const s of [-1, 1]) m.beam([-3.9, 10.6, s*2.4], [-5.4, 4.4, s*3.2], 0.7, T.cloth); },
  // MIOTACZ: dwie butle na plecach, gruba lanca i palnik, który widać z daleka
  ogn(m, T, e){ body(m, T, e, false); m.mat('paint'); for (const s of [-1, 1]){ m.cyl(-4.6, 5.2, s*1.65, 1.55, 6.6, 0xc4672a, 12); m.ball(-4.6, 11.9, s*1.65, 1.5, 0xc4672a, 10, 5, 0.7); m.mat('dark').cyl(-4.6, 7.8, s*1.65, 1.7, 0.6, S0, 12); m.mat('paint'); } m.mat('metal').tube([-4, 12.2, 0], [-1.6, 11.6, 2.6], 0.4, S1, 6).tube([-3.8, 5.6, 2.4], [2, 6.4, 3], 0.45, S0, 6);
    m.tube([0.8, 7, 2.05], [9.4, 7.5, 2.05], 0.85, 0x3f464a, 9); m.tube([9.2, 7.5, 2.05], [11.6, 7.6, 2.05], 1.25, GUN, 10, 1.5); m.box(2.8, 5, 1.6, 1, 2, 0.9, GUN); e.ball(12, 7.6, 2.05, 0.95, 0xff8a30, 8, 5); m.mat('paint').box(1.9, 10, -1.6, 0.8, 1.2, 3.2, T.dark); },
  // MEDYK: biały hełm i plecak z krzyżem; krzyż w barwie strony, nie czerwony
  med(m, T, e){ body(m, T, e, false); m.mat('paint').ball(0.1, 11.5, 0, 2.12, 0xe9e7dd, 12, 8, 0.96); m.box(-6.4, 5.2, -2.9, 3, 5.8, 5.8, 0xe9e7dd, 0xf6f4ec, 0.3); m.box(-6.7, 6.2, -0.7, 0.5, 3.8, 1.4, T.team); m.box(-6.7, 7.4, -1.9, 0.5, 1.4, 3.8, T.team); m.box(-6.2, 11, -0.7, 2.6, 0.25, 1.4, T.team); m.box(-5.6, 11, -1.9, 1.4, 0.25, 3.8, T.team);
    m.box(2.2, 4.2, 1.6, 3.6, 2.6, 2, 0xe9e7dd, T.team, 0.2); e.box(3.4, 6.9, 2.2, 1.2, 0.5, 0.8, 0x7dffa8); },
  /* ŚMIGŁOWIEC: kadłub ze szklaną kabiną, belka ogonowa, skrzydełka z wyrzutniami.
     „Wieżą" jest tu WIRNIK — scena kręci nim zamiast obracać go za celem.          */
  heli(m, T, e, t){
    m.mat('paint').loft([[-9, -3.4], [6, -3.8], [12, -2], [12, 2], [6, 3.8], [-9, 3.4]], 1.6, 7.4, 0.78, T.main, T.lite); m.prism([[-10, 7.2], [5, 7.2], [2, 10.2], [-8, 10.2]], -2.4, 2.4, T.dark, T.main);
    m.mat('glass').prism([[4.4, 5], [13.2, 4], [11.6, 6.4], [6.4, 9.4], [3.4, 9.2]], -2.5, 2.5, 0x1d3444, 0x35586e); m.mat('paint').tube([-8, 6, 0], [-27, 8, 0], 2.2, T.main, 10, 1); m.prism([[-29, 7], [-25, 7], [-28, 15.5], [-31, 15.5]], -0.5, 0.5, T.team, T.teamL); m.box(-27, 7.4, -5.4, 3, 0.5, 10.8, T.dark, T.team);
    m.mat('metal').tube([-28.6, 11.4, 0.6], [-28.6, 11.4, 1.6], 0.6, S2, 8); m.box(-29, 7.6, 1.5, 0.8, 7.6, 0.3, S1); m.box(-32.4, 11, 1.5, 7.6, 0.8, 0.3, S1);
    for (const s of [-1, 1]){ m.mat('paint').box(-4, 4.4, s*6.4 - 3.2, 5, 0.8, 6.4, T.team, T.teamL); m.mat('dark').tube([-4.4, 3.4, s*8.4], [4, 3.4, s*8.4], 1.7, S0, 10); m.mat('metal').tube([4, 3.4, s*8.4], [4.6, 3.4, s*8.4], 1.3, 0xb8382a, 8); m.mat('metal').tube([-7, 0.2, s*3.8], [8, 0.2, s*3.8], 0.45, S1, 6); m.beam([-4, 0.2, s*3.8], [-3, 2.4, s*2.6], 0.5, S1).beam([5, 0.2, s*3.8], [4, 2.4, s*2.6], 0.5, S1); e.box(-2, 4.6, s*9.7 - 0.3, 1.4, 0.9, 0.6, T.mark); }
    m.mat('metal').tube([9, 1.6, 0], [15.4, 0.9, 0], 0.7, GUN, 8); e.box(12.6, 3, -0.7, 0.5, 0.9, 1.4, LAMP); e.box(-31.2, 15.2, -0.4, 0.9, 0.8, 0.8, 0xff4030);
    t.mat('metal').cyl(0, -1.4, 0, 0.8, 2.4, S2, 8); t.cyl(0, 0.6, 0, 1.7, 0.7, S1, 10); for (let i = 0; i < 4; i++) t.at(0, 0, 0, i*1.5708).box(1, 0.8, -0.95, 21, 0.28, 1.9, 0x3a3f44, 0x5a6066).box(20, 0.82, -0.95, 2.4, 0.3, 1.9, HZ).end();
    return { piv: [-2, 11.2] }; },
  tank(m, T, e, t){
    for (const s of [-1, 1]) track(m, T, -13.5, 13.5, s*6.3, 4.4, 5.6, 6, s);
    m.mat('paint').prism([[-12.6, 3], [11.6, 3], [14, 5.2], [7.6, 8.2], [-12, 8.2], [-13.2, 6.4]], -4.7, 4.7, T.main, T.lite); for (const s of [-1, 1]) m.box(-13, 6, s*6.5 - 2.4, 25.5, 0.7, 4.8, T.dark, T.main, 0.15);
    m.mat('dark').box(-12, 8.2, -4, 6.4, 0.7, 8, S0); for (let i = 0; i < 4; i++) m.mat('metal').box(-11.4 + i*1.5, 8.7, -3.5, 0.6, 0.5, 7, S2); m.mat('dark').tube([-13.4, 5.4, -3], [-14.6, 5.4, -3], 0.9, S0, 8).tube([-13.4, 5.4, 3], [-14.6, 5.4, 3], 0.9, S0, 8);
    m.mat('paint').quad([13.1, 5.75, -4.5], [13.1, 5.75, -1.6], [8.4, 8.0, -1.6], [8.4, 8.0, -4.5], T.team, [5, 0, 0]).quad([13.1, 5.75, 1.6], [13.1, 5.75, 4.5], [8.4, 8.0, 4.5], [8.4, 8.0, 1.6], T.team, [5, 0, 0]); lamps(m, e, 13.4, 5.7, 6.4, 1.6, 1.1); tails(e, -13.6, 5.6, 6.2);
    // wieża: klin z przodu, kosz z tyłu, działo z hamulcem
    t.mat('dark').cyl(0, 0, 0, 5, 0.6, S0, 18); t.mat('paint').loft([[-8, -4.4], [2.4, -5.6], [7.4, -2.6], [7.4, 2.6], [2.4, 5.6], [-8, 4.4]], 0.5, 4.8, 0.76, T.main, T.lite, -0.6, 0); t.box(-6.4, 4.75, -3.1, 4, 0.4, 6.2, T.team); for (const s of [-1, 1]) t.box(1.4, 1.2, s*4.6 - 0.6, 5, 2.3, 1.2, T.dark, T.team, 0.3);
    t.mat('dark').box(-11, 1, -3.8, 3, 2.6, 7.6, S0, T.cloth, 0.2); t.box(6, 1.2, -1.9, 2.6, 2.8, 3.8, T.dark, T.main, 0.4); t.mat('metal').tube([7, 2.6, 0], [21, 3.0, 0], 0.95, GUN, 12, 0.85); t.tube([11, 2.7, 0], [15, 2.85, 0], 1.35, 0x3a4046, 12); t.tube([19.4, 2.95, 0], [22, 3.05, 0], 1.45, GUN, 12, 1.3);
    t.mat('plate').cyl(-1.4, 4.7, 2, 1.7, 0.9, T.dark, 12, 1.5); t.cyl(-1, 4.7, -2, 1.3, 1.2, T.dark, 10); t.mat('metal').tube([-0.4, 6.2, 2], [4.2, 6.5, 2], 0.3, GUN, 6); t.box(-1.8, 5.6, 1.5, 2, 1, 1, GUN); ant(t, -6.6, 4.6, 3, 9); ant(t, -6.6, 4.6, -3, 6);
    return { piv: [-0.8, 8.2] }; },
  lazik(m, T, e, t){
    for (const x of [-6.6, 6.6]) for (const s of [-1, 1]) wheel(m, x, s*5.1, 2.9, 2.6, s);
    m.mat('paint').prism([[-10, 3.4], [9.4, 3.4], [10.8, 5], [6.4, 6.8], [-9.6, 7.2], [-10.8, 5.6]], -3.8, 3.8, T.main, T.lite); for (const x of [-6.6, 6.6]) for (const s of [-1, 1]) m.box(x-3.3, 5.7, s*5 - 1.6, 6.6, 0.8, 3.2, T.team, T.team, 0.2);
    m.prism([[-3.4, 6.9], [4.4, 6.7], [2.6, 10.2], [-2.8, 10.2]], -3.4, 3.4, T.lite, T.team); m.mat('glass').quad([4.35, 7.1, -2.9], [4.35, 7.1, 2.9], [2.85, 9.8, 2.6], [2.85, 9.8, -2.6], 0x1d3444, [0, 8, 0]); for (const s of [-1, 1]) m.quad([-2.2, 7.6, s*3.5], [3, 7.6, s*3.5], [2, 9.5, s*3.5], [-1.9, 9.5, s*3.5], 0x1d3444, [0, 8, 0]);
    m.mat('dark').tube([10.6, 3.8, -3.6], [10.6, 3.8, 3.6], 0.6, S0, 8); m.beam([10.6, 3.8, -2], [9.8, 6, -2], 0.6, S0); m.beam([10.6, 3.8, 2], [9.8, 6, 2], 0.6, S0); m.mat('rubber').tube([-10.6, 7.2, 0], [-9.2, 7.2, 0], 2.3, 0x1d1c1a, 12, 2.3, S2); m.mat('paint').box(-8.4, 7, -3.3, 2.6, 2.2, 2.2, 0x5c6b46).box(-8.4, 7, 1, 2.6, 2.2, 2.2, 0x5c6b46); lamps(m, e, 10.4, 4.7, 2.8, 1.5, 1.1); tails(e, -10.8, 4.8, 3); ant(m, -8, 7, -3, 9);
    t.mat('plate').cyl(0, 0, 0, 2, 0.9, S1, 12); t.mat('paint').box(0.4, 0.8, -2, 0.7, 2.6, 4, T.main, T.team, 0.2); t.mat('metal').box(-1.8, 1.2, -0.7, 3.4, 1.5, 1.4, GUN); for (const z of [-0.55, 0.55]) t.tube([1.2, 2, z], [8.4, 2.3, z], 0.36, GUN, 7); t.mat('dark').box(-1.4, 0.9, 0.9, 1.8, 1.6, 1.2, 0x5c6b46);
    return { piv: [-0.4, 10.2] }; },
  arty(m, T, e, t){
    for (const s of [-1, 1]) track(m, T, -13, 12, s*5.6, 3.8, 4.8, 6, s, false);
    m.mat('paint').prism([[-12, 2.8], [10.6, 2.8], [12.8, 4.6], [6, 7.4], [-12.4, 7.4]], -4.4, 4.4, T.main, T.lite); for (const s of [-1, 1]) m.box(-12.4, 5, s*5.8 - 2.1, 24, 0.7, 4.2, T.dark, T.team, 0.15); m.mat('dark').box(3, 7.4, -3.6, 4, 0.6, 3, S0); for (const s of [-1, 1]) m.beam([-12.4, 5, s*3], [-17, 0.8, s*4], 1.3, S1); m.box(-18, 0, -5.4, 1.6, 2.4, 10.8, S1, S2, 0.2); lamps(m, e, 12.2, 5, 5, 1.4, 1.1); tails(e, -12.6, 5.2, 4);
    t.mat('dark').cyl(0, 0, 0, 5, 0.6, S0, 16); t.mat('paint').loft([[-8, -5], [5, -5], [7.6, -3], [7.6, 3], [5, 5], [-8, 5]], 0.5, 7.4, 0.86, T.main, T.lite, -1, 0); t.box(-6.4, 7.35, -4, 3.4, 0.4, 8, T.team); for (const s of [-1, 1]) t.box(-6, 2.4, s*4.6 - 0.5, 8, 3, 1, T.dark, T.team, 0.3); t.mat('dark').box(6, 2, -2.2, 3, 4, 4.4, T.dark, T.main, 0.5);
    t.mat('metal').tube([6.6, 4.6, 0], [23, 12.6, 0], 1.25, GUN, 12, 1); t.tube([7, 4.9, 0], [14, 8.3, 0], 1.8, 0x3a4046, 12, 1.6); t.tube([21.4, 11.8, 0], [24.6, 13.4, 0], 1.75, GUN, 12); t.tube([8, 7, 0], [14.6, 10.2, 0], 0.6, S3, 8); t.mat('plate').cyl(-2, 7.4, 2.4, 1.5, 0.8, T.dark, 10); ant(t, -6.8, 7.4, -3.4, 8);
    return { piv: [-3.6, 7.4] }; },
  // ciężarówka konwoju: bez broni, z plandeką — cel do przechwycenia, nie przeciwnik
  ciez(m, T, e){
    for (const x of [-8.6, -3.6, 7]) for (const s of [-1, 1]) wheel(m, x, s*4.7, 2.3, 2.2, s); m.mat('dark').box(-11.4, 2.6, -3.6, 23, 1.4, 7.2, S0);
    m.mat('paint').box(-11.6, 4, -4.6, 14.4, 2.2, 9.2, T.dark, T.main); m.mat('cloth'); for (let i = 0; i < 6; i++){ const a0 = Math.PI*i/6, a1 = Math.PI*(i+1)/6; m.quad([-11.4, 6.2+Math.sin(a0)*6.4, -Math.cos(a0)*4.6], [2.6, 6.2+Math.sin(a0)*6.4, -Math.cos(a0)*4.6], [2.6, 6.2+Math.sin(a1)*6.4, -Math.cos(a1)*4.6], [-11.4, 6.2+Math.sin(a1)*6.4, -Math.cos(a1)*4.6], 0x7d7857, [-4, 6, 0]); m.tri([-11.4, 6.2, 0], [-11.4, 6.2+Math.sin(a0)*6.4, -Math.cos(a0)*4.6], [-11.4, 6.2+Math.sin(a1)*6.4, -Math.cos(a1)*4.6], 0x5f5b41, [0, 8, 0]); }
    m.mat('paint').prism([[3.6, 3.6], [11, 3.6], [11.4, 6.6], [9, 7.2], [7.8, 11], [3.6, 11]], -4.2, 4.2, T.main, T.team); m.mat('glass').quad([9.1, 7.4, -3.7], [9.1, 7.4, 3.7], [8, 10.6, 3.5], [8, 10.6, -3.5], 0x1d3444, [0, 8, 0]); lamps(m, e, 11.2, 4.8, 3, 1.4, 1.1); tails(e, -11.6, 4.6, 3.4); e.box(4.6, 11, -0.6, 1.2, 0.6, 1.2, 0xffb030); },
  kolos(m, T, e, t){
    for (const s of [-1, 1]){ track(m, T, -21, -1.4, s*9.2, 6, 7.4, 4, s); track(m, T, 1.4, 21, s*9.2, 6, 7.4, 4, s); }
    m.mat('paint').prism([[-19.6, 4], [17.6, 4], [21.4, 7], [14, 11.4], [-18.6, 11.4], [-20.6, 8.6]], -6.8, 6.8, T.main, T.lite); for (const s of [-1, 1]){ m.box(-20.6, 7.6, s*9.4 - 3.2, 19, 1, 6.4, T.dark, T.main, 0.3); m.box(1.6, 7.6, s*9.4 - 3.2, 18.6, 1, 6.4, T.dark, T.main, 0.3); m.box(-19, 8.6, s*9.4 - 2.4, 8, 0.4, 4.8, T.team); m.box(9, 8.6, s*9.4 - 2.4, 8, 0.4, 4.8, T.team); }
    m.quad([20.3, 7.7, -6.4], [20.3, 7.7, -2.4], [14.8, 10.95, -2.4], [14.8, 10.95, -6.4], T.team, [5, 0, 0]).quad([20.3, 7.7, 2.4], [20.3, 7.7, 6.4], [14.8, 10.95, 6.4], [14.8, 10.95, 2.4], T.team, [5, 0, 0]); m.mat('dark').box(-18.4, 11.4, -5.8, 7.4, 1, 11.6, S0); for (let i = 0; i < 4; i++) m.mat('metal').box(-17.8 + i*1.8, 12.2, -5.2, 0.8, 0.5, 10.4, S2); for (const s of [-1, 1]) m.mat('metal').tube([-19, 10, s*5], [-20.4, 16, s*5], 1, S1, 10, 1, DK); lamps(m, e, 20.6, 7, 9.2, 2.6, 1.8); tails(e, -20.9, 7.4, 8.6); for (const z of [-3.2, 0, 3.2]) e.box(21, 5.6, z-0.7, 0.4, 1.1, 1.4, T.mark);
    // wieża z dwoma działami i wyrzutniami po bokach
    t.mat('dark').cyl(0, 0, 0, 7.4, 0.8, S0, 22); t.mat('paint').loft([[-11.6, -6.4], [4, -8], [10.6, -5], [10.6, 5], [4, 8], [-11.6, 6.4]], 0.6, 7.6, 0.78, T.main, T.lite, -1, 0); t.box(-9.4, 7.55, -4.4, 5.4, 0.5, 8.8, T.team); t.mat('dark').box(8.4, 1.8, -5.2, 4, 4.6, 10.4, T.dark, T.main, 0.6);
    t.mat('metal'); for (const s of [-1, 1]){ t.tube([11, 4.2, s*3], [29, 4.8, s*3], 1.45, GUN, 14, 1.3); t.tube([13.4, 4.3, s*3], [19.6, 4.5, s*3], 2, 0x3a4046, 14); t.tube([26.6, 4.7, s*3], [30.4, 4.85, s*3], 2.1, GUN, 14, 1.9); }
    for (const s of [-1, 1]){ t.mat('paint').box(-7, 3.4, s*10 - 2.4, 11, 5.6, 4.8, T.main, T.team, 0.4); t.mat('dark'); for (const y of [4.4, 6.6]) for (const z of [-1.1, 1.1]) t.tube([3.8, y, s*10 + z], [4.6, y, s*10 + z], 0.8, DK, 8, 0.8, 0xb8382a); }
    t.mat('plate').cyl(-3, 7.6, 3, 2.3, 1.2, T.dark, 14, 2); t.cyl(1.6, 7.6, -3, 1.7, 1.8, T.dark, 12); t.mat('metal').tube([-2, 9.4, 3], [4, 9.8, 3], 0.42, GUN, 7); t.cyl(-8.6, 8, 0, 0.7, 3, S3, 8); t.mat('plate').box(-9.4, 10.6, -2.6, 1, 2.4, 5.2, S2, S3, 0.2); ant(t, -10, 7.4, 4.6, 12); ant(t, -10, 7.4, -4.6, 8);
    return { piv: [-1.6, 11.4] }; },
};
// wysokość (pod pasek zdrowia) i wylot lufy [w przód, w górę] każdego typu
export const UNIT_DIM = { inf: [14, 9.2, 7.6], rkt: [14, 8.4, 11.3], tank: [20, 21, 11.2], lazik: [15, 8.2, 12.4], arty: [21, 21, 20.6], kolos: [27, 29, 16.2], ciez: [15, 11, 8], snip: [14, 17, 8], ogn: [14, 12, 7.6], med: [14, 6, 7], heli: [16, 14, 3] };
const ucache = {};
export function unitModel(type, side){
  const k = type + side; if (ucache[k]) return ucache[k];
  const m = new MB(), e = new MB(2.0), t = new MB(), r = UNIT3[type](m, TEAM[side], e, t) || {};
  return ucache[k] = { lit: m.geometry(), glow: e.geometry(), tur: t.empty ? null : t.geometry(), piv: r.piv || null };
}
// harvester: opancerzona wywrotka z walcem na przedzie; skrzynia pełna bursztynu, gdy wiezie rudę
const hcache = {};
export function harvModel(loaded){
  const k = loaded ? 1 : 0; if (hcache[k]) return hcache[k];
  const m = new MB(), T = TEAM.p;
  for (const x of [-7.4, -2.2, 5]) for (const s of [-1, 1]) wheel(m, x, s*4.5, 2.5, 2.4, s);
  m.mat('dark').box(-9.6, 2.8, -3.4, 19, 1.6, 6.8, S0); m.mat('paint').box(-10, 4.4, -4.8, 13.4, 5.6, 9.6, W1, loaded ? 0xd9962a : DK, -0.9); m.box(-9, 6, 5, 11.4, 1.6, 0.6, T.team); m.box(-9, 6, -5.6, 11.4, 1.6, 0.6, T.team); m.mat('dark'); for (const x of [-7.6, -3.6, 0.4]) m.box(x, 4.4, -5.6, 1, 5.8, 11.2, S1, S2, -0.3);
  if (loaded){ m.mat('ore'); for (let i = 0; i < 9; i++) m.rock(-8.4 + (i % 3)*4.4, 10, -3 + ((i/3) | 0)*3, 2.3, i % 2 ? 0xf0a828 : 0xc87a14, i, 0.8, 5, 4); }
  m.mat('paint').prism([[3.6, 4.4], [9.4, 4.4], [9.8, 6.4], [8.2, 10.6], [3.6, 10.6]], -3.8, 3.8, W2, T.team); m.mat('glass').quad([9.75, 6.8, -3.2], [9.75, 6.8, 3.2], [8.4, 10.1, 3], [8.4, 10.1, -3], 0x1d3444, [5, 7, 0]); m.quad([4.6, 7.4, 3.9], [8, 7.4, 3.9], [7.4, 9.8, 3.9], [4.6, 9.8, 3.9], 0x1d3444, [5, 7, 0]);
  m.mat('metal').tube([12, 2.2, -4.6], [12, 2.2, 4.6], 1.9, S2, 10); for (let i = 0; i < 5; i++) m.box(10, 1.6, -4.4 + i*2, 4, 1.2, 0.7, HZ); m.beam([9.4, 4.4, -3.4], [12, 2.6, -4], 1, S1).beam([9.4, 4.4, 3.4], [12, 2.6, 4], 1, S1);
  return hcache[k] = m.geometry();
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
export function planeModel(side){
  if (_air[side]) return _air[side];
  const T = TEAM[side], m = new MB(), e = new MB(3);
  m.mat('paint').tube([-24, 0, 0], [6, 0.4, 0], 3.4, T.main, 16, 3.6).tube([6, 0.4, 0], [22, 0, 0], 3.6, T.main, 16, 1.9).tube([22, 0, 0], [33, -0.6, 0], 1.9, T.dark, 14, 0.12);
  m.mat('glass').ball(12, 2.6, 0, 2.5, 0x1c3040, 14, 10, 1.05); m.mat('paint').box(-6, 2.6, -1.4, 16, 1.8, 2.8, T.main, T.lite, 0.6);
  for (const s of [-1, 1]){
    m.tube([-26, -0.6, s*3.6], [2, -0.6, s*4], 2.3, T.dark, 12, 2.6, DK); m.mat('dark').tube([-29, -0.6, s*3.6], [-25.6, -0.6, s*3.6], 1.9, S0, 12, 2.3); m.mat('paint');
    const wing = (y, col, mid) => m.quad([9, y, s*5], [-13, y, s*5], [-20, y-0.4, s*36], [-12, y-0.4, s*36], col, mid); wing(0.6, T.lite, [-6, -6, s*18]); wing(-0.6, T.dark, [-6, 6, s*18]); m.quad([9, -0.6, s*5], [9, 0.6, s*5], [-12, 0.2, s*36], [-12, -1, s*36], T.main, [-12, 0, s*16]); m.quad([-15.4, 0.9, s*24], [-13, 0.9, s*18], [-2.6, 0.9, s*18], [-7, 0.9, s*24], T.team, [-9, -4, s*20]);
    m.quad([-20, 0.5, s*4], [-28, 0.5, s*4], [-34, 0.5, s*15], [-28, 0.5, s*15], T.lite, [-26, -5, s*9]); m.quad([-20, -0.3, s*4], [-28, -0.3, s*4], [-34, -0.3, s*15], [-28, -0.3, s*15], T.dark, [-26, 5, s*9]);
    for (const q of [0.3, -0.3]) m.quad([-14, 1.6, s*3.4 + q], [-27, 1.6, s*3.4 + q], [-33, 14, s*6.4 + q], [-26, 14, s*6.4 + q], T.team, [-24, 6, s*4 - q*20]);
    m.mat('metal'); for (const z of [14, 21]) m.tube([-10, -2.4, s*z], [3, -2.4, s*z], 0.9, WH, 8, 0.8).tube([3, -2.4, s*z], [6, -2.4, s*z], 0.8, 0xb8382a, 8, 0.1); m.mat('paint');
    e.box(-18, -0.6, s*36 - 0.6, 2.4, 1.4, 1.2, side === 'p' ? 0x70d0ff : 0xff5040); e.tube([-31, -0.6, s*3.6], [-28.6, -0.6, s*3.6], 0.7, 0xffb060, 10, 1.7);
  }
  return _air[side] = { lit: m.geometry(), glow: e.geometry() };
}
export function paraModel(){
  if (_air.para) return _air.para;
  const m = new MB(), e = new MB(1); body(m, TEAM.p, e, false); chute(m, 27, 13.5, 8, 0xd8e2ea, 0x3f7fd0); for (let i = 0; i < 6; i++){ const a = i*1.047; m.beam([Math.cos(a)*1.6, 9.6, Math.sin(a)*2.4], [Math.cos(a)*12.8, 27, Math.sin(a)*12.8], 0.28, 0xcfd6d8); }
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
let _hglow;
export function harvGlow(){
  if (_hglow) return _hglow;
  const e = new MB(2.4); for (const z of [-3, 1.6]) e.box(9.9, 4.9, z, 0.4, 1.1, 1.4, LAMP); e.box(5.2, 10.7, -0.7, 1.4, 1.1, 1.4, 0xffa820);
  return _hglow = e.geometry();
}

/* ------------------------- OBIEKTY TERENU (instancje) -------------------
   Drzewo to pień i kilkanaście KART z kępą liści (TEX.leaf). Normalne kart
   patrzą od środka korony, więc korona cieniuje się jak kula, a nie jak plik
   papierowych prostokątów.                                                   */
function leafGeo(list){
  const p = [], n = [], u = [], c = [], q = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const k of list){
    const N = new THREE.Vector3(...k.d).normalize(); a.set(0, 1, 0).cross(N); if (a.lengthSq() < 0.01) a.set(1, 0, 0); a.normalize(); b.copy(N).cross(a); const cr = Math.cos(k.r || 0), sr = Math.sin(k.r || 0);
    const X = a.clone().multiplyScalar(cr).addScaledVector(b, sr), Y = b.clone().multiplyScalar(cr).addScaledVector(a, -sr), V = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [new THREE.Vector3(...k.o).addScaledVector(X, s*k.w/2).addScaledVector(Y, t*k.h/2), s, t]);
    for (const i of [0, 1, 2, 0, 2, 3]){ const [P, s, t] = V[i]; p.push(P.x, P.y, P.z); q.copy(P).sub(k.c).normalize(); if (q.y < -0.2) q.y = -0.2; n.push(q.x, q.y, q.z); u.push(k.pine*0.5 + (s*0.5 + 0.5)*0.5, t*0.5 + 0.5); const v = k.v*(0.72 + 0.28*Math.min(1, P.y/k.top)); _c.set(k.col); c.push(_c.r*v, _c.g*v, _c.b*v); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
// korona liściasta: kilka brył listowia, a nie jedna kula — stąd poszarpana sylwetka
function crown(R, H, n, col, sd, lobes = 5){
  const L = []; let s = sd; const r = () => { s = (s*16807) % 2147483647; return s/2147483647; }; for (let i = 0; i < 9; i++) r();
  for (let l = 0; l < lobes; l++){ const la = l*2.4 + r()*0.7, lq = l ? R*(0.42 + r()*0.16) : 0, C = new THREE.Vector3(Math.cos(la)*lq, H + (l ? (r() - 0.55)*R*0.5 : R*0.42), Math.sin(la)*lq), q = R*(l ? 0.46 + r()*0.16 : 0.6), G = C.clone().multiplyScalar(0.45).add(new THREE.Vector3(0, H*0.55 - R*0.1, 0));
    for (let i = 0; i < n; i++){ const y = 1 - 2*(i + 0.5)/n, a = i*2.39996 + l, w = Math.sqrt(1 - y*y), d = [Math.cos(a)*w, y*0.8 + 0.3, Math.sin(a)*w], k = q*(0.55 + 0.3*r()); L.push({ o: [C.x + d[0]*k, C.y + y*q*0.6, C.z + d[2]*k], d: [d[0] + r() - 0.5, d[1], d[2] + r() - 0.5], c: G, w: q*(1.35 + r()*0.5), h: q*(1.35 + r()*0.5), r: r()*6.28, v: 0.72 + r()*0.5 + 0.12*(C.y - H)/R, col, pine: 0, top: H + R }); } }
  return L;
}
function pineL(col){ const L = [], C = new THREE.Vector3(0, 10, 0); for (let t = 0; t < 6; t++){ const y = 6 + t*4.6, R = 9.4 - t*1.42, n = 6 - (t > 3 ? 1 : 0); for (let i = 0; i < n; i++){ const a = i*6.283/n + t*0.7, s = [Math.cos(a), Math.sin(a)]; L.push({ o: [s[0]*R*0.46, y, s[1]*R*0.46], d: [s[0]*0.62, 1, s[1]*0.62], c: C, w: R*1.05, h: R*1.12, r: 3.1416, v: 0.72 + t*0.09, col, pine: 1, top: 32 }); } }
  for (const a of [0, 1.05, 2.09]) L.push({ o: [0, 31.6, 0], d: [Math.cos(a), 0.05, Math.sin(a)], c: C, w: 4.6, h: 8.4, r: 3.1416, v: 1.3, col, pine: 1, top: 32 }); return L; }
let _props;
export function propModels(){
  if (_props) return _props;
  const g = fn => { const m = new MB(); fn(m); return m.geometry(); };
  return _props = {
    pine: { lit: g(m => m.mat('stone').cyl(0, 0, 0, 1.3, 26, 0x3a2b20, 6, 0.3)), leaf: leafGeo(pineL(0x86a060)) },
    tree: { lit: g(m => { m.mat('stone').cyl(0, 0, 0, 1.7, 12, 0x4a3a2a, 7, 1.1); m.beam([0, 9, 0], [4, 15, 2], 1, 0x4a3a2a).beam([0, 8, 0], [-4, 14, -2], 1, 0x4a3a2a); }), leaf: leafGeo(crown(12, 18, 9, 0x8b9a4a, 11)) },
    bush: { leaf: leafGeo(crown(5.4, 3.0, 6, 0x8d9450, 5, 3)) },
    // spalone drzewo: nagi, czarny pień
    snag: { lit: g(m => { m.mat('stone').cyl(0, 0, 0, 1.6, 17, 0x231d19, 6, 0.6); m.beam([0, 10, 0], [5, 17, 1], 0.8, 0x231d19).beam([0, 8, 0], [-4, 13, -3], 0.8, 0x231d19).beam([0, 13, 0], [-1, 20, 3], 0.6, 0x231d19); }) },
    rock: { lit: g(m => { m.mat('stone').rock(0, 1.8, 0, 6, 0x8b8374, 1, 0.72); m.rock(4.4, 0.8, 2.4, 3.2, 0x776f62, 4, 0.7); m.rock(-3.8, 0.6, 3.4, 2.3, 0x776f62, 9, 0.7); }) },
    cliff: { lit: g(m => { m.mat('stone').rock(0, 4, 0, 11, 0x857c6e, 3, 1.05, 9, 6); m.rock(8, 2, 4, 6.4, 0x776f62, 7, 0.9); m.rock(-7, 1.4, 5, 5.4, 0x8b8374, 12, 0.8); m.rock(-3, 9, -3, 5, 0x918878, 5, 0.9); }) },
    hedge: { lit: g(m => { m.mat('metal'); for (const [a, b] of [[[-5, 0, -4], [5, 8.6, 4]], [[5, 0, -4], [-5, 8.6, 4]], [[0, 0, 5.6], [0, 8.6, -5.6]]]) m.beam(a, b, 1.5, RU); m.mat('conc').box(-6.4, 0, -5, 3, 1.4, 3, CD).box(3.6, 0, -5, 3, 1.4, 3, CD); }) },
    bags: { lit: g(m => bags(m, 0, 8, 15, 8, 3.6, 5.8, 0, 3)) },
    // jersey: betonowe zapory; drut: kozły z zasiekami
    jersey: { lit: g(m => { m.mat('conc'); for (const [z, a] of [[-9.6, 0.1], [0, -0.06], [9.8, 0.16]]) m.at(0, 0, z, a).prism([[-2.8, 0], [2.8, 0], [1.4, 2.6], [1, 7], [-1, 7], [-1.4, 2.6]], -4.5, 4.5, CD, CN).end(); m.mat('dark').box(-1.2, 5, -4, 0.5, 1.4, 8, HZ); }) },
    wire: { lit: g(m => { for (const x of [-11, 0, 11]){ m.mat('stone').beam([x-2.4, 0, -2.4], [x+2.4, 5, 2.4], 0.8, 0x5c4638).beam([x-2.4, 0, 2.4], [x+2.4, 5, -2.4], 0.8, 0x5c4638); } m.mat('metal'); let q = null; for (let i = 0; i <= 44; i++){ const a = i*0.9, P = [-12 + i*0.545, 3 + Math.sin(a)*2.4, Math.cos(a)*2.4]; if (q) m.beam(q, P, 0.26, S3); q = P; } }) },
    wreck: { lit: g(m => { const T = { main: 0x3a332c, lite: 0x463d34, dark: 0x1f1b18, team: 0x5a3a26 }; for (const s of [-1, 1]) track(m, T, -13, 13, s*6.2, 4.2, 5, 5, s, s > 0); m.mat('dark').prism([[-12, 2.6], [11, 2.6], [13, 4.6], [7, 7.4], [-12, 7.4]], -4.6, 4.6, 0x342d27, 0x3d342c); m.at(-2, 7.2, 2, 0.7).loft([[-7, -4.4], [2, -5.2], [7, -2.6], [7, 2.6], [2, 5.2], [-7, 4.4]], 0, 4.2, 0.76, 0x2e2822, 0x3a322a); m.mat('metal').tube([6, 2.2, 0], [18, 0.4, 0], 0.9, 0x1c1916, 10).end(); }) },
    /* RUDA TO UPRAWA: metalowa kuweta z czterema świecącymi korytami, w których
       rosną kryształy. Scena stawia ich tyle, ile żyła ma zasobów.              */
    plot: { lit: g(m => { m.mat('conc').box(-24, 0, -24, 48, 1.2, 48, CD, 0x4c4a45, 0.4); m.mat('dark').box(-21, 1.2, -21, 42, 0.5, 42, S0, 0x2a2521); m.mat('plate'); for (const [x, z, w, d] of [[-23, -23, 46, 2.6], [-23, 20.4, 46, 2.6], [-23, -23, 2.6, 46], [20.4, -23, 2.6, 46]]) m.box(x, 1.2, z, w, 2, d, S2, S3, 0.3); for (const [x, z] of [[-23.4, -23.4], [18.8, -23.4], [-23.4, 18.8], [18.8, 18.8]]) m.box(x, 1.2, z, 4.6, 4.2, 4.6, W0, W2, 0.5); pipe(m, [[-22, 4.4, -18], [-22, 4.4, 18]], 0.7); pipe(m, [[22, 4.4, -18], [22, 4.4, 18]], 0.7); }) },
    plotGlow: (() => { const e = new MB(1.5); for (let i = 0; i < 4; i++) e.box(-19, 1.75, -18 + i*11, 38, 0.3, 2.6, 0xb8741a); for (const [x, z] of [[-22, -22], [20.2, -22], [-22, 20.2], [20.2, 20.2]]) e.box(x, 5.4, z, 1.8, 1, 1.8, 0xffc24a); return e.geometry(); })(),
    shard: g(m => { m.mat('ore'); const cr = (x, z, r, h, tx, tz) => { const n = 6, P = (i, k, y) => [x + tx*y + Math.cos(i*1.0472)*r*k, y, z + tz*y + Math.sin(i*1.0472)*r*k], c = [x + tx*h*0.4, h*0.4, z + tz*h*0.4]; for (let i = 0; i < n; i++){ m.quad(P(i, 0.8, 0), P(i+1, 0.8, 0), P(i+1, 1, h*0.62), P(i, 1, h*0.62), i % 2 ? 0xe89a20 : 0xd07c10, c); m.tri(P(i, 1, h*0.62), P(i+1, 1, h*0.62), [x + tx*h, h, z + tz*h], i % 2 ? 0xffd070 : 0xffb63c, c); } }; cr(0, 0, 2.2, 12, 0.03, 0.02); cr(2.7, 1.1, 1.3, 6.4, 0.28, 0.1); cr(-2.1, -1.7, 1.2, 5.2, -0.3, -0.16); cr(-0.8, 2.4, 1.0, 4.4, -0.1, 0.34); }),
    gem: g(m => { m.mat('ore'); const cr = (x, z, r, h, tx, tz) => { const n = 6, P = (i, k, y) => [x + tx*y + Math.cos(i*1.0472)*r*k, y, z + tz*y + Math.sin(i*1.0472)*r*k], c = [x + tx*h*0.4, h*0.4, z + tz*h*0.4]; for (let i = 0; i < n; i++){ m.quad(P(i, 0.8, 0), P(i+1, 0.8, 0), P(i+1, 1, h*0.62), P(i, 1, h*0.62), i % 2 ? 0x9a4cf0 : 0x7a2fd8, c); m.tri(P(i, 1, h*0.62), P(i+1, 1, h*0.62), [x + tx*h, h, z + tz*h], i % 2 ? 0xe2b8ff : 0xc48aff, c); } }; cr(0, 0, 2.2, 12, 0.03, 0.02); cr(2.7, 1.1, 1.3, 6.4, 0.28, 0.1); cr(-2.1, -1.7, 1.2, 5.2, -0.3, -0.16); cr(-0.8, 2.4, 1.0, 4.4, -0.1, 0.34); }),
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
    for (const x of [-37, 35]) for (const z of [-15, 13]){ m.mat('plate').box(x-1, 6, z-1, 4, 6, 4, W0, W1, 0.4); e.box(x, 12, z, 2, 2, 2, 0x4de8f0); } return [[0, 14, 0, 90, 0x7de8f0, 0.7]]; },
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
  const m = new MB(), e = new MB(2.6), lights = (OBJ3[kind] || OBJ3.sztab)(m, e) || [];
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
const F0 = 0x2a2528, F1 = 0x463e42, F2 = 0x625860, F3 = 0x82777b, F4 = 0xa3979a, FR = 0xb02218;
const fcache = {};
export function fortressModel(half){
  const Hh = Math.max(130, Math.round(half/8)*8); if (fcache[Hh]) return fcache[Hh];
  const m = new MB(), e = new MB(2.8), RED = 0xff5038, L = Hh*2, z0 = -Hh, x1 = 196, lights = [], smoke = [], fires = [], guns = []; m.mat('plate');
  const wallX = (x, z, len, d, s) => { m.mat('conc').box(x, 0, z, len, 6, d, F1, F2, 0.6); m.mat('plate').box(x, 6, z + 1.4, len, 20, d - 2.8, F2, F1); m.box(x, 25, z - 0.6, len, 4, d + 1.2, F3, F2, 0.4); for (let q = 6; q < len - 8; q += 17){ m.box(x+q, 4, s > 0 ? z+d-2 : z-1, 5, 22, 3.4, F1, F3, 0.7); m.box(x+q, 29, z + (s > 0 ? d-4 : 0), 9, 4.4, 4, F3, F4, 0.5); } };
  const wallZ = (x, z, len, d, s) => { m.mat('conc').box(x, 0, z, d, 6, len, F1, F2, 0.6); m.mat('plate').box(x + 1.4, 6, z, d - 2.8, 20, len, F2, F1); m.box(x - 0.6, 25, z, d + 1.2, 4, len, F3, F2, 0.4); for (let q = 6; q < len - 8; q += 17){ m.box(s < 0 ? x-1.6 : x+d-2, 4, z+q, 3.4, 22, 5, F1, F3, 0.7); m.box(x + (s < 0 ? 0 : d-4), 29, z+q, 4, 4.4, 9, F3, F4, 0.5); e.box(s < 0 ? x-0.2 : x+d-0.2, 13, z+q+7.4, 0.8, 5, 6.6, RED); } };
  const oct = (cx, cz, r) => { const k = r*0.4142; return [[cx-k, cz-r], [cx+k, cz-r], [cx+r, cz-k], [cx+r, cz+k], [cx+k, cz+r], [cx-k, cz+r], [cx-r, cz+k], [cx-r, cz-k]]; };
  const tower = (cx, cz, gun, R = 22, H = 46) => {
    m.mat('conc').loft(oct(cx, cz, R+3), 0, 8, 0.92, F1, F2, cx, cz); m.mat('plate').loft(oct(cx, cz, R), 8, H-6, 0.86, F2, F2, cx, cz); m.loft(oct(cx, cz, R*0.88), H-6, H-1, 1.16, F3, F2, cx, cz); m.loft(oct(cx, cz, R*1.02), H-1, H+3, 0.97, F4, F1, cx, cz); m.mat('paint').loft(oct(cx, cz, R*0.93), H*0.52, H*0.52+3, 0.985, FR, FR, cx, cz); m.mat('plate');
    for (let i = 0; i < 8; i++){ const a = i*0.7854; m.at(cx + Math.cos(a)*R*0.93, 6, cz + Math.sin(a)*R*0.93, -a).box(-3, 0, -2.4, 6, H-14, 4.8, F1, F3, 1).end(); }
    for (const a of [1.178, 1.963, 2.749, 3.534]) e.at(cx + Math.cos(a)*R*0.93, H*0.34, cz + Math.sin(a)*R*0.93, -a).box(-0.6, 0, -3, 1, 4, 6, RED).end();
    if (gun) guns.push([cx, H+3, cz]); else { m.cyl(cx, H+3, cz, 8, 3, F1, 16, 7); mast(m, e, cx, H+6, cz, 22); }
    lights.push([cx - R, 20, cz + R + 8, 110, 0xff4a36, 0.9]); fires.push([cx, H+2, cz]);
  };
  m.mat('conc').box(0, 0.2, z0, x1, 0.6, L, 0x37322f, 0x4a4440); m.mat('paint'); for (let z = z0 + 40; z < Hh - 40; z += 24) m.box(28, 0.8, z, 3, 0.15, 12, 0x9a7a1c);          // dziedziniec
  wallX(20, z0, x1 - 30, 15, -1); wallZ(x1 - 16, z0 + 20, L - 40, 15, 1); wallX(20, Hh - 15, x1 - 30, 15, 1); wallZ(0, z0 + 24, Hh - 50, 18, -1); wallZ(0, 26, Hh - 50, 18, -1);
  tower(8, z0 + 10, true); tower(x1 - 9, z0 + 10, false, 19, 40); tower(8, Hh - 10, true); tower(x1 - 9, Hh - 10, false, 19, 40);
  // brama: dwie wieżyce, wrota i godło nad nimi
  for (const s of [-1, 1]) tower(6, s*24, false, 13, 50); m.mat('plate').box(-4, 30, -16, 24, 16, 32, F2, F3, 1); m.mat('dark').box(-3, 0, -13, 5, 30, 26, F0); for (let y = 3; y < 28; y += 5) m.mat('metal').box(-4, y, -12.6, 1.4, 1.4, 25.2, F3); for (let y = 0; y < 30; y += 3) m.mat('dark').box(-4.4, y, -0.7, 1.4, 1.6, 1.4, HZ); m.mat('paint').box(-5, 33, -10, 1, 10, 20, FR); m.mat('metal').at(-5.6, 38, 0, 0).prism([[-0.4, -4], [0.4, -4], [0.4, 4], [-0.4, 4]], -1.2, 1.2, 0xe8e4d8).box(-0.5, 0.6, -6.6, 1, 2.4, 13.2, 0xe8e4d8).end(); hazS(m, -4, 28.4, 16, 20); e.box(-5, 28.6, -12, 0.8, 1.2, 24, 0xff7a40);
  // hala z kominami
  { const t = hall(m, 112, -98, 62, 44, 22, FR, { c: F2, cl: F4, cd: F1, rf: F1 }); winS(m, e, 118, 10, -53, 7, 4, 6, 4, RED); for (const [x, z, r, h] of [[158, -84, 7, 44], [140, -86, 6, 34], [124, -84, 5, 26]]){ m.mat('metal').cyl(x, t, z, r, h, F2, 16, r*0.8, DK); m.mat('paint').cyl(x, t+h-9, z, r*0.86, 3.4, FR, 16); smoke.push([x, t + h + 2, z]); e.cyl(x, t+h-0.4, z, r*0.62, 0.6, HOT, 12); } m.mat('plate'); fan(m, 122, t, -66, 6); fan(m, 138, t, -66, 6); fan(m, 154, t, -66, 6); }
  if (Hh > 150){ const t = hall(m, 118, Hh - 74, 52, 38, 18, FR, { c: F2, cl: F4, cd: F1, rf: F1 }); gate(m, e, 132, Hh - 35, 22, 12); ac(m, 124, t, Hh - 66, 12, 10); ac(m, 148, t, Hh - 66, 12, 10); for (const [x, z] of [[96, Hh-58], [96, Hh-44]]){ m.mat('paint').cyl(x, 0.8, z, 6, 16, 0x8a8480, 18, 6, F2).cyl(x, 12, z, 6.2, 2.4, FR, 18); } m.mat('plate'); }
  // donżon: schodkowa bryła z przyporami, godłem i iglicą
  m.mat('conc').box(52, 0, -36, 82, 8, 74, F1, F2, 1); m.mat('plate').box(56, 8, -32, 74, 38, 66, F2, F1, 3); m.box(57, 44, -31, 72, 5, 64, F3, F2, 0.6); m.box(66, 49, -22, 54, 18, 46, F2, F1, 3); m.box(67, 65, -21, 52, 4, 44, F4, F2, 0.6);
  for (let i = 0; i < 6; i++){ m.box(57 + i*13.4, 8, 32, 5, 34, 5, F1, F3, 1.2); m.box(52.6, 8, -30 + i*11.4, 5, 34, 5, F1, F3, 1.2); } for (const y of [16, 27]){ for (let i = 0; i < 5; i++){ e.box(63.6 + i*13.4, y, 32.6, 5, 6, 0.8, RED); e.box(55.6, y, -23.6 + i*11.4, 0.8, 6, 4.4, RED); } }
  m.mat('paint').box(78, 11, 36.4, 11, 30, 1, FR).box(98, 11, 36.4, 11, 30, 1, FR); e.box(90.4, 8, 35, 6, 11, 1, 0xff7a40); winS(m, e, 72, 55, 22, 6, 5, 5, 3, RED); winW(m, e, 68, 55, -12, 4, 5, 5, 4, RED); m.loft(oct(93, 1, 15), 69, 79, 0.8, F3, F2, 93, 1); m.mat('metal').cyl(93, 79, 1, 3, 14, F4, 12, 1.4); mast(m, e, 93, 92, 1, 18); ac(m, 104, 69, 6, 10, 9); fan(m, 76, 69, 10, 5); for (const x of [60, 122]) for (const z of [-28, 26]) mast(m, e, x, 49, z, 14, 0xff3a24);
  lights.push([94, 18, 60, 170, 0xff5a40, 1.2], [40, 30, 0, 220, 0xd9281c, 0.7]); fires.push([94, 70, 0], [130, 28, -76]);
  return fcache[Hh] = { lit: m.geometry(), glow: e.geometry(), lights, smoke, fires, guns, h: 92, half: Hh };
}
// działo baszty (obrotowe): lufy do +x, scena obraca je za celem
let _fg;
export function fortGun(){
  if (_fg) return _fg; const m = new MB(); m.mat('dark').cyl(0, 0, 0, 13, 2, F0, 20); m.mat('plate').loft([[-13, -8], [5, -10], [12, -6], [12, 6], [5, 10], [-13, 8]], 2, 12, 0.76, F2, F3); m.mat('paint').box(-9, 11.9, -5, 6, 0.5, 10, FR); m.mat('metal'); for (const s of [-1, 1]){ m.tube([9, 7, s*3.8], [36, 7.6, s*3.8], 1.9, F0, 14, 1.7); m.tube([11, 7, s*3.8], [20, 7.2, s*3.8], 2.6, F2, 14); m.tube([33, 7.5, s*3.8], [38, 7.7, s*3.8], 2.7, F0, 14); }
  return _fg = m.geometry();
}
// przyczółek: namioty, worki i flaga — skąd wychodzą fale, gdy bastion nie jest celem
let _out;
export function outpostModel(){
  if (_out) return _out;
  const m = new MB(), e = new MB(2.6); bags(m, -10, 0, 34, 42, 1.9, 4.4, 0, 3);
  for (const [x, z] of [[0, -34], [8, 0], [2, 36]]){ m.mat('cloth').prism([[x, 0], [x+30, 0], [x+28, 8], [x+15, 17], [x+2, 8]], z-12, z+12, 0x5a3a36, 0x74463f); m.mat('dark').box(x+10, 0, z+11.8, 10, 10, 0.6, DK); e.box(x+12, 0, z+12.2, 6, 7, 0.5, 0xff6a40); }
  m.mat('metal').cyl(-12, 0, -40, 0.8, 34, 0xb4c0cc, 8); m.mat('cloth').box(-11, 25, -40.2, 13, 8.6, 0.5, FR); box3(m, 42, 0, -10, 14, 8, 10, 0x4b3b33); box3(m, 44, 8, -8, 10, 5, 8, 0x5c4a3a); barrels(m, [[44, 8, 0], [49, 10, 0], [45, 13, 0]], FR); mast(m, e, 40, 0, 22, 34);
  return _out = { lit: m.geometry(), glow: e.geometry(), lights: [[10, 16, 20, 160, 0xd9281c, 1.0]], smoke: [], fires: [], guns: [], h: 36 };
}
