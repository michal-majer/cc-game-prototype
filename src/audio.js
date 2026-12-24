/* =========================================================================
   FRONT — DŹWIĘK. Wszystko z kodu, jak obraz: ani jednego pliku.

   Trzy warstwy, każda z własną szyną:
     · BROŃ     strzal(typ, x) — każdy typ jednostki ma własny głos. Próbki liczą
                się raz, przy pierwszym użyciu, a odtwarzane są z drobną zmianą
                wysokości, w stereo i ciszej, im dalej od środka kadru.
     · SYGNAŁY  sygnal(nazwa) — krótkie motywy: zdobyty punkt, awans, szturm.
                Jeden dźwięk na wszystko (dawna syrena) nie mówił, czy jest dobrze.
     · MUZYKA   muzyka(0…3) — marsz w d-moll układany na bieżąco. Poziom idzie za
                walką: 0 mapa i menu, 1 marsz, 2 starcie, 3 mury albo boss.

   Własne pliki: registerSfx('tank', 'assets/sfx/tank.wav') — nazwa typu, 'boom'
   albo nazwa sygnału. Dopóki pliku nie ma, gra wersja z kodu.
   ========================================================================= */

import { drgnij } from './drgania.js';

let actx = null, szyna = null;
let muted = false, quiet = false, grajM = true;
const LS = 'front.dzwiek';
try { const z = JSON.parse(localStorage.getItem(LS)); if (z){ muted = !!z.m; grajM = z.mu !== false; } } catch (e) {}
const zapisz = () => { try { localStorage.setItem(LS, JSON.stringify({ m:muted, mu:grajM })); } catch (e) {} };

// pokaz pod menu gra bez dźwięku — osobno od wyciszenia, które ustawia gracz
export function setQuiet(v){ quiet = !!v; }
export const isMuted = () => muted;
export function setMuted(v){ muted = !!v; zapisz(); if (muted) stopMuzyki(); else resumeAudio(); }
export function toggleMuted(){ setMuted(!muted); return muted; }
export const isMusic = () => grajM;
export function setMusic(v){ grajM = !!v; zapisz(); if (grajM) startMuzyki(); else stopMuzyki(); }

/* Szyna główna: kompresor pilnuje, żeby czterdzieści luf naraz nie charczało. */
function szyny(a){
  const wyj = a.createDynamicsCompressor(); wyj.threshold.value = -16; wyj.ratio.value = 5; wyj.attack.value = 0.003; wyj.release.value = 0.18;
  const g = a.createGain(); g.gain.value = 0.95; wyj.connect(g); g.connect(a.destination);
  const sfx = a.createGain(), muz = a.createGain(); sfx.gain.value = 0.9; muz.gain.value = 0; sfx.connect(wyj); muz.connect(wyj);
  // gitara: przester i zabrany dół, żeby nie biła się z basem
  const git = a.createWaveShaper(), k = new Float32Array(513); for (let i = 0; i < 513; i++) k[i] = Math.tanh((i/256 - 1)*7)*0.8; git.curve = k; git.oversample = '2x';
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2300; const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 95;
  const gg = a.createGain(); gg.gain.value = 0.17; git.connect(lp); lp.connect(hp); hp.connect(gg); gg.connect(muz);
  return { a, sfx, muz, git };
}
// Kontekst powstaje leniwie — pierwszy gest gracza go odblokowuje.
export function actxOf(){
  if (!actx){ const C = window.AudioContext || window.webkitAudioContext; if (C){ actx = new C(); szyna = szyny(actx); } }
  return actx;
}
/* ODBLOKOWANIE. Uwaga gracza z 23.12.2026: „nie ma dźwięków”. Na iPhonie są na to trzy powody i każdy ma tu odpowiedź:
     · boczny przełącznik dzwonka ucisza dźwięk liczony w kodzie → prosimy o rodzaj „playback”, jak film albo muzyka,
       a w starszym systemie robi to samo pusty, zapętlony <audio>,
     · po telefonie, Siri albo zgaszeniu ekranu kontekst jest „interrupted”, a nie „suspended” → wznawiamy każdy, który nie gra,
     · czasem wznowić się go nie da → przy następnym dotknięciu powstaje nowy.
   Odblokować wolno tylko w geście, a dotyk liczy się dopiero przy PODNIESIENIU palca, stąd nasłuch niżej.              */
let cisza = null, nieGra = 0, znak = [0, -1];
/* Czy dźwięk naprawdę płynie: po przerwaniu Safari potrafi pisać „running”, choć zegar kontekstu stoi. */
const gra = () => { if (!actx || actx.state !== 'running') return false; const t = performance.now(); if (t - znak[0] < 1200) return true; const stoi = znak[1] === actx.currentTime; znak = [t, actx.currentTime]; return !stoi; };
function rodzajDzwieku(){
  try { if (navigator.audioSession){ navigator.audioSession.type = 'playback'; return; } } catch (e) {}
  if (cisza || typeof Audio === 'undefined' || !/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) || !('ontouchend' in document)) return;
  const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), T = (o, s) => { for (let i = 0; i < 4; i++) b[o + i] = s.charCodeAt(i); };      // 0,1 s ciszy, WAV 8 kHz
  T(0, 'RIFF'); v.setUint32(4, 36 + n, true); T(8, 'WAVE'); T(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); T(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  cisza = new Audio(URL.createObjectURL(new Blob([b], { type:'audio/wav' }))); cisza.loop = true; cisza.setAttribute('playsinline', '');
}
export function resumeAudio(){
  try {
    if (!muted) rodzajDzwieku();
    const t = performance.now(), stan = gra();
    if (stan) nieGra = 0; else if (actx && !nieGra && actx.state !== 'running') nieGra = t;
    else if (actx && (actx.state === 'running' || t - nieGra > 1500)){ stopMuzyki(); const st = actx; actx = null; nieGra = 0; st.close().catch(() => {}); }      // drugie dotknięcie i nadal cisza: nowy kontekst
    const a = actxOf(); if (!a) return;
    if (a.state !== 'running'){ const w = a.resume(); if (w && w.then) w.then(() => { nieGra = 0; }, () => {}); }
    if (cisza && cisza.paused && !muted){ const w = cisza.play(); if (w && w.catch) w.catch(() => {}); }
    startMuzyki(); grzej(a);
  } catch (e) {}
}
if (typeof document !== 'undefined' && document.addEventListener) for (const z of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(z, () => { if (!muted && !gra()) resumeAudio(); }, { capture:true, passive:true });
// schowana karta przeglądarki milczy, a telefon nie grzeje się w kieszeni
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { if (!actx) return; document.hidden ? (actx.suspend(), cisza && cisza.pause()) : actx.resume(); });

/* ------------------------------- WŁASNE PLIKI ------------------------------ */
const sfx = {};
export function registerSfx(name, url){ sfx[name] = { buffer:null, url }; loadSfx(name).catch(() => {}); }
async function loadSfx(name){
  const a = actxOf(), entry = sfx[name]; if (!a || !entry) return;
  const res = await fetch(entry.url); if (!res.ok) throw new Error('sfx 404: ' + entry.url);
  entry.buffer = await a.decodeAudioData(await res.arrayBuffer());
}

/* --------------------------------- PRÓBKI ----------------------------------
   Przepis to funkcja czasu; `n` to szum przepuszczony przez prosty filtr
   (im mniejsze k, tym ciemniejszy). Po dwa–trzy warianty, żeby seria nie brzmiała
   jak zacięta płyta.                                                         */
const TAU = 6.2832, exp = Math.exp;
const szum = () => { let y = 0; return k => y += k*(Math.random()*2 - 1 - y); };
const zjazd = (t, f0, f1, k) => Math.sin(TAU*(f1*t + (f0 - f1)*(1 - exp(-k*t))/k));      // ton, który opada z f0 do f1
const PRZEPIS = {
  inf:   [0.13, 3, n => t => n(0.75)*exp(-46*t)*0.95 + zjazd(t, 240, 95, 60)*exp(-38*t)*0.55],
  lazik: [0.12, 3, n => t => n(0.9)*exp(-52*t)*0.8 + zjazd(t, 320, 130, 70)*exp(-44*t)*0.5],
  heli:  [0.12, 3, n => t => n(0.6)*exp(-44*t)*0.9 + zjazd(t, 200, 90, 60)*exp(-36*t)*0.6],
  snip:  [0.60, 2, n => t => n(0.95)*exp(-60*t)*1.1 + n(0.22)*exp(-8*t)*0.55 + zjazd(t, 420, 70, 50)*exp(-22*t)*0.4],
  rkt:   [0.55, 2, n => t => n(0.10 + 0.5*exp(-5*t))*Math.min(1, t*60)*exp(-6.5*t)*2.1],
  tank:  [0.62, 2, n => t => zjazd(t, 170, 42, 26)*exp(-8*t)*0.95 + n(0.35)*exp(-22*t)*0.9 + n(0.07)*exp(-6*t)*1.1],
  arty:  [0.85, 2, n => t => zjazd(t, 130, 34, 18)*exp(-5.5*t)*1.0 + n(0.25)*exp(-26*t)*0.7 + n(0.05)*exp(-4.5*t)*1.5],
  kolos: [0.75, 2, n => t => { const u = t > 0.09 ? t - 0.09 : 0; return zjazd(t, 150, 40, 24)*exp(-9*t)*0.8 + (t > 0.09 ? zjazd(u, 140, 36, 24)*exp(-8*u)*0.9 : 0) + n(0.3)*(exp(-24*t) + (t > 0.09 ? exp(-24*u) : 0))*0.7; }],
  // ryk strugi: długi, ciemny szum, który faluje; kolejne strzały zachodzą na siebie, więc słychać jeden ciągły ogień
  ogn:   [0.85, 3, n => t => (n(0.10)*2.3 + n(0.03)*2.6 + n(0.45)*0.28)*Math.min(1, t*14)*exp(-3.1*t)*(0.82 + 0.18*Math.sin(TAU*17*t))],
  // leczenie: dwa miękkie dzwonki w kwincie, jak pisk aparatu przy łóżku
  med:   [0.55, 2, n => t => (Math.sin(TAU*784*t)*exp(-9*t) + (t > 0.11 ? Math.sin(TAU*1175*t)*exp(-8*(t - 0.11))*0.8 : 0) + Math.sin(TAU*392*t)*exp(-7*t)*0.35)*Math.min(1, t*50)*0.42 + n(0.2)*exp(-10*t)*0.12],
  boom:  [0.75, 3, n => t => zjazd(t, 120, 38, 20)*exp(-7*t)*0.8 + n(0.28)*exp(-15*t)*0.9 + n(0.06)*exp(-5*t)*1.6],
  huk:   [1.60, 2, n => t => zjazd(t, 95, 27, 9)*exp(-3.2*t)*0.8 + n(0.4)*exp(-18*t)*0.8 + n(0.045)*exp(-2.6*t)*1.9],
  radio: [0.14, 2, n => t => n(0.8)*0.16*(t < 0.1 ? 1 : 0) + Math.sin(TAU*1180*t)*0.2*(t > 0.02 && t < 0.055 ? 1 : 0) + Math.sin(TAU*880*t)*0.2*(t > 0.065 && t < 0.1 ? 1 : 0)],
  // perkusja marsza
  stopa: [0.32, 1, n => t => zjazd(t, 150, 46, 34)*exp(-11*t)*1.1 + n(0.8)*exp(-160*t)*0.4],
  werbel:[0.20, 2, n => t => n(0.85)*exp(-22*t)*0.75 + zjazd(t, 260, 180, 40)*exp(-30*t)*0.45],
  talerz:[0.06, 2, n => t => (n(1) - n(0.35))*exp(-75*t)*0.8],
  kowadlo:[0.5, 1, n => t => (Math.sin(TAU*812*t) + Math.sin(TAU*1337*t)*0.8 + Math.sin(TAU*2093*t)*0.6 + Math.sin(TAU*3171*t)*0.4)*exp(-11*t)*0.3 + n(0.9)*exp(-90*t)*0.4],
};
const BANK = new WeakMap();      // kontekst → { nazwa: [bufory] }; nagranie poza grą ma własny kontekst
function wariant(a, name, v){
  let B = BANK.get(a); if (!B) BANK.set(a, B = {}); const L = B[name] ||= []; if (L[v]) return L[v];
  const [dl, , f] = PRZEPIS[name], sr = a.sampleRate, N = (dl*sr) | 0, b = a.createBuffer(1, N, sr), d = b.getChannelData(0), g = f(szum()); for (let i = 0; i < N; i++) d[i] = g(i/sr)*Math.min(1, (N - i)/220);
  return L[v] = b;
}
const probka = (a, name) => wariant(a, name, (Math.random()*PRZEPIS[name][1]) | 0);
/* Próbki liczą się zawczasu, po jednej, zaraz po pierwszym dotknięciu. Liczone przy pierwszym strzale zacinały obraz w środku walki. */
let grzany = null;
function grzej(a){
  if (grzany === a) return; grzany = a; const L = []; for (const k in PRZEPIS) for (let v = 0; v < PRZEPIS[k][1]; v++) L.push([k, v]);
  const krok = () => { if (actx !== a || !L.length) return; wariant(a, ...L.shift()); setTimeout(krok, 45); }; setTimeout(krok, 400);
}
let glosy = [];      // kiedy skończy każdy głos: licznik na zdarzeniach zacinał się po przerwanym dźwięku i ucinał strzały na dobre
function pusc(name, vol, pan = 0, rate = 1){
  const a = actx; if (!a || a.state !== 'running') return; const te = performance.now(); if (glosy.length > 30){ glosy = glosy.filter(k => k > te); if (glosy.length > 30) return; }
  const s = a.createBufferSource(), wl = sfx[name] && sfx[name].buffer; s.buffer = wl || probka(a, name); s.playbackRate.value = rate;
  const g = a.createGain(); g.gain.value = vol; s.connect(g);
  if (pan && a.createStereoPanner){ const p = a.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(szyna.sfx); } else g.connect(szyna.sfx);
  glosy.push(te + 1000*s.buffer.duration/rate); s.start();
}

/* ---------------------------------- BROŃ -----------------------------------
   GŁOS: głośność i najkrótszy odstęp tego samego typu (ms). Odstęp robi z
   czterdziestu piechurów kanonadę, a nie szum.                              */
const GLOS = { inf:[0.23, 62], lazik:[0.21, 58], heli:[0.22, 62], snip:[0.34, 120], rkt:[0.26, 100], tank:[0.42, 105], arty:[0.46, 150], kolos:[0.5, 150], ogn:[0.34, 210], med:[0.13, 640] };
const ost = {}; let ucho = { x:0, w:700 };
export function setEar(x, w){ ucho.x = x; ucho.w = Math.max(200, w); }                // środek kadru i pół jego szerokości na polu
const gdzie = x => { if (x == null) return [1, 0]; const d = (x - ucho.x)/ucho.w; return [1/(1 + 2.2*Math.max(0, Math.abs(d) - 0.8)), Math.max(-0.75, Math.min(0.75, d*0.7))]; };
export function strzal(typ, x){
  if (muted || quiet || !actx) return;
  const G = GLOS[typ]; if (!G) return; const t = performance.now(); if (t - (ost[typ] || 0) < G[1]) return; ost[typ] = t;
  const [k, p] = gdzie(x); if (k > 0.12) pusc(typ, G[0]*k*(0.85 + Math.random()*0.3), p, 0.93 + Math.random()*0.14);
}
export function boom(vol, x){
  if (muted || quiet) return;
  const t = performance.now(); if (t - (ost.boom || 0) < 55) return; ost.boom = t; actxOf();
  const v = vol || 0.2, [k, p] = gdzie(x); pusc(v >= 0.6 ? 'huk' : 'boom', Math.min(0.75, 0.16 + v*0.7)*k, p, 0.88 + Math.random()*0.24);
}
export function play(name, vol){ if (muted || quiet || !(sfx[name] && sfx[name].buffer)) return false; pusc(name, vol == null ? 1 : vol); return true; }

// krótki stuk przełącznika: potwierdza dotknięcie przycisku, nie zagłusza bitwy
export function klik(){
  drgnij('klik');
  if (muted || !actx || actx.state !== 'running') return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.035);
  g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  o.connect(g).connect(szyna.sfx); o.start(t); o.stop(t + 0.07);
}

/* --------------------------------- SYGNAŁY --------------------------------- */
const hz = m => 440*Math.pow(2, (m - 69)/12);                    // numer nuty MIDI → częstotliwość
function nuta(a, out, m, t, dl, { typ = 'sawtooth', v = 0.1, lp = 1800, atak = 0.012, roz = 7 } = {}){
  const g = a.createGain(), f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lp*0.5, t); f.frequency.linearRampToValueAtTime(lp, t + atak*2.5); f.frequency.linearRampToValueAtTime(lp*0.45, t + dl);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + atak); g.gain.setValueAtTime(v, t + dl*0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dl);
  for (const d of roz ? [-roz, roz] : [0]){ const o = a.createOscillator(); o.type = typ; o.frequency.value = hz(m); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dl + 0.02); }
  f.connect(g); g.connect(out);
}
// [nuta, początek, długość, głośność?]; blacha to dwie piły lekko rozstrojone
const MOTYW = {
  zdobyte:  { l:[[62, 0, 0.16], [69, 0.12, 0.34]] },
  stracone: { l:[[57, 0, 0.2], [53, 0.16, 0.42]], o:{ lp:1100 } },
  awans:    { l:[[74, 0, 0.12], [77, 0.08, 0.12], [81, 0.16, 0.12], [86, 0.24, 0.4]], o:{ typ:'triangle', v:0.13, lp:5000, roz:4 } },
  gotowe:   { l:[[81, 0, 0.07], [86, 0.09, 0.14]], o:{ typ:'square', v:0.08, lp:3200, roz:0 } },
  alarm:    { l:[[67, 0, 0.17], [63, 0.17, 0.17], [67, 0.34, 0.17], [63, 0.51, 0.24]], o:{ typ:'square', v:0.06, lp:1500 } },
  boss:     { l:[[38, 0, 1.3, 0.2], [45, 0, 1.3, 0.13], [44, 0.65, 1.0, 0.14], [50, 0.65, 1.0, 0.08]], o:{ lp:900 } },
  wygrana:  { l:[[62, 0, 0.14], [62, 0.15, 0.14], [67, 0.3, 0.3], [69, 0.6, 0.16], [74, 0.78, 1.0], [69, 0.78, 1.0, 0.07], [66, 0.78, 1.0, 0.07], [50, 0.78, 1.1, 0.12]] },
  przegrana:{ l:[[57, 0, 0.5], [55, 0.45, 0.5], [53, 0.9, 0.5], [50, 1.35, 1.5, 0.13], [38, 1.35, 1.6, 0.16]], o:{ lp:850, atak:0.05 } },
};
export function sygnal(name){
  if (!quiet) drgnij(name);
  if (muted || quiet) return; const a = actxOf(), M = MOTYW[name]; if (!a || a.state !== 'running' || !M) return;
  const t = performance.now(); if (t - (ost['s' + name] || 0) < 500) return; ost['s' + name] = t;
  if (play(name)) return;
  for (const [m, s, dl, v] of M.l) nuta(a, szyna.sfx, m, a.currentTime + 0.01 + s, dl, { ...M.o, ...(v ? { v } : null) });
}
export const siren = () => sygnal('alarm');
export function zRadia(){ if (!muted && !quiet) pusc('radio', 0.5, 0, 0.94 + Math.random()*0.12); }      // „przyjąłem": oddział rusza

/* --------------------------------- MUZYKA ----------------------------------
   Marsz 112 uderzeń na minutę, szesnaście kroków na takt, osiem taktów pętli.
   Nuty nie są nagrane: planista co chwilę wpisuje kilka następnych kroków,
   więc zmiana poziomu wchodzi od najbliższej połowy taktu, równo.            */
const KROK = 60/112/4;
const AKORD = [38, 38, 34, 36, 38, 38, 41, 33];                                              // podstawy taktów: d d B c d d F A
const BAS   = [1,0,1,0, 0,0,1,0, 1,0,0,1, 0,0,1,0];
const RIFF  = [[0,-1,-1,0, -1,-1,0,-1, 0,-1,-1,3, -1,5,3,-1], [0,-1,-1,0, -1,-1,0,-1, 0,-1,0,-1, 7,-1,5,-1]];     // półtony nad podstawą, −1 cisza
const STOPA = ['x.......x.......', 'x.....x.x.......', 'x..x..x.x..x..x.', 'x.x.x.x.x.x.xxx.'];
const WERBEL= ['................', '....x.......x.xx', '....x..x....x.xx', '....x..xx...xxxx'];
const HARF  = [36, 43, 48, 43, 36, 43, 51, 43];                                               // harfa mapy: pryma, kwinta, oktawa
const uderz = (a, out, name, t, v) => { const s = a.createBufferSource(), g = a.createGain(); s.buffer = probka(a, name); g.gain.value = v; s.connect(g); g.connect(out); s.start(t); };
function krokMuzyki(Z, n, t, lv){
  const a = Z.a, M = Z.muz, s = n % 16, takt = ((n/16) | 0) % 8, r = AKORD[takt], cichy = lv === 0;
  if (s === 0){ for (const d of takt % 2 ? [12, 19] : [12, 19, 24]) nuta(a, M, r + d, t, KROK*(takt % 2 ? 22 : 24), { v:cichy ? 0.05 : 0.026, lp:cichy ? 900 : 620, atak:0.5, roz:9 }); }      // tło trzyma harmonię
  if (cichy){
    if (s % 8 === 0) nuta(a, M, r, t, KROK*5, { v:0.11, lp:320, atak:0.02, roz:3 });
    if (takt % 4 > 1 && s % 4 === 2) nuta(a, M, r + HARF[(n >> 2) % 8], t, KROK*3, { typ:'triangle', v:0.035, lp:2400, roz:3 });
    if (s === 0 && takt % 2 === 0) uderz(a, M, 'stopa', t, 0.32); if (s === 14 && takt % 4 === 3) uderz(a, M, 'werbel', t, 0.1);
    return;
  }
  if (BAS[s]) nuta(a, M, r, t, KROK*1.8, { v:0.17, lp:lv > 1 ? 620 : 440, atak:0.006, roz:5 });
  if (STOPA[lv][s] === 'x') uderz(a, M, 'stopa', t, 0.62);
  if (WERBEL[lv][s] === 'x') uderz(a, M, 'werbel', t, s % 4 ? 0.17 : 0.4);
  if (s % 2 === 0) uderz(a, M, 'talerz', t, s % 4 ? 0.16 : 0.09);
  if (lv > 1 && s === 12 && takt % 2) uderz(a, M, 'kowadlo', t, 0.3);
  if (lv > 1){ const x = RIFF[takt % 2][s]; if (x >= 0){ const dl = s === 0 && takt % 4 === 0 ? KROK*3 : KROK*1.15; for (const d of [12, 19]) nuta(a, Z.git, r + d + x, t, dl, { v:0.2, lp:3000, atak:0.004, roz:6 }); } }
  if (lv > 2 && s % 8 === 0 && takt > 3) nuta(a, M, r + 36 + (s ? 3 : 0), t, KROK*6, { v:0.045, lp:2600, atak:0.03, roz:10 });
}
let zegar = 0, nastK = 0, nr = 0, poziom = 0, chce = 0;
const GLOSNO = [0.34, 0.34, 0.33, 0.35];
export function muzyka(lv){ chce = Math.max(0, Math.min(3, lv | 0)); }
function startMuzyki(){
  if (zegar || muted || !grajM || !actx) return;
  nastK = actx.currentTime + 0.12; nr = 0; poziom = chce; szyna.muz.gain.setTargetAtTime(GLOSNO[poziom], actx.currentTime, 0.6);
  zegar = setInterval(() => {
    if (actx.state !== 'running') return; const t = actx.currentTime;
    if (nastK < t - 0.3) nastK = t + 0.06;                                                    // karta wróciła z tła: nie nadrabiaj zaległych kroków
    while (nastK < t + 0.35){ if (nr % 8 === 0 && poziom !== chce){ poziom = chce; szyna.muz.gain.setTargetAtTime(GLOSNO[poziom], nastK, 0.4); if (nr % 16) nr += 8; }
      krokMuzyki(szyna, nr++, nastK, poziom); nastK += KROK; }
  }, 70);
}
export function przyciszMuzyke(v){ if (v) stopMuzyki(); else startMuzyki(); }      // na czas reklamy, bez ruszania ustawień gracza
function stopMuzyki(){ if (!zegar) return; clearInterval(zegar); zegar = 0; szyna.muz.gain.setTargetAtTime(0, actx.currentTime, 0.12); }

/* Nagranie poza grą (tools/dzwiek.js): ta sama muzyka i te same głosy w OfflineAudioContext. */
export function nagrajMuzyke(a, plan){ const Z = szyny(a); Z.muz.gain.value = 0.38; let n = 0; for (const [lv, takty] of plan) for (let i = 0; i < takty*16; i++, n++) krokMuzyki(Z, n, 0.05 + n*KROK, lv); return n*KROK; }
export function nagrajGlosy(a, lista){ const Z = szyny(a); for (const [name, t, v] of lista){ if (MOTYW[name]) for (const [m, s, dl, vv] of MOTYW[name].l) nuta(a, Z.sfx, m, t + s, dl, { ...MOTYW[name].o, ...(vv ? { v:vv } : null) }); else uderz(a, Z.sfx, name, t, v == null ? (GLOS[name] || [0.5])[0] : v); } }
export const NAZWY_GLOSOW = [...Object.keys(GLOS), 'boom', 'huk', 'radio', ...Object.keys(MOTYW)];
