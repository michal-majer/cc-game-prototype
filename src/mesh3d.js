/* =========================================================================
   FRONT — BRYŁY 3D Z KODU

   Każdy obiekt pola to siatka złożona w kodzie z kilku klocków: prostopadłościan,
   walec, stożek, kula, belka. Żadnych plików z modelami. Ściany są PŁASKIE
   (każda ma własną normalną), więc światło łamie się na krawędziach jak na
   makiecie z klocków, a nie rozlewa po zaokrągleniach.

   Jeden obiekt = dwie siatki: OŚWIETLANA (kolor w wierzchołkach, reaguje na
   księżyc, lampy i cień) i ŚWIECĄCA (okna, lampy, żar — kolor ponad biel, żeby
   poświata miała z czego brać).

   Układ: x w prawo (na wschód, ku wrogowi), z ku graczowi (na południe), y w górę.
   Kamera patrzy z południowego zachodu, więc widać dachy oraz ściany południowe
   i zachodnie — okna warto stawiać na nich.
   ========================================================================= */

import * as THREE from '../vendor/three.module.min.js';
import { CELL, B } from './config.js';

const _c = new THREE.Color();
export class MB {
  constructor(gain = 1){ this.p = []; this.n = []; this.c = []; this.gain = gain; }
  _v(a, nx, ny, nz, col){
    _c.set(col);
    this.p.push(a[0], a[1], a[2]); this.n.push(nx, ny, nz); this.c.push(_c.r*this.gain, _c.g*this.gain, _c.b*this.gain);
  }
  tri(a, b, c, col, mid){
    let ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    // `mid` — środek bryły: ściana ma patrzeć OD niego, niezależnie od kolejności punktów
    if (mid && nx*((a[0]+b[0]+c[0])/3 - mid[0]) + ny*((a[1]+b[1]+c[1])/3 - mid[1]) + nz*((a[2]+b[2]+c[2])/3 - mid[2]) < 0){
      const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz;
    }
    this._v(a, nx, ny, nz, col); this._v(b, nx, ny, nz, col); this._v(c, nx, ny, nz, col);
  }
  quad(a, b, c, d, col, mid){ this.tri(a, b, c, col, mid); this.tri(a, c, d, col, mid); }
  // prostopadłościan: narożnik (x,y,z), wymiary w (x) · h (y) · d (z)
  box(x, y, z, w, h, d, col, top){
    const x1 = x+w, y1 = y+h, z1 = z+d, m = [x+w/2, y+h/2, z+d/2];
    this.quad([x,y1,z1], [x1,y1,z1], [x1,y1,z], [x,y1,z], top == null ? col : top, m);
    this.quad([x,y,z1], [x1,y,z1], [x1,y1,z1], [x,y1,z1], col, m);
    this.quad([x1,y,z], [x,y,z], [x,y1,z], [x1,y1,z], col, m);
    this.quad([x1,y,z1], [x1,y,z], [x1,y1,z], [x1,y1,z1], col, m);
    this.quad([x,y,z], [x,y,z1], [x,y1,z1], [x,y1,z], col, m);
    return this;
  }
  // walec / ścięty stożek / ostrosłup (rt = 0): środek podstawy (cx,y,cz)
  cyl(cx, y, cz, r, h, col, seg = 8, rt = r, top){
    const m = [cx, y+h/2, cz], a0 = Math.PI/seg;
    for (let i = 0; i < seg; i++){
      const a = a0 + i*6.2832/seg, b = a0 + (i+1)*6.2832/seg;
      const p0 = [cx+Math.cos(a)*r, y, cz+Math.sin(a)*r], p1 = [cx+Math.cos(b)*r, y, cz+Math.sin(b)*r];
      const q0 = [cx+Math.cos(a)*rt, y+h, cz+Math.sin(a)*rt], q1 = [cx+Math.cos(b)*rt, y+h, cz+Math.sin(b)*rt];
      if (rt > 0.01){ this.quad(p0, p1, q1, q0, col, m); this.tri([cx, y+h, cz], q0, q1, top == null ? col : top, [cx, y, cz]); }
      else this.tri(p0, p1, [cx, y+h, cz], col, m);
    }
    return this;
  }
  // kula o płaskich ściankach; sy spłaszcza w pionie
  ball(cx, cy, cz, r, col, seg = 6, rings = 4, sy = 1){
    const m = [cx, cy, cz], P = (i, j) => { const th = j*Math.PI/rings, ph = i*6.2832/seg;
      return [cx + Math.sin(th)*Math.cos(ph)*r, cy + Math.cos(th)*r*sy, cz + Math.sin(th)*Math.sin(ph)*r]; };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++){
      if (j === 0) this.tri(P(i, 0), P(i, 1), P(i+1, 1), col, m);
      else if (j === rings-1) this.tri(P(i, j), P(i, rings), P(i+1, j), col, m);
      else this.quad(P(i, j), P(i, j+1), P(i+1, j+1), P(i+1, j), col, m);
    }
    return this;
  }
  // belka między dwoma punktami (lufa, maszt, zastrzał)
  beam(a, b, t, col){
    const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2], l = Math.hypot(dx, dy, dz) || 1;
    let ux = -dz, uy = 0, uz = dx; let ul = Math.hypot(ux, uz);
    if (ul < 1e-4){ ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;
    const vx = (dy*uz - dz*uy)/l, vy = (dz*ux - dx*uz)/l, vz = (dx*uy - dy*ux)/l, h = t/2;
    const c = (p, s, q) => [p[0] + (ux*s + vx*q)*h, p[1] + (uy*s + vy*q)*h, p[2] + (uz*s + vz*q)*h];
    const m = [(a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2];
    for (const [s0, q0, s1, q1] of [[-1,-1,1,-1], [1,-1,1,1], [1,1,-1,1], [-1,1,-1,-1]])
      this.quad(c(a, s0, q0), c(a, s1, q1), c(b, s1, q1), c(b, s0, q0), col, m);
    this.quad(c(b,-1,-1), c(b,1,-1), c(b,1,1), c(b,-1,1), col, m);
    this.quad(c(a,-1,-1), c(a,1,-1), c(a,1,1), c(a,-1,1), col, m);
    return this;
  }
  get empty(){ return !this.p.length; }
  geometry(){
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

/* ------------------------------ BUDYNKI ---------------------------------
   m — bryła oświetlana, e — elementy świecące. (0,0) to północno-zachodni róg
   śladu, W×D jego rozmiar, A — kolor akcentu z tabeli B (pas na dachu: po nim
   poznaje się typ). Zwraca lampy [x, wysokość, z, zasięg, kolor, siła]
   i kominy [x, wysokość, z].                                               */
const ST = [0x232b34, 0x323d49, 0x445260, 0x586a7b, 0x718699, 0x93a8ba, 0xbccbd8];
const WARM = 0xffc46a, HOT = 0xff8a30;
const slab = (m, W, D) => m.box(2, 0, 2, W-4, 1.6, D-4, 0x4a525a, 0x565f68);
// rząd okien na ścianie południowej (z = zs) albo zachodniej (x = xw)
const winS = (e, x, y, z, n, w, h, gap, col = WARM) => { for (let i = 0; i < n; i++) e.box(x + i*(w+gap), y, z, w, h, 0.5, col); };
const winW = (e, x, y, z, n, w, h, gap, col = WARM) => { for (let i = 0; i < n; i++) e.box(x - 0.5, y, z + i*(w+gap), 0.5, h, w, col); };

const BLD3 = {
  hq(m, e, W, D, A){
    slab(m, W, D);
    m.box(8, 1.6, 34, 88, 20, 60, ST[3], ST[4]);                       // korpus
    m.box(8, 21.6, 34, 88, 2.4, 6, A); m.box(8, 21.6, 88, 88, 2.4, 6, A);
    winS(e, 14, 8, 94, 9, 5, 6, 3.6); winW(e, 8, 8, 40, 6, 5, 6, 3.4);
    e.box(46, 1.6, 94, 12, 11, 0.6, 0xffb050);                         // brama
    m.box(30, 21.6, 40, 44, 34, 36, ST[4], ST[5]);                     // wieża dowodzenia
    for (const y of [28, 38, 48]){ winS(e, 35, y, 76, 5, 5, 5, 2.6); winW(e, 30, y, 44, 4, 5, 5, 2.8); }
    m.box(30, 55.6, 40, 44, 2, 36, A);
    m.box(85, 21.6, 44, 1.4, 40, 1.4, 0xaab6c2); m.box(81, 52, 44.4, 9, 1, 0.6, 0xaab6c2); e.box(84.4, 61.6, 43.4, 2.6, 2.6, 2.6, 0xff4030);
    m.box(15, 21.6, 44, 1.2, 30, 1.2, 0xaab6c2); m.box(16.2, 43.6, 44.3, 12, 7, 0.6, 0x3f8fe0);
    return { lights: [[52, 14, 106, 120, 0xffc98a, 1.0], [20, 30, 60, 90, 0xffd9a8, 0.5]], h: 62 };
  },
  power(m, e, W, D, A){
    slab(m, W, D);
    m.box(6, 1.6, 22, 24, 15, 24, ST[3], ST[4]); m.box(6, 16.6, 22, 24, 1.6, 4, A);
    winS(e, 9, 6, 46, 3, 4, 5, 3, 0xffe08a); winW(e, 6, 6, 26, 3, 4, 5, 3, 0xffe08a);
    m.cyl(39, 1.6, 32, 9, 30, ST[4], 8, 7.5, 0x15191d);                // komin chłodni
    e.cyl(39, 31.2, 32, 5.5, 0.6, HOT, 8);
    m.beam([30, 10, 32], [33, 10, 32], 3, ST[5]);
    return { lights: [[26, 10, 50, 70, 0xffc86a, 0.8], [39, 34, 32, 60, 0xff9a40, 0.6]], smoke: [[39, 33, 32]], h: 32 };
  },
  refinery(m, e, W, D, A){
    slab(m, W, D);
    m.box(8, 1.6, 44, 52, 22, 48, ST[3], ST[4]); m.box(8, 23.6, 44, 52, 2, 5, A); m.box(8, 23.6, 87, 52, 2, 5, A);
    e.box(14, 1.6, 92, 18, 15, 0.6, HOT); winS(e, 38, 8, 92, 3, 5, 6, 3); winW(e, 8, 8, 50, 5, 5, 6, 3);
    m.cyl(20, 23.6, 54, 4, 34, ST[4], 6, 3.4, 0x15191d); e.cyl(20, 57.8, 54, 3, 2.5, 0xffb040, 6, 0.6);
    const tk = THREE.MathUtils.lerp, tc = 0x7fa392;
    m.cyl(80, 1.6, 32, 15, 36, tc, 10, 15, 0x8fb5a3); m.cyl(80, 37.6, 32, 15, 3, tc, 10, 9);
    m.cyl(82, 1.6, 76, 12, 26, tc, 10, 12, 0x8fb5a3); m.cyl(82, 27.6, 76, 12, 2.5, tc, 10, 7);
    m.beam([60, 12, 62], [70, 12, 70], 3, ST[5]); m.beam([66, 26, 40], [50, 22, 50], 2.4, ST[5]);
    e.box(79, 41, 31, 2.4, 2.4, 2.4, 0x7dffb0);
    return { lights: [[24, 12, 104, 110, 0xff9a4a, 1.0], [80, 30, 60, 70, 0xbfffd0, 0.35]], smoke: [[20, 60, 54]], h: 58 };
  },
  barracks(m, e, W, D, A){
    slab(m, W, D);
    m.box(6, 1.6, 18, 40, 9, 28, ST[3]);
    // dach beczkowy z pięciu pasów
    for (let i = 0; i < 5; i++){ const a0 = Math.PI*i/5, a1 = Math.PI*(i+1)/5, z0 = 32 - Math.cos(a0)*14, z1 = 32 - Math.cos(a1)*14, y0 = 10.6 + Math.sin(a0)*9, y1 = 10.6 + Math.sin(a1)*9;
      m.quad([6, y0, z0], [46, y0, z0], [46, y1, z1], [6, y1, z1], i % 2 ? ST[4] : ST[5], [26, 0, 32]); }
    m.box(6, 10.6, 18, 0.6, 9, 28, ST[3]); m.box(45.4, 10.6, 18, 0.6, 9, 28, ST[3]);
    m.box(6, 10.6, 18, 40, 1.2, 2.4, A); m.box(6, 10.6, 43.6, 40, 1.2, 2.4, A);
    e.box(22, 1.6, 46, 8, 8, 0.6, 0xffb050); winS(e, 10, 4.5, 46, 1, 6, 4, 0); winS(e, 36, 4.5, 46, 1, 6, 4, 0); winW(e, 6, 4.5, 24, 2, 6, 4, 6);
    m.box(42, 1.6, 14, 1.2, 26, 1.2, 0xaab6c2); m.box(31, 20, 14.3, 11, 6.5, 0.6, 0x3f8fe0);
    return { lights: [[26, 9, 56, 70, 0xffc98a, 0.8]], h: 22 };
  },
  rocket(m, e, W, D, A){
    slab(m, W, D);
    for (const x of [10, 42]) for (const z of [10, 50]) m.box(x-1, 1.6, z-1, 2, 46, 2, ST[4]);
    for (const y of [14, 28, 42]){ m.box(9, y, 9, 34, 1.4, 1.4, ST[4]); m.box(9, y, 50, 34, 1.4, 1.4, ST[4]); m.box(9, y, 9, 1.4, 1.4, 42, ST[4]); }
    for (const [x, z] of [[18, 22], [34, 22], [26, 38]]){ m.cyl(x, 4, z, 3.6, 30, 0xd6dce2, 6); m.cyl(x, 34, z, 3.6, 9, A, 6, 0); m.box(x-3.6, 6, z-3.6, 7.2, 2.4, 7.2, A); }
    m.box(6, 1.6, 62, 40, 15, 34, ST[3], ST[4]); m.box(6, 16.6, 62, 40, 1.6, 4, A);
    e.box(20, 1.6, 96, 12, 10, 0.6, 0xffb050); winS(e, 10, 7, 96, 1, 5, 5, 0); winS(e, 37, 7, 96, 1, 5, 5, 0); winW(e, 6, 7, 68, 3, 5, 5, 4);
    e.box(8.8, 47.6, 8.8, 2.4, 2.4, 2.4, 0xff4030); e.box(40.8, 47.6, 8.8, 2.4, 2.4, 2.4, 0xff4030);
    return { lights: [[26, 10, 106, 70, 0xffc98a, 0.8], [26, 30, 30, 60, 0xd0b0ff, 0.4]], h: 50 };
  },
  bunker(m, e, W, D, A){
    slab(m, W, D);
    for (let i = 0; i < 14; i++){ const a = i*6.2832/14; m.ball(26 + Math.cos(a)*19, 3.4, 28 + Math.sin(a)*17, 4.2, i % 2 ? 0xa3936c : 0x8d7c58, 5, 3, 0.6); }
    m.cyl(26, 1.6, 28, 13, 9, 0x6b737b, 8, 11, 0x858e96); m.box(18, 10.6, 21, 16, 1.4, 3, A);
    e.box(24, 5.6, 38.6, 9, 1.6, 0.6, 0xffb050); e.box(36.8, 5.6, 24, 0.6, 1.6, 8, 0xffb050);
    m.beam([30, 8, 28], [48, 8.6, 28], 2.6, 0x1c2026); m.box(46, 7, 26.4, 3, 3.2, 3.2, 0x2c323a);
    return { lights: [[30, 8, 40, 50, 0xffd9a0, 0.5]], h: 12, gun: [48, 8.6, 28] };
  },
  rnest(m, e, W, D, A){
    slab(m, W, D);
    for (let i = 0; i < 14; i++){ const a = i*6.2832/14; m.ball(26 + Math.cos(a)*19, 3.4, 28 + Math.sin(a)*17, 4.2, i % 2 ? 0xa3936c : 0x8d7c58, 5, 3, 0.6); }
    m.cyl(26, 1.6, 28, 13, 8, 0x6b737b, 8, 11, 0x858e96);
    m.box(18, 9.6, 22, 22, 8, 12, 0x4b535b, 0x5a636c); m.box(18, 17.6, 22, 22, 1.2, 3, A);
    for (const y of [11.4, 14.6]) for (const z of [24, 29]) e.box(40, y, z, 0.6, 2, 2.6, A);
    return { lights: [[36, 14, 30, 50, 0xd0b0ff, 0.5]], h: 20, gun: [41, 14, 28] };
  },
  workshop(m, e, W, D, A){
    slab(m, W, D);
    m.box(6, 1.6, 12, 92, 17, 34, ST[3], ST[4]); m.box(6, 18.6, 12, 92, 1.6, 4, A); m.box(6, 18.6, 42, 92, 1.6, 4, A);
    e.box(16, 18.9, 20, 22, 0.6, 12, 0xbfe6ff); e.box(64, 18.9, 20, 22, 0.6, 12, 0xbfe6ff);
    e.box(12, 1.6, 46, 30, 12, 0.6, 0xffb050);
    m.box(58, 1.6, 46, 30, 12, 0.8, 0x2a323b); for (let y = 4; y < 13; y += 3) m.box(58, y, 46.6, 30, 0.8, 0.4, 0x3d4752);
    for (let x = 12; x < 42; x += 6) m.box(x, 13.8, 46, 3, 2, 0.8, 0xe8b23a);
    winS(e, 47, 6, 46, 1, 6, 5, 0); winW(e, 6, 7, 18, 4, 5, 5, 2.4);
    return { lights: [[27, 10, 58, 90, 0xffb86a, 1.0], [70, 24, 28, 70, 0xcfe8ff, 0.35]], h: 21 };
  },
  factory(m, e, W, D, A){
    slab(m, W, D);
    m.box(6, 1.6, 26, 92, 24, 68, ST[3], ST[3]);
    // dach pilasty: cztery klinowe połacie ze świetlikami od południa
    for (let i = 0; i < 4; i++){ const z = 26 + i*17;
      m.quad([6, 25.6, z+17], [98, 25.6, z+17], [98, 34, z], [6, 34, z], ST[5], [52, 0, z+8]);
      m.quad([6, 25.6, z], [98, 25.6, z], [98, 34, z], [6, 34, z], ST[2], [52, 100, z+30]);
      e.quad([10, 26.6, z+16.6], [94, 26.6, z+16.6], [94, 29.4, z+13.8], [10, 29.4, z+13.8], 0x9fd8ff, [52, 0, z]);
      m.tri([6, 25.6, z], [6, 25.6, z+17], [6, 34, z], ST[4], [52, 28, z+8]); m.tri([98, 25.6, z], [98, 25.6, z+17], [98, 34, z], ST[4], [52, 28, z+8]); }
    m.box(6, 21, 93, 92, 3, 1.2, A);
    e.box(34, 1.6, 94, 36, 17, 0.6, 0xffb050); for (let x = 34; x < 70; x += 8) m.box(x, 19, 94, 4, 2.2, 0.8, 0xe8b23a);
    winS(e, 10, 8, 94, 3, 5, 6, 3); winS(e, 76, 8, 94, 3, 5, 6, 3); winW(e, 6, 8, 32, 7, 5, 6, 3.6);
    m.cyl(88, 25.6, 34, 5, 34, ST[5], 6, 4.4, 0x15191d);
    return { lights: [[52, 14, 106, 130, 0xffb86a, 1.1], [30, 40, 60, 90, 0xbfe0ff, 0.4]], smoke: [[88, 61, 34]], h: 60 };
  },
  radar(m, e, W, D, A){
    slab(m, W, D);
    m.box(8, 1.6, 62, 36, 15, 34, ST[3], ST[4]); m.box(8, 16.6, 62, 36, 1.6, 4, A);
    winS(e, 13, 7, 96, 4, 5, 5, 2.4, 0x8ff0ff); winW(e, 8, 7, 68, 3, 5, 5, 4, 0x8ff0ff);
    for (const [x, z] of [[18, 22], [34, 22], [18, 38], [34, 38]]) m.beam([x, 1.6, z], [26 + (x-26)*0.3, 40, 30 + (z-30)*0.3], 1.8, ST[4]);
    for (const y of [14, 27]){ const k = 1 - (y/40)*0.7; m.box(26 - 8*k, y, 30 - 8*k, 16*k, 1.2, 16*k, ST[4]); }
    return { lights: [[26, 9, 106, 70, 0x8ff0ff, 0.7], [26, 50, 30, 60, 0x4de8f0, 0.4]], dish: [26, 41, 30], h: 62 };
  },
  reactor(m, e, W, D, A){
    slab(m, W, D);
    m.cyl(52, 1.6, 54, 42, 12, ST[3], 12, 40, ST[4]);
    for (let i = 0; i < 12; i++){ const a = i*0.5236 + 0.26; m.box(52 + Math.cos(a)*40 - 2.5, 9, 54 + Math.sin(a)*40 - 2.5, 5, 3, 5, i % 2 ? 0x16191d : A); }
    m.ball(52, 13.6, 54, 30, ST[5], 10, 5, 0.95);
    for (const a of [1.57, 2.36, 3.14, 0.78]) e.box(52 + Math.cos(a)*41 - 4, 4, 54 + Math.sin(a)*41 - 1, 8, 4, 2, 0xd8ff5a);
    m.cyl(16, 1.6, 22, 7, 26, ST[4], 8, 6, 0x15191d); m.cyl(88, 1.6, 22, 7, 26, ST[4], 8, 6, 0x15191d);
    e.box(50.6, 42, 52.6, 2.8, 2.8, 2.8, 0xfff27a);
    return { lights: [[52, 20, 104, 150, 0xdfff7a, 1.2], [20, 30, 60, 90, 0xfff2a0, 0.5]], smoke: [[16, 29, 22], [88, 29, 22]], h: 46 };
  },
  lab(m, e, W, D, A){
    slab(m, W, D);
    m.box(8, 1.6, 34, 36, 22, 62, ST[4], ST[4]); m.box(8, 23.6, 34, 36, 1.6, 4, A); m.box(8, 23.6, 92, 36, 1.6, 4, A);
    for (let z = 40; z < 90; z += 9) for (let x = 12; x < 40; x += 10) e.box(x, 23.9, z, 8, 0.5, 7, 0xa8f070);
    winS(e, 12, 8, 96, 4, 5, 7, 2.6, 0xc8ff8a); winW(e, 8, 8, 40, 6, 5, 7, 3.6, 0xc8ff8a);
    m.box(37, 23.6, 40, 1.2, 26, 1.2, 0xaab6c2); e.box(36.4, 49.6, 39.4, 2.4, 2.4, 2.4, 0xa8f070);
    return { lights: [[26, 30, 60, 100, 0xb8ff80, 0.8], [26, 10, 106, 60, 0xd8ffb0, 0.5]], h: 50 };
  },
  arty(m, e, W, D, A){
    slab(m, W, D);
    m.cyl(52, 1.6, 54, 38, 1, 0x4a3d2f, 12);
    for (let i = 0; i < 24; i++){ const a = i*6.2832/24; if (a > 5.6 || a < 0.5) continue; m.ball(52 + Math.cos(a)*41, 3.6, 54 + Math.sin(a)*37, 4.6, i % 2 ? 0xa3936c : 0x8d7c58, 5, 3, 0.6); }
    m.box(36, 2.6, 44, 30, 9, 22, ST[3], ST[4]); m.box(36, 11.6, 44, 30, 1.4, 3, A);
    m.beam([54, 11, 55], [100, 34, 55], 6, ST[3]); m.beam([98, 33, 55], [104, 36, 55], 8, 0x1c2026);
    m.box(14, 2.6, 72, 14, 7, 10, 0x6b5a3a, 0x7d6a46);
    for (const x of [70, 76, 82]) m.cyl(x, 2.6, 86, 2.2, 8, 0xc9a227, 6);
    e.box(35, 12, 43, 2.4, 2.4, 2.4, 0xff8a3a);
    return { lights: [[50, 12, 70, 90, 0xffc08a, 0.7]], h: 38, gun: [104, 36, 55] };
  },
  heavy(m, e, W, D, A){
    slab(m, W, D);
    const body = 0x3d5266;
    m.box(6, 1.6, 30, 92, 32, 64, body, 0x4a6078); m.box(6, 33.6, 30, 92, 2, 5, A); m.box(6, 33.6, 89, 92, 2, 5, A);
    for (let x = 14; x < 96; x += 16) m.box(x, 33.6, 35, 2, 1.2, 54, 0x2c3d4d);
    m.box(4, 38, 46, 96, 3, 4, 0xe8b23a); m.box(4, 1.6, 46, 3, 36.4, 4, 0xe8b23a); m.box(97, 1.6, 46, 3, 36.4, 4, 0xe8b23a);
    m.box(42, 36, 44, 12, 5, 8, 0x3a3f46);
    e.box(28, 1.6, 94, 48, 24, 0.6, 0xff7020); for (let x = 28; x < 76; x += 8) m.box(x, 26.4, 94, 4, 2.4, 0.8, 0xe8b23a);
    winS(e, 10, 10, 94, 2, 5, 6, 3); winS(e, 82, 10, 94, 2, 5, 6, 3); winW(e, 6, 10, 36, 6, 5, 6, 4);
    m.cyl(16, 33.6, 40, 5, 34, ST[5], 6, 4.4, 0x15191d); m.cyl(88, 33.6, 40, 5, 34, ST[5], 6, 4.4, 0x15191d);
    return { lights: [[52, 16, 108, 150, 0xff8a40, 1.3], [30, 44, 60, 90, 0xffc08a, 0.4]], smoke: [[16, 69, 40], [88, 69, 40]], h: 68 };
  },
  // SILOS: betonowa studnia, głowica wystaje z otwartej klapy, obok kratownica z czerwonym światłem
  silo(m, e, W, D, A){
    slab(m, W, D);
    m.cyl(56, 1.6, 52, 40, 9, 0x5b6670, 14, 36, 0x3a444d); m.cyl(56, 10.6, 52, 27, 3, 0x7a8792, 14, 26, 0x14181c);
    for (let i = 0; i < 14; i++){ const a = i*0.4488 + 0.22; m.box(56 + Math.cos(a)*33 - 2.5, 10.4, 52 + Math.sin(a)*33 - 2.5, 5, 1.4, 5, i % 2 ? 0x16191d : 0xe8b23a); }
    m.box(18, 10.6, 34, 14, 3, 36, 0x4a5660, 0x5c6974); m.box(80, 10.6, 34, 14, 3, 36, 0x4a5660, 0x5c6974);     // rozsunięta klapa
    m.cyl(56, 12, 52, 11, 34, 0xc9d2d8, 10, 11); m.cyl(56, 24, 52, 11.4, 4, 0x20262c, 10, 11.4); m.cyl(56, 46, 52, 11, 22, A, 10, 0);
    for (const y of [12, 26, 40, 54]) m.box(84, y, 18, 10, 1.4, 10, ST[4]); for (const [x, z] of [[84, 18], [93, 18], [84, 27], [93, 27]]) m.box(x, 1.6, z, 1.4, 56, 1.4, ST[5]);
    m.beam([84, 42, 26], [66, 42, 44], 2, ST[5]); e.box(87.5, 57.6, 21.5, 3, 3, 3, 0xff3a24);
    m.box(8, 1.6, 76, 26, 14, 20, ST[3], ST[4]); m.box(8, 15.6, 76, 26, 1.6, 4, A); winS(e, 12, 6, 96, 3, 5, 5, 2.4, 0xff9a70); winW(e, 8, 6, 79, 2, 5, 5, 3, 0xff9a70);
    return { lights: [[56, 20, 100, 120, 0xff7a50, 1.0], [88, 62, 24, 70, 0xff3a24, 0.7]], h: 70 };
  },
};

const cache = {};
// → { lit, glow (geometrie), lights, smoke, h, dish, gun }
export function buildingModel(type){
  if (cache[type]) return cache[type];
  const d = B[type], fn = BLD3[type]; if (!d || !fn) return null;
  const m = new MB(), e = new MB(2.6), meta = fn(m, e, d.fp[0]*CELL, d.fp[1]*CELL, parseInt(d.col.slice(1), 16)) || {};
  return cache[type] = { lit: m.geometry(), glow: e.empty ? null : e.geometry(), lights: meta.lights || [], smoke: meta.smoke || [], h: meta.h || 30, dish: meta.dish || null, gun: meta.gun || null };
}

/* ------------------------------ JEDNOSTKI -------------------------------
   Przodem do +x. Barwa strony jest w kolorach bryły, więc każda strona ma
   własną siatkę: gracz stalowo-niebieski, wróg ceglasto-czerwony.            */
const TEAM = {
  p: { main: 0x5a7fa6, lite: 0x8fb6dc, dark: 0x2c4058, mark: 0x6cc0ff, helm: 0x86c0f4 },
  e: { main: 0xa2443c, lite: 0xd27468, dark: 0x541f1c, mark: 0xff6252, helm: 0xf46c62 },
};
const GUN = 0x1a1e24, TRK = 0x14181d, LAMP = 0xfff0c8;
const soldier = (m, T, e) => {
  m.box(-1.6, 0, -2.5, 3.2, 3.6, 2.1, GUN); m.box(-1.6, 0, 0.4, 3.2, 3.6, 2.1, 0x232a33);          // nogi
  m.box(-2.4, 3.6, -3, 4.8, 4.6, 6, T.main, T.lite); m.box(-2.1, 7.6, -3.7, 4.2, 1.3, 7.4, T.lite);   // tułów i barki
  m.box(-4.3, 4.2, -2, 2, 4, 4, T.dark);                                                          // plecak
  m.box(-2.3, 8.9, -2.3, 4.6, 3.7, 4.6, T.helm); m.box(-2.8, 8.9, -2.8, 5.6, 0.9, 5.6, T.dark);     // hełm z rondem
  m.box(1.7, 9.9, -1, 0.8, 1.5, 2, 0xd9b08c);
  e.box(2.55, 10.3, -1.5, 0.35, 1.0, 3.0, T.mark); e.box(-4.6, 6.6, -0.8, 0.35, 1.1, 1.6, T.mark);  // wizjer i lampka plecaka
};
/* m — bryła, e — to, co świeci własnym światłem: wizjery i pasy w barwie strony
   (po nich widać z daleka, czyje to wojsko), reflektory pojazdów, czubki anten. */
const UNIT3 = {
  /* Piechur jest PRZERYSOWANY: szerokie barki, duży hełm z rondem, gruba broń.
     W skali pola to kilkanaście pikseli — proporcje „z natury" dają patyczek,
     którego nie odróżnisz od sąsiada ani od rakietowca.                       */
  inf(m, T, e){ soldier(m, T, e);
    m.beam([0.5, 6.4, 3.3], [8.6, 7.2, 3.3], 1.7, GUN); m.box(-0.4, 5.2, 2.6, 2.2, 1.6, 1.4, 0x2a313a); },
  rkt(m, T, e){ soldier(m, T, e); e.box(8.6, 10.7, 2.7, 0.4, 1.6, 1.6, 0xffb060);
    m.beam([-5.4, 10.4, 3.5], [7.2, 11.4, 3.5], 3.3, 0x363d45); m.box(6.8, 10, 2.1, 1.8, 2.9, 2.9, T.mark); m.box(-6.2, 9.4, 2.3, 1.2, 2.2, 2.4, 0x20262d); },
  tank(m, T, e){ for (const z of [-4.9, 3.1]) e.box(11.3, 5.0, z, 0.8, 1.5, 1.8, LAMP);
    e.box(-10.6, 8.45, -5.2, 1.3, 0.3, 10.4, T.mark); e.box(-6.9, 18.7, 2.9, 1, 1, 1, T.mark); e.box(-13.2, 4.2, -4.6, 0.3, 1.1, 1.6, 0xff4030); e.box(-13.2, 4.2, 3.0, 0.3, 1.1, 1.6, 0xff4030); m.box(-13, 0, -8, 26, 5, 4.4, TRK); m.box(-13, 0, 3.6, 26, 5, 4.4, TRK);
    m.box(-12, 2.6, -5.6, 24, 5, 11.2, T.main, T.lite); m.quad([12, 2.6, -5.6], [12, 2.6, 5.6], [10, 7.6, 5.6], [10, 7.6, -5.6], T.dark, [0, 5, 0]);
    m.box(-11, 7.6, -5.6, 5, 0.8, 11.2, T.mark);
    m.box(-5, 7.6, -4.4, 11, 5, 8.8, T.lite, T.lite); m.box(-1.4, 12.6, -1.6, 3.2, 1.2, 3.2, T.dark);
    m.beam([5, 10, 0], [19, 10, 0], 2.8, GUN); m.box(17.3, 8.3, -1.8, 3, 3.6, 3.6, GUN);
    m.beam([-4, 12.6, 3.4], [-6.4, 19, 3.4], 0.6, 0xaab6c2); },
  lazik(m, T, e){ for (const z of [-3.9, 2.5]) e.box(10.0, 4.0, z, 0.5, 1.3, 1.4, LAMP);
    e.box(-9.7, 7.45, -4.1, 1.2, 0.3, 8.2, T.mark); e.box(-10.3, 3.6, -3.6, 0.3, 1, 1.2, 0xff4030); e.box(-10.3, 3.6, 2.4, 0.3, 1, 1.2, 0xff4030); for (const x of [-7, 5]) for (const z of [-6, 3.6]) m.box(x, 0, z, 4.6, 4.6, 2.4, TRK);
    m.box(-10, 2.6, -4.4, 20, 4, 8.8, T.main, T.lite); m.box(-10, 6.6, -4.4, 5, 0.8, 8.8, T.mark);
    m.box(-2.4, 6.6, -3.8, 6, 3.6, 7.6, T.lite); m.box(3.6, 6.8, -3.4, 0.8, 3, 6.8, 0x9fd0ee);
    m.box(-1.2, 10.2, -1.4, 2.8, 2.8, 2.8, T.helm); m.beam([1.6, 10.6, 0], [9.4, 11.6, 0], 1.3, GUN); },
  arty(m, T, e){ e.box(1.95, 6.3, -5.0, 0.3, 1.4, 10.0, T.mark); e.box(-4.2, 7.5, -0.6, 1.2, 0.5, 1.2, 0xffb060); for (const z of [-6.6, 4.2]) m.box(-5, 0, z, 6.6, 6.6, 2.4, TRK);
    m.beam([-14, 1, -3], [-2, 4, -1.4], 1.6, 0x20262d); m.beam([-14, 1, 3], [-2, 4, 1.4], 1.6, 0x20262d);
    m.box(-4, 3.4, -4, 7, 4, 8, T.dark); m.box(0, 3, -5.4, 1.4, 9, 10.8, T.main, T.lite); m.box(1.4, 6, -5.4, 0.5, 2, 10.8, T.mark);
    m.beam([-2, 7, 0], [18, 18, 0], 2.6, 0x3c4651); m.beam([16.6, 17.2, 0], [20, 19.2, 0], 3.6, GUN); },
  // ciężarówka konwoju: bez broni, z plandeką — cel do przechwycenia, nie przeciwnik
  ciez(m, T, e){ for (const x of [-9, -3.5, 6]) for (const z of [-6, 3.8]) m.box(x, 0, z, 4, 4, 2.2, TRK);
    m.box(-11, 2.4, -4.6, 22, 2, 9.2, 0x2a3138); m.box(-11, 4.4, -4.8, 14, 7.6, 9.6, 0x6e6a4e, 0x8a8562); m.box(-11, 12, -3.4, 14, 1.2, 6.8, 0x7c7858);
    m.box(4, 4.4, -4.4, 6.5, 6, 8.8, T.main, T.lite); m.box(9.4, 6.6, -3.8, 0.7, 2.8, 7.6, 0x9fd0ee); m.box(4.4, 10.4, -4.4, 5.6, 0.8, 8.8, T.mark);
    for (const z of [-4.2, 2.8]) e.box(10.6, 4.6, z, 0.5, 1.3, 1.4, LAMP);
    e.box(-11.3, 4.4, -4, 0.3, 1.1, 1.4, 0xff4030); e.box(-11.3, 4.4, 2.6, 0.3, 1.1, 1.4, 0xff4030); e.box(-4.6, 13.2, -0.6, 1.2, 0.5, 1.2, 0xffb030); },
  kolos(m, T, e){ for (const z of [-7.0, 4.4]) e.box(17.6, 5.2, z, 0.9, 1.9, 2.6, LAMP);
    e.box(-16.6, 11.55, -7.6, 1.5, 0.3, 15.2, T.mark); e.box(-9.4, 11.55, -7.6, 1.2, 0.3, 15.2, T.mark); e.box(-9.6, 27.1, 3.8, 1.2, 1.2, 1.2, T.mark);
    e.box(-20.3, 5.4, -6.6, 0.3, 1.4, 2.2, 0xff4030); e.box(-20.3, 5.4, 4.4, 0.3, 1.4, 2.2, 0xff4030); e.box(9.5, 13.4, -5.6, 0.3, 1.2, 11.2, T.mark); m.box(-20, 0, -11, 40, 7, 6, TRK); m.box(-20, 0, 5, 40, 7, 6, TRK);
    m.box(-18.5, 3.6, -8, 37, 7, 16, T.main, T.lite); m.quad([18.5, 3.6, -8], [18.5, 3.6, 8], [15, 10.6, 8], [15, 10.6, -8], T.dark, [0, 6, 0]);
    m.box(-17, 10.6, -8, 6, 0.9, 16, T.mark); m.box(-9.6, 10.6, -8, 2.2, 0.9, 16, T.mark);
    m.box(-17.6, 10.6, -6.4, 2, 6, 2, 0x20262d); m.box(-17.6, 10.6, 4.4, 2, 6, 2, 0x20262d);
    m.box(-8.6, 10.6, -6.4, 18, 8, 12.8, T.lite, T.lite); m.box(-5, 18.6, -3, 6, 1.4, 5, T.dark);
    m.beam([8, 15.6, -3], [26, 15.6, -3], 3.1, GUN); m.beam([8, 15.6, 3], [26, 15.6, 3], 3.1, GUN);
    m.box(24.4, 13.9, -4.7, 3, 3.4, 3.4, GUN); m.box(24.4, 13.9, 1.3, 3, 3.4, 3.4, GUN);
    m.beam([-6, 18.6, 4.4], [-9, 27, 4.4], 0.7, 0xaab6c2); },
};
// wysokość (pod pasek zdrowia) i wylot lufy [w przód, w górę] każdego typu
export const UNIT_DIM = { inf: [13.5, 8.6, 7.2], rkt: [13.5, 7.2, 11.4], tank: [20, 19.5, 10], lazik: [14, 9.6, 11.6], arty: [20, 20, 19.2], kolos: [28, 27, 15.6], ciez: [15, 11, 8] };
const ucache = {};
export function unitModel(type, side){
  const k = type + side; if (ucache[k]) return ucache[k];
  const m = new MB(), e = new MB(2.0); UNIT3[type](m, TEAM[side], e);
  return ucache[k] = { lit: m.geometry(), glow: e.geometry() };
}
// harvester: wywrotka; skrzynia bursztynowa, gdy wiezie rudę
const hcache = {};
export function harvModel(loaded){
  const k = loaded ? 1 : 0; if (hcache[k]) return hcache[k];
  const m = new MB();
  for (const x of [-7, -2, 4]) for (const z of [-5.4, 3.4]) m.box(x, 0, z, 3.4, 3.4, 2, TRK);
  m.box(-8, 2, -4.2, 16, 2, 8.4, 0x3a4450); m.box(-8, 4, -4.2, 10.4, 4.6, 8.4, 0x55616e, loaded ? 0xe0aa2c : 0x20262d);
  m.box(3, 4, -3.6, 5, 5, 7.2, 0x5a7fa6, 0x8fb6dc); m.box(7.6, 5.6, -3, 0.6, 2.6, 6, 0x9fd0ee);
  return hcache[k] = m.geometry();
}
/* ZRZUT: skrzynia z zaopatrzeniem na spadochronie. Trzy siatki — skrzynia,
   zielona lampa-latarnia (żeby dało się ją znaleźć w nocy) i czasza z linkami,
   którą scena chowa po wylądowaniu.                                          */
let _crate;
export function crateModel(){
  if (_crate) return _crate;
  const m = new MB(), e = new MB(2.8), c = new MB();
  m.box(-7, 0, -7, 14, 10, 14, 0x566644, 0x70825a); m.box(-7.4, 0, -1.3, 14.8, 10.4, 2.6, 0x2a3238); m.box(-1.3, 0, -7.4, 2.6, 10.4, 14.8, 0x2a3238);
  m.box(-7.6, 0, -7.6, 15.2, 1.2, 15.2, 0x3a4248);
  e.box(-1.5, 10.4, -1.5, 3, 2.4, 3, 0x58ff96); for (const [x, z] of [[-7.5, -7.5], [6, -7.5], [-7.5, 6], [6, 6]]) e.box(x, 4, z, 1.5, 1.2, 1.5, 0x58ff96);
  c.cyl(0, 30, 0, 17, 8, 0xd9d3bf, 8, 5, 0xf0ead6); c.cyl(0, 28.6, 0, 17.6, 1.6, 0xb8452e, 8, 17.2);
  for (const [x, z] of [[-6.5, -6.5], [6.5, -6.5], [-6.5, 6.5], [6.5, 6.5]]) c.beam([x, 10, z], [x*2.3, 29, z*2.3], 0.5, 0xcfc8b4);
  return _crate = { lit: m.geometry(), glow: e.geometry(), chute: c.geometry() };
}
/* LOTNICTWO I GŁOWICA (rozkazy generała). Samolot leci dziobem do +x, w dwóch
   barwach; skoczek to żołnierz pod czaszą; głowica stoi pionowo, dziobem w dół. */
const _air = {};
export function planeModel(side){
  if (_air[side]) return _air[side];
  const T = TEAM[side], m = new MB(), e = new MB(3);
  m.box(-26, -3, -3.4, 44, 6.4, 6.8, T.main, T.lite); m.cyl(0, 0, 0, 0.1, 0.1, T.main, 4);
  m.quad([18, -3, -3.4], [18, 3.4, -3.4], [32, -0.6, 0], [32, -0.6, 0], T.lite, [18, 0, 0]); m.quad([18, -3, 3.4], [18, 3.4, 3.4], [32, -0.6, 0], [32, -0.6, 0], T.lite, [18, 0, 0]);
  m.quad([18, 3.4, -3.4], [18, 3.4, 3.4], [32, -0.6, 0], [32, -0.6, 0], 0x9fd0ee, [18, -4, 0]);
  for (const s of [-1, 1]){
    m.quad([8, 0, s*3], [-12, 0, s*3], [-20, 0, s*34], [-10, 0, s*34], T.lite, [0, -5, s*15]); m.quad([8, -1, s*3], [-12, -1, s*3], [-20, -1, s*34], [-10, -1, s*34], T.dark, [0, 5, s*15]);
    m.quad([-18, 1, s*3], [-26, 1, s*3], [-32, 1, s*14], [-26, 1, s*14], T.main, [-24, -5, s*8]);
    m.box(-6, -5, s*14 - 2, 12, 3.4, 4, GUN); e.box(-20, -0.4, s*34 - 1, 2, 1.6, 2, side === 'p' ? 0x70d0ff : 0xff5040);
  }
  m.quad([-14, 3, 0.5], [-26, 3, 0.5], [-32, 16, 0.5], [-24, 16, 0.5], T.mark, [-24, 8, -4]); m.quad([-14, 3, -0.5], [-26, 3, -0.5], [-32, 16, -0.5], [-24, 16, -0.5], T.mark, [-24, 8, 4]);
  e.box(-28, -1.6, -2, 2, 4, 4, 0xffb060);
  return _air[side] = { lit: m.geometry(), glow: e.geometry() };
}
export function paraModel(){
  if (_air.para) return _air.para;
  const m = new MB(), T = TEAM.p;
  m.box(-1.6, 0, -2.4, 3.2, 4, 4.8, GUN); m.box(-2, 4, -2.8, 4, 5, 5.6, T.main, T.lite); m.ball(0, 11, 0, 2.2, T.helm, 6, 4);
  m.cyl(0, 27, 0, 13, 6, 0xc8d6e0, 8, 4, 0xe4edf2); m.cyl(0, 26, 0, 13.4, 1.2, T.mark, 8, 13.2);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.beam([x*1.6, 9, z*2], [x*9, 26.5, z*9], 0.45, 0xcfd6d8);
  return _air.para = m.geometry();
}
export function missileModel(){
  if (_air.mis) return _air.mis;
  const m = new MB(), e = new MB(3.4);
  m.cyl(0, 22, 0, 9, 46, 0xc9d2d8, 10, 9); m.cyl(0, 40, 0, 9.4, 5, 0x20262c, 10, 9.4); m.cyl(0, 0, 0, 0.5, 22, 0xe0604a, 10, 9);
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) m.box(x*12 - (x ? 4 : 0.8), 58, z*12 - (z ? 4 : 0.8), x ? 8 : 1.6, 14, z ? 8 : 1.6, 0x4a5660);
  e.cyl(0, 68, 0, 7, 10, 0xffb060, 8, 2);
  return _air.mis = { lit: m.geometry(), glow: e.geometry() };
}
// zawał na drodze: głazy, belki i dwie czerwone lampy; scena rozciąga go na szerokość traktu
let _barr;
export function barricadeModel(){
  if (_barr) return _barr;
  const m = new MB(), e = new MB(2.4);
  for (const [x, z, r] of [[-4, -30, 9], [3, -14, 11], [-2, 2, 10], [4, 18, 11], [-3, 32, 9], [9, -22, 7], [10, 8, 7], [-10, -8, 7], [-9, 24, 7], [0, -40, 6], [1, 41, 6]])
    m.ball(x, r*0.45, z, r, (x + z) % 2 ? 0x6a7178 : 0x5a6168, 5, 3, 0.7);
  m.beam([-8, 2, -36], [10, 10, -20], 2.6, 0x5c4638); m.beam([8, 2, 36], [-10, 11, 16], 2.6, 0x5c4638); m.beam([-11, 3, -6], [11, 9, 8], 2.6, 0x6b5444);
  for (const z of [-38, 38]){ m.box(-1, 0, z - 1, 2, 15, 2, 0x3a4048); e.box(-1.6, 15, z - 1.6, 3.2, 2.6, 3.2, 0xff4030); }
  return _barr = { lit: m.geometry(), glow: e.geometry() };
}
// światła harvestera: reflektory i bursztynowy kogut na kabinie
let _hglow;
export function harvGlow(){
  if (_hglow) return _hglow;
  const e = new MB(2.4);
  for (const z of [-3.2, 1.8]) e.box(8.1, 3.2, z, 0.4, 1.1, 1.4, LAMP);
  e.box(4.8, 9, -0.7, 1.4, 1.1, 1.4, 0xffa820);
  return _hglow = e.geometry();
}

/* ------------------------- OBIEKTY TERENU (instancje) ------------------- */
let _props;
export function propModels(){
  if (_props) return _props;
  const g = fn => { const m = new MB(); fn(m); return m.geometry(); };
  return _props = {
    pine: g(m => { m.cyl(0, 0, 0, 1.6, 7, 0x3a2a1c, 5); m.cyl(0, 5, 0, 9.5, 12, 0x1f4a34, 6, 0); m.cyl(0, 12, 0, 7.4, 11, 0x265a3e, 6, 0); m.cyl(0, 19, 0, 5, 10, 0x2f6b48, 6, 0); }),
    tree: g(m => { m.cyl(0, 0, 0, 1.8, 9, 0x41301f, 5); m.ball(0, 15, 0, 10, 0x2f5a34, 6, 4, 0.82); m.ball(-3, 21, 1.5, 6.6, 0x3f7240, 6, 4, 0.85); m.ball(4, 18, -3, 5.4, 0x356638, 5, 3, 0.85); }),
    bush: g(m => { m.ball(0, 2.6, 0, 5.4, 0x3d6238, 6, 3, 0.7); m.ball(3.4, 2.2, 1.6, 3.6, 0x4c7442, 5, 3, 0.7); }),
    rock: g(m => { m.ball(0, 2.4, 0, 6, 0x767e85, 5, 3, 0.62); m.ball(3.6, 1.6, 2, 3.4, 0x626a71, 5, 3, 0.6); }),
    hedge: g(m => { m.beam([-5, 0, -4], [5, 8, 4], 1.8, 0x5c4638); m.beam([5, 0, -4], [-5, 8, 4], 1.8, 0x5c4638); m.beam([0, 0, 5.6], [0, 8, -5.6], 1.8, 0x6b5444); }),
    bags: g(m => { for (let i = 0; i < 5; i++) m.ball((i-2)*5.6, 2, Math.abs(i-2)*1.8, 3.6, i % 2 ? 0xb09a6a : 0x9a8656, 5, 3, 0.6); for (let i = 0; i < 4; i++) m.ball((i-1.5)*5.6, 4.8, Math.abs(i-1.5)*1.6 + 0.6, 3.2, 0xa8925f, 5, 3, 0.6); }),
    wreck: g(m => { m.box(-12, 0, -7, 24, 4, 4, 0x15120f); m.box(-12, 0, 3, 24, 4, 4, 0x15120f); m.box(-11, 2, -5, 22, 5, 10, 0x2e2822, 0x3a332b);
      m.box(-6, 7, -4, 10, 4, 8, 0x29241f); m.beam([2, 9, 0], [14, 5, 3], 2, 0x15120f); m.box(-9, 7, -2, 4, 0.8, 3, 0x6a4026); }),
    /* RUDA TO UPRAWA: metalowa kuweta z czterema świecącymi korytami, w których
       rosną kryształy. Scena stawia ich tyle, ile żyła ma zasobów — odrasta, więc
       dosłownie rośnie. Kuweta jest oświetlana, koryta i kryształy świecą same. */
    plot: g(m => { m.box(-23, 0, -23, 46, 1.4, 46, 0x1c2228, 0x262e36);
      for (const [x, z, w, d] of [[-23, -23, 46, 2], [-23, 21, 46, 2], [-23, -23, 2, 46], [21, -23, 2, 46]]) m.box(x, 1.4, z, w, 1.6, d, 0x4a5866, 0x66788a);
      for (const [x, z] of [[-22, -22], [19, -22], [-22, 19], [19, 19]]) m.box(x, 3, z, 3, 3.4, 3, 0x586a7b, 0x8296aa); }),
    plotGlow: (() => { const e = new MB(1.5); for (let i = 0; i < 4; i++) e.box(-19, 1.5, -18 + i*11, 38, 0.5, 3.2, 0xb8741a);
      for (const [x, z] of [[-21.4, -21.4], [19.6, -21.4], [-21.4, 19.6], [19.6, 19.6]]) e.box(x, 6.4, z, 1.8, 1.2, 1.8, 0xffc24a); return e.geometry(); })(),
    // kryształ: sześciokątny słup z ostrym wierzchołkiem i dwa mniejsze przy nim; ciemny u podstawy, rozżarzony na czubku
    shard: (() => { const a = new MB(0.55), b = new MB(0.95), c = new MB(1.5);
      a.cyl(0, 0, 0, 2.3, 4.2, 0xa8660e, 6, 2.0); b.cyl(0, 4.2, 0, 2.0, 3.6, 0xf0a828, 6, 1.5); c.cyl(0, 7.8, 0, 1.5, 4.6, 0xffdc78, 6, 0);
      a.cyl(2.6, 0, 1.0, 1.4, 2.6, 0xa8660e, 5, 1.2); c.cyl(2.6, 2.6, 1.0, 1.2, 3.4, 0xffc85a, 5, 0);
      a.cyl(-2.0, 0, -1.6, 1.2, 1.8, 0xa8660e, 5, 1.0); c.cyl(-2.0, 1.8, -1.6, 1.0, 2.6, 0xffc85a, 5, 0);
      for (const o of [b, c]){ a.p.push(...o.p); a.n.push(...o.n); a.c.push(...o.c); }
      return a.geometry(); })(),
    flag: g(m => { m.cyl(0, 0, 0, 7, 1.6, 0x6b737b, 8, 6); m.box(-0.7, 1.6, -0.7, 1.4, 30, 1.4, 0xb4c0cc); m.box(0.7, 22, -0.3, 13, 8.6, 0.6, 0xffffff); }),
  };
}

/* --------------------------- CELE NA DROGACH ----------------------------
   Każdy rodzaj celu to inna budowla, bo każdy daje co innego: mini-sztab
   kredyty, most moc, skład kratki, wieża radar, bateria osłabia ich fale.
   Barwę właściciela niesie osobna flaga (scena), więc bryła jest neutralna.
   (0,0) to maszt flagi; budowla stoi na północ od osi drogi, obok traktu.    */
const OBJ3 = {
  // MINI-SZTAB (na środkowej drodze: WĘZEŁ) — mały sztab polowy: korpus, wieża dowodzenia, maszt
  sztab(m, e){
    m.box(-46, 0, -30, 52, 1.6, 40, 0x4a525a, 0x565f68);
    m.box(-42, 1.6, -26, 44, 15, 30, ST[3], ST[4]); m.box(-42, 16.6, -26, 44, 1.8, 4, 0xe8b23a); m.box(-42, 16.6, 0, 44, 1.8, 4, 0xe8b23a);
    winS(e, -38, 6, 4, 4, 5, 5, 3.4); winW(e, -42, 6, -22, 3, 5, 5, 3.6); e.box(-12, 1.6, 4, 8, 10, 0.6, 0xffb050);
    m.box(-34, 16.6, -20, 22, 16, 18, ST[4], ST[5]); m.box(-34, 32.6, -20, 22, 1.6, 18, 0xe8b23a);
    winS(e, -31, 21, -2, 3, 4, 5, 2.4); winW(e, -34, 21, -17, 2, 5, 5, 3);
    m.box(-6, 16.6, -18, 1.2, 26, 1.2, 0xaab6c2); m.box(-9, 36, -17.8, 7.4, 1, 0.6, 0xaab6c2); e.box(-6.6, 42.6, -18.6, 2.4, 2.4, 2.4, 0xff4030);
    for (let i = 0; i < 8; i++){ const a = 0.5 + i*0.34; m.ball(-20 + Math.cos(a)*34, 2.6, 8 + Math.sin(a)*8, 3.6, i % 2 ? 0xa3936c : 0x8d7c58, 5, 3, 0.6); }
    return [[-18, 12, 16, 110, 0xffc98a, 1.0], [-40, 26, -10, 70, 0xffd9a8, 0.5]]; },
  most(m, e){ m.box(-34, 2.4, -13, 68, 2.4, 26, 0x4a525a, 0x5d666f);                 // pomost
    for (const z of [-13, 11.6]){ m.box(-34, 4.8, z, 68, 5, 1.4, 0x586a7b);
      for (let i = 0; i < 6; i++){ const x = -30 + i*11; m.beam([x, 4.8, z + 0.7], [x + 5.5, 16, z + 0.7], 1.4, 0x718699); m.beam([x + 5.5, 16, z + 0.7], [x + 11, 4.8, z + 0.7], 1.4, 0x718699); }
      m.box(-28, 15.4, z, 56, 1.4, 1.4, 0x93a8ba); }
    for (const x of [-36, 33]){ m.box(x, 0, -15, 3, 4.8, 30, 0x3d444b); e.box(x + 0.4, 6, -15.6, 2.2, 2.2, 2.2, 0x4de8f0); e.box(x + 0.4, 6, 13.4, 2.2, 2.2, 2.2, 0x4de8f0); }
    return [[0, 12, 0, 90, 0x7de8f0, 0.7]]; },
  sklad(m, e){ const C = [0x5a7fa6, 0x8a5a3a, 0x4f7a56, 0x8d7c58];
    [[-26, -16, 0], [-26, -4, 1], [-8, -16, 2], [-17, -10, 3]].forEach(([x, z, i], k) => m.box(x, k === 3 ? 9 : 0, z, 17, 9, 10, C[i], C[(i + 1) % 4]));
    m.box(6, 0, -14, 10, 6, 10, 0x6b5a3a, 0x7d6a46); m.box(8, 6, -12, 6, 5, 6, 0x6b5a3a, 0x7d6a46);
    m.box(-30, 0, 2, 1, 14, 1, 0xaab6c2); e.box(-30.6, 14, 1.4, 2.2, 2.2, 2.2, 0x7dffa0);
    return [[-10, 12, 4, 70, 0xb8ffc0, 0.6]]; },
  wieza(m, e){ for (const [x, z] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) m.beam([x, 0, z], [x*0.45, 44, z*0.45], 1.8, 0x586a7b);
    for (const y of [12, 24, 36]){ const k = 1 - (y/44)*0.55; m.box(-9*k, y, -9*k, 18*k, 1.2, 1.2, 0x718699); m.box(-9*k, y, 9*k - 1.2, 18*k, 1.2, 1.2, 0x718699); m.box(-9*k, y, -9*k, 1.2, 1.2, 18*k, 0x718699); m.box(9*k - 1.2, y, -9*k, 1.2, 1.2, 18*k, 0x718699); }
    m.box(-7, 44, -7, 14, 2, 14, 0x445260, 0x586a7b); m.box(-5, 46, -5, 10, 6, 10, 0x586a7b, 0x718699); winS(e, -4, 47.4, 5, 3, 2, 3, 1, 0xd0b0ff);
    e.box(-1.2, 52, -1.2, 2.4, 2.4, 2.4, 0xc9a2e8);
    return [[0, 50, 0, 110, 0xc9a2e8, 0.8]]; },
  bateria(m, e){ for (let i = 0; i < 16; i++){ const a = i*6.2832/16; if (a < 0.45 || a > 5.85) continue; m.ball(Math.cos(a)*24, 2.8, Math.sin(a)*20, 4, i % 2 ? 0xa3936c : 0x8d7c58, 5, 3, 0.6); }
    m.box(-9, 0, -8, 18, 7, 16, 0x445260, 0x586a7b); m.beam([2, 8, 0], [34, 22, 0], 4.6, 0x323d49); m.beam([32, 21, 0], [37, 23.4, 0], 6.4, 0x1c2026);
    for (const z of [-14, -10]) m.cyl(-16, 0, z, 1.8, 7, 0xc9a227, 6);
    e.box(-10, 7.4, -9, 2.2, 2.2, 2.2, 0xff8a3a);
    return [[0, 10, 6, 80, 0xffb070, 0.7]]; },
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
  const m = new MB(); m.cyl(0, 0, 0, 3, 4, 0x586a7b, 6); m.cyl(0, 4, 0, 5, 7, 0x93a8ba, 10, 17, 0x445260); m.beam([0, 6, 0], [0, 17, 0], 1.2, 0xbccbd8);
  const g = m.geometry(); g.rotateZ(-0.9); return _dish = g;
}
export function beamModel(){
  if (_beam) return _beam;
  // stożek wzdłuż +x: wierzchołek w lampie, rozchyla się i opada ku ziemi; jasność w wierzchołkach gaśnie z odległością
  const m = new MB(), n = 10, L = 1, R0 = 0.012, R1 = 0.16;
  for (let i = 0; i < n; i++){ const a = i*6.2832/n, b = (i + 1)*6.2832/n;
    const p = (t, r) => [0, Math.cos(t)*r, Math.sin(t)*r], q = (t, r) => [L, Math.cos(t)*r, Math.sin(t)*r];
    m.quad(p(a, R0), p(b, R0), q(b, R1), q(a, R1), 0xffffff, [0.5, 0, 0]); }
  const g = m.geometry(), c = g.attributes.color, pos = g.attributes.position;
  for (let i = 0; i < c.count; i++){ const k = 1 - pos.getX(i); c.setXYZ(i, k, k, k); }
  return _beam = g;
}

/* ------------------------------ TWIERDZA --------------------------------
   Czworobok murów z basztami, brama od strony gracza (zachód), donżon i hala
   z kominami. `len` to długość murów wzdłuż z; (0,0) wypada w środku lica
   zachodniego muru, czyli w b.x / b.y bastionu.                             */
const RD = [0x241a1c, 0x34272a, 0x48363a, 0x5e474b, 0x7a5c5e, 0x9a7674];
const fcache = {};
export function fortressModel(half){
  const Hh = Math.max(130, Math.round(half/8)*8); if (fcache[Hh]) return fcache[Hh];
  const m = new MB(), e = new MB(2.8), RED = 0xff5038, L = Hh*2, z0 = -Hh, x1 = 196;
  const lights = [], smoke = [], fires = [];
  const cren = (x, y, z, len, alongX) => { for (let i = 0; i < len - 4; i += 9) alongX ? m.box(x + i, y, z, 5, 4, 3, RD[4]) : m.box(x, y, z + i, 3, 4, 5, RD[4]); };
  const tower = (cx, cz, gun) => {
    m.box(cx - 19, 0, cz - 19, 38, 46, 38, RD[3], RD[4]);
    cren(cx - 19, 46, cz + 16, 38, true); cren(cx - 19, 46, cz - 19, 38, true); cren(cx - 19, 46, cz - 19, 38, false); cren(cx + 16, 46, cz - 19, 38, false);
    for (const y of [16, 30]){ winS(e, cx - 13, y, cz + 19, 3, 5, 6, 5, RED); winW(e, cx - 19, y, cz - 13, 3, 5, 6, 5, RED); }
    if (gun){ m.beam([cx - 8, 50, cz], [cx - 50, 44, cz], 6, RD[2]); m.box(cx - 54, 40, cz - 4.5, 5, 8, 9, 0x140e0f); }
    e.box(cx + 14, 50, cz + 14, 3, 3, 3, 0xff4030);
    lights.push([cx - 20, 20, cz + 28, 110, 0xff4a36, 0.9]); fires.push([cx, 48, cz]);
  };
  m.box(0, 0.2, z0, x1, 0.6, L, 0x2c2325);                                         // dziedziniec
  m.box(0, 0, z0, x1, 24, 16, RD[2], RD[3]); cren(0, 24, z0, x1, true);            // mur północny
  m.box(x1 - 18, 0, z0, 18, 24, L, RD[2], RD[3]);                                  // wschodni
  m.box(0, 0, z0, 20, 24, L, RD[2], RD[3]); cren(0, 24, z0, L, false); cren(17, 24, z0, L, false);   // zachodni: lico do gracza
  m.box(0, 0, Hh - 18, x1, 24, 18, RD[2], RD[3]); cren(0, 24, Hh - 3, x1, true);   // południowy
  winS(e, 34, 10, Hh, 12, 4, 7, 8, RED);
  winW(e, 0, 10, z0 + 50, Math.max(2, Math.floor((L - 100)/14)), 4, 7, 10, RED);
  tower(10, z0 + 10, true); tower(x1 - 9, z0 + 10, false); tower(10, Hh - 10, true); tower(x1 - 9, Hh - 10, false);
  // brama: baszta w połowie zachodniego muru, z emblematem (biały klin przecinający belkę)
  tower(10, 0, true);
  e.cyl(-10, 22, 0, 9, 0.6, 0xa52c28, 10); m.box(-10.4, 20.4, -7, 0.6, 3.2, 14, 0xf0eee6);
  // hala z kominami
  m.box(112, 0, -96, 62, 22, 44, RD[2], RD[3]); winS(e, 117, 9, -52, 7, 5, 6, 3.4, RED);
  for (const [x, z, r, h] of [[160, -84, 7, 62], [140, -90, 6, 52]]){ m.cyl(x, 22, z, r, h, RD[3], 8, r*0.85, 0x140e0f); smoke.push([x, 24 + h, z]); e.box(x - 1.5, 24 + h, z - 1.5, 3, 3, 3, 0xff4030); }
  // donżon
  m.box(56, 0, -30, 76, 60, 64, RD[3], RD[4]);
  cren(56, 60, 31, 76, true); cren(56, 60, -30, 76, true); cren(56, 60, -30, 64, false); cren(129, 60, -30, 64, false);
  for (const y of [20, 34, 46]){ winS(e, 62, y, 34, 7, 5, 7, 4.8, RED); winW(e, 56, y, -24, 6, 5, 7, 4.6, RED); }
  m.box(76, 60, -14, 38, 22, 30, RD[4], RD[5]); e.box(93.5, 84, -0.5, 4, 4, 4, 0xff4030);
  for (const x of [62, 116]){ m.box(x, 20, 34.2, 9, 30, 0.8, 0x9c2620); m.box(x, 48, 34.4, 9, 2, 0.8, 0xd4443a); }
  e.box(87, 0, 34, 14, 12, 0.6, 0xff7a40);
  lights.push([94, 18, 60, 170, 0xff5a40, 1.2], [60, 40, 0, 260, 0xd9281c, 0.9]); fires.push([94, 62, 0], [130, 26, -40]);
  return fcache[Hh] = { lit: m.geometry(), glow: e.geometry(), lights, smoke, fires, h: 84, half: Hh };
}
// przyczółek: namioty, worki i flaga — skąd wychodzą fale, gdy bastion nie jest celem
let _out;
export function outpostModel(){
  if (_out) return _out;
  const m = new MB(), e = new MB(2.6);
  for (let i = 0; i < 12; i++){ const a = 1.9 + i*0.22; m.ball(-10 + Math.cos(a)*34, 3, Math.sin(a)*40, 4.4, i % 2 ? 0xa3936c : 0x8d7c58, 5, 3, 0.6); }
  for (const [x, z] of [[0, -34], [8, 0], [2, 36]]){
    m.tri([x, 0, z + 12], [x + 28, 0, z + 12], [x + 14, 18, z], 0x8b4a43, [x + 14, 0, z - 20]); m.tri([x, 0, z - 12], [x + 28, 0, z - 12], [x + 14, 18, z], 0x6e3a35, [x + 14, 0, z + 20]);
    m.quad([x, 0, z - 12], [x, 0, z + 12], [x + 14, 18, z], [x + 14, 18, z], 0x7c423c, [x + 30, 0, z]); m.quad([x + 28, 0, z - 12], [x + 28, 0, z + 12], [x + 14, 18, z], [x + 14, 18, z], 0x5c302c, [x - 10, 0, z]);
    e.box(x + 11, 0, z + 11.6, 6, 8, 0.6, 0xff6a40);
  }
  m.box(-12, 0, -40, 1.4, 34, 1.4, 0xb4c0cc); m.box(-10.6, 25, -39.7, 13, 8.6, 0.6, 0xd4443a);
  m.box(40, 0, -8, 14, 9, 14, 0x6b5a3a, 0x7d6a46);
  return _out = { lit: m.geometry(), glow: e.geometry(), lights: [[10, 16, 20, 160, 0xd9281c, 1.0]], smoke: [], fires: [], h: 36 };
}
