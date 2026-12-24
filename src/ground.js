/* =========================================================================
   FRONT — TEREN LICZONY PRZEZ KOD

   Mapa nie jest układana z kafli ani malowana. Tu powstają trzy rzeczy:

     · RZEŹBA (siatka wysokości co 12 jednostek): pole walki, baza i twierdza
       leżą na płaskim, a poza nimi teren wstaje TARASAMI — łagodny stok,
       urwisko, płaskowyż — więc brzeg mapy to skarpy, nie wał ziemi;
     · MAPA STERUJĄCA (piksel co 4 jednostki): ile w danym miejscu trawy, skały
       i ściółki oraz jak daleko jest do osi najbliższej drogi. Sam wygląd
       gruntu (kamyki, źdźbła, popękany asfalt, koleiny) robi shader
       z surface3d.js, dlatego teren jest ostry przy każdym przybliżeniu;
     · ROZSTAWIENIE obiektów: zagajniki, głazy pod urwiskami, zapory, drut,
       wraki i leje — tym gęściej, im bliżej bastionu.

   Wszystko po funkcji mieszającej z pozycji, więc ta sama mapa wygląda tak
   samo po każdym wejściu. Liczone raz na mapę, nie co klatkę.
   ========================================================================= */

import { CELL } from './config.js';

// Deterministyczne mieszanie po pozycji: ta sama mapa wygląda tak samo po każdym wejściu.
// ZI przesuwa cały szum: bitwy wyprawy mają własne ziarno (run.mission), więc dwie na tej samej krainie nie wyglądają tak samo.
let ZI = 0;
export const setZiarno = z => { ZI = z | 0; };
function hash2(a, b){
  let n = (Math.imul((a|0) + ZI, 73856093) ^ Math.imul(b|0, 19349663)) >>> 0;
  n ^= n >>> 13; n = Math.imul(n, 1274126177) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
}
// Szum z interpolacją: wartości w węzłach rzadkiej kraty, wygładzone między nimi.
function vnoise(x, y){
  const xi = Math.floor(x), yi = Math.floor(y), xf = x-xi, yf = y-yi;
  const u = xf*xf*(3-2*xf), v = yf*yf*(3-2*yf);
  const g = (a, b) => (hash2(a, b) % 1024) / 1024;
  const a = g(xi,yi), b = g(xi+1,yi), c = g(xi,yi+1), d = g(xi+1,yi+1);
  return (a*(1-u)+b*u)*(1-v) + (c*(1-u)+d*u)*v;
}
// Ten sam szum dla pętli po sąsiednich punktach: pamięta ostatnie oczko kraty, więc skrótów nie liczy co 4 px od nowa.
// Wynik co do bitu ten sam co vnoise. Jedna sztuka na jedno wywołanie w pętli i na jedno ziarno mapy.
const szum = () => { let X = NaN, Y = NaN, a = 0, b = 0, c = 0, d = 0; const g = (p, q) => (hash2(p, q) % 1024) / 1024;
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x-xi, yf = y-yi, u = xf*xf*(3-2*xf), v = yf*yf*(3-2*yf);
    if (xi !== X || yi !== Y){ X = xi; Y = yi; a = g(xi,yi); b = g(xi+1,yi); c = g(xi,yi+1); d = g(xi+1,yi+1); }
    return (a*(1-u)+b*u)*(1-v) + (c*(1-u)+d*u)*v; }; };
const smooth = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t*t*(3 - 2*t); };
const big = (x, y) => vnoise(x/338, y/338)*0.82 + vnoise(x/135, y/135)*0.18 - 0.5;      // wielkie plamy: to one krzywią granice
const inYard = (env, x, y, m) => x > env.yard.x - m && x < env.yard.x + env.yard.w + m && y > env.yard.y - m && y < env.yard.y + env.yard.h + m;

/* CO STOI PRZY DRODZE (run.TEREN.char): las — gęstość drzew, wys — wysokość wzgórz, blisko — o ile bliżej drogi
   zaczynają się skarpy, boj — ile lejów, zapór i wraków na samej drodze, dom — ruiny domów wzdłuż drogi.        */
const CHAR = {
  '':      { las:1,    wys:1,    blisko:0,    boj:1,   dom:0 },
  pole:    { las:0.75, wys:0.7,  blisko:-0.2, boj:0.9, dom:0.12 },
  las:     { las:2.3,  wys:0.75, blisko:0,    boj:0.7, dom:0 },
  skaly:   { las:0.7,  wys:1.75, blisko:0.55, boj:0.9, dom:0 },
  ruiny:   { las:0.45, wys:0.55, blisko:-0.3, boj:1.6, dom:0.8 },
  step:    { las:0.3,  wys:0.3,  blisko:-0.4, boj:0.8, dom:0.05 },
  wzgorze: { las:1.2,  wys:1.5,  blisko:0.2,  boj:0.9, dom:0.06 },
  front:   { las:0.3,  wys:1.1,  blisko:0,    boj:2.2, dom:0.2 },
};
const char = env => CHAR[env.char] || CHAR[''];

// Rodzaj gruntu w punkcie — ta sama reguła co w mapie sterującej, dla rozstawiania obiektów.
function matAt(env, x, y){
  if (inYard(env, x, y, 18)) return 'plac';
  const n = big(x, y);
  if (env.trackT(x, y) + n*0.85 < 0.95) return 'ziemia';
  const v = env.outerT(x, y) + n*0.80;
  if (v < 0.84) return 'trawa';
  if (v < 0.96) return 'krzaki';
  return vnoise(x/260 + 91, y/260 + 57) > 0.58 ? 'kamien' : 'las';
}

/* RZEŹBA. Pole gry jest płaskie — drogi, baza i twierdza leżą na zerze, bo tam
   chodzą jednostki i tam leży nakładka z informacją. Wszystko POZA tym wstaje:
   między drogami łagodne garby, na obrzeżach płaskowyże z urwiskami. Od strony
   kamery (południe) niżej, żeby skarpa nie zasłaniała drogi za sobą.          */
function flatK(env, x, y){            // 0 w płaskich prostokątach (plac bazy, twierdza), 1 z dala od nich
  let k = 1;
  for (const f of env.flats || []){
    const dx = Math.max(f.x - x, 0, x - (f.x + f.w)), dy = Math.max(f.y - y, 0, y - (f.y + f.h));
    k = Math.min(k, smooth(Math.hypot(dx, dy)/70));
  }
  return k;
}
const TER = 34;                        // wysokość jednego tarasu
function rawHeight(env, x, y){
  if (!env.relief) return 0;
  const k = flatK(env, x, y); if (k <= 0) return 0;
  const C = char(env), w = vnoise(x/105 + 17, y/105 + 23)*0.30 + vnoise(x/43 + 3, y/43 + 29)*0.10, t = env.trackT(x, y) - w, o = env.outerT(x, y) - w, t0 = 1.6 - C.blisko; if (t < t0 && o < 0.90) return 0;      // `w` wygryza w skarpie zatoki
  const n = vnoise(x/230 + 3, y/230 + 8)*0.62 + vnoise(x/74 + 11, y/74 + 2)*0.38, m = vnoise(x/31 + 5, y/31 + 9);
  const hill = smooth((t - t0)/2.2)*(6 + 34*n)*C.wys, rim = smooth((o - 0.90)/0.40)*(30 + 104*n)*C.wys;
  let h = (hill + rim)*(y > env.axisY ? 0.55 : 1)*k;
  const q = h/TER + (m - 0.5)*0.22, f = Math.floor(q), step = (f + smooth((q - f - 0.42)/0.26))*TER;        // taras: płasko → urwisko → płasko
  h = h*0.34 + Math.max(0, step)*0.66;
  return Math.max(0, h + (m - 0.5)*Math.min(6, h*0.2));
}
export const HSTEP = 12;
export function buildHeights(env){
  const M = env.margin, x = Math.floor(env.x - M), y = Math.floor(env.y - M), nx = Math.ceil((env.w + 2*M)/HSTEP) + 1, ny = Math.ceil((env.h + 2*M)/HSTEP) + 1, h = new Float32Array(nx*ny);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) h[j*nx + i] = rawHeight(env, x + i*HSTEP, y + j*HSTEP);
  return env.hg = { x, y, nx, ny, h };
}
// wysokość z siatki (dwuliniowo) — obiekty stoją dokładnie na tym, co widać
export function heightAt(env, x, y){
  const g = env.hg; if (!g) return rawHeight(env, x, y);
  const fx = Math.max(0, Math.min(g.nx - 1.001, (x - g.x)/HSTEP)), fy = Math.max(0, Math.min(g.ny - 1.001, (y - g.y)/HSTEP)), i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j*g.nx + i;
  return (g.h[k]*(1-u) + g.h[k+1]*u)*(1-v) + (g.h[k+g.nx]*(1-u) + g.h[k+g.nx+1]*u)*v;
}

/* MAPA STERUJĄCA: r trawa · g skała · b ściółka · a odległość od osi drogi/160.
   Ziemia to reszta do jedynki.                                               */
const CSTEP = 4;
export function controlMap(env){
  const M = env.margin, X = Math.floor(env.x - M), Y = Math.floor(env.y - M), w = Math.ceil((env.w + 2*M)/CSTEP), h = Math.ceil((env.h + 2*M)/CSTEP), d = new Uint8Array(w*h*4);
  const n1 = szum(), n2 = szum(), n3 = szum(), n4 = szum(), n5 = szum();
  for (let i = 0; i < w; i++){                    // kolumnami: oś i szerokość drogi zależą tylko od x, a render.trackT pamięta ostatni x
    const x = X + (i + 0.5)*CSTEP;
    for (let j = 0; j < h; j++){
      const y = Y + (j + 0.5)*CSTEP, k = (j*w + i)*4, n = n1(x/338, y/338)*0.82 + n2(x/135, y/135)*0.18 - 0.5, o = env.outerT(x, y), t0 = env.trackT(x, y), yard = inYard(env, x, y, 30);
      const t = (yard ? Math.min(t0, 0.3) : t0) + n*0.85, v = o + n*0.8, p = n3(x/64 + 7, y/64 + 3), q = n4(x/23 + 31, y/23 + 17);
      // trawa zaczyna się na poboczu, a kępami wchodzi też na sam trakt — tym rzadziej, im bliżej bastionu
      const far = Math.max(0, Math.min(1, (x - env.startX)/Math.max(1, env.endX - env.startX)));
      let gr = smooth((t - 0.78)/0.34)*(0.62 + 0.55*p); gr = Math.max(gr, smooth((p*0.62 + q*0.38 - 0.50 - far*0.12)/0.34)*0.95*smooth((t - 0.10)/0.3)*(yard ? 0 : 1));
      gr *= 1 - 0.55*smooth((far - 0.70)/0.3);
      const outer = smooth((v - 0.84)/0.16), rk = n5(x/260 + 91, y/260 + 57), hh = heightAt(env, x, y);
      let ro = outer*smooth((rk - 0.60)/0.16)*smooth((q - 0.30)/0.4)*0.75 + smooth((hh - 84 + (q - 0.5)*50)/50)*0.6; ro = Math.min(1, ro)*(0.45 + 0.6*q);
      let li = outer*(1 - Math.min(1, ro))*smooth((0.62 - rk)/0.12)*0.85;
      ro = Math.min(1, ro); li = Math.min(1 - ro, li); gr = Math.min(1 - ro - li, gr*(1 - li*0.8));
      d[k] = Math.max(0, gr)*255; d[k+1] = ro*255; d[k+2] = Math.max(0, li)*255; d[k+3] = Math.min(255, env.roadD(x, y)/160*255);
    }
  }
  return { data: d, w, h, step: CSTEP, x: X, y: Y, fade: env.fade };
}

/* Rozstawienie obiektów: co stoi w danym oczku siatki 26 × 26 — rodzaj, pozycja,
   rozmiar i ziarno.                                                          */
const rimK = (env, x, y) => { const M = env.margin, e = Math.min(x - env.x + M, env.x + env.w + M - x, y - env.y + M, env.y + env.h + M - y)/env.fade; return Math.max(0, Math.min(1, e)); };      // 0 na skraju świata, 1 w jego środku
function* placements(env){
  const T = 26, M = env.margin, gx0 = Math.floor((env.x - M)/T), gx1 = Math.ceil((env.x + env.w + M)/T), gy0 = Math.floor((env.y - M)/T), gy1 = Math.ceil((env.y + env.h + M)/T);
  const span = Math.max(1, env.endX - env.startX), C = char(env), L = Math.min(1.5, C.las);
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++){
    const hh = hash2(gx*3 + 11, gy*5 + 29), roll = hh % 100;
    const x = gx*T + T/2 + (((hh >>> 17) % 100)/100 - 0.5)*T*0.8, y = gy*T + T/2 + (((hh >>> 23) % 100)/100 - 0.5)*T*0.8;
    if (rimK(env, x, y) < 0.42) continue;                      // skraj ginie w ciemności: nic tam nie stoi
    const sz = ((hh >>> 11) % 100)/100, h = heightAt(env, x, y);
    const slope = h > 4 ? Math.hypot(heightAt(env, x + 9, y) - heightAt(env, x - 9, y), heightAt(env, x, y + 9) - heightAt(env, x, y - 9))/18 : 0;
    // urwisko: głazy na krawędzi i u stóp, żadnych drzew
    if (slope > 0.55){ if (roll < 26) yield { k: 'cliff', x, y, r: 0.7 + sz*0.9, h: hh }; else if (roll < 44) yield { k: 'rock', x, y, r: 0.8 + sz*1.3, h: hh }; continue; }
    const dead = Math.max(0, Math.min(1, (x - env.startX)/span)) > 0.72 && (hh >>> 7) % 3 !== 0;            // pod bastionem las jest wypalony
    switch (matAt(env, x, y)){
      case 'las':    if (roll < 62*Math.min(1.3, 0.4 + 0.6*C.las)) yield { k: dead ? 'snag' : 'tree', x, y, r: 1.05 + sz*0.75, h: hh }; else if (roll < 78) yield { k: 'bush', x, y, r: 0.9 + sz*0.8, h: hh }; break;
      case 'kamien': if (roll < 22) yield { k: 'rock', x, y, r: 0.7 + sz*1.5, h: hh }; else if (roll < 28) yield { k: 'cliff', x, y, r: 0.5 + sz*0.6, h: hh }; else if (roll < 44) yield { k: 'pine', x, y, r: 0.95 + sz*0.6, h: hh }; break;
      case 'krzaki': if (roll < 26) yield { k: 'bush', x, y, r: 0.9 + sz*0.9, h: hh }; else if (roll < 26 + 14*L*L) yield { k: dead ? 'snag' : 'tree', x, y, r: 0.95 + sz*0.6, h: hh }; else if (roll > 93) yield { k: 'rock', x, y, r: 0.4 + sz*0.8, h: hh }; break;
      case 'trawa': {
        // ZAGAJNIKI między drogami: drzewa stoją kępami (szum), nie rozsypane równo,
        // i trzymają się z dala od traktu — tam ma być widać walkę.
        const t = env.trackT(x, y), grove = t > 1.45 - 0.2*(L - 1) && vnoise(x/120 + 40, y/120 + 9) > 0.55 - 0.32*(L - 1);
        if (grove && roll < 46 + 14*(L - 1)) yield { k: dead ? 'snag' : 'tree', x, y, r: 0.95 + sz*0.7, h: hh };
        else if (roll < (grove ? 60 : 9)) yield { k: 'bush', x, y, r: 0.6 + sz*0.6, h: hh };
        else if (roll > 95) yield { k: 'rock', x, y, r: 0.3 + sz*0.6, h: hh };
        break;
      }
      case 'ziemia': {
        if (x < env.startX + 2*CELL || x > env.endX - 30) break;
        const far = Math.min(1, (x - env.startX)/span), ch = (4 + 12*far)*C.boj, side = env.trackT(x, y) > 0.62;      // im bliżej bastionu, tym gęściej
        if (roll < ch) yield { k: 'crater', x, y, r: 12 + sz*20, h: hh };
        else if (roll < ch*1.35) yield { k: 'scorch', x, y, r: 16 + sz*22, h: hh };
        else if (roll < ch*1.75) yield { k: 'gravel', x, y, r: 14 + sz*18, h: hh };
        else if (side && roll < ch*2.05) yield { k: 'hedge', x, y, r: 0.9 + sz*0.4, h: hh };
        else if (side && roll < ch*2.2) yield { k: 'bags', x, y, r: 1, h: hh };
        else if (side && roll < ch*2.32) yield { k: 'jersey', x, y, r: 1, h: hh };
        else if (side && far > 0.35 && roll < ch*2.5) yield { k: 'wire', x, y, r: 1, h: hh };
        else if (side && far > 0.2 && roll < ch*2.62) yield { k: 'wreck', x, y, r: 1, h: hh };
        break;
      }
    }
  }
}
/* Lista dla sceny: bryły (k = nazwa z propModels) i odciski na ziemi (k = 'decal',
   c = pole w atlasie TEX.decal).                                             */
export function groundProps(env){
  const out = [], pust = env.biome === 'pustynia', zima = env.biome === 'zima';
  /* RUINY: domy po obu stronach drogi, dwa rzędy, bokiem do niej. Miasteczko stoi, step jest pusty. */
  const C = char(env), domy = []; if (C.dom) for (let x = env.startX + 150; x < env.endX - 330; x += 74) for (const st of [-1, 1]) for (const rz of [0, 1]){
    const q = hash2(Math.round(x) + rz*7, st*31 + 5); if ((q % 100)/100 > C.dom*(rz ? 0.7 : 1)) continue;
    const xx = x + (q >>> 8) % 26 - 13, y = env.roadY(xx) + st*(env.roadHalf(xx) + 34 + rz*62 + (q >>> 13) % 14), h = heightAt(env, xx, y); if (inFort(env, xx, y) || inYard(env, xx, y, 60) || h > 30) continue;
    domy.push([xx, y]); out.push({ k: ['dom1', 'dom2', 'dom3', 'dom2'][(q >>> 18) & 3], x: xx, y, s: 1.05 + ((q >>> 20) % 10)/40, h, r: (st < 0 ? 0 : Math.PI) + ((q >>> 5) % 10 - 5)*0.03 }); }
  const wDomu = p => domy.some(d => Math.abs(d[0] - p.x) < 34 && Math.abs(d[1] - p.y) < 30);
  for (const p of placements(env)){
    if (domy.length && p.k !== 'crater' && p.k !== 'scorch' && p.k !== 'gravel' && wDomu(p)) continue;
    if (inFort(env, p.x, p.y) && p.k !== 'crater' && p.k !== 'scorch' && p.k !== 'gravel') continue;                // nic nie wyrasta z murów ani z dziedzińca
    // kraina wyprawy: na piaskach zamiast lasu kępy i głazy, na północy same iglaki
    if (pust && (p.k === 'tree' || p.k === 'pine')){ if (p.h % 5 < 2) continue; p.k = p.h % 5 === 2 ? 'rock' : 'bush'; p.r *= 0.8; }
    if (zima && p.k === 'tree') p.k = 'pine';
    const rot = (p.h % 628)/100, h = heightAt(env, p.x, p.y), e = rimK(env, p.x, p.y), dim = 0.10 + 0.90*e*e;
    if (p.k === 'crater') out.push({ k: 'decal', c: p.h & 1, x: p.x, y: p.y, r: p.r, a: 0.95, ang: 0 });          // leje mają wypalone światło: bez obrotu
    else if (p.k === 'scorch') out.push({ k: 'decal', c: 2 + (p.h >> 3 & 1), x: p.x, y: p.y, r: p.r, a: 0.55, ang: rot });
    else if (p.k === 'gravel') out.push({ k: 'decal', c: 7, x: p.x, y: p.y, r: p.r, a: 0.9, ang: rot });
    else if (p.k === 'tree') out.push({ k: (h < 30 && (p.h & 3)) ? 'tree' : 'pine', x: p.x, y: p.y, s: p.r, r: rot, h });
    else if (p.k === 'bags' || p.k === 'jersey' || p.k === 'wire') out.push({ k: p.k, x: p.x, y: p.y, s: 1, h: 0, r: (p.k === 'bags' ? 1.5708 : 0) + ((p.h & 8) ? 0 : Math.PI) + (rot % 1 - 0.5)*0.7 + (p.k === 'wire' ? 1.5708 : 0) });
    else out.push({ k: p.k, x: p.x, y: p.y, s: p.r, r: rot, h });
    out[out.length - 1].dim = dim;
  }
  /* RUNO: kępy traw i ziół. Rosną tam, gdzie mapa sterująca maluje zieleń, gęściej
     w plamach szumu i na skraju lasu; na trakcie nie ma ich wcale.               */
  const T = 19, M = env.margin; for (let gy = Math.floor((env.y - M)/T); gy <= (env.y + env.h + M)/T; gy++) for (let gx = Math.floor((env.x - M)/T); gx <= (env.x + env.w + M)/T; gx++){
    const q = hash2(gx*7 + 5, gy*11 + 3), x = gx*T + ((q >>> 9) % 19), y = gy*T + ((q >>> 14) % 19), roll = q % 100, m = matAt(env, x, y); if (m === 'ziemia' || roadNear(env, x, y) || inYard(env, x, y, 34) || inFort(env, x, y)) continue;
    const e = rimK(env, x, y); if (e < 0.5) continue; const h = heightAt(env, x, y); if (h > 4 && Math.hypot(heightAt(env, x + 9, y) - heightAt(env, x - 9, y), heightAt(env, x, y + 9) - heightAt(env, x, y - 9))/18 > 0.5) continue;
    const gest = (m === 'trawa' ? 46 : m === 'krzaki' ? 40 : m === 'las' ? 26 : 8)*(vnoise(x/70 + 11, y/70 + 3) > 0.46 ? 1 : 0.4)*(pust ? 0.35 : zima ? 0.4 : 1); if (roll > gest) continue;
    out.push({ k: pust || zima || (q >>> 21) % 6 === 0 ? 'reed' : 'tuft', x, y, s: 0.75 + ((q >>> 18) % 10)/13, r: (q % 628)/100, h, dim: 0.10 + 0.90*e*e });
  }
  return out;
}
// twierdza: drugi płaski obszar, bez zapasu na skarpę
const inFort = (env, x, y) => { const f = env.flats && env.flats[1]; return !!f && x > f.x + 14 && x < f.x + f.w - 14 && y > f.y + 22 && y < f.y + f.h - 22; };
const roadNear = (env, x, y) => env.roadD(x, y) < 26;

/* Plac bazy: betonowe płyty pod siatką, asfaltowa opaska dookoła i żółte
   szewrony przy wyjeździe na trakt. Dwa piksele na jednostkę. Osobne płótno, bo
   siatka ROŚNIE w trakcie kampanii — wtedy przemalowujemy plac, nie mapę.     */
export function paintPlaza(cols, rows){
  const K = 2, P = 14, W = cols*CELL + P*2, H = rows*CELL + P*2, cv = document.createElement('canvas'); cv.width = W*K; cv.height = H*K;
  const c = cv.getContext('2d'); c.scale(K, K); const rd = (a, b) => (hash2(a, b) % 4096)/4096;
  c.fillStyle = '#3b3c3b'; c.beginPath(); c.roundRect(0, 0, W, H, 7); c.fill();
  c.fillStyle = '#4b4b48'; c.beginPath(); c.roundRect(3, 3, W - 6, H - 6, 5); c.fill();
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++){
    const x = P + q*CELL, y = P + r*CELL, h = CELL/2;
    for (let i = 0; i < 4; i++){                                // każda działka to cztery płyty o różnym odcieniu
      const v = 116 + (hash2(q*2 + (i & 1) + 900, r*2 + (i >> 1) + 900) % 5 - 2)*5, px = x + (i & 1)*h, py = y + (i >> 1)*h;
      c.fillStyle = `rgb(${v},${v - 3},${v - 11})`; c.fillRect(px + 0.6, py + 0.6, h - 1.2, h - 1.2);
      c.fillStyle = 'rgba(255,250,235,.10)'; c.fillRect(px + 0.6, py + 0.6, 0.8, h - 1.2); c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(px + h - 1.4, py + 0.6, 0.8, h - 1.2); c.fillRect(px + 0.6, py + h - 1.4, h - 1.2, 0.8);
    }
    c.fillStyle = 'rgba(226,170,40,.62)';                        // narożne znaczniki działki
    for (const [cx, cy, sx, sy] of [[x + 3, y + 3, 1, 1], [x + CELL - 3, y + 3, -1, 1], [x + 3, y + CELL - 3, 1, -1], [x + CELL - 3, y + CELL - 3, -1, -1]]){ c.fillRect(sx > 0 ? cx : cx - 7, sy > 0 ? cy : cy - 1.2, 7, 1.2); c.fillRect(sx > 0 ? cx : cx - 1.2, sy > 0 ? cy : cy - 7, 1.2, 7); }
  }
  // zacieki, olej, ślady opon i pęknięcia
  for (let i = 0; i < cols*rows*2; i++){ const x = rd(i, 5)*W, y = rd(i, 9)*H, r = 5 + rd(i, 3)*20, g = c.createRadialGradient(x, y, 0, x, y, r), a = 0.10 + rd(i, 7)*0.22; g.addColorStop(0, `rgba(22,19,16,${a})`); g.addColorStop(1, 'rgba(22,19,16,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r*2, r*2); }
  c.lineCap = 'round';
  for (let i = 0; i < rows*3; i++){ const y = P + rd(i, 21)*(H - 2*P); c.strokeStyle = 'rgba(18,16,14,.13)'; c.lineWidth = 3.4; for (const d of [0, 11]){ c.beginPath(); c.moveTo(P + rd(i, 23)*W*0.4, y + d); c.bezierCurveTo(W*0.4, y + d + (rd(i, 25) - 0.5)*60, W*0.7, H/2 + d + (rd(i, 27) - 0.5)*70, W, H/2 + d + (rd(i, 29) - 0.5)*50); c.stroke(); } }
  c.strokeStyle = 'rgba(20,18,16,.5)'; for (let i = 0; i < cols*rows; i++){ let x = rd(i, 41)*W, y = rd(i, 43)*H, a = rd(i, 45)*6.28; c.lineWidth = 0.5 + rd(i, 47)*0.5; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 6; k++){ a += (rd(i, 50 + k) - 0.5)*1.6; x += Math.cos(a)*6; y += Math.sin(a)*6; c.lineTo(x, y); } c.stroke(); }
  // pasy ostrzegawcze na wschodniej opasce i szewrony: tędy wyjeżdża armia
  c.save(); c.beginPath(); c.rect(W - 9, 4, 5, H - 8); c.clip(); for (let y = -10; y < H; y += 9){ c.fillStyle = '#d29a1e'; c.beginPath(); c.moveTo(W - 9, y + 5); c.lineTo(W - 4, y); c.lineTo(W - 4, y + 4.5); c.lineTo(W - 9, y + 9.5); c.fill(); } c.restore();
  // ziarno betonu
  const id = c.getImageData(0, 0, W*K, H*K), p = id.data;
  for (let i = 0; i < p.length; i += 4){ if (!p[i+3]) continue; const n = (hash2(i, 13) % 15) - 7; p[i] += n; p[i+1] += n; p[i+2] += n; }
  c.putImageData(id, 0, 0);
  return { canvas: cv, pad: P, k: K };
}
