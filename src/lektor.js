/* =========================================================================
   FRONT — LEKTOR SZTABU: głos, który mówi, co się stało.

   W klasycznych RTS-ach gracz patrzy na jedno miejsce, a o reszcie dowiaduje
   się uchem: „Budowa ukończona”, „Baza jest atakowana”. Tu robi to ten plik.

   NIE ZNA REGUŁ. Czyta gotowe meldunki z dziennika (S.log) i krótkie wiadomości
   (hud.toast), dopasowuje je do zdania z tabeli MELDUNEK i oddaje syntezatorowi
   przeglądarki. Symulacja nie wie, że ktoś jej słucha, więc nic w niej nie zmienia
   się od tego, czy lektor jest włączony.

     · WAGA        ważniejsze zdanie wchodzi przed mniej ważne, a błahe przepada,
                   gdy lektor akurat mówi — spóźniona wiadomość tylko zagłusza.
     · ODSTĘP      to samo zdanie nie wraca częściej niż co kilka–kilkadziesiąt sekund.
     · JĘZYK       mówi tylko głosem w języku gry; gdy przeglądarka takiego nie ma,
                   milczy (zostają napisy i sygnały), zamiast kaleczyć polski po angielsku.
     · PINGI       zdarzenie z miejscem na mapie zostawia znak na radarze (hud.js),
                   a klawisz N przenosi tam kamerę.
   ========================================================================= */
import { S, SECT } from './state.js';
import { LANG, tr } from './i18n.js';
import { isMuted, zRadia, podGlos } from './audio.js';

const KEY = 'front.lektor', MOWA = typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
let wl = true; try { wl = localStorage.getItem(KEY) !== '0'; } catch (e) {}
export const isLektor = () => wl;
export function setLektor(v){ wl = !!v; try { localStorage.setItem(KEY, wl ? '1' : '0'); } catch (e) {} if (!wl) cisza(); }

// [wzór meldunku, zdanie, waga 1–6, najkrótszy odstęp w sekundach, czy zostawia znak na radarze]
const MELDUNEK = [
  [/^Głowica leci na Twoją bazę/,        'Uwaga! Głowica leci na bazę', 6, 5, 'baza'],
  [/^Sztab pęka/,                        'Sztab w niebezpieczeństwie', 6, 20, 'baza'],
  [/^Wróg ładuje głowicę/,               'Uwaga! Wróg ładuje głowicę', 5, 30],
  [/^Baza pod ostrzałem/,                'Baza jest atakowana', 5, 16, 'baza'],
  [/^(Bastion|Artyleria) (strzela|bije) w (sztab|Twój)/, 'Sztab pod ostrzałem', 4, 25, 'baza'],
  [/^Reaktor wyleciał/,                  'Reaktor zniszczony', 5, 5, 'baza'],
  [/^(Szykują szturm|Szturm!|Ostatni szturm)/, 'Uwaga! Wróg szturmuje', 4, 30],
  [/wchodzi do walki$/,                  'Uwaga! Ciężka jednostka wroga', 5, 20],
  [/^(Ich nalot|Nalot na bazę)/,         'Uwaga! Wrogie lotnictwo', 4, 15],
  [/^Przeciążenie/,                      'Za mało mocy', 4, 25],
  [/^Straciliśmy budynek/,               'Straciliśmy budynek', 3, 8, 'baza'],
  [/^Straciliśmy harvester/,             'Straciliśmy harvester', 3, 12],
  [/^(Straciliśmy|Stracone): /,          'Straciliśmy punkt', 3, 8, 'punkt'],
  [/^(Zajęte|Zdobyte): /,                'Punkt zdobyty', 3, 6, 'punkt'],
  [/^Wróg zajął: /,                      'Wróg zajął punkt', 2, 12, 'punkt'],
  [/^Głowica gotowa/,                    'Głowica gotowa do odpalenia', 4, 10],
  [/^Głowica w powietrzu/,               'Głowica odpalona', 4, 5],
  [/^Desant w drodze/,                   'Desant w drodze', 2, 5],
  [/^Nalot w drodze/,                    'Nalot w drodze', 2, 5],
  [/^Nowy rozkaz: (.+) \(\w\)$/,         'Nowy rozkaz: {}', 3, 3],
  [/^Gotowe: (.+) \(\w\)$/,              'Rozkaz gotowy: {}', 2, 6],
  [/^Gotowe: /,                          () => S.kr ? 'Wsparcie gotowe' : 'Budowa ukończona', 2, 3],
  [/^Budujemy: /,                        'Rozpoczynam budowę', 1, 7],
  [/^Budowa anulowana/,                  'Budowa anulowana', 1, 3],
  [/^Rozebrane: /,                       'Budynek rozebrany', 1, 4],
  [/^Ulepszone: /,                       'Budynek ulepszony', 1, 5],
  [/^Naprawione: /,                      'Naprawa zakończona', 1, 5],
  [/^Radar działa/,                      'Radar włączony', 3, 10],
  [/^Nie mamy radaru/,                   'Radar wyłączony', 3, 20],
  [/^Wróg rozwija technologię/,          'Wróg rozwija technologię', 3, 30],
  [/^Ruda w bazie się kończy/,           'Ruda się kończy', 2, 90],
  [/^Żyły wyczerpane/,                   'Złoża wyczerpane', 3, 60],
  [/^Bez rafinerii/,                     'Potrzebna rafineria', 2, 45],
  [/^Zrzut na drodze/,                   'Zrzut zaopatrzenia na polu', 2, 20],
  [/^Zrzut jest nasz/,                   'Zrzut przejęty', 2, 10],
  [/^Konwój na drodze/,                  'Wykryto konwój wroga', 3, 20],
  [/^Bastion pęka/,                      'Bastion wroga słabnie', 3, 30],
  [/^Linia w przód: /,                   'Front naprzód', 1, 6],
  [/^Cofamy linię: /,                    'Cofamy front', 1, 6],
  [/^Za mało kredytów/,                  'Za mało kredytów', 2, 5],
  [/^Tu (się nie zmieści|jest żyła)/,    'Nie można tu budować', 2, 5],
];
export const ZDANIA = [...new Set([...MELDUNEK.flatMap(m => typeof m[1] === 'string' ? [m[1]] : ['Wsparcie gotowe', 'Budowa ukończona']),
  'Nowe opcje budowy', 'Łączność ze sztabem nawiązana', 'Zadanie wykonane', 'Zadanie nieudane'])];

/* --------------------------------- PINGI ---------------------------------- */
export const pingi = [];
export let ostatni = null;
function ping(gdzie, txt, zly){
  let p = null;
  if (gdzie === 'punkt'){ const q = SECT.find(q => q.n && txt.includes(q.n)) || SECT.find(q => q.kind && txt.toLowerCase().includes(q.kind)); if (q) p = { x:q.x, y:q.y }; }
  else { const b = S.buildings.filter(b => !(b.build > 0)).sort((a, c) => a.hp/a.maxHp - c.hp/c.maxHp)[0] || S.hq; if (b) p = { x:b.x, y:b.y }; }
  if (!p) return;
  pingi.push(ostatni = { ...p, t:performance.now(), zly }); if (pingi.length > 6) pingi.shift();
}

/* ---------------------------------- GŁOS ---------------------------------- */
let glosy = [], teraz = null, czeka = null;
const kiedy = new Map();
const wczytaj = () => { glosy = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(LANG)); };
if (MOWA){ wczytaj(); if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', wczytaj); }
function cisza(){ czeka = null; teraz = null; if (MOWA) speechSynthesis.cancel(); podGlos(false); }
function powiedz(z){
  teraz = z; z.koniec = performance.now() + 7000;                       // gdyby przeglądarka nie zgłosiła końca
  const u = new SpeechSynthesisUtterance(tr(z.txt)); u.lang = LANG === 'pl' ? 'pl-PL' : 'en-US';
  u.voice = glosy.find(v => v.default) || glosy[0]; u.rate = 1.08; u.pitch = 0.92;
  const dalej = () => { if (teraz !== z) return; teraz = null; podGlos(false); nastepny(); };
  u.onend = dalej; u.onerror = dalej; z.u = u;                          // referencja trzyma wypowiedź przy życiu, dopóki gra
  zRadia(); podGlos(true); speechSynthesis.speak(u);
}
function nastepny(){ const z = czeka; czeka = null; if (z && performance.now() < z.do) powiedz(z); }
// ostatnie zdania, dla testów i podglądu (?debug): także te, których nie było czym wypowiedzieć
export const slychac = [];
export function mow(txt, waga = 2, odstep = 4){
  const t = performance.now(); if (t - (kiedy.get(txt) || -1e9) < odstep*1000) return false;
  kiedy.set(txt, t); slychac.push(txt); if (slychac.length > 40) slychac.shift();
  if (!wl || !MOWA || isMuted() || !glosy.length || (typeof document !== 'undefined' && document.hidden)) return false;
  const z = { txt, waga, do:t + 3500 };
  if (teraz && t > teraz.koniec){ speechSynthesis.cancel(); teraz = null; }
  if (!teraz){ powiedz(z); return true; }
  if (waga >= 4 && teraz.waga <= 1){ teraz = null; speechSynthesis.cancel(); powiedz(z); return true; }
  if (!czeka || waga >= czeka.waga) czeka = z;
  return true;
}

/* -------------------------------- MELDUNKI -------------------------------- */
export function zWiadomosci(txt, zly = false){
  for (const [re, zd, waga, odstep, gdzie] of MELDUNEK){
    const m = re.exec(txt); if (!m) continue;
    if (gdzie) ping(gdzie, txt, zly);
    const s = typeof zd === 'function' ? zd() : zd; mow(s.replace('{}', (m[1] || '').toLowerCase()), waga, odstep); return true;
  }
  return false;
}
let stan = '', gotow = false;
// co klatkę: nowe wpisy dziennika i przejścia między stanami gry
export function lektorTick(){
  const cicho = S.demo || S.state === 'menu';
  for (const l of S.log){ if (l._l === l.n) continue; l._l = l.n; if (!cicho) zWiadomosci(l.txt, l.kind === 'bad'); }
  while (pingi.length && performance.now() - pingi[0].t > 6000) pingi.shift();
  if (cicho){ stan = ''; gotow = false; if (teraz || czeka) cisza(); ostatni = null; return; }
  if (S.ready && !gotow && S.state === 'play'){ gotow = true; mow('Łączność ze sztabem nawiązana', 3, 20); }
  if (!S.ready) gotow = false;
  if (S.state !== stan){ if (stan === 'play' && S.state === 'win') mow('Zadanie wykonane', 6, 5); else if (stan === 'play' && S.state === 'over') mow('Zadanie nieudane', 6, 5); stan = S.state; }
}
