/* =========================================================================
   FRONT — WYPRAWA: ekrany i HUD bitwy (DOM)

   Dwie warstwy: #kr to ekrany między bitwami (mapa sztabowa, nagrody, magazyn,
   warsztat, zdarzenia, skład), #krhud to pasek w trakcie walki. Reguły siedzą
   w run.js, walka w battle.js — tu jest tylko to, co gracz widzi i klika.
   ========================================================================= */

import { S, SECT, say } from './state.js';
import { BASE_R, BAS_X, U, pl } from './config.js';
import * as W from './run.js';
import * as Kar from './kariera.js';
import { drgnij, umieDrgac, czyDrga, setDrga } from './drgania.js';
import { RB, deploy, useSupport, cardBlock, GRUPA, BIJE, bije, sklad, costOf, weksel, rezMax, cdSpd, awMax, incomeK, supplyK, capK, setStanceK, umocnij, spal, openAwans, ocena, okopany, krStoi, rezK, STAN, PUNKT, STYLE, AFFIX, BOSS, CELE, celTxt } from './battle.js';
import { ic, I } from './icons.js';
import { tr } from './i18n.js';
import { paintSheet, paintFront, PX } from './staffmap.js';
import { jestReklama, reklama } from './reklama.js';
import { maPakiet, cenaPakietu, kupPakiet, przywrocPakiet } from './zakup.js';
import { ensureIcons, ensureArt, toast, renderCards, setKrHud, setPlainHud } from './hud.js';
import { cam, setFollow, panTo } from './render.js';
import { resumeAudio, zRadia, sygnal, klik, isMuted, setMuted, isMusic, setMusic } from './audio.js';

const qs = id => document.getElementById(id);
const { CARDS, TROF, NODE, AKT, BAZA, WROG } = W;
const ADRES = 'https://michal-majer.github.io/cc-game-prototype/';      // dokąd prowadzi udostępniony wynik, gdy gra nie stoi na stronie (Electron, plik)
const dataPl = d => d.split('-').reverse().join('.');
let G = {}, scr = '', sel = null, bsel = null, note = '', swapId = null, over = null, seen = false;
const ico = (t, sd = 'p') => `<i class="ui ui-${t}-${sd}"></i>`;
const art = t => `<i class="ui ua ui-${t}-p ua-${t}"></i>`;
const mini = t => `<i class="ui ua ui-${t}-p um-${t}"></i>`;
const rom = n => 'I'.repeat(n);
const pips = n => `<span class="pips">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

/* -------------------------------- KARTA -----------------------------------
   Portret z modelu 3D na tle bieżącego frontu, pod nim nazwa, trzy liczby i
   jedno zdanie. Rama mówi o rzadkości: stal, błękit, złoto.                  */
const ikona = n => I[n] || n;
const bijeHtml = id => { const g = bije(id), zle = Object.keys(GRUPA).filter(k => BIJE[id] && !g.includes(k) && (BIJE[id][k] || 0) <= 0.5 && k !== 'l'); return (g.length ? `<span class="bij"><em>Bije</em>${g.map(k => ic(GRUPA[k].ico) + `<em>${GRUPA[k].b}</em>`).join('')}</span>` : '') + (zle.length === 1 ? `<span class="bij nie"><em>Słabo</em>${ic(GRUPA[zle[0]].ico)}<em>${GRUPA[zle[0]].b}</em></span>` : ''); };
function cardHtml(id, lvl, o = {}){
  const D = CARDS[id], unit = D.kind === 'unit', up = o.up ? lvl : 0, L = up ? lvl + 1 : lvl || 1, c0 = W.R && lvl ? W.cardOf(id) : null, dr = c0 && W.droga(c0);
  const st = unit ? `${W.cardN({ id, lvl:L, sp:c0 && c0.sp }) > 1 ? `<span title="tyle jednostek wystawia">${ic('wojsko')}2</span>` : ''}<span class="kr">${ic('kredyty')}${D.cost}</span><span>${ic('czas')}${D.cd} s</span>${bijeHtml(id)}` : `<span>${ic('czas')}${Math.round(D.cd*(1 - 0.1*(L-1)))} s</span><span>${D.aim ? ic('rozpoznanie') + 'wskazujesz cel' : ic('ok') + 'działa od razu'}</span>`;
  const tag = up ? `poziom ${rom(L)}` : lvl ? '' : 'nowa';
  // droga wybrana na poziomie II, a przy awansie na II zapowiedź, że będzie co wybierać
  const zg = !unit ? '' : dr ? `<span class="kc-z">${ic(dr.ico)}<em><b>${dr.n}.</b> ${dr.d}</em></span>${L >= 3 || up === 2 ? `<span class="kc-3"><b>III:</b> <em>${dr.d3}</em></span>` : ''}` : up === 1 ? `<span class="kc-z">${ic('wyzej')}<em>Na poziomie II wybierasz jedną z dwóch dróg.</em></span>` : '';
  return `<button class="kc r${D.rar} p${L || 1} ${unit ? '' : 'sup'} ${o.cls || ''}" data-k="${o.act || ''}" data-a="${o.arg != null ? o.arg : id}" ${o.dis ? 'disabled' : ''}>
    <span class="kc-a">${unit ? art(id) : ic(D.ico)}</span>${tag ? `<span class="kc-t ${up ? 'up' : ''}">${up ? ic('wyzej') : ''}${tag}</span>` : ''}
    <span class="kc-n"><b>${D.name}</b>${pips(L || 1)}</span><span class="kc-s">${st}</span><span class="kc-d">${D.d}${zg}</span>${o.price != null ? `<span class="kc-p">${o.price}</span>` : ''}</button>`;
}
const drogaHtml = (id, i) => { const D = W.SPEC[id][i - 1]; return `<button class="kc tr dr" data-k="droga" data-a="${i}"><span class="kc-a">${ic(D.ico)}</span><span class="kc-n"><b>${D.n}</b></span><span class="kc-d">${D.d}<span class="kc-3"><b>III:</b> <em>${D.d3}</em></span></span></button>`; };
// co znaczą słowa użyte w tych opisach (run.SLOWA): definicja i nic więcej
const slownik = L => { const w = W.slowa(L); return w.length ? `<dl class="kslo">${w.map(x => `<dt>${x.n}:</dt><dd>${x.d}</dd>`).join('')}</dl>` : ''; };
const opisK = id => { const c = W.cardOf(id), d = c && W.droga(c); return CARDS[id].d + (d ? ' ' + d.d : ''); };
const zolte = n => `${ic('bank')}${n}`;
const trofHtml = (id, o = {}) => { const T = TROF[id]; return `<button class="kc tr ${T.rar === 2 ? 'r3' : ''} ${o.cls || ''}" data-k="${o.act || ''}" data-a="${o.arg != null ? o.arg : id}" ${o.dis ? 'disabled' : ''}><span class="kc-a">${ic(T.ico)}</span><span class="kc-n"><b>${T.n}</b></span><span class="kc-d">${T.d}</span>${o.price != null ? `<span class="kc-p">${o.price}</span>` : ''}</button>`; };

/* ------------------------------- NAGŁÓWEK --------------------------------- */
const kasa = () => { const R = W.R, k = R.hp/R.max; return `<div class="kh-s"><div class="kh-hp ${k < 0.35 ? 'low' : ''}" title="Wytrzymałość sztabu, jedna na całą wyprawę">${ic('baza')}<b>${R.hp}</b><small>sztab</small><i><u style="width:${k*100}%"></u></i></div><div class="kh-g">${ic('bank')}<b>${R.gold}</b><small>żołd</small></div></div>`; };
const naglowek = (btn, title, sub, right = '') => `<header class="kh"><button class="kx" data-k="${btn[0]}" aria-label="${btn[2]}">${ic(btn[1])}</button><div class="kh-t"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${right}</header>`;
const head = (title, sub) => naglowek(['wyjdz', 'menu', 'Wyjdź do menu'], title, sub || (W.R.daily ? dataPl(W.R.daily) + (W.R.tren ? ', trening' : '') : 'Front ' + (W.R.act + 1) + ' z 3'), kasa());
const trof1 = id => `<button class="kt1" data-k="info" data-a="${id}" title="${TROF[id].n}. ${TROF[id].d}" aria-label="${TROF[id].n}">${ic(TROF[id].ico)}</button>`;
const trofRow = () => W.R.trof.length ? `<div class="ktr">${W.R.trof.map(trof1).join('')}</div>` : '';

/* ---------------------------------- MAPA ----------------------------------
   Arkusz i linię frontu maluje staffmap.js; węzły i drogi to zwykłe elementy. */
const PY = (r, n) => n === 1 ? 50 : 21 + r*28;
const jig = (c, r) => [((c*37 + r*53) % 7 - 3)*0.5, ((c*29 + r*71) % 9 - 4)*0.95];
const at = (c, r) => { const n = W.R.map[c].length, j = jig(c, r); return [PX(c) + (n > 1 ? j[0] : 0), PY(r, n) + (n > 1 ? j[1] : 0)]; };
const nazwa = n => n.kind === 'boss' ? BOSS[W.bossNr()].n : W.miejsce(n);
// front stoi za ostatnią zdobytą kolumną, wybrzuszony tam, gdzie właśnie walczymy
let frOld = null;
function frontNow(){ const R = W.R, d = R.path.filter(p => R.map[p[0]][p[1]].done), l = d[d.length - 1]; return l ? { k:R.act + ':' + l[0], b:l[0], y:at(...l)[1] } : { k:R.act + ':-1', b:-1, y:50 }; }
function mapScreen(){
  const R = W.R, A = W.front(), done = new Set(R.path.filter(p => R.map[p[0]][p[1]].done).map(p => p.join())), last = R.at;
  let e0 = '', e1 = '', nd = '';
  R.map.forEach((col, c) => col.forEach((n, r) => {
    const p = at(c, r), here = last && last[0] === c && last[1] === r, go = W.canGo(c, r), dn = done.has(c + ',' + r), on = sel && sel[0] === c && sel[1] === r;
    for (const t of n.to){ const q = at(c + 1, t), i = R.path.findIndex(x => x[0] === c && x[1] === r), was = i >= 0 && R.path[i + 1] && R.path[i + 1][1] === t, can = here && W.canGo(c + 1, t), d = `d="M${p[0]} ${p[1]} C${p[0] + 7} ${p[1]} ${q[0] - 7} ${q[1]} ${q[0]} ${q[1]}"`;
      e0 += `<path class="cas" ${d}/>`; e1 += `<path class="${was ? 'was' : can ? 'can' : ''}" ${d}/>`; }
    nd += `<button class="kn k-${n.kind} ${go ? 'go' : dn ? 'dn' : 'no'} ${here ? 'here' : ''} ${on ? 'on' : ''}" style="left:${p[0]}%;top:${p[1]}%" data-k="wezel" data-a="${c},${r}" aria-label="${nazwa(n)}, ${NODE[n.kind].n.toLowerCase()}"><b>${ic(dn ? 'ok' : NODE[n.kind].ico)}</b>${dn ? '' : nagIko(n) + rajdIko(n)}<span>${nazwa(n)}</span></button>`;
  }));
  return head(A.n) + bazaWroga() + `<div class="kmap"><canvas id="krpap"></canvas><canvas id="krfront"></canvas><svg viewBox="0 0 100 100" preserveAspectRatio="none">${e0}${e1}</svg>${nd}</div>${bazaStrip()}<div class="kdown">${nodeInfo()}<div class="kside">${squadStrip()}${trofRow()}<button class="kres" data-k="reset">${ic('cofnij')}Zacznij wyprawę od nowa</button></div></div>`;
}
/* BAZA NA MAPIE. Nad mapą to, co postawił wróg (świeci) i co postawi po następnej bitwie (obwiedzione), pod mapą nasza. */
const stanW = id => { const w = W.R.wrog; return w.spal.includes(id) ? 'spal' : w.stoi.includes(id) ? 'stoi' : id === W.nastepnyWroga() ? 'nast' : 'nie'; };
function bazaWroga(){ const w = W.R.wrog, nast = W.nastepnyWroga(); return `<section class="kwb"><h4>Baza wroga</h4><div>${w.q.filter(id => stanW(id) !== 'nie').map(id => `<button class="${stanW(id)}" data-k="wrog" data-a="${id}" title="${WROG[id].n}. ${WROG[id].d}" aria-label="${WROG[id].n}">${ic(WROG[id].ico)}</button>`).join('')}</div><span>${nast ? `Następne: ${WROG[nast].n.toLowerCase()}` : 'Więcej nie zbudują'}</span></section>`; }
const rajdIko = n => { const id = W.rajd(n); return id ? `<u class="raj">${ic(WROG[id].ico)}</u>` : ''; };
const bi = id => `<i class="ui bi-${BAZA[id].b}"></i>`;
const placB = (k, on) => { const R = W.R; return Object.keys(BAZA).filter(id => R.baza[id]).map(id => { const z = W.wGruzach(id); return `<button class="${z ? 'gruz' : 'stoi'} ${id === on ? 'on' : ''}" data-k="${k}" data-a="${id}" title="${BAZA[id].n}" aria-label="${BAZA[id].n}">${ic(BAZA[id].ico)}${!z && R.baza[id].l > 1 ? '<u>II</u>' : ''}</button>`; }).join('') + '<i></i>'.repeat(W.wolneMiejsca()); };
const bazaStrip = () => { const czeka = W.bazaCzeka(); return `<section class="kwb my ${czeka ? 'czeka' : ''}"><h4>Twoja baza</h4><div>${placB('baza')}</div><button class="kwb-b" data-k="baza">${czeka ? W.mozeBudowac() ? 'Buduj' : 'Napraw' : 'Zobacz'}</button></section>`; };
const nagIko = n => { const g = W.zapowiedz(n); return g ? `<u class="nag ${g.t ? 't' : ''}">${g.t ? ic(TROF[g.t].ico) : CARDS[g.c].kind === 'unit' ? ico(g.c) : ic(CARDS[g.c].ico)}</u>` : ''; };
function nagTxt(n){ const g = W.zapowiedz(n); if (!g) return ''; const c = g.c && W.cardOf(g.c);
  return `<dt>Do zdobycia</dt><dd class="kng">${g.t ? ic(TROF[g.t].ico) : CARDS[g.c].kind === 'unit' ? ico(g.c) : ic(CARDS[g.c].ico)}<span><b>${g.t ? TROF[g.t].n : CARDS[g.c].name}</b> <small>${g.t ? TROF[g.t].d : c ? 'poziom ' + rom(c.lvl + 1) : CARDS[g.c].d}</small></span></dd>`; }
function nodeInfo(){
  if (!sel) return `<section class="kinfo empty"><h3>${W.R.at ? 'Dokąd dalej?' : 'Od czego zaczynacie?'}</h3><p>Podświetlone miejsca są w zasięgu. Dotknij dowolnego, żeby zobaczyć, co tam czeka.</p></section>`;
  const n = W.R.map[sel[0]][sel[1]], D = NODE[n.kind], go = W.canGo(...sel), f = W.isFight(n.kind), st = f && STYLE[n.doc], boss = n.kind === 'boss' && BOSS[W.bossNr()];
  return `<section class="kinfo"><header><b class="kn-m k-${n.kind}">${ic(D.ico)}</b><div><h3>${nazwa(n)}</h3><small>${boss ? 'Ostatnia bitwa na tym froncie' : D.n}</small></div>${go ? `<button class="kgo" data-k="idz">${f ? 'Do boju' : 'Jedź tam'}</button>` : ''}</header>
    <p>${go && W.R.at && sel.join() === W.R.at.join() ? '<span class="warn">Ta bitwa została przerwana i zaczyna się od nowa.</span> ' : ''}${boss ? boss.d : D.d}${go ? '' : W.R.path.some(p => p.join() === sel.join()) ? ' <span class="dim">Już za wami.</span>' : ' <span class="dim">Jeszcze poza zasięgiem.</span>'}</p>${f ? `
    <dl>${go ? nagTxt(n) : ''}${W.rajd(n) ? `<dt>Rajd</dt><dd class="kng">${ic(WROG[W.rajd(n)].ico)}<span><b>${WROG[W.rajd(n)].n}</b> <small>${W.R.wrog.stoi.includes(W.rajd(n)) ? 'Wygrana burzy ten budynek' : 'Wygrana nie pozwoli im tego postawić'}</small></span></dd>` : ''}<dt>Teren</dt><dd><span><b>${W.teren(n).n}.</b> ${W.teren(n).d}</span></dd><dt>Przeciwnik</dt><dd>${st.ico.map(t => ico(t, 'e')).join('')}${st.d[0].toUpperCase() + st.d.slice(1)}</dd>${W.rozpoznane().length ? `<dt>Rozpoznali</dt><dd class="kbi">${W.rozpoznane().map(t => `<span class="mam" title="${CARDS[t].name}">${ico(t)}</span>`).join('')}<em>dobiorą pod to kontrę</em></dd>` : ''}<dt>Bije ich</dt><dd class="kbi">${ic(GRUPA[st.g].ico)}<em>${GRUPA[st.g].n}:</em>${Object.keys(BIJE).filter(t => BIJE[t][st.g] >= 1.5).sort((a, b) => !!W.cardOf(b) - !!W.cardOf(a)).map(t => `<span class="${W.R.u.includes(t) ? 'mam' : ''}" title="${CARDS[t].name}">${ico(t)}</span>`).join('')}</dd>
    ${n.affix ? `<dt>Uwaga</dt><dd><b class="warn">${AFFIX[n.affix].n}.</b> ${AFFIX[n.affix].d}</dd>` : ''}${n.cel ? `<dt>Cel dodatkowy</dt><dd class="kcel">${ic(CELE[n.cel.id].ico)}<span>${celTxt(n.cel)}</span><b>${ic('bank')}+${W.ZOLD_CEL}</b></dd>` : ''}<dt>Do zajęcia</dt><dd class="kpt">${W.punkty(n).map(k => `<span>${ic(PUNKT[k].ico)}<b>${PUNKT[k].n}</b><small>${PUNKT[k].ks}</small></span>`).join('')}</dd></dl>` : ''}</section>`;
}
const slot = (id, o = {}) => { const c = W.cardOf(id), D = CARDS[id], bez = W.bezBud(id); return `<button class="ks p${c.lvl} ${bez ? 'gruz' : ''} ${D.kind === 'sup' ? 'sup' : ''} ${o.cls || ''}" data-k="${o.act || 'sklad'}" data-a="${id}" title="${D.name}. ${bez ? 'Zniszczone: ' + BAZA[bez].n : (W.droga(c) || D).d}">${D.kind === 'unit' ? mini(id) : ic(D.ico)}${pips(c.lvl)}${W.droga(c) ? `<u class="dro">${ic(W.droga(c).ico)}</u>` : ''}<span>${D.name}</span></button>`; };
function squadStrip(){ const R = W.R, res = R.cards.length - R.u.length - R.s.length;
  return `<section class="ksq"><header><h4>Twój skład</h4><button data-k="sklad">${res ? 'Zmień, ' + res + ' w odwodzie' : 'Pokaż karty'}</button></header><div>${R.u.map(id => slot(id)).join('')}${Array.from({ length:R.slotU - R.u.length }, () => '<span class="ks nil">wolne</span>').join('')}${R.s.map(id => slot(id)).join('')}</div></section>`; }

/* --------------------------------- EKRANY --------------------------------- */
const pakiet = cena => `<section class="kpak"><div><h3>Pakiet dowódcy</h3><p>Wszystkie korpusy od razu i nagrody bez oglądania reklam. Płacisz raz.</p></div><button class="kgo" data-k="kupPak"><span>Kup za</span> <span>${cena}</span></button><button class="kskip" data-k="przywroc">Przywróć zakup</button></section>`;
const slawa = (f, nx, pv) => nx ? 100*Math.min(1, (f - pv)/(nx.p - pv)) : 100;
const SCR = {
  start(){
    const m = W.loadMeta(), cena = cenaPakietu(), nx = W.nastepne(m.fame), pv = [...W.TOR].reverse().find(t => t.p <= m.fame);
    return naglowek(['menu', 'wstecz', 'Wróć do menu'], 'Nowa wyprawa', 'Trzy fronty i jeden sztab, którego wytrzymałość musi starczyć do końca.') + `
      <div class="kbody st"><div class="kcorp">${W.KORPUS.map(k => { const ok = W.korpusOpen(k); return `<button class="kco" data-k="korpus" data-a="${k.id}" ${ok ? '' : 'disabled'}><span class="kco-a">${k.u.map(mini).join('')}</span><b>${k.n}</b><span class="d">${k.d}</span><span class="is">${k.u.map(t => `<span>${ico(t)}<em>${CARDS[t].name}</em></span>`).join('')}${k.s.map(s => `<span>${ic(CARDS[s].ico)}<em>${CARDS[s].name}</em></span>`).join('')}${k.r ? `<span class="t">${ic(TROF[k.r].ico)}<em>${TROF[k.r].n}</em></span>` : ''}</span><span class="f">${ok ? 'Wyruszaj' : ic('klodka') + `${k.need} sławy, masz ${m.fame}`}</span></button>`; }).join('')}</div>
      ${jestReklama() ? `<div class="krek">${W.KORPUS.filter(W.korpusNaProbe).map(k => rek('proba', k.id, k.n + ' na jedną wyprawę')).join('')}</div>` : ''}
      ${cena ? pakiet(cena) : ''}
      <div class="kfame">${ic('slawa')}<div><b>${m.fame} sławy</b><span>${nx ? 'Przy ' + nx.p + ' odblokujesz: ' + W.torName(nx) : 'Wszystko odblokowane'}${m.runs ? '. Wyprawy: ' + m.runs + ', wygrane: ' + m.wins : ''}</span><i><u style="width:${slawa(m.fame, nx, pv ? pv.p : 0)}%"></u></i></div></div></div>`; },
  rozkaz(){
    const z = W.rozkaz(), k = z.k, b = BOSS[z.boss], n = W.seria(), w = W.wynikDnia();
    return naglowek(['menu', 'wstecz', 'Wróć do menu'], 'Rozkaz dnia', dataPl(z.d)) + `
      <div class="kbody mid"><p class="lead">Jeden front, dziś ten sam dla wszystkich. Liczy się pierwsza próba.</p>
      ${n || w ? `<p class="kline">${w ? `<span>Dzisiejszy wynik: ${w.p}</span>` : ''}${n ? `<span>Dni z rzędu: ${n}</span>` : ''}</p>` : ''}
      <div class="krow dz"><div class="kco kdz"><span class="kco-a">${k.u.map(mini).join('')}</span><b>${k.n}</b><span class="is">${k.u.map(t => `<span>${ico(t)}<em>${CARDS[t].name}</em></span>`).join('')}${k.s.map(s => `<span>${ic(CARDS[s].ico)}<em>${CARDS[s].name}</em></span>`).join('')}</span></div>
      ${z.trof.map(id => trofHtml(id)).join('')}<div class="kc tr kboss"><span class="kc-a">${ico(b.t, 'e')}</span><span class="kc-n"><b>${b.n}</b></span><span class="kc-d">${b.d}</span></div></div>
      <div class="kact">${w ? `<button class="kgo" data-k="wyslij" data-a="dzien">${ic('kopiuj')}Udostępnij wynik</button><button class="kgo alt" data-k="rozkazuj" data-a="tren">Zagraj dla treningu</button>` : '<button class="kgo" data-k="rozkazuj">Przyjmuję rozkaz</button>'}</div></div>`; },
  mapa: mapScreen,
  /* DOBÓR: trzeci oddział przed pierwszą bitwą. Pierwsza decyzja wyprawy, więc każda wyprawa zaczyna się inaczej. */
  dobor(){
    const R = W.R, L = W.dobor(), n = R.u.length + 1;
    return head(n > 3 ? 'Czwarty oddział' : 'Trzeci oddział', 'Kogo zabieracie na front?') + `<div class="kbody mid"><div class="kslots">${R.u.map(id => slot(id, { act:'pokaz' })).join('')}<span class="ks nil pick">?</span><em></em>${R.s.map(id => slot(id, { act:'pokaz' })).join('')}</div>
      <div class="krow">${L.map(id => cardHtml(id, 0, { act:'dobierz' })).join('')}</div></div>`; },
  /* BAZA: trzy propozycje na jedną budowę, jak karty po bitwie (gracz 26.12.2026: „dostajemy od razu wszystkie możliwości i w sumie nie
     wiadomo co wybrać”). Nad nimi pasek z tym, co już stoi: dotknięcie mówi, co to daje, a gruzy mają obok przycisk naprawy. */
  baza(){
    const R = W.R, L = W.ofertaBud(), gr = Object.keys(R.baza).filter(W.wGruzach), id = R.baza[bsel] ? bsel : !L.length && !gr.length ? Object.keys(R.baza)[0] : null;
    return naglowek(['bazaDalej', 'wstecz', 'Wróć na mapę'], 'Twoja baza', L.length ? 'Wybierz jedną budowę' : R.bud ? 'Wszystko już stoi' : 'Następna budowa po bitwie', kasa()) + `<div class="kbody mid baz">${plac(id)}
      ${gr.length ? `<div class="kgr">${gr.map(i => { const c = W.cenaBud(i), why = W.czemuNie(i); return `<button class="kgo" data-k="buduj" data-a="${i}" ${why ? 'disabled' : ''}>${ic('klucz')}<span>Napraw: ${BAZA[i].n}</span>${zolte(c)}</button>`; }).join('')}</div>` : ''}${id ? opisB(id) : ''}
      ${L.length ? `<div class="krow">${L.map(budHtml).join('')}</div>` : ''}<div class="krek">${L.length ? `<button class="kskip" data-k="bazaDalej">Nie buduję teraz, propozycje poczekają</button>` : `<button class="kgo alt" data-k="bazaDalej">Ruszamy dalej</button>`}</div></div>`; },
  /* Z NOWEGO BUDYNKU od razu wychodzi jedna z kart, które otworzył. */
  wydane(){
    const w = W.R.wydane; return naglowek(['wyjdz', 'menu', 'Wyjdź do menu'], BAZA[w.b].n, 'Wybierz pierwszą kartę z tego budynku.', kasa()) + `<div class="kbody mid"><div class="kdro">${bi(w.b)}</div><div class="krow">${w.L.map(id => { const c = W.cardOf(id); return cardHtml(id, c ? c.lvl : 0, { act:'wydaj', up:!!c }); }).join('')}</div></div>`; },
  /* DROGA: karta weszła na poziom II i wybiera jedną z dwóch. Bez podpowiedzi, co z czym zagra. */
  droga(){
    const id = W.R.spec[0], S2 = W.SPEC[id];
    return naglowek(['wyjdz', 'menu', 'Wyjdź do menu'], CARDS[id].name + ' na poziomie ' + rom(W.cardOf(id).lvl), 'Wybierz drogę. Zostaje do końca wyprawy.', kasa()) + `<div class="kbody mid"><div class="kdro">${art(id)}</div><div class="krow">${drogaHtml(id, 1)}${drogaHtml(id, 2)}</div>${slownik(S2.map(x => x.d))}<div class="kdown"><div class="kside">${squadStrip()}${trofRow()}</div></div></div>`; },
  /* KARIERA: stopień, zadania na dziś, co dalej do odblokowania i medale. */
  kariera(){
    const m = W.loadMeta(), s = Kar.stopien(m.fame), Z = Kar.zadania(), T = W.TOR.filter(t => t.p > m.fame && !(maPakiet() && t.t === 'korpus')).slice(0, 4), ma = Kar.medale();
    return naglowek(['menu', 'wstecz', 'Wróć do menu'], 'Kariera', 'Stopień, zadania i medale') + `<div class="kbody kar">
      <section class="kst">${belki(s.i)}<div><h3>${s.n}</h3><span>${s.do ? `${m.fame} z ${s.do} sławy` : `${m.fame} sławy`}</span><i><u style="width:${s.k*100}%"></u></i>${s.nast ? `<small>Następny stopień: ${s.nast}</small>` : '<small>Najwyższy stopień</small>'}</div></section>
      <section class="kza"><h4>Zadania na dziś</h4>${Z.map(z => `<div class="${z.ok ? 'ok' : ''}">${ic(z.ok ? 'ok' : 'slawa')}<span>${z.t}</span><b>${z.ok ? '+' + z.g : z.s + '/' + z.n}</b><i><u style="width:${100*z.s/z.n}%"></u></i></div>`).join('')}<p>Za komplet jeszcze ${Kar.ZA_KOMPLET} sławy. Jutro będą trzy nowe.</p></section>
      ${T.length ? `<section class="kto"><h4>Do odblokowania</h4>${T.map(t => `<div>${ic(t.t === 'karta' ? CARDS[t.id].ico || 'wojsko' : t.t === 'trofeum' ? TROF[t.id].ico : 'choragiew')}<span><b>${t.t === 'karta' ? CARDS[t.id].name : t.t === 'trofeum' ? TROF[t.id].n : W.KORPUS.find(k => k.id === t.id).n}</b><small>${t.t === 'karta' ? CARDS[t.id].d : t.t === 'trofeum' ? TROF[t.id].d : W.KORPUS.find(k => k.id === t.id).d}</small></span><em>${ic('slawa')}${t.p}</em></div>`).join('')}</section>` : ''}
      <section class="kme"><h4>Medale</h4><div>${ma.map(x => `<div class="g${x.g}"><b>${ic(x.ico)}</b><strong>${x.n}</strong><small>${x.t}</small><span>${x.g < 3 ? x.s + '/' + x.cel : x.s}</span></div>`).join('')}</div></section></div>`; },
  nagroda(){
    const r = W.R.reward, t = r.trof && r.trof.length, n = W.node();
    const line = [`+${r.gold} żołdu`, r.heal ? `sztab +${r.heal}` : '', r.slot || ''].filter(Boolean);
    const cel = r.cel ? `<span class="${r.cel.ok ? 'ok' : 'nie'}">${ic(r.cel.ok ? 'ok' : 'zamknij')}<em>${celTxt(r.cel)}</em>${r.cel.ok ? `<b>+${r.cel.g} żołdu</b>` : ''}</span>` : '';
    const oc = r.oc != null ? `<h3 class="koc s${r.oc}">${['', 'Obronieni ostatkiem sił', 'Zwycięstwo z ranami', 'Gładkie zwycięstwo'][r.oc]}</h3>` : '';
    const naj = r.naj && CARDS[r.naj.t] ? `<span class="naj">${ico(r.naj.t)}<em>Najlepsi: ${CARDS[r.naj.t].name.toLowerCase()}, ${Math.round(100*r.naj.k)}% obrażeń</em></span>` : '';
    return head(t ? 'Wybierz trofeum' : 'Wybierz kartę', (r.kind === 'boss' ? 'Front przełamany: ' : 'Zdobyte: ') + (n ? nazwa(n) : '')) + `<div class="kbody mid">${oc}${wiesci(r.wie)}<p class="kline">${line.map(x => `<span>${x}</span>`).join('')}${cel}${naj}</p>${poBazie(r.baza)}<div class="krow">${t ? r.trof.map(id => trofHtml(id, { act:'trofeum' })).join('') : r.cards.map(id => { const c = W.cardOf(id); return cardHtml(id, c ? c.lvl : 0, { act:'karta', up:!!c }); }).join('')}</div>${slownik(t ? r.trof.map(id => TROF[id].d) : r.cards.map(opisK))}${t ? `<div class="krek">${losB()}</div>` : `<div class="krek">${losB()}${jestReklama() && W.mozeKarty() ? rek('inne', '', 'Trzy inne karty') : ''}<button class="kskip" data-k="pomin">Nie biorę karty, wolę 12 żołdu</button></div>`}</div>`; },
  szansa(){
    return `<div class="kbody mid end lose"><h2>SZTAB PADŁ</h2><p class="lead">Możesz wrócić raz na wyprawę. Bitwa zacznie się od nowa, a sztab będzie miał co najmniej połowę wytrzymałości.</p><div class="kact">${rek('wroc', '', 'Druga szansa')}<button class="kgo alt" data-k="poddaj">Kończę wyprawę</button></div></div>`; },
  sklep(){
    const s = W.openShop(), R = W.R, pr = it => it.sold ? 'Kupione' : ic('bank') + it.p;
    return head('Magazyn', 'Kupujesz za żołd. Towar jest jeden, drugiej dostawy nie będzie.') + `<div class="kbody mid"><div class="krow">${s.cards.map((it, i) => { const c = W.cardOf(it.id); return cardHtml(it.id, c ? c.lvl : 0, { act:'kup', arg:'cards,' + i, up:!!c && c.lvl < W.maxPoz() && !it.sold, dis:it.sold || R.gold < it.p, price:pr(it) }); }).join('')}${s.trof.map((it, i) => trofHtml(it.id, { act:'kup', arg:'trof,' + i, dis:it.sold || R.gold < it.p, price:pr(it) })).join('')}</div>
      <div class="kact"><button class="kgo alt" data-k="kup" data-a="fix,0" ${R.gold < s.fix || R.hp >= R.max ? 'disabled' : ''}>${ic('klucz')}Napraw 20% sztabu za ${s.fix}</button><button class="kgo" data-k="dalej">Ruszamy dalej</button></div></div>`; },
  warsztat(){
    const L = W.R.cards.filter(c => c.lvl < W.maxPoz()), lab = W.maxPoz() < 3 && W.R.cards.some(c => c.lvl === 2);
    return head('Warsztat', 'Jest czas na jedną rzecz: naprawę sztabu albo lepszą kartę.') + `<div class="kbody mid"><button class="kgo alt big" data-k="napraw">${ic('klucz')}Napraw 35% sztabu</button><div class="krow sm">${L.map(c => cardHtml(c.id, c.lvl, { act:'podnies', up:true })).join('')}</div>${lab ? '<p class="klab">Poziom III otwiera laboratorium w bazie.</p>' : ''}</div>`; },
  los(){
    const l = W.losFor(W.node());
    return head(l.n, 'Po drodze') + `<div class="kbody mid"><div class="kscene"><p>${note || l.d}</p><div class="kopt">${note ? '<button class="kgo" data-k="dalej">Ruszamy dalej</button>' : l.o.map((o, i) => `<button class="kop" data-k="los" data-a="${i}" ${o.c && !o.c() ? 'disabled' : ''}><b>${o.n}</b><span>${o.d[0].toUpperCase() + o.d.slice(1)}</span></button>`).join('')}</div></div></div>`; },
  sklad(){
    const R = W.R, res = R.cards.filter(c => !R.u.includes(c.id) && !R.s.includes(c.id)), D = swapId && CARDS[swapId], kind = D && (D.kind === 'unit' ? 'u' : 's');
    const free = (L, n) => Array.from({ length:n - R[L].length }, () => `<span class="ks nil">wolne</span>`).join('');
    // drogi wybrane na poziomie II: działają też na żołnierzy z odwodu i z desantu
    const dr = R.cards.filter(c => W.droga(c)), zgr = dr.length ? `<h4 class="or">Wybrane drogi</h4><div class="kzs">${dr.map(c => `<div class="kz"><span>${ico(c.id)}</span><p><b>${W.droga(c).n}.</b> ${W.droga(c).d}${c.lvl >= 3 ? ` <span class="kc-3"><b>III:</b> <em>${W.droga(c).d3}</em></span>` : ''}</p></div>`).join('')}</div>` : '';
    const row = (L, n) => R[L].map(id => slot(id, { act:kind === L ? 'wymien' : 'pokaz', cls:kind === L ? 'pick' : '' })).join('') + free(L, n);
    return naglowek(['mapa', 'wstecz', 'Wróć na mapę'], 'Twój skład', D ? D.name + ' wchodzi do składu. Kogo zastępuje?' : 'Te karty idą do bitwy.') + `
      <div class="kbody mid"><div class="kslots">${row('u', R.slotU)}<em></em>${row('s', R.slotS)}</div><h4 class="or">${res.length ? 'Odwód. Dotknij karty, żeby weszła do składu.' : 'Odwód jest pusty. Karty dostajesz za bitwy.'}</h4><div class="krow sm">${res.map(c => cardHtml(c.id, c.lvl, { act:'wez', cls:swapId === c.id ? 'pick' : '' })).join('')}</div>
      ${zgr}
      ${R.trof.length ? `<h4 class="or">Trofea</h4><div class="krow sm">${R.trof.map(id => trofHtml(id)).join('')}</div>` : ''}${slownik([...dr.map(c => W.droga(c).d), ...R.trof.map(id => TROF[id].d)])}</div>`; },
  koniec(){
    const e = over, s = e.stat, nx = W.nastepne(e.f1), cena = cenaPakietu(), po = cena && W.ofertaPoProbie(e), min = Math.floor(s.t/60), pv = [...W.TOR].reverse().find(t => t.p <= e.f1);
    return `<div class="kbody mid end ${e.win ? 'win' : 'lose'}"><h2>${e.win ? e.daily ? 'ROZKAZ WYKONANY' : 'WYPRAWA WYGRANA' : 'SZTAB PADŁ'}</h2><p class="lead">${e.daily ? e.tren ? 'Trening, wynik się nie liczy.' : e.win ? 'Jutro czeka następny.' : 'Jutro będzie następna szansa.' : e.win ? 'Przełamaliście wszystkie trzy fronty.' : 'Front ' + (e.act + 1) + ', ' + AKT[e.act].n + '. Następna wyprawa zacznie z większą sławą.'}</p>${slad(e.slad)}${wiesci(e.wie)}
      <div class="kwyn">${e.daily ? `<div class="pkt"><b>${e.pkt}</b><small>${pl(e.pkt, 'punkt', 'punkty', 'punktów')}</small></div>` : ''}<div><b>${s.won}</b><small>${pl(s.won, 'wygrana bitwa', 'wygrane bitwy', 'wygranych bitew')}</small></div><div><b>${s.kills}</b><small>${pl(s.kills, 'rozbity oddział', 'rozbite oddziały', 'rozbitych oddziałów')} wroga</small></div><div><b>${min}</b><small>${pl(min, 'minuta', 'minuty', 'minut')} walki</small></div></div>
      <div class="kslots">${e.cards.map(c => `<span class="ks p${c.lvl} ${CARDS[c.id].kind === 'sup' ? 'sup' : ''}">${CARDS[c.id].kind === 'unit' ? mini(c.id) : ic(CARDS[c.id].ico)}${pips(c.lvl)}<span>${CARDS[c.id].name}</span></span>`).join('')}</div>${e.trof.length ? `<div class="ktr">${e.trof.map(trof1).join('')}</div>` : ''}
      <div class="kfame ${e.swiezy ? 'rosnie' : ''}">${ic('slawa')}<div><b>+${e.fame} sławy</b><em>${Kar.stopien(e.f1).n}</em><span>${e.got.length ? 'Odblokowane: ' + e.got.map(W.torName).join(', ') : nx ? 'Jeszcze ' + (nx.p - e.f1) + ' do odblokowania: ' + W.torName(nx) : 'Wszystko odblokowane'}</span><i><u style="width:${slawa(e.f1, nx, pv ? pv.p : 0)}%;--z:${Math.max(0, slawa(e.f0, nx, pv ? pv.p : 0)).toFixed(0)}%"></u></i></div></div>${jestReklama() && e.fame && !e.x2 ? `<div class="krek">${rek('slawa', '', 'Jeszcze +' + e.fame + ' sławy')}</div>` : ''}${!po ? '' : e.pak ? pakiet(cena) : `<button class="kofe" data-k="oferta"><b>${'Podobał Ci się ' + po.n + '?'}</b> <span><span>Pakiet dowódcy</span>, <span>${cena}</span></span></button>`}
      <div class="kact">${e.daily ? `<button class="kgo" data-k="wyslij">${ic('kopiuj')}Udostępnij wynik</button><button class="kgo alt" data-k="wyprawa">${W.hasNormal() ? 'Wróć na wyprawę' : 'Nowa wyprawa'}</button>` : `<button class="kgo" data-k="znow" data-a="${e.korpus}">${ic('nowa')}<span>Jeszcze raz<small>${W.KORPUS.find(k => k.id === e.korpus).n}</small></span></button>${nowyK(e)}<button class="kgo alt" data-k="nowa">Inny korpus</button><button class="kgo alt" data-k="wyslij">${ic('kopiuj')}Udostępnij wynik</button>`}<button class="kgo alt" data-k="menu">Menu</button></div></div>`; },
  pauza(){ return `<div class="kpau"><h2>Pauza</h2><button class="kgo" data-k="wznow">Wracam do walki</button><button class="kgo alt" data-k="cisza">${ic(isMuted() ? 'glosnik' : 'cisza')}${isMuted() ? 'Włącz dźwięk' : 'Wycisz dźwięk'}</button><button class="kgo alt" data-k="muz">${ic('nuta')}${isMusic() ? 'Wyłącz muzykę' : 'Włącz muzykę'}</button>${umieDrgac() ? `<button class="kgo alt" data-k="drga">${ic('telefon')}${czyDrga() ? 'Wyłącz drgania' : 'Włącz drgania'}</button>` : ''}<button class="kgo alt" data-k="reset">${ic('cofnij')}Zacznij wyprawę od nowa</button><button class="kgo alt" data-k="porzuc">${ic('menu')}Wyjdź do menu</button><p>Wyprawa jest zapisana. Ta bitwa zacznie się od nowa.</p></div>`; },
  /* RESET (gracz 23.12.2026: „pozwalaj zresetować wyprawę”). Jedno pytanie, bo talii nie da się odzyskać. Sława za wygrane bitwy zostaje, więc nikt nie musi dogrywać przegranej talii. */
  reset(){ const w = W.R.stat.won, d = W.R.daily && !W.R.tren; return `<div class="kbody mid end lose"><h2>OD NOWA?</h2><p class="lead">${w ? 'Talia, trofea i żołd z tej wyprawy przepadną. Sława za wygrane bitwy zostaje.' : 'Ta wyprawa zniknie. Nic nie tracisz, bo nie ma w niej jeszcze wygranej bitwy.'}${d ? ' Dzisiejszy rozkaz zapisze się z obecnym wynikiem, a kolejne podejścia będą treningiem.' : ''}</p><div class="kact"><button class="kgo" data-k="resetTak">Zacznij od nowa</button><button class="kgo alt" data-k="resetNie">Gram dalej</button></div></div>`; },
};
const plac = id => `<section class="kwb my"><h4>Miejsca: ${Object.keys(W.R.baza).length} z ${W.MIEJSC}</h4><div>${placB('budynek', id)}</div></section>`;
/* Opis budynku, który już stoi. */
function opisB(id){
  const b = W.R.baza[id], D = BAZA[id], w = (n, i) => `<dt>Poziom ${rom(i)}</dt><dd class="${n}">${D.d[i - 1]}</dd>`;
  return `<section class="kinfo kbi2"><header>${bi(id)}<div><h3>${D.n}</h3><small>${b.z ? 'W gruzach, nie działa' : 'Stoi, poziom ' + rom(b.l)}</small></div></header><dl>${w(b.z ? '' : 'ma', 1)}${w(b.l > 1 && !b.z ? 'ma' : '', 2)}</dl><p>Budynki stoją na polu obok sztabu, a wróg może je zniszczyć. Zniszczony nie działa, dopóki go nie naprawisz.</p></section>`; }
/* CO SIĘ ZMIENI U CIEBIE: sama liczba przed i po, albo karty, które wejdą. Fakt, nie rada. */
function zmianaB(id, l){
  const R = W.R, m = W.trofMods().m, od = l - 1, para = (n, a, b) => `<span>${n}</span><b>${a}</b>${ic('dalej')}<b class="po">${b}</b>`;
  if (id === 'koszary') return para('Limit wojska', ...[od, l].map(x => RB.CAP + (m.cap || 0) + RB.BUD.kosz[x]));
  if (id === 'rafineria') return para('Kredyty na sekundę', ...[od, l].map(x => String(Math.round(10*(RB.INC + RB.BUD.raf[x])*(m.inc || 1))/10).replace('.', ',')));
  if (BAZA[id].karty && l < 2) return `<span>Od razu jedna z kart</span><span class="kbk">${W.kartyBud(id).map(k => CARDS[k].kind === 'unit' ? ico(k) : ic(CARDS[k].ico)).join('')}</span>`;
  if (id === 'laboratorium') return l < 2 ? `<span>Twoje karty na poziomie II</span><b class="po">${R.cards.filter(c => c.lvl === 2).length}</b>` : para('Awanse w bitwie', ...[0, 1].map(x => RB.AW + (R.trof.includes('kronika') ? 1 : 0) + x));
  if (id === 'warsztat') return `<span>Zniszczone dotąd budynki</span><b class="po">${R.stat.zb || 0}</b>`;
  if (id === 'dzialobitnia' && l > 1) return para('Strzał co', RB.BUD.dz[1] + ' s', RB.BUD.dz[2] + ' s');
  return ''; }
function budHtml(id){
  const D = BAZA[id], l = W.R.baza[id] ? 2 : 1, c = W.cenaBud(id), z = zmianaB(id, l), brak = c - W.R.gold;
  return `<button class="kc tr bd ${l > 1 ? 'r3' : ''}" data-k="buduj" data-a="${id}" ${brak > 0 ? 'disabled' : ''}><span class="kc-a">${bi(id)}</span>${l > 1 ? `<span class="kc-t up">${ic('wyzej')}poziom II</span>` : ''}<span class="kc-n"><b>${D.n}</b></span><span class="kc-c">${D.po}</span><span class="kc-d">${D.d[l - 1]}</span>${z ? `<span class="kc-u">${z}</span>` : ''}<span class="kc-p">${zolte(c)}${brak > 0 ? `<small>Brakuje ${brak} żołdu</small>` : ''}</span></button>`; }
/* Co stało się z bazami w tej bitwie: straty, odbudowa, rajd i nowy budynek wroga. */
const poBazie = z => { if (!z) return ''; const L = [...z.str.map(id => ['zle', BAZA[id].ico, 'Zniszczone: ' + BAZA[id].n]), ...z.odb.map(id => ['ok', 'klucz', 'Warsztat odbudował: ' + BAZA[id].n]), z.rajd ? ['ok', WROG[z.rajd].ico, (z.przed ? 'Tego już nie postawią: ' : 'Zburzone u wroga: ') + WROG[z.rajd].n] : null, z.wrog ? ['wr', WROG[z.wrog].ico, 'Wróg postawił: ' + WROG[z.wrog].n] : null].filter(Boolean);
  return L.length ? `<p class="kline kpb">${L.map(([k, i, t]) => `<span class="${k}">${ic(i)}<em>${t}</em></span>`).join('')}</p>` : ''; };
/* WIEŚCI: zadania, medale, awans i odblokowania, każda w jednej linijce (kariera.js). */
const wiesci = L => L && L.length ? `<ul class="kwie">${L.map(w => `<li class="${w.st ? 'st' : w.od ? 'od' : w.m ? 'm' + w.m : ''}">${ic(w.ico)}<span>${w.t}</span>${w.g ? `<b>+${w.g}</b>` : ''}</li>`).join('')}</ul>` : '';
const belki = i => { const b = Kar.insygnia(i); return `<span class="kbe ${b.ico}">${b.n ? ic(b.ico).repeat(b.n) : ic('punkt')}</span>`; };
const losB = () => { const c = W.cenaLosu(); return `<button class="kgo alt los" data-k="losuj" ${W.R.gold < c ? 'disabled' : ''}>${ic('los')}<span>Losuj od nowa</span>${zolte(c)}</button>`; };
// świeżo odblokowany korpus dostaje własny przycisk: to po niego była ta wyprawa
const nowyK = e => { const t = e.got.find(t => t.t === 'korpus'); return t ? `<button class="kgo alt" data-k="korpus" data-a="${t.id}">${ic('choragiew')}<span>Wypróbuj<small>${W.torName(t)}</small></span></button>` : ''; };
function show(id){
  if (id === 'mapa' && W.R) id = W.dobor() ? 'dobor' : W.R.wydane ? 'wydane' : W.R.spec.length ? 'droga' : !W.R.budW && W.bazaCzeka() ? 'baza' : id;          // zanim ruszy dalej, gracz kończy to, co ma do wybrania
  if (id === 'mapa' && W.R && !sel){ const L = W.reachable(); if (L.length === 1) sel = [...L[0]]; else if (!W.R.at) sel = [0, 1]; }      // jedyna droga jest już zaznaczona
  scr = id; const el = qs('kr'); el.dataset.scr = id; el.classList.toggle('hidden', !id); document.body.classList.toggle('krs', !!id && id !== 'pauza');
  if (!id){ el.innerHTML = ''; return; }
  el.innerHTML = (id === 'mapa' || id === 'pauza' ? '' : '<canvas id="krpap"></canvas><i class="kbg"></i>') + `<div class="kr-in">${SCR[id]()}</div>`; paintMap();
}
function paintMap(){ const c = qs('krpap'), f = qs('krfront'), a = W.R ? W.R.daily ? W.R.biom : W.R.act : over ? over.biom : scr === 'rozkaz' ? W.rozkaz().biom : 0; if (!c) return; qs('kr').dataset.biom = AKT[a].biom; paintSheet(c, a, AKT[a].biom);
  if (f){ const n = frontNow(), o = frOld && frOld.k !== n.k && frOld.k[0] === n.k[0] ? frOld : null; frOld = n; paintFront(f, n, a, o); } }
// po powrocie do gry: dokładnie ten ekran, na którym gracz skończył
function resume(){ const R = W.R, n = W.node();
  if (R.reward) return show('nagroda');
  if (n && !n.done){ if (W.isFight(n.kind)) { sel = null; return fight(n); } return show(n.kind); }
  sel = W.R.at && !W.node().done ? [...W.R.at] : null; show('mapa'); }
export function openWyprawa(co){ if (co === 'kariera'){ setPlainHud(true); document.body.classList.add('run'); W.load(); return show('kariera'); } ensureIcons(); ensureArt(Object.keys(CARDS).filter(k => CARDS[k].kind === 'unit')); setPlainHud(true); document.body.classList.add('run');
  if (co === 'rozkaz'){ if (!W.loadRozkaz()){ sel = null; return show('rozkaz'); } } else W.load();
  if (W.R && W.R.padl) return poKlesce();
  // pierwsza gra w życiu: żadnych wyborów, od razu bitwa. Korpusy i mapa przyjdą, gdy będzie już wiadomo, po co są.
  if (!W.R && !W.loadMeta().runs && !co){ W.newWyprawa('piechota', true); W.go(0, 1); return fight(W.node()); }
  sel = W.R && W.R.at && !W.node().done ? [...W.R.at] : null; W.R ? show(W.R.reward ? 'nagroda' : (n => n && !n.done && !W.isFight(n.kind) ? n.kind : 'mapa')(W.node())) : show('start'); }
export const hasRun = () => { W.load(); return W.R; };
export const nowyGracz = () => !hasRun() && !W.loadMeta().runs;
export function closeWyprawa(){ nieGas(false); show(''); document.body.classList.remove('run', 'krb'); qs('krhud').classList.add('hidden'); setPlainHud(false); }

/* ------------------------------ PRZEBIEG ---------------------------------- */
function fight(n){
  const f = W.trofMods(), sp = W.spec(n); if (W.R.curse){ sp.depth += 2.5; W.R.curse = 0; } W.R.fight = 1; W.save();
  show(''); G.startRunBattle(W.mission(n), sp, W.deck(), f.m, f.f, W.R.hp, W.R.max);
  document.body.classList.add('run', 'krb'); buildHud(); nieGas(true); endT = 0; if (S.kr.cel) say('Cel: ' + celTxt(S.kr.cel));
  const m = W.loadMeta(); if (!W.R.act && !W.R.stat.won && !m.runs && !Object.keys(m.dni || {}).length) S.kr.nauka = NAUKA.map(n => ({ ...n, t0:-1, ok:false }));
}
let endT = 0, resetZ = 'mapa';
/* NAUKA: tylko pierwsza bitwa pierwszej wyprawy. Dymek stoi przy tym, o czym mówi,
   pojawia się dopiero, gdy to ma sens (`gdy`), i znika, gdy gracz to zrobił (`po`)
   albo po chwili. s — sekundy bitwy od pokazania dymku.                          */
const NAUKA = [
  { el:() => H.u[0], gdy:() => true, po:K => K.sent > 0, t:'Dotknij karty, żeby wysłać jednostkę' },
  { el:() => qs('km').parentElement, gdy:K => K.t > 3, po:(K, s) => K.sent > 3 || s > 7, t:'Kredyty płyną same. Wysyłaj, gdy karta się rozjaśni' },
  { el:() => qs('krez'), gdy:K => K.t > 14 && rezK() > 0, po:(K, s) => s > 7, t:'Rezerwa pracuje: każde 50 kredytów w kasie przyspiesza dochód' },
  { el:() => qs('krwyw'), gdy:K => K.plan && K.plan.out.length, po:(K, s) => s > 6, t:'Tu widać, co wróg zaraz wyśle' },
  { el:() => qs('krgr'), gdy:K => K.t > 9 && S.units.some(u => u.side === 'e'), po:(K, s) => s > 7, t:'Kogo wróg ma obok: ludzi, pojazdy czy lotnictwo. Te same znaki są na kartach' },
  { el:() => H.u.find(b => b.classList.contains('dobra')), gdy:() => H.u.some(b => b.classList.contains('dobra')), po:(K, s) => K.kontra || s > 8, t:'Zielona karta bije tych, których wróg ma teraz najwięcej' },
  { el:() => H.w[0], gdy:K => K.sup[0] && K.sup[0].cd <= 0 && S.units.filter(u => u.side === 'e').length > 3, po:(K, s) => K.sup[0].used > 0 || s > 12, t:'Wsparcie gotowe. Wybierz je i wskaż wroga na polu' },
  { el:() => qs('krbar'), gdy:() => SECT.filter(q => q.own === 1).length > 1, po:(K, s) => s > 6, t:'Dotknij znaku punktu, a zobaczysz, co daje i komu' },
  { el:() => qs('krgr'), gdy:K => K.eSt === 1 && S.units.filter(u => krStoi(u) && okopany(u)).length > 1, po:(K, s) => K.eSt !== 1 || s > 8, t:'Wróg się okopał i dostaje mniej obrażeń. Haubica, miotacz i wsparcie biją go bez osłony' },
  { el:() => qs('krwyw'), gdy:K => K.zb && K.zb.n > 2 && !K.plan, po:(K, s) => !K.zb || s > 8, t:'Wróg zbiera grupę do ataku. Uderz w nią wsparciem albo ustaw się na „Trzymaj”, zanim ruszy' },
  { el:() => H.s[1], gdy:K => K.warned, po:(K, s) => K.stance !== 2 || s > 6, t:'Idzie szturm. „Trzymaj” okopie wojsko i dostanie mniej obrażeń' },
  { el:() => H.s[2], gdy:K => K.odwet > 0 && K.stance !== 2, po:(K, s) => K.stance === 2 || s > 8, t:'Szturm odparty. „Naprzód” bije teraz dużo mocniej' },
  { el:() => qs('kh1').parentElement, gdy:() => S.hq.hp < S.hq.maxHp, po:(K, s) => s > 6, t:'Sztab obrywa od dział przy punktach wroga. Zajmij punkt, a działo zamilknie' },
  { el:() => qs('kh1').parentElement, gdy:() => S.hq.hp < S.hq.maxHp*0.85, po:(K, s) => s > 6, t:'Ta wytrzymałość jest jedna na całą wyprawę' },
];
let dymN = null, dymE = null;
function nauka(K){
  const d = qs('krdym'), gra = !K.endT && S.state === 'play';
  if (dymN && (dymN.ok || !K.nauka.includes(dymN))) dymN = null;
  let n = gra ? dymN || K.nauka.find(n => !n.ok && n.gdy(K)) : null;             // najpierw dokończ zdanie, które już wisi
  if (n){ if (n.t0 < 0){ n.t0 = K.t; d.firstElementChild.textContent = n.t; } dymN = n; if (n.po(K, K.t - n.t0)){ n.ok = true; n = null; } }
  const e = n ? n.el() : null; if (dymE && dymE !== e) dymE.classList.remove('naucz');
  dymE = e; d.classList.toggle('hidden', !e); if (!e) return;
  e.classList.add('naucz'); const r = e.getBoundingClientRect(), w = d.offsetWidth, x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width/2 - w/2)), gora = r.top > innerHeight/2, gt = e.closest('.kb-cards') ? Math.min(r.top, qs('km').getBoundingClientRect().top) : r.top;      // nad kartami stoją kredyty: dymek ich nie zasłania
  d.classList.toggle('nad', gora); put(d, 'left', x.toFixed(0) + 'px'); put(d, 'top', (gora ? gt - d.offsetHeight - 14 : r.bottom + 14).toFixed(0) + 'px'); put(d, '--ax', Math.max(16, Math.min(w - 16, r.left + r.width/2 - x)).toFixed(0) + 'px');
}
// woła pętla gry, gdy bitwa się rozstrzygnie; ekran przychodzi po krótkiej chwili
export function runEnded(win){ S.slow = 1; endT = performance.now(); nieGas(false); const K = S.kr, n = W.node(); qs('krhud').classList.add('hidden');
  setTimeout(() => { if (!W.R) return;
    if (win){ n.done = true; const h0 = W.R.hp, r = W.winFight(n, S.hq.hp, K); r.oc = W.R.slad[W.R.slad.length - 1]; r.wie = Kar.poBitwie(n, K, W.R, true, (h0 - Math.max(0, S.hq.hp))/W.R.max, r.cel && r.cel.ok); W.save(); if (n.kind === 'boss' && W.ostatni()) koniec(true, r.wie); else show('nagroda'); }
    else { W.padl(K); W.R.padl.wie = Kar.poBitwie(n, K, W.R, false, 1, false); W.save(); poKlesce(); }
    document.body.classList.remove('krb'); }, win ? 700 : 1500); }
function koniec(win, wie = []){ over = W.finish(win); over.wie = [...wie, ...Kar.poWyprawie(over), ...Kar.skutki({ f0:over.f0, f1:over.f1, got:[] })]; over.swiezy = 1; show('koniec'); over.swiezy = 0; }
const poZakupie = () => { if (scr === 'start' || scr === 'koniec') show(scr); };
const poKlesce = () => jestReklama() && W.mozeSzansa() ? show('szansa') : DO.poddaj();
function nodeDone(){ const n = W.node(); if (n) n.done = true; W.R.shop = null; note = ''; sel = null; W.save(); show('mapa'); }
function afterReward(){ const r = W.R.reward; if (r.trof && r.trof.length) return;
  W.R.reward = null; if (r.kind === 'boss') W.nextAct(); sel = null; W.save(); show('mapa'); }

/* WYNIK DO WYSŁANIA: tekst, który da się wkleić wszędzie. Kwadraty to kolejne bitwy. */
const KW = ['\u{1F7E5}', '\u{1F7E7}', '\u{1F7E8}', '\u{1F7E9}'];
const slad = L => L && L.length ? `<div class="kslad" title="Kolejne bitwy">${L.map(x => `<i class="s${x}"></i>`).join('')}</div>` : '';
function tekstWyniku(dzien){
  const w = W.wynikDnia(), z = W.rozkaz(), e = dzien || !over ? { daily:z.d, pkt:w.p, slad:[...w.s].map(Number), win:w.w, hp:w.h, boss:z.boss } : over, web = /^https?:/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname);
  const wynik = e.daily ? [tr('Punkty: ' + e.pkt), e.win ? tr('boss rozbity') + ' (' + tr(BOSS[e.boss].n) + ')' : tr('sztab padł'), ...(e.win ? [tr('sztab ' + e.hp + '%')] : [])] : [tr(e.win ? 'Trzy fronty przełamane' : 'Front ' + (e.act + 1) + ' z 3'), tr('wygrane bitwy: ' + e.stat.won)];
  return ['FRONT, ' + tr(e.daily ? 'Rozkaz dnia' : 'Wyprawa') + (e.daily ? ' ' + dataPl(e.daily) : ''), e.slad.map(x => KW[x]).join(''), wynik.join(', '), (web ? location.origin + location.pathname : ADRES) + (e.daily ? '?rozkaz' : '')].join('\n');
}
async function wyslij(a){
  const text = tekstWyniku(a === 'dzien');
  if (navigator.share && matchMedia('(hover: none)').matches){ try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Wynik skopiowany. Wklej go znajomym.'); } catch (e) { toast('Przeglądarka nie pozwala kopiować'); }
}

const rek = (akcja, arg, napis) => `<button class="kgo rek" data-k="${akcja}" data-a="${arg}">${ic('film')}<span>${napis}<small>${maPakiet() ? 'masz w pakiecie dowódcy' : 'za obejrzenie reklamy'}</small></span></button>`;
async function zaReklame(miejsce){ const gdzie = scr, ok = await reklama(miejsce); if (!ok) toast('Reklama przerwana, nagrody nie ma'); return ok && scr === gdzie; }
const DO = {
  menu(){ closeWyprawa(); G.menu(); },
  wyjdz(){ W.save(); closeWyprawa(); G.menu(); },
  nowa(){ show('start'); }, wyprawa(){ over = null; openWyprawa(); }, wyslij,
  rozkazuj(t){ W.newRozkaz(t === 'tren'); sel = null; show('mapa'); },
  korpus(id){ W.newWyprawa(id); sel = null; show('mapa'); },
  mapa(){ swapId = null; show('mapa'); },
  sklad(){ swapId = null; show('sklad'); }, pokaz(){},
  info(id){ toast(TROF[id].n + '. ' + TROF[id].d); },
  wezel(a){ const p = a.split(',').map(Number); if (sel && sel.join() === a && W.canGo(...p) && !S.touch) return DO.idz(); sel = p; show('mapa'); },
  idz(){ if (!sel || !W.canGo(...sel)) return; const n = W.go(...sel); zRadia(); if (W.isFight(n.kind)) fight(n); else { sel = null; note = ''; show(n.kind); } },
  karta(id){ W.gainCard(id); W.R.reward.cards = []; afterReward(); },
  trofeum(id){ W.gainTrof(id); W.R.reward.trof = null; W.save(); show('nagroda'); },
  pomin(){ W.R.gold += 12; afterReward(); },
  kup(a){ const [k, i] = a.split(','); if (W.buy(k, +i)){ sygnal('gotowe'); show('sklep'); } },
  napraw(){ W.heal(0.35); nodeDone(); },
  podnies(id){ W.gainCard(id); nodeDone(); },
  los(i){ note = W.losuj(W.losFor(W.node()), +i); W.save(); show('los'); },
  dalej: nodeDone,
  wez(id){ const L = CARDS[id].kind === 'unit' ? 'u' : 's', n = W.R[L === 'u' ? 'slotU' : 'slotS']; if (W.R[L].length < n){ W.swap(id); swapId = null; } else if (n === 1){ W.swap(id, W.R[L][0]); swapId = null; } else swapId = swapId === id ? null : id; show('sklad'); },
  wymien(out){ W.swap(swapId, out); swapId = null; show('sklad'); },
  wznow(){ show(''); S.state = 'play'; },
  cisza(){ setMuted(!isMuted()); show('pauza'); }, muz(){ setMusic(!isMusic()); show('pauza'); },
  porzuc(){ closeWyprawa(); G.menu(); },
  reset(){ resetZ = scr; show('reset'); }, resetNie(){ show(resetZ); },
  resetTak(){ const dz = W.R.daily, bitwa = resetZ === 'pauza'; let f = 0;
    if (W.R.stat.won || (dz && !W.R.tren)){ const e = W.finish(false); f = e.fame; Kar.poWyprawie(e); } else W.drop();
    sel = null; swapId = null; note = ''; over = null; if (bitwa){ closeWyprawa(); G.menu(); } openWyprawa(dz ? 'rozkaz' : 'nowa'); if (f) toast('Zostaje Ci sława: +' + f); },
  poddaj(){ const p = W.R.padl; W.przegrana(p); koniec(false, p.wie); },
  znow(id){ over = null; const k = W.KORPUS.find(x => x.id === id); W.newWyprawa(k && W.korpusOpen(k) ? id : 'piechota'); sel = null; show('mapa'); },
  baza(id){ bsel = id || null; show('baza'); }, budynek(id){ bsel = bsel === id ? null : id; show('baza'); },
  bazaDalej(){ bsel = null; W.R.budW = 1; W.save(); show('mapa'); },
  // nic więcej do zrobienia → od razu mapa: jedno dotknięcie mniej
  buduj(id){ const z = W.wGruzach(id), nowy = !W.R.baza[id]; if (!W.buduj(id)) return; sygnal('gotowe'); bsel = null; if (!W.R.wydane && W.bazaCzeka()) return show('baza'); show('mapa'); if (scr === 'mapa') toast((z ? 'Naprawione: ' : nowy ? 'Zbudowane: ' : 'Ulepszone: ') + BAZA[id].n); },      // dymek tylko na mapie: na kartach zasłaniałby wybór
  wydaj(id){ W.wezWydane(id); sygnal('gotowe'); show('mapa'); },
  wrog(id){ const s = stanW(id), o = WROG[id].n + (s === 'spal' ? ': spalone' : s === 'nast' ? ': stanie po następnej bitwie' : '') + '. ' + WROG[id].d; toast(o); },
  dobierz(id){ W.wezDobor(id); sel = null; sygnal('gotowe'); show('mapa'); },
  droga(i){ W.wezDroge(+i); sygnal('awans'); show('mapa'); },
  losuj(){ if (W.przelosuj()) show('nagroda'); },
  drga(){ setDrga(!czyDrga()); show('pauza'); },
  oferta(){ over.pak = 1; show('koniec'); document.querySelector('.kpak').scrollIntoView({ block:'center' }); },      // linijka po wyprawie próbnej rozwija się w pełną ofertę: najpierw widać, co się kupuje
  async kupPak(){ if (await kupPakiet()){ sygnal('awans'); toast('Pakiet dowódcy jest Twój. Dziękujemy!'); poZakupie(); } },
  async przywroc(){ const ok = await przywrocPakiet(); toast(ok ? 'Zakup przywrócony' : 'Nie znaleziono zakupu na tym koncie'); if (ok) poZakupie(); },
  // reklamy: nagroda dopiero po obejrzeniu, a przerwana niczego nie zabiera
  async proba(id){ if (await zaReklame('korpus')){ W.wezNaProbe(id); DO.korpus(id); } },
  async inne(){ if (await zaReklame('karty')){ W.inneKarty(); show('nagroda'); } },
  async slawa(){ if (await zaReklame('slawa')){ W.podwojSlawe(over); show('koniec'); } },
  async wroc(){ if (await zaReklame('szansa')){ W.szansa(); fight(W.node()); } },
};
export function pauseRun(){ if (S.state === 'pauza') return DO.wznow(); if (S.state !== 'play') return; S.aim = null; S.state = 'pauza'; show('pauza'); }

/* ------------------------------- HUD BITWY -------------------------------- */
let H = null;
function buildHud(){
  const K = S.kr, el = qs('krhud'), touch = matchMedia('(hover: none)').matches; el.classList.remove('hidden');
  el.dataset.biom = S.mission.biom || 'dolina';
  el.innerHTML = `<div id="krtop"><div class="kt-hq"><small>Sztab</small><b id="kh1"></b><i><u id="kh2"></u></i></div>
      <div class="kt-mid"><button class="kt-bar" id="krbar" aria-label="Mapa frontu, przewija kamerę"><span class="tr"><u id="kf"></u></span>${SECT.map((q, i) => `<em id="kq${i}" style="left:${100*(q.x - BASE_R)/(BAS_X - BASE_R)}%">${ic(PUNKT[q.kind].ico)}</em>`).join('')}<s id="ks"></s><q id="kzb"></q></button>
      <div class="kt2"><span class="kt-lv" id="kxp"><u></u><b></b></span><span id="kt"></span><button id="kspd" data-h="spd" aria-label="Tempo gry">${ic('szybko')}<b></b></button><button data-h="pau" aria-label="Pauza">${ic('pauza')}</button></div><div id="krgr" aria-label="Wojsko wroga w pobliżu">${Object.keys(GRUPA).map(g => `<span data-g="${g}" title="${GRUPA[g].n}">${ic(GRUPA[g].ico)}<b>0</b></span>`).join('')}</div><div id="krwyw"></div></div>
      <div class="kt-hq e"><small id="kb0"></small><b id="kb1"></b><i><u id="kb2"></u></i></div></div>
    <div id="krdym" class="hidden"><span></span></div>
    <button id="krcam" class="hidden" data-h="cam">${ic('front')}Wróć na front</button>
    <div id="krbot"><div id="krwyb" class="hidden"><b></b><button data-h="b0">${ic('bateria')}<span>Postaw działo<small>broni punktu</small></span><em>−${RB.WYBOR.um}</em></button><button data-h="b1">${ic('wybuch')}<span>Spal<small>nikt go nie użyje</small></span><em>+${RB.WYBOR.lup}</em></button><i><u></u></i></div><div class="kb-info"><span class="kb-m">${ic('kredyty')}<b id="km"></b><small id="ki"></small><span id="krez" title="Rezerwa: każde 50 kredytów w kasie przyspiesza dochód">${'<i></i>'.repeat(rezMax())}</span></span>${K.cel ? `<button id="krcel" data-h="cel" title="${celTxt(K.cel)}" aria-label="${celTxt(K.cel)}">${ic(CELE[K.cel.id].ico)}<b></b></button>` : ''}<span class="kb-c">${ic('wojsko')}<b id="kc"></b><i><u id="kcu"></u></i></span></div><div class="kb-cards">${K.cards.map((c, i) => `<button class="kd p${c.lvl}" data-h="u${i}" aria-label="${CARDS[c.type].name}">${mini(c.type)}<i class="cd"></i>${c.n > 1 ? `<span class="x">${c.n}×</span>` : ''}${pips(c.lvl)}<span class="c"></span><span class="oc">${bije(c.type).map(g => `<i class="ic" data-g="${g}">${ikona(GRUPA[g].ico)}</i>`).join('')}</span>${touch ? '' : `<kbd>${i + 1}</kbd>`}</button>`).join('')}</div>
      <div class="kb-ord"><div class="kb-st">${STAN.map((s, i) => `<button data-h="s${i}" title="${s.d}">${ic(s.ico)}<span>${s.n}</span></button>`).join('')}</div><div class="kb-sup">${K.sup.map((c, i) => `<button class="kd sup" data-h="w${i}">${ic(c.ico)}<i class="cd"></i><span class="c"></span>${touch ? '' : `<kbd>${'QWE'[i]}</kbd>`}</button>`).join('')}</div></div></div>`;
  H = { oc:0, kop:0, okop:false, u:[...el.querySelectorAll('[data-h^=u]')], w:[...el.querySelectorAll('[data-h^=w]')], s:[...el.querySelectorAll('[data-h^=s]')].filter(b => b.dataset.h !== 'spd') };
}
const put = (el, k, v) => { const c = el['_' + k]; if (c === v) return; el['_' + k] = v; if (k === 't') el.textContent = v; else if (k === 'c') el.className = v; else if (k[0] === '-') el.style.setProperty(k, v); else el.style[k] = v; };
export function act(h){
  if (!S.kr || S.kr.endT) return; let why = '';
  if (h[0] === 'u'){ const b = H.u[+h[1]], dobra = b && b.classList.contains('dobra'); why = deploy(+h[1]); if (!why){ drgnij('karta'); if (dobra){ S.kr.kontra = 1; S.kr.kontry++; } } } else if (h[0] === 'w'){ why = useSupport(+h[1]); if (!why) drgnij('wsparcie'); } else if (h === 'spd') S.speed = S.speed >= 2 ? 1 : 2; else if (h === 'pau') pauseRun(); else if (h === 'b0') why = umocnij(); else if (h === 'b1') why = spal(); else if (h === 'cam') setFollow('front'); else if (h === 'cel') toast(celTxt(S.kr.cel)); else if (h[0] === 's') { if (S.kr.stance !== +h[1]) drgnij('karta'); setStanceK(+h[1]); }
  if (why){ drgnij('nie'); const b = H[h[0]] && H[h[0]][+h[1]]; if (b){ b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope'); } if (!why.startsWith('Gotowe')) toast(why); }
}
function tickHud(){
  const K = S.kr; if (!K || !H || S.demo) return;
  // awans nie wchodzi w sam środek ciosu bossa ani w pierwszą chwilę kontrataku: obie mają trafić do gracza
  if (K.picks > 0 && S.state === 'play' && !K.endT && S.ready && !K.cios && K.odwet < RB.ODWET.t - 2.5){ openAwans(); renderCards(); }
  const hq = S.hq, b = S.bastion, hk = Math.max(0, hq.hp/hq.maxHp), ob = K.spec.kind === 'obrona', bo = K.spec.kind === 'boss';
  put(qs('kh1'), 't', String(Math.max(0, Math.ceil(hq.hp)))); put(qs('kh2'), 'width', (hk*100).toFixed(1) + '%');
  const ods = bo && K.boss && K.boss.open > 0; const bije = !ob && !bo && !K.endT && K.dzM != null && !K.murN; put(qs('kb0'), 't', ods ? 'Odsłonięty' : ob ? 'Wytrzymaj' : bo ? BOSS[K.spec.bi].n : bije ? 'W sztab za ' + Math.ceil(K.dzM) + ' s' : 'Bastion'); qs('kb0').parentElement.classList.toggle('bije', bije); qs('kb0').parentElement.classList.toggle('ods', !!ods);
  const left = Math.max(0, Math.ceil((K.spec.T || 0) - K.t)), bk = ob ? left/K.spec.T : bo ? (K.boss ? Math.max(0, K.boss.u.hp/K.boss.u.maxHp) : 1) : Math.max(0, b.hp/b.maxHp);
  put(qs('kb1'), 't', ob ? Math.floor(left/60) + ':' + String(left % 60).padStart(2, '0') : bo && !K.boss ? '…' : Math.ceil(bk*100) + '%'); put(qs('kb2'), 'width', (bk*100).toFixed(1) + '%');
  const th = qs('krtop').offsetHeight; if (th !== H.th){ H.th = th; document.documentElement.style.setProperty('--krt', th + 'px'); }
  if (K.hqHit){ const e = qs('kh1').parentElement; e.dataset.hit = '−' + K.hqHit; e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); K.hqHit = 0; }
  // wywiad: co wyjdzie z ich strony i za ile sekund
  const pw = K.plan && K.plan.out.length && !K.endT ? K.plan : null, we = qs('krwyw'), ku = K.endT ? null : K.ku;
  // gdy nic nie wychodzi z bastionu, ten sam pasek pokazuje grupę, która zbiera się do ataku, i jak blisko do rozkazu
  const zb = K.endT ? null : K.zb, kl = ku || pw || (zb ? zb.klucz : null), mz = qs('kzb');
  if (we._p !== kl){ we._p = kl; we.className = ku ? 'on big' : pw ? pw.big ? 'on big' : 'on' : zb ? 'on zb' : ''; if (ku || pw || zb) we.innerHTML = `<span>${ku ? 'Kontruderzenie' : pw ? pw.big ? 'Duży rzut' : 'Nadchodzi' : zb.mur ? 'Za murem' : 'Zbiórka'}</span>${(ku ? ku.n : pw ? pw.n : zb.lista).slice(0, ku || pw ? 5 : 4).map(([t, n]) => `<b>${ico(t, 'e')}${n}</b>`).join('')}<em></em>`; }
  if (!ku && !pw && zb) put(we, '--p', (100*zb.k).toFixed(0) + '%');
  put(mz, 't', zb ? String(zb.n) : ''); put(mz, 'c', zb ? zb.k > 0.75 ? 'on zaraz' : 'on' : ''); if (zb) put(mz, 'left', Math.min(97, 100*(zb.x - BASE_R)/(BAS_X - BASE_R)).toFixed(1) + '%');
  if (ku || pw) put(we.lastElementChild, 't', Math.max(0, Math.ceil(ku ? ku.t : K.ePulse)) + ' s');
  // kogo jest po tamtej stronie najwięcej, i te same ikony na kartach: zielona karta bije właśnie ich, przygaszona prawie im nie szkodzi
  if (--H.oc < 0){ H.oc = 12; const s = sklad(), G = qs('krgr'); [...G.children].forEach(e => { const g = e.dataset.g; put(e.lastElementChild, 't', String(s.n[g])); put(e, 'c', (s.n[g] || s.w[g] > 0.05 ? '' : 'zero ') + (s.top === g ? 'top' : '')); });
    K.cards.forEach((c, i) => { const o = ocena(c.type, s), el = H.u[i], k = o.k + s.top; if (el._o === k) return; el._o = k; el.classList.toggle('dobra', o.k > 0); el.classList.toggle('zla', o.k < 0); el.querySelectorAll('.oc i').forEach(x => x.classList.toggle('on', x.dataset.g === s.top)); }); }
  const F = 100*(S.frontX - BASE_R)/(BAS_X - BASE_R); put(qs('kf'), 'width', F.toFixed(1) + '%'); put(qs('ks'), 'left', F.toFixed(1) + '%');
  SECT.forEach((q, i) => put(qs('kq' + i), 'c', q.spal ? 'sp' : q.own === 1 ? 'p' + (q.um ? ' um' : '') + (q.des ? ' alarm' : '') : q.own === -1 ? 'e' : ''));
  const wb = K.wyb, we2 = qs('krwyb'); we2.classList.toggle('hidden', !wb || S.state !== 'play'); if (wb){ put(we2.firstElementChild, 't', PUNKT[wb.q.kind].n + ' należy do Ciebie. Co dalej?'); put(we2.querySelector('u'), 'width', (100*wb.t/RB.WYBOR.t).toFixed(0) + '%'); we2.children[1].classList.toggle('dis', S.money < RB.WYBOR.um); }
  const xp = qs('kxp'); const pelne = K.lvl >= awMax(); put(xp.firstElementChild, 'width', (pelne ? 100 : Math.min(100, 100*K.xp/K.need)).toFixed(0) + '%'); put(xp.lastElementChild, 't', pelne ? 'awanse ' + K.lvl + '/' + awMax() : 'awans ' + (K.lvl + 1) + '/' + awMax());
  const T = Math.floor(K.t); put(qs('kt'), 't', Math.floor(T/60) + ':' + String(T % 60).padStart(2, '0')); put(qs('kspd').lastElementChild, 't', S.speed + '×');
  put(qs('km'), 't', String(Math.floor(S.money))); put(qs('ki'), 't', '+' + incomeK().toFixed(0) + '/s'); const n = Math.round(supplyK('p')), cap = capK(); put(qs('kc'), 't', n + '/' + cap); put(qs('kc'), 'color', n >= cap - 1 ? 'var(--warn)' : ''); put(qs('kcu'), 'width', Math.min(100, 100*n/cap).toFixed(0) + '%');
  const upd = (el, c) => { const why = cardBlock(c), wk = why ? 0 : weksel(c), p = c.cd > 0 ? c.cd/c.cdMax : 0; put(el.querySelector('.cd'), '--p', (p*100).toFixed(0) + '%'); put(el.querySelector('.c'), 't', c.cd > 0 ? Math.ceil(c.cd/cdSpd(c)) + ' s' : c.kind === 'sup' ? c.name : String(wk || costOf(c))); el.classList.toggle('cdn', c.cd > 0);
    const u = c.kind === 'unit', poor = u && S.money < costOf(c); el.classList.toggle('weks', wk > 0);      // ikona sztabu i to, ile z niego zejdzie
    el.classList.toggle('tani', u && costOf(c) < c.cost*0.8); el.classList.toggle('dis', !!why); el.classList.toggle('poor', poor && !!why); el.classList.toggle('aim', S.aim === c.id);
    if (el._w && !why){ el.classList.remove('rdy'); void el.offsetWidth; el.classList.add('rdy'); } el._w = why; };
  K.cards.forEach((c, i) => upd(H.u[i], c)); K.sup.forEach((c, i) => upd(H.w[i], c));
  rozkazyHud(K);
  const rz = rezK(); if (H.rz !== rz){ H.rz = rz; [...qs('krez').children].forEach((x, i) => x.classList.toggle('on', i < rz)); }
  if (K.cel){ const e = qs('krcel'); put(e, 'c', K.cel.st > 0 ? 'ok' : K.cel.st < 0 ? 'nie' : ''); put(e.lastElementChild, 't', K.cel.st > 0 ? '+' + W.ZOLD_CEL : K.cel.st < 0 ? '—' : CELE[K.cel.id].st(K, K.cel.p)); }
  qs('krcam').classList.toggle('hidden', cam.follow === 'front' || !S.ready); if (K.nauka) nauka(K);
}

/* PRZYCISKI ROZKAZÓW mówią, kiedy są czegoś warte. Pulsuje jeden naraz: rada na cios bossa,
   a po odpartym szturmie albo odsłonięciu bossa „Naprzód” z odliczaniem okna.            */
function rozkazyHud(K){
  const c = K.cios, okno = Math.max(K.odwet, K.boss && !K.boss.dead ? K.boss.open : 0), rada = c ? c.rada : okno > 0 && K.stance !== 2 ? 2 : -1;
  if (--H.kop < 0){ H.kop = 10; const p = S.units.filter(u => u.side === 'p' && u.hp > 0); H.okop = K.stance === 1 && p.length > 0 && p.filter(okopany).length >= p.length*0.5; }
  H.s.forEach((x, i) => { x.classList.toggle('on', K.stance === i); x.classList.toggle('rada', rada === i && !(c && K.stance === i)); x.classList.toggle('okno', i === 2 && !c && okno > 0 && K.stance === 2);
    put(x.lastElementChild, 't', c && i === c.rada ? STAN[i].n + ' ' + Math.max(1, Math.ceil(c.t)) + ' s' : i === 2 && okno > 0 && !c ? STAN[2].n + ' ' + Math.ceil(okno) + ' s' : i === 1 && H.okop ? 'Okopani' : STAN[i].n); });
}

/* klawiatura w wyprawie; zwraca true, gdy klawisz jest obsłużony */
export function runKey(e){
  if (scr){ if (scr === 'pauza' && (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Space')){ e.preventDefault(); DO.wznow(); } return true; }
  if (!S.kr || S.demo || S.state === 'menu') return false;
  if (S.state !== 'play') return true;
  const u = ['Digit1','Digit2','Digit3','Digit4','Digit5','Digit6'].indexOf(e.code), w = ['KeyQ','KeyW','KeyE'].indexOf(e.code), s = ['KeyA','KeyS','KeyD'].indexOf(e.code);
  if (e.code === 'Escape'){ if (S.aim) S.aim = null; else pauseRun(); }
  else if (e.code === 'KeyP') pauseRun();
  else if (e.code === 'Space'){ e.preventDefault(); act('s' + (S.kr.stance === 2 ? 1 : 2)); }
  else if (e.code === 'KeyF') setFollow('front');
  else if (e.code === 'Equal' || e.code === 'Minus' || e.code === 'Tab'){ e.preventDefault(); act('spd'); }
  else if (!e.repeat && !e.ctrlKey && !e.metaKey){ if (u >= 0 && S.kr.cards[u]) act('u' + u); else if (w >= 0 && S.kr.sup[w]) act('w' + w); else if (s >= 0) act('s' + s); }
  return true;
}
export function initWyprawa(hooks){
  G = hooks; setKrHud(tickHud);
  const el = qs('kr'), hd = qs('krhud');
  el.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b || b.disabled || !b.dataset.k) return; resumeAudio(); klik(); const f = DO[b.dataset.k]; if (f) f(b.dataset.a); });
  // pointerdown, nie click: karta ma reagować w chwili dotknięcia, nie po puszczeniu palca
  hd.addEventListener('pointerdown', e => { const b = e.target.closest('[data-h]'); if (b){ e.preventDefault(); resumeAudio(); act(b.dataset.h); return; }
    const r = e.target.closest('#krbar'); if (r){ const q = r.getBoundingClientRect(); const X = BASE_R + (BAS_X - BASE_R)*Math.max(0, Math.min(1, (e.clientX - q.left)/q.width)), p = SECT.find(p => Math.abs(p.x - X)*q.width/(BAS_X - BASE_R) < 17); panTo(p ? p.x : X, undefined); if (p && S.kr && !p.spal){ const P = PUNKT[p.kind]; toast(P.n + '. ' + (p.own === 1 ? 'Dla Ciebie: ' + P.k : 'Dla nich: ' + P.w + '. Dla Ciebie: ' + P.k)); } } });
  addEventListener('resize', paintMap);
  /* TELEFON: ktoś dzwoni albo przechodzi do innej aplikacji. Bitwa czeka w pauzie, a nie rusza z miejsca,
     gdy tylko gra wróci na ekran. Ekran nie gaśnie, dopóki trwa walka (mało się go w niej dotyka). */
  document.addEventListener('visibilitychange', () => { if (document.hidden){ if (S.kr && !S.demo && !S.kr.endT && S.state === 'play') pauseRun(); } else if (S.kr && !S.demo && document.body.classList.contains('krb')) nieGas(true); });
}
let blok = null;
async function nieGas(v){ try { if (v && navigator.wakeLock){ if (!blok || blok.released) blok = await navigator.wakeLock.request('screen'); } else if (!v && blok){ const b = blok; blok = null; await b.release(); } } catch (e) {} }      // bez zgody przeglądarki po prostu nie działa
export const onRunScreen = () => !!scr && scr !== 'pauza';
export const debugRun = { W, show, fight, DO, resume };
