/* =========================================================================
   FRONT — JAK WYGLĄDA ATAK

   Uwaga gracza z 23.12.2026: „każda jednostka powinna mieć lepszą animację
   ataku, bardziej musi być czuć medyków czy miotaczy ognia, a jak coś jest
   lepsze, powinno być bardziej widoczne”.

   Dlatego każda broń ma tu własny obraz, po którym poznaje się ją bez patrzenia
   na jednostkę:
     piechota    seria trzech smug, każda z własnym błyskiem i kopnięciem
     łazik       pasek kartacza: cztery smugi jedna za drugą, sypią się łuski
     snajper     czerwony promień celownika, a potem jedna kreska przez pole
     miotacz     ciągła struga ognia, która rośnie do celu i zostawia pożar
     medyk       zielona wstęga z impulsami, które płyną do rannego
     rakiety     słup ognia z tyłu rury, rakieta z warkoczem dymu (scene3d.js)
     czołg       język ognia, odrzut całego kadłuba, wybuch na celu
     haubica     słup ognia w górę, pierścień kurzu, ciężki pocisk
     kolos       dwa działa na zmianę, fala po ziemi przy trafieniu
     śmigłowiec  dwa kartacze spod skrzydeł, kurz idzie po ziemi do celu

   KAŻDA BROŃ MA TEŻ SWÓJ RYTM (RYTM niżej, drugie zdanie gracza z tego samego dnia: „musi być fajna animacja ataku,
   odpowiedni czas animacji dla każdej jednostki”). Strzał składa się z trzech części: przygotowanie, które widać, zanim
   padnie, sam strzał i powrót do gotowości. Rakietowiec klęka, wypuszcza rakietę, a potem opuszcza rurę i ładuje;
   piechur strzela krótką serią i zaraz jest gotowy. Czasy mieszczą się w przerwie między strzałami (battle.RB.BRON).

   ILE TEGO WIDAĆ, WYNIKA Z SIŁY, A NIE Z OZDOBY. `g` (0–3) to logarytm tego,
   ile razy mocniej jednostka bije od zwykłej (battle.krMoc): poziom karty,
   belki weterana, trofea, awanse. Ta sama liczba powiększa błysk, smugę,
   strugę i wybuch, więc kto widzi większy ogień, ten widzi większe obrażenia.

   Moduł nie zna sceny: dostaje od scene3d.js zestaw pędzli (initAtaki).
   ========================================================================= */

import { S } from './state.js';
import { U } from './config.js';
import { krMoc, spcFx } from './battle.js';

let F = null;
export const initAtaki = f => { F = f; };
const R = (a, b) => a + Math.random()*(b - a), fr = x => x - Math.floor(x), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const raz = (dt, n) => { const q = dt*n; return (q | 0) + (Math.random() < q - (q | 0) ? 1 : 0); };      // ile sztuk w tej klatce przy n na sekundę
const LOG = 1/Math.log(1.3);
export const stopien = u => clamp(Math.log(Math.max(1, krMoc(u)))*LOG, 0, 3);
/* WIELKOŚĆ: poziom karty i belki widać po samej sylwetce. Skromnie, żeby szyk się nie rozjechał. */
export const wzrost = u => (u.sc || 1)*(1 + 0.08*((u.lvl || 1) - 1) + 0.03*(u.rank || 0));
// wykończenie pancerza w shaderze (surface3d U_COL): 0 zwykłe · 1 jasna stal · 2 złoto
export const ranga = u => u.side === 'p' ? Math.min(2, Math.max((u.lvl || 1) - 1, (u.rank || 0) >= 3 ? 2 : (u.rank || 0) >= 2 ? 1 : 0)) : u.boss || u.elite ? 2 : 0;

// barwa smugi: nasi od błękitu przez biel do złota, wróg od czerwieni do pomarańczu
const barwa = (u, g) => u.side === 'p' ? (g > 1.9 ? 0xffd890 : g > 0.9 ? 0xbfeaff : 0x6fc0ff) : (g > 1 ? 0xffb060 : 0xff6a4a);
const SERIA = { inf:[4, 0.085], lazik:[8, 0.055], heli:[7, 0.07] };                  // ile smug w serii i co ile sekund
/* pre — ile sekund przed strzałem widać przygotowanie · kl — jak nisko klęka · trz — ile po strzale zostaje na kolanie
   prz — [od, do, jak nisko] po strzale przeładowuje · od — jak szybko broń wraca po odrzucie (na sekundę) · bryla — jak szybko wraca cała sylwetka */
export const RYTM = {
  inf:  { pre:0.25, kl:0,    trz:0,   prz:[0.62, 1.05, 0.4], od:9,   bryla:7 },
  rkt:  { pre:0.75, kl:1,    trz:0.6, prz:[0.7, 1.65, 1],    od:1.9, bryla:2.6 },
  snip: { pre:1.4,  kl:1,    trz:0.9, prz:[0.45, 1.15, 0.45], od:2.6, bryla:4 },
  ogn:  { pre:0.2,  kl:0.18, trz:0.6, prz:null,              od:8,   bryla:7 },
  med:  { pre:0,    kl:0.3,  trz:0,   prz:null,              od:6,   bryla:7 },
  lazik:{ pre:0.3, od:1/0.25, bryla:5 }, heli:{ pre:0.3, od:1/0.2, bryla:5 },
  tank: { pre:0.45, od:1/0.75, bryla:1.9, dym:0.9 }, kolos:{ pre:0.5, od:1/0.6, bryla:1.8, dym:0.8 }, arty:{ pre:0.9, od:1/1.1, bryla:1.5, dym:1.5 },
};
const garb = (t, a, b) => t <= a || t >= b ? 0 : Math.min(1, (t - a)/0.22)*Math.min(1, (b - t)/0.28);      // szybko w dół, chwila na dole, szybko w górę
/* co robi ciało między strzałami: v.kl klęk, v.prz przeładowanie, v.go gotowość 0–1 przed strzałem */
export function rytm(u, v, dt, shot, stoi){
  const r = RYTM[u.type]; if (!r) return; v.ts = shot ? 0 : (v.ts == null ? 9 : v.ts) + dt;
  const cel = stoi && u.aimT > 0.7 && !(u.stunT > 0), blisko = cel && u.cd > 0 && u.cd < r.pre; v.go = blisko ? 1 - u.cd/r.pre : 0;
  if (r.kl != null){ const k = stoi && (blisko || v.ts < r.trz || (u.type === 'med' && u.hzT > 0)) ? r.kl : 0; v.kl = (v.kl || 0) + clamp(k - (v.kl || 0), -dt*4.2, dt*4.2); v.prz = stoi && r.prz ? garb(v.ts, r.prz[0], r.prz[1])*r.prz[2] : Math.max(0, (v.prz || 0) - dt*5); }
}
const ODRZUT = { tank:3.6, arty:5, kolos:2.6, lazik:0.5, rkt:1.5, snip:1.6, inf:0.35 };      // o ile strzał cofa całą jednostkę

/* JĘZYK OGNIA u wylotu: smużka, która wylatuje z lufy i gaśnie po kilku klatkach. */
function jezyk(x, h, z, ca, sa, s, c, k, life = 0.085){ F.spark(x + ca*s*2.6, h, z - sa*s*2.6, { vx:ca*150, vz:-sa*150, vy:0, g:1, life, s, c, k }); }
function kurzWkolo(x, z, r, n, sp){ for (let i = 0; i < n; i++){ const a = i/n*6.283 + R(-0.2, 0.2); F.puff(x + Math.cos(a)*r, 2.5, z + Math.sin(a)*r*0.8, { s0:7, s1:22 + r, life:R(0.6, 1), a:0.32, tone:F.KURZ, vx:Math.cos(a)*sp, vz:Math.sin(a)*sp*0.75, vy:R(3, 8), drag:2 }); } }
const luska = (x, h, z, ca, sa) => F.spark(x, h, z, { vx:sa*R(18, 36), vz:ca*R(18, 36), vy:R(18, 38), g:150, life:0.45, s:1.7, c:0xffc860, k:1.7 });

/* STRZAŁ Z SYMULACJI (S.tracers) → to, co widać. Zwraca false, gdy broń nie ma
   tu swojego obrazu: wtedy scena rysuje zwykłą smugę.                          */
export function smugaBroni(t){
  const u = t.by, v = u && u._v, m = u && u._mz; if (!v || !m) return false;
  const g = v.g = stopien(u), T = u.type, c = barwa(u, g), kr = t.w > 1.5;      // kr — cel, na który ta broń jest dobra
  if (t.flame){ v.fl = 0.62; v.fx = t.x2; v.fz = t.y2; return true; }
  if (SERIA[T]){ v.ser = { n:SERIA[T][0] + (g > 1.6 ? 1 : 0), dt:SERIA[T][1], t:0, x:t.x2, z:t.y2, c, w:0.9 + 0.32*g + (kr ? 0.5 : 0), g, i:0 }; return true; }
  if (T === 'snip'){ F.smuga({ x1:m[0], h1:m[1], z1:m[2], x2:t.x2, z2:t.y2, w:1 + 0.4*g, c:u.side === 'p' ? (g > 1.9 ? 0xffe0a0 : 0xd6f0ff) : 0xffb0a0, L:90, dur:0.34 + 0.05*g, kreska:1, isk:7 + 2*g }); return true; }
  if (T === 'tank' || T === 'kolos'){ const dz = t.side || 0;
    F.smuga({ x1:m[0], h1:m[1], z1:m[2] + dz, x2:t.x2, z2:t.y2, w:(T === 'kolos' ? 2.3 : 1.9) + 0.45*g, c, L:26 + 6*g, dur:0, isk:4, wyb:(T === 'kolos' ? 15 : 11) + 5*g, fala:T === 'kolos' ? 26 + 8*g : 0 }); return true; }
  return false;
}
// jeden nabój z serii: błysk, język, łuska i smuga lecąca z tego miejsca, gdzie lufa jest TERAZ
function naboj(u, v, m, ca, sa, foot){
  const s = v.ser, air = u.type === 'heli', b = air ? (s.i % 2 ? 5.5 : -5.5) : u.type === 'lazik' ? (s.i % 2 ? 0.9 : -0.9) : 0; s.i++;
  const x = m[0] + sa*b, z = m[2] + ca*b, h = m[1];
  F.spark(x, h, z, { life:0.05, s:(foot ? 12 : 16)*(1 + 0.22*s.g), c:0xffdc98, k:3.2, f:1 }); jezyk(x, h, z, ca, sa, (foot ? 1.7 : 2.3)*(1 + 0.2*s.g), 0xffb860, 3.4, 0.06);
  if (F.dens() > 1.1) luska(x - ca*6, h, z + sa*6, ca, sa);
  const k = (s.i - 1)/Math.max(1, s.n - 1);
  // śmigłowiec przeciąga serię po ziemi: pierwsze trafiają przed celem, ostatnie w cel
  const cx = air ? s.x - ca*(1 - k)*26 : s.x + R(-3, 3), cz = air ? s.z + sa*(1 - k)*26 + (s.i % 2 ? 3 : -3) : s.z + R(-3, 3);
  F.smuga({ x1:x, h1:h, z1:z, x2:cx, z2:cz, w:s.w*(foot ? 0.9 : 1.05), c:s.c, L:air ? 34 : 24 + 5*s.g, dur:0, isk:2, kurz:air ? 1 : 0.4 });
  v.r0 = 1; if (!foot) v.r1 = 1;
}

/* MIOTACZ. Struga żyje między strzałami symulacji, więc wygląda jak ogień z dyszy,
   a nie jak wybuch co pół sekundy. Trzy warstwy: rozżarzony rdzeń przy lufie,
   ogień, który rośnie do celu, i czarny dym nad pożarem.                          */
function struga(u, v, m, dt, t){
  const g = v.g || 0, on = Math.min(1, v.fl*5), dx = v.fx - m[0], dz = v.fz - m[2], d = Math.hypot(dx, dz) || 1, w = Math.sin(t*11 + v.seed*40)*0.05, L = clamp(d + 24, 58, 96)*(1 + 0.08*g);
  const a0 = Math.atan2(dz, dx) + w, T = 0.30, sp = L/T*1.28, migot = 0.86 + 0.14*Math.sin(t*37 + v.seed*9), lep = u.side === 'p' && spcFx('ogn') === 1;
  for (let i = raz(dt, 58 + 16*g); i > 0; i--){ const a = a0 + R(-0.085, 0.085)*(1 + 0.15*g), q = R(0, 7);
    F.puff(m[0] + Math.cos(a)*q, m[1] + R(-0.6, 0.6), m[2] + Math.sin(a)*q, { solid:1, s0:7 + 1.4*g, s1:(27 + 6*g)*R(0.8, 1.2), life:T*R(0.85, 1.35), a:0.9*on, heat:R(0.86, 1.2), hl:1.05, tone:0.03, vx:Math.cos(a)*sp, vz:Math.sin(a)*sp, vy:R(-5, 9), drag:1.5 }); }
  for (let i = raz(dt, 26 + 8*g); i > 0; i--){ const a = a0 + R(-0.05, 0.05);
    F.spark(m[0] + Math.cos(a)*4, m[1], m[2] + Math.sin(a)*4, { vx:Math.cos(a)*sp*1.05, vz:Math.sin(a)*sp*1.05, vy:R(-3, 6), life:T*R(0.55, 0.95), s:4.5 + 1.3*g, s1:12 + 3.5*g, c:g > 1.9 ? 0xff9a30 : 0xff6a14, k:0.5 }); }
  F.spark(m[0], m[1], m[2], { life:0.05, s:(9 + 2*g)*migot, c:0xffb050, k:1.7*on, f:1 });
  // u celu: języki po ziemi, żar w górę, czarny dym
  for (let i = raz(dt, 13 + 5*g); i > 0; i--) F.puff(v.fx + R(-13, 13), 2, v.fz + R(-10, 10), { s0:7, s1:R(15, 24) + 3*g, life:R(0.4, 0.75), a:0.8, heat:R(0.85, 1.1), hl:0.9, tone:0.03, vy:R(20, 42), vx:R(-6, 6) });
  for (let i = raz(dt, 15 + 6*g); i > 0; i--) F.spark(v.fx + R(-10, 10), R(4, 12), v.fz + R(-8, 8), { vx:R(-22, 26), vz:R(-16, 16), vy:R(40, 90), g:70, life:R(0.4, 0.9), s:2.2, c:0xffa040, k:3.6 });
  if (raz(dt, 5)) F.puff(v.fx + R(-8, 8), 12, v.fz, { s0:12, s1:36 + 5*g, life:R(1.1, 1.8), a:0.36, tone:0.035, heat:0.5, hl:0.18, vy:R(24, 38) });
  const mx = m[0] + dx*0.6, mz = m[2] + dz*0.6;
  F.light({ x:mx, h:13, z:mz, range:130 + 22*g, color:0xff7a28, k:(0.9 + 0.2*g)*migot*on, prio:1.45 });
  F.oval(m[0] + Math.cos(a0)*L*0.55, m[2] + Math.sin(a0)*L*0.55, L*1.5, 44 + 8*g, -a0, 0xff6a20, 0.40*migot*on);
  if ((v.fz2 = (v.fz2 || 0) - dt) <= 0){ v.fz2 = 0.42; F.burn({ x:v.fx + R(-11, 11), z:v.fz + R(-8, 8), t:(lep ? 2.6 : 1.2) + 0.4*g, size:2.6 + 0.5*g }); if (Math.random() < 0.45) F.mark({ c:2, x:v.fx + R(-6, 6), y:v.fz + R(-5, 5), r:17 + 3*g, a:0.55, ang:R(0, 6.28), life:34 }); }
  v.r0 = 0.62 + 0.16*Math.sin(t*46);                                  // dysza szarpie w rękach
}

/* MEDYK. Dwie splecione nitki biegną łukiem do rannego, a po nich płyną impulsy;
   ranny stoi w zielonym świetle i wychodzą z niego krzyżyki. Zastrzyk (droga karty)
   zmienia barwę na złotą zieleń, bo robi coś jeszcze: przyspiesza strzelanie.   */
const N = 15;
function wstega(u, v, m, dt, t){
  const o = u.hz, zyje = o && o.hp > 0, on = u.hzT > 0 && zyje; if (u.hzT > 0) u.hzT -= dt;
  v.ht = clamp((v.ht || 0) + (on ? 5 : -5)*dt, 0, 1); if (v.ht <= 0 || !zyje) return;
  if (o._hzK !== t){ o._hzK = t; o._hzN = 0; } const kt = o._hzN++;                  // który to medyk przy tym rannym w tej klatce
  const k = v.ht/(1 + 0.6*kt), g = v.g = u.side === 'p' ? stopien(u) : 0, zas = u.side === 'p' && spcFx('med') === 1, c = zas ? 0xc8ff4a : 0x3dff8e;
  const x1 = m[0], h1 = m[1] + 1, z1 = m[2], x2 = o.x, h2 = 12, z2 = o.y, dx = x2 - x1, dz = z2 - z1, d = Math.hypot(dx, dz) || 1, nx = -dz/d, nz = dx/d, up = 9 + d*0.20;
  for (let s = 0; s < 2; s++){ let px = x1, ph = h1, pz = z1;
    for (let i = 1; i <= N; i++){ const f = i/N, w = Math.sin(f*9.4 - t*7 + s*3.1416)*(2.1 + 0.5*g)*Math.sin(f*3.1416), x = x1 + dx*f + nx*w, z = z1 + dz*f + nz*w, h = h1 + (h2 - h1)*f + Math.sin(f*3.1416)*up;
      const q = fr(t*1.7 - f*1.15 + s*0.5), imp = Math.exp(-q*7) + Math.exp(-(1 - q)*16);
      F.belka(px, ph, pz, x, h, z, (0.7 + 0.26*g)*(1 + imp*1.2), c, (0.6 + 3*imp)*k*Math.min(1, (1.12 - f)*5)); px = x; ph = h; pz = z; } }
  if (raz(dt, 26)){ const f = Math.random(); F.spark(x1 + dx*f, h1 + (h2 - h1)*f + Math.sin(f*3.1416)*up, z1 + dz*f, { vx:R(-8, 8), vy:R(-4, 10), vz:R(-8, 8), life:0.5, s:3.4, c, k:2.4 }); }
  F.spark(x1, h1, z1, { life:0.05, s:(9 + 2*g)*(0.8 + 0.2*Math.sin(t*12)), c, k:1.8*k, f:1 });
  if (!kt) F.light({ x:x2, h:20, z:z2, range:78 + 12*g, color:c, k:(0.6 + 0.15*g)*k, prio:1.35 });
  // ranny: krążek światła i krzyżyki w górę
  if (!kt) F.glow(x2, z2, 21 + 3*g, c, 0.42*k);
  for (let i = raz(dt, (2.6 + 1.1*g)/(1 + kt)); i > 0; i--) F.spark(x2 + R(-10, 10), R(14, 22), z2 + R(-3, 3), { f:4, vy:R(34, 46), life:R(0.9, 1.25), s:R(9, 11) + 1.6*g, c:zas && Math.random() < 0.5 ? 0xffd84a : c, k:1.15 });
  F.glow(u.x, u.y, 15, c, 0.28*k);
  const bicie = fr(t*1.7); v.r0 = Math.max(v.r0, bicie < 0.12 ? 0.55 : 0);
}

/* CO KLATKĘ, dla każdej widocznej jednostki. v — pamięć animacji (u._v), m — wylot
   lufy w świecie, a — kąt lufy, shot — strzał padł w tej klatce.                   */
export function atak(u, v, m, a, dt, shot, foot, t){
  const ca = Math.cos(a), sa = Math.sin(a), T = u.type, p = u.side === 'p';
  if (shot){ const g = v.g = stopien(u), k = 1 + 0.2*g; v.bk = Math.min(1.4, 0.9 + 0.15*g); if (T === 'kolos') v.dr = 0.2;
    if (T === 'tank' || T === 'kolos' || T === 'arty'){ const w = T === 'tank' ? 1 : T === 'arty' ? 1.3 : 1.25;
      jezyk(m[0], m[1], m[2], ca, sa, 4.6*w*k, 0xffb058, 3.8, 0.12); jezyk(m[0], m[1], m[2], ca, sa, 2.8*w*k, 0xfff0c8, 5, 0.09);
      for (const s of [-1, 1]) jezyk(m[0], m[1], m[2], ca*0.35 + s*sa*0.93, sa*0.35 - s*ca*0.93, 2.6*w*k, 0xff9a48, 3, 0.09);      // hamulec wylotowy: ogień na boki
      for (let i = 0; i < 4 + g; i++) F.puff(m[0] + ca*i*4, m[1] + R(-1, 1), m[2] - sa*i*4, { s0:5*w, s1:(17 + i*3)*w, life:R(0.7, 1.1), a:0.42, tone:0.34, vx:ca*(70 - i*9), vz:-sa*(70 - i*9), vy:T === 'arty' ? R(16, 30) : R(4, 10), drag:2.6, heat:1, hl:0.16 });
      kurzWkolo(u.x + ca*12*w, u.y - sa*12*w, 9*w, T === 'arty' ? 10 : 6, (26 + 10*w)*k);
      if (T !== 'tank') F.shock({ x:u.x, z:u.y, r:(T === 'arty' ? 40 : 34)*k, t:0, dur:0.3, c:[0.55, 0.42, 0.28] }); }
    else if (T === 'rkt'){ jezyk(m[0] - ca*20, m[1], m[2] + sa*20, -ca, -sa, 3.8*k, 0xff9a40, 4, 0.13);       // słup ognia z tyłu rury
      for (let i = 0; i < 5; i++) F.puff(m[0] - ca*(18 + i*5), m[1] + R(-1, 2), m[2] + sa*(18 + i*5), { s0:4 + i, s1:(18 + i*3)*k, life:R(0.6, 1), a:0.5, tone:0.62, vx:-ca*(75 - i*8), vz:sa*(75 - i*8), vy:R(2, 8), drag:2.8, heat:0.9, hl:0.14 }); }
    else if (T === 'snip'){ jezyk(m[0], m[1], m[2], ca, sa, 3.2*k, 0xfff0d0, 5, 0.1); for (let i = 0; i < 3; i++) F.puff(m[0] + ca*i*5, m[1], m[2] - sa*i*5, { s0:3, s1:13, life:0.8, a:0.32, tone:0.6, vx:ca*32, vz:-sa*32, vy:4, drag:2.4 }); kurzWkolo(m[0], m[2], 4, 4, 18); }
  }
  const r = RYTM[T] || { bryla:5 }; if (v.bk > 0) v.bk = Math.max(0, v.bk - dt*r.bryla);
  // lufa dymi jeszcze chwilę po strzale; przed strzałem żarzy się, im bliżej, tym mocniej
  if (r.dym && v.ts < r.dym && raz(dt, 16*(1 - v.ts/r.dym))) F.puff(m[0] + ca*2, m[1] + 1, m[2] - sa*2, { s0:3, s1:13, life:R(0.8, 1.3), a:0.34, tone:0.62, vx:ca*6, vz:-sa*6, vy:R(12, 20), drag:1.2 });
  if (v.go > 0 && (T === 'tank' || T === 'kolos' || T === 'arty' || T === 'rkt')) F.spark(m[0], m[1], m[2], { life:0.05, s:2 + 5*v.go, c:p ? 0x9fd8ff : 0xffa070, k:1 + 2*v.go, f:1 });
  if (T === 'kolos' && v.dr > 0 && (v.dr -= dt) <= 0){ v.brl ^= 1; if (v.brl) v.r1 = 1; else v.r0 = 1; const b = v.brl ? 5.8 : -5.8; jezyk(m[0] + sa*b, m[1], m[2] + ca*b, ca, sa, 4.8, 0xffb058, 3.8, 0.11); F.spark(m[0] + sa*b, m[1], m[2] + ca*b, { life:0.06, s:34, c:0xffd890, k:3, f:1 }); v.bk = Math.max(v.bk, 0.8); }
  if (v.ser){ const s = v.ser; s.t -= dt; for (let i = 0; i < 3 && s.n > 0 && s.t <= 0; i++){ naboj(u, v, m, ca, sa, foot); s.n--; s.t += s.dt; } if (s.n <= 0) v.ser = null; else if (foot) v.r0 = Math.max(v.r0, 0.3); }
  if (T === 'ogn'){
    if (v.fl > 0){ v.fl -= dt; if (u.stunT > 0) v.fl = 0; else struga(u, v, m, dt, t); }
    else F.spark(m[0], m[1] + 0.6, m[2], { life:0.05, s:4.2 + 1.2*Math.sin(t*21 + v.seed*30), c:0xff9a3a, k:2.6 });      // płomyk na dyszy: broń gotowa
  } else if (T === 'med') wstega(u, v, m, dt, t);
  else if (T === 'snip' && v.go > 0){      // promień celownika przed strzałem
    const k = v.go*v.go; F.belka(m[0], m[1], m[2], u.ax, 8, u.ay, 0.34, p ? 0x4ab8ff : 0xff3a2a, 0.5 + 1.8*k); F.spark(u.ax, 9, u.ay, { life:0.05, s:3 + 3*k, c:p ? 0x7fd0ff : 0xff5040, k:2.4 }); }
}
// o ile strzał cofa całą bryłę (jednostki świata), wzdłuż lufy
export const cofniecie = (u, v) => v.bk > 0 ? v.bk*v.bk*(ODRZUT[u.type] || 0) : 0;

/* SKOSZONY. Kto ginie od swojej kontry (battle.KLADZIE albo mocne trafienie), ten ginie od tej właśnie broni, a nie byle jak.
   Gracz 26.12.2026: „inne jednostki nie widać, żeby tak wymiatały”: do tej pory własny obraz zabicia miała tylko rakieta.
   k — w którą stronę leciał pocisk (1 w prawo). Zwraca, jak rzuca ciałem: { w górę, w bok } albo wieżą pojazdu. */
export function skosil(d, k, foot){
  const x = d.x, z = d.y, isk = (n, c, a, b, s = 2.6) => { for (let i = 0; i < n; i++) F.spark(x, 8, z, { vx:k*R(a*0.3, a), vz:R(-a, a)*0.45, vy:R(b*0.4, b), g:170, life:R(0.3, 0.6), s, c, k:4 }); };
  const kurz = (n, r, vy, s) => { for (let i = 0; i < n; i++){ const a = R(0, 6.28); F.puff(x + Math.cos(a)*r*0.4, 3, z + Math.sin(a)*r*0.3, { vx:Math.cos(a)*r*1.6, vz:Math.sin(a)*r, vy:R(vy*0.5, vy), s0:s, s1:s*2.6, life:R(0.6, 1.1), a:0.5, tone:F.KURZ, drag:1.8 }); } };
  const fala = (r, c) => F.shock({ x, z, r, t:0, dur:0.34, c });
  switch (d.kon){
    case 'snip': F.spark(x, 13, z, { life:0.12, s:46, c:0xff6a50, k:2.8, f:1 }); isk(5, 0xffb0a0, 150, 60); return foot ? { up:34, bok:46*k } : null;
    case 'lazik': for (let i = 0; i < 4; i++) F.puff(x + k*i*7, 2, z + R(-5, 5), { vx:k*30, vy:R(14, 30), s0:5, s1:15, life:R(0.4, 0.7), a:0.5, tone:F.KURZ, drag:1.6 }); isk(8, 0xffd070, 170, 80); return foot ? { up:44, bok:34*k } : null;
    case 'tank': fala(38, [1.3, 0.8, 0.35]); kurz(6, 22, 60, 7); isk(9, 0xffb040, 130, 150, 3); return { up:92, bok:30*k };
    case 'kolos': fala(56, [1.6, 0.9, 0.35]); kurz(9, 30, 80, 9); isk(12, 0xffa030, 160, 180, 3.4); return { up:120, bok:40*k };
    case 'arty': fala(50, [1.3, 0.9, 0.45]); kurz(9, 24, 120, 9); isk(10, 0xffc060, 90, 210, 3.2); return { up:130, bok:14*k };
    case 'ogn': F.burn({ x, z, t:2.6, size:2.6 }); for (let i = 0; i < 6; i++) F.puff(x + R(-6, 6), R(4, 12), z + R(-4, 4), { vy:R(30, 56), s0:8, s1:18, life:R(0.4, 0.8), a:0.8, heat:1.2, hl:0.8, tone:0.04 }); isk(6, 0xff8a30, 50, 110); return null;
    case 'heli': for (let i = 0; i < 6; i++) F.puff(x + R(-5, 5), 6 + i*9, z + R(-4, 4), { vy:R(34, 60), s0:11, s1:24, life:R(0.5, 0.9), a:0.8, heat:1.25, hl:0.7, tone:0.05 }); fala(44, [1.5, 0.8, 0.3]); isk(10, 0xffb040, 120, 170, 3); return { up:100, bok:24*k };
    case 'inf': isk(6, 0xffe08a, 120, 70); return foot ? { up:22, bok:18*k } : null;
  }
  return null; }

/* CO JEST LEPSZE, TO WIDAĆ, zanim jeszcze strzeli: rozżarzony wylot u wzmocnionych,
   błysk i pierścień przy awansie na weterana, złote iskry u pobudzonych Zastrzykiem. */
export function wyroznij(u, v, m, dt, t){
  if (u.rank > 0 && v.rk !== u.rank){ if (v.rk != null || u.kv) { F.spark(u.x, 16, u.y, { life:0.3, s:44, c:0xffd860, k:2.2, f:1 });
      for (let i = 0; i < 10; i++) F.spark(u.x + R(-7, 7), R(2, 12), u.y + R(-5, 5), { vy:R(50, 95), vx:R(-14, 14), vz:R(-8, 8), g:60, life:R(0.5, 0.9), s:2.6, c:0xffd860, k:3.6 }); } }
  v.rk = u.rank || 0;
  /* DOBRZE CZY ŹLE DOBRANA BROŃ (sim.dmgTo, tabela battle.BIJE): słabe trafienie odbija się szarymi iskrami, mocne wyrywa ogień.
     Kto patrzy na walkę, widzi, że piechota nic czołgowi nie robi, zanim policzy paski.                                    */
  const H = 6 + U[u.type].sz*0.5, hh = u.type === 'heli' ? 40 : 8;
  if (u.odb > 0){ if (!(v.odb > 0)) for (let i = 0; i < 4; i++) F.spark(u.x + R(-H, H)*0.6, hh + R(0, 6), u.y + R(-3, 3), { vx:R(-60, 60), vy:R(40, 100), vz:R(-30, 30), g:190, life:R(0.25, 0.4), s:1.9, c:0xc9d4da, k:2 }); v.odb = 0.22; u.odb -= dt; } else v.odb = Math.max(0, (v.odb || 0) - dt);
  if (u.traf > 0){ if (!(v.traf > 0)){ F.spark(u.x, hh + 3, u.y, { life:0.1, s:20 + H, c:0xffc060, k:2.6, f:1 }); for (let i = 0; i < 6; i++) F.spark(u.x + R(-H, H)*0.5, hh, u.y, { vx:R(-80, 80), vy:R(50, 130), vz:R(-40, 40), g:170, life:R(0.3, 0.55), s:2.8, c:0xffa040, k:4 }); } v.traf = 0.3; u.traf -= dt; } else v.traf = Math.max(0, (v.traf || 0) - dt);
  const g = u.side === 'p' ? v.g || 0 : 0; if (g > 1.2 && u.type !== 'ogn' && u.type !== 'med') F.spark(m[0], m[1], m[2], { life:0.05, s:2.4 + 1.3*g, c:g > 1.9 ? 0xffc050 : 0x8fdcff, k:1.5 + 0.35*Math.sin(t*6 + v.seed*20) });
  if (u.side === 'p' && S.kr && ((u.healT > 0 && spcFx('med') === 1) || S.kr.muszT > 0) && raz(dt, 9)) F.spark(u.x + R(-6, 6), R(3, 10), u.y + R(-4, 4), { vy:R(46, 80), g:20, life:0.4, s:2.4, c:0xffe04a, k:3.4 });
}
