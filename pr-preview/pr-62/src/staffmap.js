/* =========================================================================
   FRONT — MAPA SZTABOWA (ekran między bitwami wyprawy)

   Dzienny arkusz topograficzny malowany kodem: rzeźba, poziomice, woda, las,
   siatka i ramka z literami. Na nim LINIA FRONTU: po lewej teren zdobyty, po
   prawej ich. Po wygranej bitwie przesuwa się na oczach gracza (animateFront),
   więc postęp wyprawy widać jako ruch na mapie, a nie jako licznik.

   Rzeźbę liczy się piksel po pikselu, dlatego raz na akt i rozmiar: gotowy
   arkusz zostaje w pamięci, a każde odświeżenie ekranu tylko go przekleja.
   ========================================================================= */
const KRAJ = {
  dolina:   { a:[128,152,92],  b:[176,184,122], c:[216,204,160], w:[96,150,176],  las:[86,122,74],   ink:[78,60,36] },
  pustynia: { a:[200,166,108], b:[224,194,138], c:[242,222,180], w:[112,156,156], las:[170,140,84],  ink:[122,76,36] },
  zima:     { a:[190,203,212], b:[222,230,235], c:[247,249,250], w:[132,170,198], las:[120,146,150], ink:[84,102,118] },
};
const sheets = new Map();
const MAX_PX = 520000;                               // tyle pikseli rzeźby najwyżej: duży ekran dostaje ją lekko powiększoną
export const MARGIN = 16;                            // ramka arkusza (px)

function sheet(w, h, act, biom){
  const key = act + '|' + biom + '|' + w + '|' + h; if (sheets.has(key)) return sheets.get(key);
  const q = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MAX_PX/(w*h))), X = Math.max(2, Math.round(w*q)), Y = Math.max(2, Math.round(h*q)), K = KRAJ[biom] || KRAJ.dolina;
  const cv = document.createElement('canvas'); cv.width = X; cv.height = Y; const g = cv.getContext('2d'), id = g.createImageData(X, Y), d = id.data;
  const hsh = (a, b) => { const v = Math.sin(a*127.1 + b*311.7 + act*74.7)*43758.5453; return v - Math.floor(v); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, e = y - j, u = f*f*(3 - 2*f), v = e*e*(3 - 2*e); return (hsh(i, j)*(1 - u) + hsh(i+1, j)*u)*(1 - v) + (hsh(i, j+1)*(1 - u) + hsh(i+1, j+1)*u)*v; };
  const H = new Float32Array(X*Y);
  for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++){ const a = x/q/190, b = y/q/190; H[y*X + x] = vn(a, b)*0.60 + vn(a*2.3 + 9, b*2.3)*0.28 + vn(a*5.1, b*5.1 + 4)*0.12; }
  const MOKRO = 0.285, LAS = biom === 'pustynia' ? 0.70 : 0.57, C = 24;
  for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++){
    const p = y*X + x, v = H[p], rx = H[p + (x < X-1 ? 1 : 0)] - v, ry = H[p + (y < Y-1 ? X : 0)] - v, sl = Math.hypot(rx, ry)*q + 1e-5;
    let r, gg, b;
    if (v < MOKRO){ const t = Math.min(1, (MOKRO - v)*9), s = 1.06 - t*0.22; [r, gg, b] = K.w; r *= s; gg *= s; b *= s; if (v > MOKRO - sl*1.7/q){ r *= 0.55; gg *= 0.62; b *= 0.7; } }
    else {
      const t = Math.min(1, (v - MOKRO)/0.46), A = t < 0.5 ? K.a : K.b, Z = t < 0.5 ? K.b : K.c, u = t < 0.5 ? t*2 : t*2 - 1;
      r = A[0] + (Z[0] - A[0])*u; gg = A[1] + (Z[1] - A[1])*u; b = A[2] + (Z[2] - A[2])*u;
      const wx = x/q, wy = y/q, l = vn(wx/62 + 31, wy/62)*0.7 + vn(wx/19, wy/19 + 7)*0.3;
      if (l > LAS && t < 0.72){                                                         // las: ciemniejsza plama z koronami
        const cx = Math.floor(wx/7), cy = Math.floor(wy/7), ox = wx/7 - cx - 0.3 - hsh(cx, cy)*0.4, oy = wy/7 - cy - 0.3 - hsh(cy, cx + 5)*0.4, k = Math.hypot(ox, oy) < 0.34 ? (ox + oy < -0.05 ? 1.13 : 0.78) : 0.96, m = Math.min(1, (l - LAS)*26)*0.86;
        r += (K.las[0]*k - r)*m; gg += (K.las[1]*k - gg)*m; b += (K.las[2]*k - b)*m; }
      const s = Math.max(0.66, Math.min(1.16, 0.98 + (rx - ry)*q*17)); r *= s; gg *= s; b *= s;
      const c = v*C, f = c - Math.floor(c), major = Math.round(c) % 4 === 0, ink = Math.max(0, 1 - Math.min(f, 1 - f)/(sl/q*C)/(major ? 1.0 : 0.62))*(major ? 0.5 : 0.26);
      r += (K.ink[0] - r)*ink; gg += (K.ink[1] - gg)*ink; b += (K.ink[2] - b)*ink;
    }
    const n = 0.985 + hsh(x*0.7, y*1.3)*0.03; d[p*4] = r*n; d[p*4+1] = gg*n; d[p*4+2] = b*n; d[p*4+3] = 255;
  }
  g.putImageData(id, 0, 0);
  if (sheets.size > 5) sheets.delete(sheets.keys().next().value);
  sheets.set(key, cv); return cv;
}
export function paintSheet(cv, act, biom){
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const s = sheet(w, h, act, biom); cv.width = s.width; cv.height = s.height; cv.getContext('2d').drawImage(s, 0, 0);
}

/* ------------------------------ LINIA FRONTU ------------------------------
   f = { b: numer ostatniej zdobytej kolumny (−1 = nic), y: rząd węzła w % }.   */
// kolumny węzłów w % szerokości mapy; linia biegnie w połowie drogi między zdobytą a następną
const X0 = 13, DX = 15.4;
export const PX = c => X0 + c*DX;
const falka = (y, act) => Math.sin(y*0.115 + act*2.1)*0.9 + Math.sin(y*0.27 + act*5 + 1.3)*0.55;
const frontAt = (f, y, act) => X0 + f.b*DX + DX*0.5 + (f.b < 0 ? 0.6 : 3.4*Math.exp(-(((y - f.y)/22)**2)) - 1.2) + falka(y, act)*(f.b < 0 ? 0.6 : 1);
function drawFront(cv, f, act){
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const D = Math.min(2, window.devicePixelRatio || 1), X = Math.round(w*D), Y = Math.round(h*D); if (cv.width !== X) cv.width = X; if (cv.height !== Y) cv.height = Y;
  const g = cv.getContext('2d'); g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, w, h);
  const M = w < 560 ? 11 : MARGIN, P = []; for (let y = -4; y <= 104; y += 2) P.push([frontAt(f, y, act)*w/100, y*h/100]);
  const line = (dx) => { g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x + dx, y) : g.moveTo(x + dx, y)); };
  // nasza strona w błękicie, ich w czerwieni, kreskowanie przy samej linii
  line(0); g.lineTo(-20, h + 20); g.lineTo(-20, -20); g.closePath(); g.fillStyle = 'rgba(38,116,204,.24)'; g.fill();
  line(0); g.lineTo(w + 20, h + 20); g.lineTo(w + 20, -20); g.closePath(); g.fillStyle = 'rgba(196,52,30,.13)'; g.fill();
  g.save(); g.clip(); g.beginPath(); for (let x = -h; x < w + h; x += 9){ g.moveTo(x, 0); g.lineTo(x - h, h); } g.strokeStyle = 'rgba(150,30,14,.13)'; g.lineWidth = 1.4; g.stroke(); g.restore();
  // siatka
  g.beginPath(); const kx = (w - 2*M)/8, ky = (h - 2*M)/Math.max(3, Math.round((h - 2*M)/kx)); for (let x = M + kx; x < w - M - 2; x += kx){ g.moveTo(x, M); g.lineTo(x, h - M); } for (let y = M + ky; y < h - M - 2; y += ky){ g.moveTo(M, y); g.lineTo(w - M, y); } g.strokeStyle = 'rgba(30,40,46,.20)'; g.lineWidth = 1; g.stroke();
  // sama linia: niebieska od nas, czerwona od nich, zęby w stronę wroga
  g.lineJoin = 'round'; g.lineCap = 'round';
  line(1.5); g.strokeStyle = 'rgba(12,18,22,.35)'; g.lineWidth = 11; g.stroke(); line(2.6); g.strokeStyle = '#c8331c'; g.lineWidth = 4.6; g.stroke(); line(-2.2); g.strokeStyle = '#1f6fc4'; g.lineWidth = 5; g.stroke();
  let acc = 14; g.fillStyle = '#1f6fc4'; g.strokeStyle = '#0d2740'; g.lineWidth = 1; for (let i = 1; i < P.length; i++){ const [x0, y0] = P[i-1], [x1, y1] = P[i], L = Math.hypot(x1 - x0, y1 - y0); acc += L; if (acc < 34) continue; acc = 0;
    const tx = (x1 - x0)/L, ty = (y1 - y0)/L, nx = ty, ny = -tx, s = 7; g.beginPath(); g.moveTo(x1 - tx*s, y1 - ty*s); g.lineTo(x1 + nx*12, y1 + ny*12); g.lineTo(x1 + tx*s, y1 + ty*s); g.closePath(); g.fill(); g.stroke(); }
  // ramka arkusza z literami i cyframi
  g.fillStyle = '#e9ece2'; g.fillRect(0, 0, w, M); g.fillRect(0, h - M, w, M); g.fillRect(0, 0, M, h); g.fillRect(w - M, 0, M, h);
  g.strokeStyle = '#1b262c'; g.lineWidth = 1.5; g.strokeRect(M - 0.5, M - 0.5, w - 2*M + 1, h - 2*M + 1); g.fillStyle = '#1b262c';
  g.font = '700 ' + (M - 4) + 'px "Saira Waska", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 8; i++){ const x = M + kx*(i + 0.5); g.fillText('ABCDEFGH'[i], x, M/2 + 0.5); g.fillText('ABCDEFGH'[i], x, h - M/2 + 0.5); g.fillRect(M + kx*i - 0.5, 0, 1, M); g.fillRect(M + kx*i - 0.5, h - M, 1, M); }
  for (let i = 0; M + ky*(i + 0.5) < h - M; i++){ const y = M + ky*(i + 0.5); g.fillText(i + 1, M/2, y); g.fillText(i + 1, w - M/2, y); g.fillRect(0, M + ky*i - 0.5, M, 1); g.fillRect(w - M, M + ky*i - 0.5, M, 1); }
}
let raf = 0;
export function paintFront(cv, to, act, from){
  cancelAnimationFrame(raf); if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches){ drawFront(cv, to, act); return; }
  const t0 = performance.now() + 260, T = 1100, step = () => { if (!cv.isConnected) return; const k = Math.max(0, Math.min(1, (performance.now() - t0)/T)), e = 1 - (1 - k)**3;
    drawFront(cv, { b: from.b + (to.b - from.b)*e, y: from.y + (to.y - from.y)*e }, act); if (k < 1) raf = requestAnimationFrame(step); };
  step();
}
