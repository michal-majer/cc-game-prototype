/* =========================================================================
   FRONT — CZEGO BRAKUJE W SŁOWNIKU.   node tools/jezyk.mjs [en]

   Czyta literały tekstowe z src/*.js oraz napisy z index.html i sprawdza, czy
   każdy jest w słowniku: cały albo jako kawałek dłuższego klucza (napisy sklejane
   z części). Wypisuje brakujące z plikiem i linią, kończy kodem 1, gdy coś jest.
   Kampanii nie sprawdza: nic do niej nie prowadzi.
   ========================================================================= */
import { readFileSync, readdirSync } from 'node:fs';
const KAT = new URL('..', import.meta.url).pathname, D = (await import(KAT + 'src/lang/' + (process.argv[2] || 'en') + '.js')).default;
const norm = s => s.replace(/\d+(?:[.,]\d+)?/g, '#').replace(/\s+/g, ' ').trim(), klucze = Object.keys(D), maly = klucze.map(k => k.toLowerCase());
const POMIN = new Set(['missions.js', 'campaign.js', 'i18n.js', 'icons.js', 'skin.js', 'surface3d.js', 'scene3d.js', 'staffmap.js', 'audio.js', 'ground.js', 'mesh3d.js', 'kit3d.js', 'units3d.js', 'unitworker.js']);
const PL = /[ąćęłńóśźż]/i;
const WZORY = klucze.filter(k => k.includes('{}') && /\p{L}{4}/u.test(k)).map(k => new RegExp('^' + k.split('{}').map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+') + '$', 'u'));
// raport w konsoli, nazwy klawiszy i kroju, ekrany kampanii, ostrzał torów z kampanii: gracz tego nie zobaczy
const BEZ = /^(\(hover|tile |menu-inner|#stage|Saira|Front Ikony|%cFRONT|FRONT ·|bastion zniszczony:|budynki postawione:|Dalej: misja|Tam jest front|·|\[|\]|zabici —|dochód:|pełny obiekt|jeden budynek #|obiektów,|Szablon|Escape|Space|Equal|Minus|Key|Misja|Pierwszy (dzień|świat)|Cel\. Zostało|Cel misji|Zaliczy się|Skasować postęp|Zablokowana|Najpierw ukończ|Powtórz misję|Ostrzał na torze|Namierzają tor|, zostało)/;

function literaly(src){                                                         // mały lekser: pomija komentarze i wyrażenia regularne, wchodzi w ${}
  const out = []; let i = 0, prev = '';
  const str = q => { const od = i++; let s = ''; for (; i < src.length;){ const c = src[i]; if (c === '\\'){ s += src[i + 1] === 'n' ? ' ' : src[i + 1]; i += 2; } else if (c === q){ i++; break; } else if (q === '`' && c === '$' && src[i + 1] === '{'){ i += 2; s += '\u0001'; kod(true); } else { s += c; i++; } } out.push([s, od]); };
  function kod(w){ let d = 0; for (; i < src.length;){ const c = src[i];
    if (w && c === '}' && !d){ i++; return; } if (c === '{') d++; if (c === '}') d--;
    if (c === '/' && src[i + 1] === '/'){ i = src.indexOf('\n', i); if (i < 0) i = src.length; continue; }
    if (c === '/' && src[i + 1] === '*'){ i = src.indexOf('*/', i) + 2; continue; }
    if (c === '/' && /[(,=:[!&|?{};]/.test(prev)){ i++; for (let k = false; src[i] !== '\n';){ const e = src[i++]; if (e === '\\') i++; else if (e === '[') k = true; else if (e === ']') k = false; else if (e === '/' && !k) break; } prev = '/'; continue; }
    if (c === "'" || c === '"' || c === '`'){ str(c); prev = c; continue; }
    if (!/\s/.test(c)) prev = c; i++; } }
  kod(); return out;
}
let braki = 0; const byly = new Set();
// i18n wstawia liczby po kolei, więc ich kolejność w tłumaczeniu musi być ta sama („przez 8 s o 60%” wychodziło jako „8% for 60 s”)
const miary = t => (t.match(/#( ?%| ?s(?![\p{L}]))?/gu) || []).map(x => x.replace(/[# ]/g, '') || '·').join(' ');
for (const k of klucze) if (miary(k) !== miary(D[k]) && (k.match(/#/g) || []).length > 1){ braki++; console.log('kolejność liczb: ' + k + '  →  ' + D[k]); }
function sprawdz(plik, src, s, od){
  const kaw = /</.test(s) ? [...s.matchAll(/(?:title|aria-label)="([^"]*)"/g)].map(m => m[1]).concat(s.replace(/<[^>]*(>|$)/g, '\u0002').split('\u0002')) : [s];
  for (const k of kaw) for (const x of k.split('\u0001')){ const n = norm(x), m = n.toLowerCase(); if (!/\p{L}{3}/u.test(n) || byly.has(n)) continue;
    // bez polskich znaków: słowo z wielkiej litery albo co najmniej dwa słowa, które nie wyglądają na kod („Prosta droga przez pola, trzy punkty.” tu uciekało)
    if (!PL.test(n) && !/^[A-Z][a-z]+( [a-z]+)*[.!?]?$/.test(n) && (!/\p{L}{3,}[,.:;]? \p{L}+/u.test(n) || /[{}=;<>$_]|=>|px|rgba|#[0-9a-f]{3}/.test(n))) continue;
    byly.add(n); if (BEZ.test(n) || n in D || WZORY.some(w => w.test(n)) || maly.some(q => q.includes(m))) continue;
    braki++; console.log(plik + ':' + src.slice(0, od).split('\n').length + '  ' + n); }
}
for (const f of readdirSync(KAT + 'src').filter(f => f.endsWith('.js') && !POMIN.has(f))){ const src = readFileSync(KAT + 'src/' + f, 'utf8'); for (const [s, od] of literaly(src)) sprawdz(f, src, s, od); }
{ const src = readFileSync(KAT + 'index.html', 'utf8').replace(/<!--[\s\S]*?-->/g, c => c.replace(/[^\n]/g, ' ')), b = src.indexOf('<body>'); sprawdz('index.html', src, src.slice(b), b); }
console.log(braki ? braki + ' napisów bez tłumaczenia' : 'Słownik pełny: ' + klucze.length + ' kluczy'); process.exit(braki ? 1 : 0);
