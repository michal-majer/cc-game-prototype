/* =========================================================================
   FRONT — GRAFIKA RYSOWANA PRZEZ KOD

   Żadnego pliku PNG: budynki, jednostki, bastion, ruda i tekstury światła
   powstają tutaj, na płótnie Canvas 2D, przy starcie gry. Wzór to klasyczne
   RTS-y (C&C, Red Alert): skośny rzut z góry (widać dach i ścianę frontową),
   pikselowa bryła z ciemnym obrysem, mocny kolor strony, światło z lewej-góry.

   Jak to działa — jedna ścieżka dla wszystkiego (`bake`):
     1. kształt rysowany jest WEKTOROWO w nadpróbkowaniu (TD×SS),
     2. zmniejszany do TD tekseli na piksel świata,
     3. alfa jest utwardzana (piksel jest albo go nie ma), kolor kwantyzowany,
     4. dochodzi ciemny obrys jednego teksela.
   Punkty 3–4 robią z gładkiego rysunku pikselowy sprite, który czyta się na
   każdym tle. Osobno powstaje warstwa EMISJI (okna, lampy, żar) — render
   nakłada ją addytywnie, więc świeci w nocy i gaśnie razem z prądem.

   Plik PNG wpisany w MANIFEST (assets.js) dalej wygrywa z rysunkiem z kodu —
   to jest ścieżka dla grafika, nie warunek działania gry.
   ========================================================================= */

import * as PIXI from '../vendor/pixi.min.mjs';
import { CELL, B } from './config.js';

export const TD = 2;      // teksele na piksel świata (obiekty)
const SS = 3;             // nadpróbkowanie przy rysowaniu

/* ------------------------------ narzędzia -------------------------------- */
export const mk = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
};
export function hash2(a, b){
  let n = (Math.imul(a|0, 73856093) ^ Math.imul(b|0, 19349663)) >>> 0;
  n ^= n >>> 13; n = Math.imul(n, 1274126177) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
}
export const rnd = (a, b) => (hash2(a, b) % 4096) / 4096;
// Szum z interpolacją: wartości w węzłach rzadkiej kraty, wygładzone między nimi.
export function vnoise(x, y){
  const xi = Math.floor(x), yi = Math.floor(y), xf = x-xi, yf = y-yi;
  const u = xf*xf*(3-2*xf), v = yf*yf*(3-2*yf);
  const g = (a, b) => (hash2(a, b) % 1024) / 1024;
  const a = g(xi,yi), b = g(xi+1,yi), c = g(xi,yi+1), d = g(xi+1,yi+1);
  return (a*(1-u)+b*u)*(1-v) + (c*(1-u)+d*u)*v;
}
const hex = s => { const n = parseInt(s.slice(1), 16); return [n>>16&255, n>>8&255, n&255]; };
const rgb = (r, g, b) => '#' + ((1<<24) | (r<<16) | (g<<8) | b).toString(16).slice(1);
export const mix = (a, b, t) => { const A = hex(a), C = hex(b);
  return rgb(Math.round(A[0]+(C[0]-A[0])*t), Math.round(A[1]+(C[1]-A[1])*t), Math.round(A[2]+(C[2]-A[2])*t)); };
const lite = (c, t) => mix(c, '#ffffff', t), dark = (c, t) => mix(c, '#000000', t);

/* Piksel ma być OSTRY z bliska i GŁADKI z daleka: powiększanie bierze najbliższy
   teksel (pikselowa bryła), pomniejszanie uśrednia z mipmap. Samo „nearest" przy
   oddalonej kamerze gubiło co drugi teksel i sprite'y się sypały.            */
export function texSource(canvas, nearest = true){
  return new PIXI.CanvasSource({ resource: canvas, autoGenerateMipmaps: true,
    magFilter: nearest ? 'nearest' : 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
}
function toTex(canvas, nearest = true){ return new PIXI.Texture({ source: texSource(canvas, nearest) }); }

/* Wektor → pikselowy sprite. `draw` rysuje bryłę, `shadow` (opcjonalnie) miękki
   cień pod spodem — cień NIE jest utwardzany ani obrysowywany.                */
function bake(w, h, draw, { shadow = null, outline = '#0a0d11', q = 12 } = {}){
  const K = TD * SS;
  const big = mk(w*K, h*K), bc = big.getContext('2d');
  bc.scale(K, K); bc.lineCap = 'round'; bc.lineJoin = 'round';
  draw(bc);
  const out = mk(w*TD, h*TD), oc = out.getContext('2d', { willReadFrequently: true });
  oc.imageSmoothingEnabled = true; oc.imageSmoothingQuality = 'high';
  oc.drawImage(big, 0, 0, out.width, out.height);
  const W = out.width, H = out.height, id = oc.getImageData(0, 0, W, H), p = id.data;
  const solid = new Uint8Array(W*H);
  for (let i = 0, j = 0; i < p.length; i += 4, j++){
    if (p[i+3] >= 120){
      solid[j] = 1; p[i+3] = 255;
      p[i]   = Math.min(255, Math.round(p[i]  /q)*q);
      p[i+1] = Math.min(255, Math.round(p[i+1]/q)*q);
      p[i+2] = Math.min(255, Math.round(p[i+2]/q)*q);
    } else p[i+3] = 0;
  }
  if (outline){
    const o = hex(outline);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
      const j = y*W + x; if (solid[j]) continue;
      if ((x>0 && solid[j-1]) || (x<W-1 && solid[j+1]) || (y>0 && solid[j-W]) || (y<H-1 && solid[j+W])){
        const i = j*4; p[i] = o[0]; p[i+1] = o[1]; p[i+2] = o[2]; p[i+3] = 255;
      }
    }
  }
  oc.putImageData(id, 0, 0);
  if (!shadow) return out;
  const fin = mk(W, H), fc = fin.getContext('2d');
  const sb = mk(w*K, h*K), sc = sb.getContext('2d'); sc.scale(K, K); shadow(sc);
  fc.imageSmoothingEnabled = true; fc.drawImage(sb, 0, 0, W, H);
  fc.drawImage(out, 0, 0);
  return fin;
}
// Warstwa emisji: bez utwardzania, z miękką poświatą dookoła (bloom w teksturze).
function bakeGlow(w, h, draw){
  const K = TD * SS;
  const big = mk(w*K, h*K), bc = big.getContext('2d');
  bc.scale(K, K); draw(bc);
  const out = mk(w*TD, h*TD), oc = out.getContext('2d');
  oc.imageSmoothingEnabled = true;
  try { oc.filter = 'blur(' + (TD*1.6) + 'px)'; oc.globalAlpha = 0.85; oc.drawImage(big, 0, 0, out.width, out.height); } catch (e) {}
  oc.filter = 'none'; oc.globalAlpha = 1;
  oc.drawImage(big, 0, 0, out.width, out.height);
  return out;
}

const ln = (c, x1, y1, x2, y2, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
const circ = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill(); };
const ell = (c, x, y, rx, ry, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.2832); c.fill(); };
const poly = (c, pts, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i+1]); c.closePath(); c.fill(); };
const rr = (c, x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };

/* ============================== BUDYNKI ==================================
   Stal i beton w jednej palecie, a typ niesie KOLOR AKCENTU z tabeli B — ten
   sam, którym budynek był dotąd płaskim prostokątem. Dzięki temu gracz, który
   zna grę, dalej czyta bazę po kolorach, tylko teraz są to pasy na dachach.  */
const ST = ['#161b21', '#232b34', '#323d49', '#445260', '#586a7b', '#718699', '#93a8ba', '#bccbd8'];
const WARM = '#ffcf7a', HOT = '#ff9a3c';

function kit(c, e){
  const k = {
    rect(x, y, w, h, col){ c.fillStyle = col; c.fillRect(x, y, w, h); },
    // płyta fundamentowa pod całym budynkiem
    pad(x, y, w, h){
      c.fillStyle = '#2b3036'; c.fillRect(x, y, w, h);
      c.fillStyle = '#3d444b'; c.fillRect(x+1, y+1, w-2, h-2);
      c.fillStyle = '#4a525a'; c.fillRect(x+1, y+1, w-2, 1); c.fillRect(x+1, y+1, 1, h-2);
      c.fillStyle = '#31373d';
      for (let i = 13; i < w-4; i += 13) c.fillRect(x+i, y+2, 1, h-4);
    },
    /* Prostopadłościan w rzucie skośnym: (x,y,w,d) to jego ślad na ziemi,
       hg — wysokość. Widać dach (podniesiony o hg) i ścianę frontową.        */
    box(x, y, w, d, hg, top, front){
      c.fillStyle = 'rgba(0,0,0,.30)'; c.fillRect(x + hg*0.45, y + hg*0.22, w, d);
      c.fillStyle = front;             c.fillRect(x, y+d-hg, w, hg);
      c.fillStyle = dark(front, .28);  c.fillRect(x+w-2, y+d-hg, 2, hg);
      c.fillStyle = dark(front, .40);  c.fillRect(x, y+d-1, w, 1);
      c.fillStyle = top;               c.fillRect(x, y-hg, w, d);
      c.fillStyle = lite(top, .24);    c.fillRect(x, y-hg, w, 1); c.fillRect(x, y-hg, 1, d);
      c.fillStyle = dark(top, .30);    c.fillRect(x, y+d-hg-1, w, 1); c.fillRect(x+w-1, y-hg, 1, d);
    },
    // walec stojący: (cx,by) środek podstawy, r promień, hg wysokość
    cyl(cx, by, r, hg, col, open){
      const ry = r*0.45;
      ell(c, cx + hg*0.40, by + hg*0.10, r, ry, 'rgba(0,0,0,.30)');
      const g = c.createLinearGradient(cx-r, 0, cx+r, 0);
      g.addColorStop(0, lite(col, .22)); g.addColorStop(.45, col); g.addColorStop(1, dark(col, .45));
      c.fillStyle = g; c.fillRect(cx-r, by-hg, r*2, hg);
      c.beginPath(); c.ellipse(cx, by, r, ry, 0, 0, Math.PI); c.fill();
      ell(c, cx, by-hg, r, ry, lite(col, .16));
      if (open) ell(c, cx, by-hg, r*0.66, ry*0.66, '#0d1013');
    },
    dome(cx, cy, r, col){
      ell(c, cx + r*0.35, cy + r*0.2, r, r*0.8, 'rgba(0,0,0,.30)');
      const g = c.createRadialGradient(cx - r*0.35, cy - r*0.45, r*0.1, cx, cy, r);
      g.addColorStop(0, lite(col, .45)); g.addColorStop(.55, col); g.addColorStop(1, dark(col, .5));
      c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, 6.2832); c.fill();
    },
    // okno: w bryle ciemna wnęka, w emisji ciepłe światło
    win(x, y, w, h, col = WARM){ c.fillStyle = '#0f1318'; c.fillRect(x, y, w, h); e.fillStyle = col; e.fillRect(x, y, w, h); },
    wins(x, y, n, w, h, gap, col){ for (let i = 0; i < n; i++) k.win(x + i*(w+gap), y, w, h, col); },
    lamp(x, y, col, r = 1.3){ circ(c, x, y, r, '#0f1318'); circ(e, x, y, r, col); },
    glow(x, y, w, h, col){ e.fillStyle = col; e.fillRect(x, y, w, h); },
    line(x1, y1, x2, y2, w, col){ ln(c, x1, y1, x2, y2, w, col); },
    poly(pts, col){ poly(c, pts, col); },
    circ(x, y, r, col){ circ(c, x, y, r, col); },
    ell(x, y, rx, ry, col){ ell(c, x, y, rx, ry, col); },
    // pas w kolorze akcentu na dachu — po nim poznaje się typ budynku
    stripe(x, y, w, h, col){ c.fillStyle = col; c.fillRect(x, y, w, h); c.fillStyle = lite(col, .3); c.fillRect(x, y, w, 1); },
    // worki z piaskiem po okręgu
    bags(cx, cy, r, n, a0 = 0, a1 = 6.2832){
      for (let i = 0; i < n; i++){
        const a = a0 + (a1-a0)*i/Math.max(1, n-1), x = cx + Math.cos(a)*r, y = cy + Math.sin(a)*r*0.72;
        ell(c, x+0.8, y+1.2, 3.6, 2.4, 'rgba(0,0,0,.35)');
        ell(c, x, y, 3.6, 2.4, i%2 ? '#8d7c58' : '#7a6b4b'); ell(c, x-0.8, y-0.7, 1.8, 0.9, '#a3936c');
      }
    },
    flag(x, y, hg, col){
      ln(c, x, y, x, y-hg, 1.1, '#9aa7b3');
      poly(c, [x+0.5, y-hg, x+11, y-hg+2.5, x+0.5, y-hg+6.5], col);
      poly(c, [x+0.5, y-hg, x+11, y-hg+2.5, x+0.5, y-hg+2.6], lite(col, .3));
    },
  };
  return k;
}

/* Każda funkcja rysuje budynek w pikselach świata; (0,0) to lewy-górny róg
   jego kratek, W×H — rozmiar śladu. Zwraca światła [x,y,promień,kolor,siła]
   i (opcjonalnie) kominy [x,y], z których render puszcza dym.               */
const BLD = {
  hq(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(8, 36, 88, 56, 20, ST[4], ST[2]);
    k.stripe(8, 16, 88, 4, A);
    k.wins(14, 78, 9, 5, 5, 3.6);
    k.rect(46, 80, 12, 12, '#0f1318'); k.glow(47, 81, 10, 11, '#ffb85a');
    k.box(30, 30, 44, 34, 42, ST[5], ST[3]);
    k.wins(35, 30, 5, 5, 4, 2.6); k.wins(35, 40, 5, 5, 4, 2.6); k.wins(35, 50, 5, 5, 4, 2.6);
    k.poly([52,-8, 54.4,-2.6, 60,-2.6, 55.4,0.8, 57.2,6.4, 52,3, 46.8,6.4, 48.6,0.8, 44,-2.6, 49.6,-2.6], A);
    k.line(86, 20, 86, -14, 1.2, '#aab6c2'); k.line(82, -6, 90, -6, 1, '#aab6c2'); k.lamp(86, -15, '#ff5040', 1.6);
    k.flag(15, 18, 24, '#3f8fe0');
    return { lights: [[52, 92, 86, 0xffc98a, .95], [52, 40, 56, 0xffe0b0, .55]] };
  },
  power(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(6, 22, 24, 24, 13, ST[4], ST[2]);
    k.stripe(6, 9, 24, 3, A);
    k.poly([20,13, 14,21, 18,21, 15,28, 23,19, 19,19], A);
    k.wins(9, 37, 3, 4, 4, 3, '#ffe08a');
    k.cyl(39, 40, 8, 26, ST[5], true);
    k.glow(34, 12.5, 10, 3, HOT);
    k.line(30, 34, 33, 34, 2.4, ST[5]);
    return { lights: [[26, 40, 46, 0xffc86a, .8]], smoke: [[39, 12]] };
  },
  refinery(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(8, 46, 52, 46, 20, ST[4], ST[2]);
    k.stripe(8, 26, 52, 4, A);
    k.rect(14, 76, 18, 16, '#0f1318'); k.glow(15, 78, 16, 14, '#ff8a2e');
    k.wins(38, 78, 3, 5, 5, 3);
    k.cyl(20, 38, 4, 38, ST[5], true); k.glow(17, -2, 6, 4, '#ffb040');
    k.line(60, 62, 70, 62, 3, ST[5]); k.line(60, 62, 70, 62, 1, ST[6]);
    k.cyl(80, 46, 15, 34, mix(ST[5], A, .18)); k.rect(65, 26, 30, 2, dark(ST[5], .3));
    k.cyl(82, 86, 12, 24, mix(ST[5], A, .18)); k.rect(70, 72, 24, 2, dark(ST[5], .3));
    k.lamp(80, 12, '#7dffb0');
    return { lights: [[26, 92, 60, 0xff9a4a, .9], [80, 60, 50, 0xbfffd0, .35]], smoke: [[20, -2]] };
  },
  barracks(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(6, 20, 40, 26, 11, ST[4], ST[2]);
    // dach beczkowy: jaśniej u góry, żebra co kilka pikseli
    k.rect(7, 10, 38, 5, ST[6]); k.rect(7, 15, 38, 8, ST[5]); k.rect(7, 27, 38, 7, ST[3]);
    for (let x = 12; x < 44; x += 7) k.rect(x, 10, 1, 24, dark(ST[4], .25));
    k.stripe(6, 9, 40, 3, A);
    k.rect(22, 37, 8, 9, '#0f1318'); k.glow(23, 38, 6, 8, '#ffb85a');
    k.win(10, 38, 6, 4); k.win(36, 38, 6, 4);
    k.flag(42, 12, 16, '#3f8fe0');
    return { lights: [[26, 46, 44, 0xffc98a, .8]] };
  },
  rocket(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    // rampa kratownicowa z trzema rakietami
    k.line(10, 60, 10, 10, 1.6, ST[5]); k.line(42, 60, 42, 10, 1.6, ST[5]);
    for (let y = 14; y < 58; y += 11){ k.line(10, y, 42, y+9, 1, ST[4]); k.line(42, y, 10, y+9, 1, ST[4]); }
    for (const x of [16, 26, 36]){
      k.cyl(x, 56, 3.4, 34, '#cfd6dc');
      k.poly([x-3.4, 22, x, 13, x+3.4, 22], A); k.rect(x-3.4, 50, 6.8, 3, A);
    }
    k.box(6, 60, 40, 36, 15, ST[4], ST[2]);
    k.stripe(6, 45, 40, 3, A);
    k.rect(20, 86, 12, 10, '#0f1318'); k.glow(21, 87, 10, 9, '#ffb85a');
    k.win(10, 86, 5, 5); k.win(37, 86, 5, 5);
    k.lamp(10, 9, '#ff5040'); k.lamp(42, 9, '#ff5040');
    return { lights: [[26, 96, 46, 0xffc98a, .8], [26, 30, 34, 0xd0b0ff, .3]] };
  },
  bunker(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.bags(26, 30, 19, 15);
    k.poly([14,20, 20,14, 32,14, 38,20, 38,34, 32,40, 20,40, 14,34], '#5d646b');
    k.poly([16,21, 21,16, 31,16, 36,21, 36,31, 16,31], '#757d85');
    k.rect(16, 31, 20, 5, '#3f454b'); k.rect(24, 32, 14, 2, '#0f1318');
    k.line(30, 25, 47, 25, 2.6, '#1c2026'); k.rect(45, 23.2, 3, 3.6, '#2c323a');
    k.stripe(19, 18, 14, 2, A);
    k.glow(25, 32.4, 8, 1.2, '#ffb85a');
    return { lights: [[30, 30, 30, 0xffd9a0, .45]], gun: [47, 25] };
  },
  rnest(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.bags(26, 30, 19, 15);
    k.poly([14,20, 20,14, 32,14, 38,20, 38,34, 32,40, 20,40, 14,34], '#5d646b');
    k.poly([16,21, 21,16, 31,16, 36,21, 36,31, 16,31], '#757d85');
    k.rect(16, 31, 20, 5, '#3f454b');
    k.box(20, 20, 20, 9, 6, '#4b535b', '#2c323a');
    for (const y of [15.5, 19.5]) for (const x of [36, 31.5]) { k.circ(x+3, y+2.5, 1.7, '#0f1318'); k.circ(x+3, y+2.5, 1, A); }
    k.stripe(20, 14, 12, 2, A);
    return { lights: [[30, 30, 30, 0xd0b0ff, .4]], gun: [42, 20] };
  },
  workshop(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(6, 18, 92, 28, 14, ST[4], ST[2]);
    k.stripe(6, 4, 92, 3, A);
    k.rect(16, 9, 22, 8, '#0f1318'); k.glow(17, 10, 20, 6, '#bfe6ff');
    k.rect(64, 9, 22, 8, '#0f1318'); k.glow(65, 10, 20, 6, '#bfe6ff');
    k.rect(12, 34, 30, 12, '#0f1318'); k.glow(13, 35, 28, 11, '#ffb85a');
    k.rect(58, 34, 30, 12, '#262d35'); for (let y = 36; y < 46; y += 3) k.rect(58, y, 30, 1, '#3a434d');
    for (let x = 12; x < 42; x += 6) k.rect(x, 32, 3, 2, '#e8b23a');
    k.win(47, 36, 6, 5);
    return { lights: [[27, 46, 50, 0xffb86a, .9], [72, 30, 40, 0xcfe8ff, .3]] };
  },
  factory(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(6, 32, 92, 62, 24, ST[4], ST[2]);
    // dach pilasty: cztery kalenice, jasna połać i świetlik w cieniu
    for (let i = 0; i < 4; i++){
      const y = 9 + i*15;
      k.rect(7, y, 90, 9, ST[5]); k.rect(7, y, 90, 1, ST[7]);
      k.rect(7, y+9, 90, 5, '#0f1318'); k.glow(9, y+10, 86, 3, '#9fd8ff');
    }
    k.stripe(6, 66, 92, 3, A);
    k.rect(34, 76, 36, 18, '#0f1318'); k.glow(36, 78, 32, 16, '#ffb85a');
    for (let x = 34; x < 70; x += 8){ k.poly([x,73, x+4,73, x+2,76, x-2,76], '#e8b23a'); }
    k.wins(10, 80, 3, 5, 5, 3); k.wins(76, 80, 3, 5, 5, 3);
    k.cyl(88, 30, 5, 44, ST[6], true);
    return { lights: [[52, 94, 76, 0xffb86a, .95], [52, 40, 60, 0xbfe0ff, .35]], smoke: [[88, -14]] };
  },
  radar(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(8, 64, 36, 32, 14, ST[4], ST[2]);
    k.stripe(8, 50, 36, 3, A);
    k.wins(13, 86, 4, 5, 5, 2.4, '#8ff0ff');
    k.line(20, 64, 24, 26, 1.6, ST[5]); k.line(32, 64, 28, 26, 1.6, ST[5]);
    for (let y = 34; y < 62; y += 9){ k.line(21, y, 31, y+7, 1, ST[4]); k.line(31, y, 21, y+7, 1, ST[4]); }
    // czasza
    k.ell(27.5, 22, 20, 13, 'rgba(0,0,0,.35)');
    k.ell(26, 19, 20, 13, ST[6]); k.ell(26, 20, 16.5, 10, ST[4]); k.ell(25, 19.4, 9, 5.4, ST[3]);
    k.line(26, 20, 34, 6, 1.3, ST[7]); k.lamp(34.4, 5.6, '#4de8f0', 1.7);
    return { lights: [[26, 92, 40, 0x8ff0ff, .6], [30, 14, 36, 0x4de8f0, .35]], dish: [26, 19] };
  },
  reactor(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.cyl(52, 66, 40, 16, ST[4]);
    for (let a = 0; a < 6.28; a += 0.524){ const x = 52 + Math.cos(a)*36, y = 51 + Math.sin(a)*15;
      k.rect(x-2.2, y-1, 4.4, 2, (Math.round(a/0.524) & 1) ? '#16191d' : A); }
    k.dome(52, 42, 30, ST[6]);
    k.ell(52, 60, 30, 11, 'rgba(0,0,0,.0)');
    for (const [x, y] of [[30,74],[52,80],[74,74]]){ k.rect(x-5, y-2, 10, 5, '#0f1318'); k.glow(x-4, y-1.4, 8, 3.6, '#d8ff5a'); }
    k.rect(46, 20, 12, 3, '#0f1318'); k.glow(47, 20.6, 10, 1.8, '#d8ff5a');
    k.cyl(18, 34, 6, 22, ST[5], true); k.cyl(86, 34, 6, 22, ST[5], true);
    k.lamp(52, 11, '#fff27a', 1.8);
    return { lights: [[52, 60, 104, 0xdfff7a, .9], [52, 30, 50, 0xfff2a0, .4]], smoke: [[18, 12], [86, 12]] };
  },
  lab(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(8, 38, 36, 58, 20, ST[5], ST[3]);
    // szklany dach
    k.rect(11, 21, 30, 50, '#0f1318');
    for (let y = 22; y < 70; y += 8) for (let x = 12; x < 40; x += 10) k.glow(x, y, 8, 6, '#a8f070');
    k.stripe(8, 18, 36, 3, A);
    k.wins(12, 82, 4, 5, 6, 2.6, '#c8ff8a');
    k.line(38, 20, 38, -2, 1.2, '#aab6c2'); k.lamp(38, -3, '#a8f070', 1.5);
    return { lights: [[26, 50, 60, 0xb8ff80, .7], [26, 94, 36, 0xd8ffb0, .5]] };
  },
  arty(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.ell(52, 58, 40, 30, '#33291f'); k.ell(52, 58, 34, 25, '#3f3327');
    k.bags(52, 58, 41, 30);
    k.box(34, 50, 30, 22, 9, ST[4], ST[2]);
    k.stripe(34, 41, 30, 3, A);
    k.line(54, 50, 98, 22, 6.5, '#161a1f'); k.line(54, 49, 98, 21, 3.5, ST[4]); k.line(56, 47.4, 97, 20.4, 1.2, ST[6]);
    k.rect(94, 17, 7, 8, '#1c2026');
    k.box(14, 70, 14, 10, 6, '#6b5a3a', '#4a3e28');
    for (const x of [72, 77, 82]) { k.cyl(x, 84, 2, 7, '#c9a227'); }
    k.lamp(36, 44, '#ff8a3a');
    return { lights: [[50, 60, 60, 0xffc08a, .6]], gun: [99, 20] };
  },
  heavy(k, W, H, A){
    k.pad(3, 3, W-6, H-6);
    k.box(6, 38, 92, 56, 30, mix(ST[3], A, .22), mix(ST[1], A, .16));
    k.stripe(6, 8, 92, 4, A);
    for (let x = 14; x < 96; x += 16) k.rect(x, 13, 2, 50, dark(ST[3], .3));
    // suwnica
    k.rect(4, 22, 96, 4, '#e8b23a'); k.rect(4, 26, 96, 1, '#8a6a1c');
    k.rect(40, 20, 12, 8, '#3a3f46'); k.line(46, 28, 46, 40, 1, '#aab6c2');
    for (let x = 6; x < 98; x += 10) k.rect(x, 22, 4, 4, '#1c1f24');
    k.rect(28, 68, 48, 26, '#0f1318'); k.glow(30, 70, 44, 24, '#ff7a28');
    for (let x = 28; x < 76; x += 8){ k.poly([x,64, x+4,64, x+2,68, x-2,68], '#e8b23a'); }
    k.wins(10, 80, 2, 5, 5, 3); k.wins(82, 80, 2, 5, 5, 3);
    k.cyl(14, 30, 5, 46, ST[6], true); k.cyl(90, 30, 5, 46, ST[6], true);
    return { lights: [[52, 96, 84, 0xff8a40, 1], [52, 40, 60, 0xffc08a, .3]], smoke: [[14, -16], [90, -16]] };
  },
};

const HEAD = 46, SIDE = 6;     // zapas nad śladem (wysokie bryły, maszty) i po bokach (obrys, cień)
const artB = {};
/* Sprite budynku: tekstura bryły + tekstura emisji, obie z tym samym punktem
   zaczepienia. (ox,oy) to przesunięcie lewego-górnego rogu ŚLADU w teksturze. */
export function buildingArt(type){
  if (artB[type]) return artB[type];
  const d = B[type], fn = BLD[type]; if (!d || !fn) return null;
  const W = d.fp[0]*CELL, H = d.fp[1]*CELL, cw = W + SIDE*2 + 10, ch = H + HEAD + 6;
  let meta = null;
  const glowC = mk(cw*TD*SS, ch*TD*SS), gx = glowC.getContext('2d'); gx.scale(TD*SS, TD*SS); gx.translate(SIDE, HEAD);
  const body = bake(cw, ch, c => { c.translate(SIDE, HEAD); meta = fn(kit(c, gx), W, H, d.col) || {}; });
  const glow = bakeGlow(cw, ch, c => { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(glowC, 0, 0); });
  return artB[type] = { tex: toTex(body), emis: toTex(glow, false), ox: SIDE, oy: HEAD, sc: 1/TD,
    lights: meta.lights || [], smoke: meta.smoke || [], gun: meta.gun || null, dish: meta.dish || null };
}

/* =============================== BASTION ================================
   Twierdza wroga zamykająca lej: czworobok murów z basztami na narożach,
   bramą od strony gracza (lufy patrzą w lewo), donżonem i halą z kominami.
   Wysokość liczona z szerokości leja (nie mniej niż 260 px), więc jeden
   rysunek obsługuje każdą misję. b.x wypada na licu zachodniego muru.       */
const RD = ['#1c1516', '#2a1f21', '#3b2b2d', '#4e393b', '#66494b', '#85605f'];
const artBas = {};
export function bastionArt(half){
  const Hh = Math.max(130, Math.round(half/8)*8); if (artBas[Hh]) return artBas[Hh];
  const Wd = 266, len = Hh*2, top = 66, Hd = len + top + 18, cy = top + len/2, cx = 58;
  const lights = [], smoke = [], fires = [];
  const glowC = mk(Wd*TD*SS, Hd*TD*SS), gx = glowC.getContext('2d'); gx.scale(TD*SS, TD*SS);
  const body = bake(Wd, Hd, c => {
    const k = kit(c, gx), x0 = 44, x1 = 238, RED = '#ff5a40';
    const crenX = (x, y, w, col) => { for (let i = 0; i < w - 3; i += 8) k.rect(x + i, y, 5, 4, col); };
    const emblem = (ex, ey, r) => {                       // biały klin przecinający belkę, w czerwonym kole
      k.circ(ex, ey, r, '#7a2323'); k.circ(ex, ey, r*0.86, '#a52c28');
      k.rect(ex - r*0.75, ey - r*0.16, r*1.5, r*0.32, '#f0eee6'); k.poly([ex - r*0.5, ey - r*0.54, ex + r*0.3, ey, ex - r*0.5, ey + r*0.54], '#f0eee6');
      k.glow(ex - r, ey - r, r*2, r*2, 'rgba(255,60,40,.3)');
    };
    const banner = (bx, by, h) => { k.rect(bx, by, 9, h, '#9c2620'); k.rect(bx, by, 9, 2, '#d4443a'); k.poly([bx, by + h, bx + 4.5, by + h - 4, bx + 9, by + h, bx + 9, by + h + 0.5, bx, by + h + 0.5], RD[2]); };
    const tower = (tx, ty, gun) => {
      k.box(tx - 18, ty - 18, 36, 36, 44, RD[4], RD[2]);
      crenX(tx - 18, ty - 18 - 44 - 3, 36, RD[5]); crenX(tx - 18, ty + 18 - 44 - 2, 36, RD[5]);
      k.wins(tx - 13, ty - 18, 3, 5, 5, 5, RED); k.wins(tx - 13, ty - 6, 3, 5, 5, 5, RED);
      if (gun){ k.line(tx - 10, ty - 46, tx - 46, ty - 39, 6.5, '#120d0e'); k.line(tx - 10, ty - 47, tx - 46, ty - 40, 3.2, RD[5]); k.rect(tx - 50, ty - 44, 5, 8, '#120d0e'); }
      k.lamp(tx + 13, ty - 18 - 46, '#ff4a3a', 1.7);
      lights.push([tx, ty + 8, 70, 0xff4a36, .7]); fires.push([tx, ty - 40]);
    };
    // dziedziniec: ubita, wypalona ziemia
    k.rect(x0 + 6, top + 6, x1 - x0 - 12, len - 12, '#2c2325');
    for (let i = 0; i < 40; i++) k.rect(x0 + 12 + rnd(i, 3)*(x1 - x0 - 30), top + 12 + rnd(i, 4)*(len - 30), 6 + rnd(i, 5)*10, 1, '#352a2c');
    // mury: północny, wschodni, zachodni (lico do gracza, z blankami)
    k.box(x0, top, x1 - x0, 16, 22, RD[3], RD[1]); crenX(x0, top - 25, x1 - x0, RD[4]);
    k.box(x1 - 18, top, 18, len, 22, RD[3], RD[1]);
    k.box(x0, top, 22, len, 22, RD[3], RD[1]);
    for (let y = top - 20; y < top + len - 30; y += 9){ k.rect(x0, y, 5, 5, RD[5]); k.rect(x0 + 17, y, 5, 5, RD[2]); }
    tower(x0 + 11, top + 10, true); tower(x1 - 9, top + 10, false);
    // hala z kominami na zapleczu
    k.box(154, cy - 78, 64, 42, 20, RD[3], RD[1]); k.wins(159, cy - 50, 7, 5, 5, 3.4, RED);
    for (const [x, y, r, h] of [[204, cy - 82, 7, 60], [184, cy - 88, 6, 50]]){ k.cyl(x, y, r, h, RD[4], true); smoke.push([x, y - h]); k.lamp(x, y - h - 3, '#ff4a3a', 1.5); }
    // brama: baszta w połowie zachodniego muru, z emblematem
    tower(x0 + 11, cy, true);
    // donżon
    k.box(98, cy - 28, 74, 62, 58, RD[4], RD[2]);
    crenX(98, cy - 28 - 58 - 3, 74, RD[5]); crenX(98, cy + 34 - 58 - 2, 74, RD[5]);
    k.box(116, cy - 16, 38, 30, 76, RD[5], RD[3]); k.lamp(135, cy - 16 - 79, '#ff4a3a', 2);
    k.wins(104, cy - 18, 7, 5, 5, 4.6, RED); k.wins(104, cy - 7, 7, 5, 5, 4.6, RED);
    banner(104, cy + 4, 24); banner(157, cy + 4, 24); emblem(135, cy + 14, 11);
    k.rect(128, cy + 24, 14, 10, '#0f1318'); k.glow(129, cy + 25, 12, 9, '#ff7a40');
    lights.push([135, cy + 30, 110, 0xff5a40, .85]); fires.push([135, cy - 60]); fires.push([170, cy - 20]);
    // mur południowy — najbliżej kamery, pełne lico ze strzelnicami
    k.box(x0, top + len - 18, x1 - x0, 18, 22, RD[3], RD[1]); crenX(x0, top + len - 18 - 25, x1 - x0, RD[4]);
    k.wins(x0 + 34, top + len - 15, 13, 4, 6, 7, RED);
    tower(x0 + 11, top + len - 10, true); tower(x1 - 9, top + len - 10, false);
    emblem(x0 + 11, cy + 6, 7);
    lights.push([cx + 80, cy, Hh*2.2, 0xd9281c, .7]);
  });
  const glow = bakeGlow(Wd, Hd, c => { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(glowC, 0, 0); });
  return artBas[Hh] = { tex: toTex(body), emis: toTex(glow, false), w: Wd, h: Hd, cx, cy, sc: 1/TD, lights, smoke, fires };
}
// Przyczółek: skąd wychodzą fale w misjach, w których bastion nie jest celem.
let artOut = null;
export function outpostArt(){
  if (artOut) return artOut;
  const Wd = 96, Hd = 120, cx = 48, cy = 66;
  const glowC = mk(Wd*TD*SS, Hd*TD*SS), gx = glowC.getContext('2d'); gx.scale(TD*SS, TD*SS);
  const body = bake(Wd, Hd, c => {
    const k = kit(c, gx);
    k.bags(34, cy, 26, 13, 1.75, 4.55);
    for (const [x, y] of [[40, cy - 30], [46, cy + 2], [42, cy + 32]]){
      k.rect(x + 3, y + 3, 30, 18, 'rgba(0,0,0,.3)');
      k.poly([x, y + 16, x + 14, y - 4, x + 30, y + 16], '#6e3a35'); k.poly([x, y + 16, x + 14, y - 4, x + 14, y + 16], '#8b4a43');
      k.poly([x + 10, y + 16, x + 14, y + 6, x + 18, y + 16], '#0f1318'); k.glow(x + 11.5, y + 9, 5, 7, '#ff6a40');
    }
    k.flag(30, cy - 34, 22, '#d4443a');
    k.box(74, cy - 8, 14, 14, 8, '#5a4a32', '#3d3222');
    k.lamp(30, cy - 58, '#ff4a3a', 1.5);
  });
  const glow = bakeGlow(Wd, Hd, c => { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(glowC, 0, 0); });
  return artOut = { tex: toTex(body), emis: toTex(glow, false), w: Wd, h: Hd, cx, cy, sc: 1/TD,
    lights: [[cx, cy, 120, 0xd9281c, .7]], smoke: [], fires: [] };
}

/* ============================== JEDNOSTKI ===============================
   Rysowane z profilu, zwrócone W PRAWO — wersję wroga render odbija lustrem.
   Kolor strony jest w palecie, nie w zabarwieniu, więc obie strony mają własne
   mundury i lakier, a nie ten sam sprite przepuszczony przez filtr.          */
const TEAM = {
  p: { main: '#4f6f90', lite: '#82a8cc', dark: '#283b50', mark: '#62b8ff', cloth: '#5b7590', helm: '#78b6f0' },
  e: { main: '#8f3c36', lite: '#c4685c', dark: '#4a1b19', mark: '#ff5a4a', cloth: '#8c4a42', helm: '#f2665e' },
};
const CHAR = { main: '#2c2825', lite: '#3d3833', dark: '#161413', mark: '#4a2c20', cloth: '#2c2825', helm: '#3a3531' };

function soldier(c, T, o, rocket){
  c.save();
  if (o.fall){ c.translate(0, 6); c.rotate(-o.fall*1.5); c.translate(0, -6); }
  const legs = [[-2.4, 2.2], [-1, 1], [2.4, -2.2], [1, -1]][o.leg] || [-1, 1], by = o.bob || 0;
  ln(c, 0, 1.6+by, legs[0], 6, 1.8, '#1b2129');
  ln(c, 0, 1.6+by, legs[1], 6, 1.8, '#27303a');
  rr(c, -3.8, -3.2+by, 2, 3.9, 0.6, T.dark);                       // plecak
  rr(c, -2.3, -3.7+by, 4.6, 5.8, 1.2, T.cloth);                    // tułów
  c.fillStyle = lite(T.cloth, .25); c.fillRect(-1.6, -3.4+by, 3, 1);
  c.fillStyle = T.dark; c.fillRect(-2.3, 0.7+by, 4.6, 1.1);        // pas
  circ(c, 0.2, -5.5+by, 2.3, T.helm);                              // hełm
  c.fillStyle = lite(T.helm, .4); c.fillRect(-1.3, -7.4+by, 1.8, 0.9);
  c.fillStyle = '#d9b08c'; c.fillRect(1.3, -5.1+by, 1.2, 1.4);     // twarz
  if (rocket){
    ln(c, -4.4, -4.5+by, 5.8, -5.9+by, 2.6, '#2f353c'); circ(c, 6, -5.9+by, 1.6, T.mark);
    ln(c, 0.6, -2.4+by, 2.6, -4.6+by, 1.5, T.dark);
  } else {
    const ry = o.fire ? -2.7 : -0.7, rx = o.fire === 2 ? -0.9 : 0;
    ln(c, rx-0.6, ry+by+0.5, rx+6.6, ry+by-(o.fire ? 0 : 1), 1.4, '#12151a');
    ln(c, 0.6, -2.4+by, rx+2.8, ry+by, 1.5, T.dark);
  }
  c.restore();
}
function tracks(c, x, y, w, h, n, ph){
  rr(c, x, y, w, h, h/2, '#12151a');
  for (let i = 0; i < n; i++) circ(c, x + h/2 + i*(w-h)/(n-1), y + h/2, h*0.30, '#3a424c');
  c.fillStyle = '#2a3038'; for (let i = ph ? 2 : 0; i < w-2; i += 4) c.fillRect(x+1+i, y, 1.4, 1);
}
function tank(c, T, o){
  const w = o.wreck ? 1 : 0;
  tracks(c, -13.5, 1.5, 27, 6.4, 6, o.tr);
  poly(c, [-12.5,2, -13.5,-3, -9,-5.5, 9,-5.5, 13.5,-2, 12.5,2], T.main);
  poly(c, [-9,-5.5, 9,-5.5, 11.6,-3.4, -11.6,-3.4], T.lite);
  c.fillStyle = T.dark; c.fillRect(-12.5, 0.2, 25, 1.4);
  c.fillStyle = T.mark; c.fillRect(-9.5, -2.6, 4.5, 1.8);
  const tx = w ? -3 : 0, ty = w ? 1.5 : 0, rec = o.rec || 0;
  if (!w){ c.fillStyle = '#20262d'; c.fillRect(5-rec, -9.4, 12.5, 2.2); c.fillRect(15.5-rec, -10, 2.6, 3.4); }
  else ln(c, 3, -6.5, 12, -2.4, 2.2, '#17191c');
  rr(c, -5.6+tx, -11+ty, 11.6, 6.4, 2, T.lite);
  c.fillStyle = T.main; c.fillRect(-5.6+tx, -6.6+ty, 11.6, 2);
  circ(c, -1.4+tx, -8.6+ty, 1.5, T.dark);
  if (!w) ln(c, -4.6, -11, -6.4, -15.5, 0.7, '#aab6c2');
}
function lazik(c, T, o){
  const w = o.wreck;
  for (const x of [-6.6, 6.6]){ circ(c, x, 4, 2.9, '#12151a'); circ(c, x, 4, 1.2, o.tr ? '#4a535e' : '#3a424c'); }
  poly(c, [-10.5,3.2, -10.5,-1.2, -4.5,-2.2, -2.5,-5.4, 3.6,-5.4, 6.2,-2.2, 10.5,-1.4, 10.5,3.2], T.main);
  poly(c, [-2.5,-5.4, 3.6,-5.4, 5.2,-3.4, -3.6,-3.4], T.lite);
  c.fillStyle = '#9fd0ee'; if (!w) c.fillRect(3.2, -4.8, 1.8, 2.2);
  c.fillStyle = T.dark; c.fillRect(-10.5, 1.6, 21, 1.2);
  c.fillStyle = T.mark; c.fillRect(-9, -0.6, 3.6, 1.4);
  if (!w){
    circ(c, -0.4, -7.2, 1.8, T.helm);
    ln(c, 0.6, -6.4, 8.4-(o.rec||0), -7.6, 1.3, '#12151a');
    c.fillStyle = '#ffe9a0'; c.fillRect(9.8, -0.8, 1.2, 1.4);
  }
}
function arty(c, T, o){
  const w = o.wreck, rec = o.rec || 0;
  ln(c, -14, 6.4, -3, 2, 1.8, '#20262d'); ln(c, -14, 6.4, -10, 3, 1.4, '#20262d');
  for (const x of [-3.5, 4.5]){ circ(c, x, 4.4, 3.3, '#12151a'); circ(c, x, 4.4, 1.3, o.tr ? '#4a535e' : '#3a424c'); }
  if (!w){ ln(c, -2-rec, -2+rec*0.6, 17-rec, -13.4+rec*0.6, 3.2, '#161a1f'); ln(c, -2-rec, -2.6+rec*0.6, 17-rec, -14+rec*0.6, 1.3, '#5a6673');
           c.save(); c.translate(17-rec, -13.4+rec*0.6); c.rotate(-0.54); c.fillStyle = '#161a1f'; c.fillRect(-1, -2.4, 3.4, 4.8); c.restore(); }
  else ln(c, -2, -1, 14, 1.6, 3, '#17191c');
  poly(c, [-1.6,-7, 2.6,-7.6, 4.4,3, -0.6,3], T.main); poly(c, [-1.6,-7, 0.4,-7.3, 1.6,3, -0.6,3], T.lite);
  c.fillStyle = T.mark; c.fillRect(0.2, -3.6, 2.6, 1.6);
  rr(c, -6, -1, 6, 4, 1, T.dark);
}
function kolos(c, T, o){
  const w = o.wreck, rec = o.rec || 0;
  tracks(c, -20, 2.4, 40, 9, 8, o.tr);
  poly(c, [-18.5,3, -20,-4, -14,-8.4, 13,-8.4, 20,-3.4, 18.5,3], T.main);
  poly(c, [-14,-8.4, 13,-8.4, 17,-5.4, -17.4,-5.4], T.lite);
  c.fillStyle = T.dark; c.fillRect(-18.5, 0.6, 37, 1.8);
  c.fillStyle = T.mark; c.fillRect(-15, -4, 6, 2.2); c.fillRect(-7.4, -4, 2.2, 2.2);
  for (const x of [-17.4, -14.4]){ c.fillStyle = '#20262d'; c.fillRect(x, -12.6, 1.8, 5); }
  const tx = w ? -4 : 0, ty = w ? 2 : 0;
  if (!w) for (const y of [-14.6, -10.8]){ c.fillStyle = '#20262d'; c.fillRect(7-rec, y, 16, 2.4); c.fillRect(21-rec, y-0.7, 3, 3.8); }
  else ln(c, 5, -9, 18, -3, 2.6, '#17191c');
  rr(c, -8.6+tx, -17.6+ty, 18, 10.4, 2.6, T.lite);
  c.fillStyle = T.main; c.fillRect(-8.6+tx, -10+ty, 18, 2.8);
  c.fillStyle = T.dark; c.fillRect(-5+tx, -15.6+ty, 6, 3);
  circ(c, 4.4+tx, -13.6+ty, 1.9, T.dark);
  if (!w){ ln(c, -7, -17.6, -9.6, -24, 0.8, '#aab6c2'); c.fillStyle = T.mark; c.fillRect(-9, -8.6, 1.6, 1.4); }
}
// typ → [rysunek, szer. klatki, wys. klatki, środek x, środek y, wylot lufy x, y, cień rx, cień y]
const UNIT = {
  inf:  [(c,T,o) => soldier(c,T,o,false), 34, 22, 19, 12,  7, -3,   4.6, 6.6],
  rkt:  [(c,T,o) => soldier(c,T,o,true),  34, 22, 19, 12,  7, -6,   4.6, 6.6],
  tank: [tank,  40, 32, 19, 20, 18.5, -8.3, 15, 7.4],
  lazik:[lazik, 30, 26, 14, 16,  9,   -7.6, 11, 6.6],
  arty: [arty,  42, 34, 19, 22, 18,  -14,   13, 7.2],
  kolos:[kolos, 54, 44, 26, 30, 24,  -12.6, 22, 11],
};
const artU = {};
/* Arkusz klatek w tym samym kształcie co arkusz z pliku (assets.js), więc render
   animuje jednostkę z kodu i jednostkę z PNG tą samą ścieżką: idle/walk/shoot/die. */
export function unitArt(type, side){
  const key = type + side; if (artU[key]) return artU[key];
  const u = UNIT[type]; if (!u) return null;
  const [draw, fw, fh, ox, oy, mx, my, srx, sy] = u, T = TEAM[side], foot = type === 'inf' || type === 'rkt';
  const poses = foot ? {
    idle:  { fps: 2,  frames: [{ leg: -1 }, { leg: -1, bob: -0.5 }] },
    walk:  { fps: 9,  frames: [{ leg: 0 }, { leg: 1, bob: -0.6 }, { leg: 2 }, { leg: 3, bob: -0.6 }] },
    shoot: { fps: 10, frames: [{ leg: -1, fire: 1 }, { leg: -1, fire: 2 }] },
    die:   { fps: 7,  once: true, frames: [{ leg: 1, fall: 0.35 }, { leg: 1, fall: 0.75 }, { leg: -1, fall: 1, T: CHAR }] },
  } : {
    idle:  { fps: 2,  frames: [{ tr: 0 }] },
    walk:  { fps: 10, frames: [{ tr: 0 }, { tr: 1 }] },
    shoot: { fps: 12, frames: [{ tr: 0, rec: 2.2 }, { tr: 0, rec: 1 }] },
    die:   { fps: 3,  once: true, frames: [{ wreck: 1, T: CHAR }, { wreck: 1, T: CHAR }] },
  };
  const list = []; for (const [name, p] of Object.entries(poses)) for (const f of p.frames) list.push([name, f]);
  const sheet = mk(fw*TD*list.length, fh*TD), sc = sheet.getContext('2d');
  list.forEach(([, f], i) => {
    const fr = bake(fw, fh, c => { c.translate(ox, oy); draw(c, f.T || T, f); },
      { shadow: c => { ell(c, ox, oy + sy, srx, srx*0.26, 'rgba(0,0,0,.36)'); } });
    sc.drawImage(fr, i*fw*TD, 0);
  });
  const source = texSource(sheet);
  const clips = {}; let i = 0;
  for (const [name, p] of Object.entries(poses)){
    const arr = p.frames.map(() => new PIXI.Texture({ source, frame: new PIXI.Rectangle((i++)*fw*TD, 0, fw*TD, fh*TD) }));
    arr.fps = p.fps; arr.once = !!p.once; clips[name] = arr;
  }
  return artU[key] = { fw: fw*TD, fh: fh*TD, clips, anchor: [ox/fw, oy/fh], sc: 1/TD, muz: [mx, my], proc: true, foot };
}

// Harvester widziany Z GÓRY (obraca się swobodnie między żyłą a rafinerią).
const artH = {};
export function harvTex(loaded){
  const k = loaded ? 1 : 0; if (artH[k]) return artH[k];
  const cv = bake(20, 14, c => {
    c.translate(10, 7);
    c.fillStyle = '#12151a'; for (const x of [-7, -2.4, 3.6]) { c.fillRect(x, -5.4, 3, 1.6); c.fillRect(x, 3.8, 3, 1.6); }
    rr(c, -8, -4.2, 10.4, 8.4, 1, '#3a4450');
    rr(c, -7, -3.2, 8.4, 6.4, 0.6, loaded ? '#d9a52a' : '#1a1f25');
    if (loaded){ c.fillStyle = '#f6d86a'; c.fillRect(-5.6, -2.2, 2, 1.6); c.fillRect(-2, 0.4, 2.2, 1.6); c.fillRect(-4.4, 1, 1.4, 1.2); }
    rr(c, 2.8, -3.6, 5, 7.2, 1.2, '#4f6f90'); c.fillStyle = '#9fd0ee'; c.fillRect(5.4, -2.6, 1.6, 5.2);
  }, { shadow: c => { rr(c, 3.4, 4.2, 17, 9.4, 2, 'rgba(0,0,0,.34)'); } });
  return artH[k] = toTex(cv);
}

/* ================================ RUDA ==================================
   Złote kryształy jak pola rudy w Red Alert: kilka odłamków o trzech tonach.
   Osobna tekstura emisji, bo ruda ma ŚWIECIĆ — to z niej żyje baza.          */
const artOre = [];
export function oreArt(v){
  v = v % 3; if (artOre[v]) return artOre[v];
  const S = 46, shards = [];
  for (let i = 0; i < 6 + v; i++){
    const a = rnd(i*7 + v*31, 3)*6.283, r = 4 + rnd(i, v+9)*13;
    shards.push([23 + Math.cos(a)*r, 27 + Math.sin(a)*r*0.7, 3 + rnd(i+40, v)*4.2, 6 + rnd(i+80, v)*9]);
  }
  shards.sort((a, b) => a[1] - b[1]);
  const draw = (c, glow) => {
    for (const [x, y, w, h] of shards){
      if (!glow) ell(c, x + 2, y + 1.6, w + 1.4, 2, 'rgba(0,0,0,.4)');
      poly(c, [x - w, y, x - w*0.4, y - h, x + w*0.3, y - h*0.82, x + w, y], glow ? '#ffd24a' : '#c99a2a');
      if (!glow){ poly(c, [x - w, y, x - w*0.4, y - h, x - w*0.05, y], '#f6dc7a'); poly(c, [x + w*0.3, y - h*0.82, x + w, y, x + w*0.35, y], '#7c5c16'); }
    }
  };
  return artOre[v] = { tex: toTex(bake(S, S, c => draw(c, false))), emis: toTex(bakeGlow(S, S, c => draw(c, true)), false), sc: 1/TD };
}

/* ====================== TEKSTURY ŚWIATŁA I EFEKTÓW ======================= */
let _soft, _smoke, _vig, _grain, _spark;
// miękki krąg: światła na mapie oświetlenia i poświaty w warstwie addytywnej
export function softTex(){
  if (_soft) return _soft;
  const c = mk(128, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.62)');
  g.addColorStop(.55, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return _soft = toTex(c, false);
}
// kłąb dymu: kilka nakładających się kręgów, żeby brzeg nie był kołem z cyrkla
export function smokeTex(){
  if (_smoke) return _smoke;
  const c = mk(64, 64), x = c.getContext('2d');
  for (let i = 0; i < 7; i++){
    const a = i*0.9, px = 32 + Math.cos(a)*(i ? 11 : 0), py = 32 + Math.sin(a)*(i ? 11 : 0), r = i ? 15 : 22;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  return _smoke = toTex(c, false);
}
// czteroramienna iskra: błysk z lufy i odprysk trafienia
export function sparkTex(){
  if (_spark) return _spark;
  const c = mk(64, 64), x = c.getContext('2d'); x.translate(32, 32);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  for (const [sx, sy] of [[1, 0.16], [0.16, 1]]){ x.save(); x.scale(sx, sy); x.beginPath(); x.arc(0, 0, 30, 0, 6.2832); x.fill(); x.restore(); }
  x.beginPath(); x.arc(0, 0, 9, 0, 6.2832); x.fill();
  return _spark = toTex(c, false);
}
// winieta: mnożona przez cały obraz, przyciemnia rogi
export function vignetteTex(){
  if (_vig) return _vig;
  const c = mk(256, 256), x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 60, 128, 128, 182);
  g.addColorStop(0, '#ffffff'); g.addColorStop(.6, '#eef1f5'); g.addColorStop(1, '#8a93a3');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return _vig = toTex(c, false);
}
// ziarno: szum bliski bieli, mnożony — obraz dostaje fakturę kliszy
export function grainTex(){
  if (_grain) return _grain;
  const c = mk(128, 128), x = c.getContext('2d'), id = x.createImageData(128, 128), p = id.data;
  for (let i = 0; i < p.length; i += 4){ const v = 218 + (hash2(i, 77) % 38); p[i] = p[i+1] = p[i+2] = v; p[i+3] = 255; }
  x.putImageData(id, 0, 0);
  return _grain = toTex(c, true);
}
// ślad po wybuchu na ziemi
let _scorch;
export function scorchTex(){
  if (_scorch) return _scorch;
  const c = mk(64, 64), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(8,7,6,.85)'); g.addColorStop(.5, 'rgba(14,12,10,.55)'); g.addColorStop(1, 'rgba(14,12,10,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 26; i++){ const a = rnd(i, 5)*6.283, r = 8 + rnd(i, 6)*20;
    x.fillStyle = 'rgba(6,5,4,.5)'; x.fillRect(32 + Math.cos(a)*r, 32 + Math.sin(a)*r, 2, 2); }
  return _scorch = toTex(c, false);
}
