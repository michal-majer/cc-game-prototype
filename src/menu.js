/* =========================================================================
   FRONT — MENU, WYBÓR MISJI, ODPRAWA, OCENA SZTABU.

   Cały interfejs poza polem walki to DOM (jak reszta HUD-a) — ostry na
   telefonie i klikalny bez trafiania w piksele canvasu.

   Cztery ekrany, jeden overlay:
     main   — tytuł i dwie mapy gry dowolnej: JEDNA DROGA / ROZWIDLENIA
     world  — sześć misji świata; zaliczone z OCENĄ SZTABU, następna otwarta
     brief  — odprawa: portret generała i JEDNO ZDANIE zamiast samouczka
     end    — ocena misji i trzy wyjścia: DALEJ / POWTÓRZ / MENU

   Ocena NIE BRAMKUJE postępu — odblokowuje (FRONT.md §5). „Powtórz" wraca do
   PUNKTU KONTROLNEGO misji, nie do początku świata, więc nic nie zachęca do
   grindu pod lepszy wynik.
   ========================================================================= */

import { S } from './state.js';
import { WORLDS, MISSIONS, SKIRMISH } from './missions.js';
import { loadProgress, resetProgress, missionOpen, fmtTime, goalText } from './campaign.js';
import { syncOverlays } from './hud.js';
import { hasRun } from './runui.js';
import { resumeAudio, boom } from './audio.js';

const qs = id => document.getElementById(id);
let API = {};                 // { startMission, restartMission, nextMission, newRun }
let screen = 'main';

export function initMenu(api){
  API = api;
  qs('menu').addEventListener('click', e => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    resumeAudio();
    act(a.dataset.act, a.dataset.arg);
  });
}

function act(what, arg){
  switch (what){
    case 'campaign': screen='world'; render(); break;
    case 'menu':     showMenu(); break;
    case 'wyprawa':  API.wyprawa(); break;
    case 'freeplay': API.newRun(arg); break;
    case 'mission':  API.startMission(arg); break;
    case 'go':       hideMenu(); S.ready=false; syncOverlays(); break;   // odprawa → pole (czeka na GOTÓW)
    case 'next':     API.nextMission(); break;
    case 'retry':    API.restartMission(); break;
    case 'wipe':
      if (confirm('Skasować postęp kampanii?')){ resetProgress(); render(); }
      break;
  }
  boom(0.12);
}

/* --------------------------------- EKRANY -------------------------------- */
export function showMenu(){ screen='main'; S.state='menu'; if (API.demo) API.demo(); render(); open(true); }
export function showBrief(m){ screen='brief'; S.brief=m; render(); open(true); }
export function showMissionEnd(res){ screen='end'; S.misEnd=res; render(); open(true); }
export function hideMenu(){ open(false); }

function open(v){
  const el = qs('menu');
  el.classList.toggle('hidden', !v);
  if (v){ el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }  // restart przejścia
}

function render(){
  const box = qs('menu-inner');
  box.className = 'menu-inner scr-' + screen;
  qs('menu').dataset.scr = screen;
  box.innerHTML =
      screen==='world' ? worldScreen()
    : screen==='brief' ? briefScreen()
    : screen==='end'   ? endScreen()
    : mainScreen();
}

const opisWyprawy = () => { const r = hasRun(); return r ? `kontynuuj · front ${r.act + 1} z 3 · sztab ${Math.round(100*r.hp/r.max)}%` : 'roguelike · trzy fronty'; };
/* ------------------------------- main ------------------------------------ */
function mainScreen(){
  // Tylko GRA DOWOLNA (2026-11-30): kampania wyszła słabo, zostaje jeden tryb.
  // WYPRAWA (roguelike, 2026-12-22) stoi pierwsza: to główny tryb; partie z budową bazy pod nią.
  // Ekrany world/brief/end zostają w pliku, ale nic do nich nie prowadzi.
  return `
    <div class="m-kick">WYPRAWA · PARTIE Z BUDOWĄ BAZY</div>
    <div class="m-title">FRONT</div>
    <div class="m-rule"></div>
    <div class="m-btns">
      <button class="m-big m-run" data-act="wyprawa"><b>WYPRAWA</b><i>${opisWyprawy()}</i></button>
      <button class="m-big" data-act="freeplay" data-arg="skirmish1"><b>JEDNA DROGA</b><i>krótki front · spacja</i></button>
      <button class="m-big" data-act="freeplay" data-arg="skirmish"><b>ROZWIDLENIA</b><i>trzy drogi · długi front</i></button>
    </div>
    <div class="m-foot">
      <span class="m-live">bitwa w tle gra na żywo</span>
    </div>`;
}

/* ------------------------------- world ----------------------------------- */
function worldScreen(){
  const w = WORLDS[0], p = loadProgress();
  const rows = w.missions.map((id,i)=>{
    const m = MISSIONS[id], r = p.done[id], open = missionOpen(w.id, i);
    const badge = r ? `<span class="m-rate ${r.tag}">${r.word}</span>
                       <span class="m-rnum">${fmtTime(r.sec)} · straty ${r.loss}</span>`
                    : open ? `<span class="m-rate next">NASTĘPNA</span>` : '';
    return `<button class="m-row ${open?'':'lock'} ${r?'done':''}" ${open?`data-act="mission" data-arg="${id}"`:''}>
        <span class="m-n">${m.n}</span>
        <span class="m-col">
          <span class="m-code">${open?m.code:'— — —'}</span>
          <span class="m-teach">${open?m.teach:'zablokowane'}</span>
        </span>
        <span class="m-badge">${badge}</span>
      </button>`;
  }).join('');
  return `
    <div class="m-head"><button class="m-back" data-act="menu">‹ MENU</button>
      <div class="m-h1">${w.name}</div><div class="m-h2">${w.sub}</div></div>
    <div class="m-list">${rows}</div>`;
}

/* ------------------------------- brief ----------------------------------- */
// Godło sztabu zamiast portretu: gwiazda w pierścieniu i trzy belki. Rysowane w kodzie,
// jak wszystko inne w grze — odprawa nie czeka na obrazek, którego nie ma.
const EMBLEM = `<svg viewBox="0 0 84 104" width="84" height="104" aria-hidden="true">
  <defs><linearGradient id="emG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4cf6a"/><stop offset="1" stop-color="#b8821c"/></linearGradient></defs>
  <path d="M42 6 74 18v34c0 22-14 36-32 46C24 88 10 74 10 52V18z" fill="rgba(232,178,58,.07)" stroke="rgba(232,178,58,.55)" stroke-width="1.5"/>
  <circle cx="42" cy="42" r="19" fill="none" stroke="url(#emG)" stroke-width="2"/>
  <path d="M42 26l4.7 10.2 11.1 1.3-8.2 7.6 2.2 11L42 50.600l-9.800 5.500 2.200-11-8.200-7.600 11.100-1.300z" fill="url(#emG)"/>
  <path d="M26 70h32M30 77h24M34 84h16" stroke="url(#emG)" stroke-width="2.4" stroke-linecap="square"/>
</svg>`;
function briefScreen(){
  const m = S.brief || MISSIONS.m1;
  const lines = (m.brief||[]).map(t=>`<li>${t}</li>`).join('');
  return `
    <div class="m-head"><button class="m-back" data-act="menu">‹ MENU</button>
      <div class="m-h1">MISJA ${m.n} — ${m.code}</div>
      <div class="m-h2">${m.teach}</div></div>
    <div class="m-brief">
      <div class="m-portrait">${EMBLEM}</div>
      <div class="m-say">
        <div class="m-quote">„${m.gen}"</div>
        <ul class="m-lines">${lines}</ul>
      </div>
    </div>
    <div class="m-goal">CEL — <b>${briefGoal(m)}</b></div>
    <button class="m-big go" data-act="go">DO BOJU ▶</button>`;
}
// Cel na odprawie to DOKŁADNIE ten sam tekst, co w panelu celu w grze —
// osobna kopia rozjechała się i obiecywała co innego, niż misja sprawdzała.
const briefGoal = m => goalText(m);

/* -------------------------------- end ------------------------------------ */
function endScreen(){
  const r = S.misEnd || {};
  const m = r.mission || MISSIONS.m1;
  const w = WORLDS[0];
  const last = w.missions[w.missions.length-1] === m.id;
  const nextM = MISSIONS[w.missions[w.missions.indexOf(m.id)+1]];
  return `
    <div class="m-sub">MISJA ${m.n} — ${m.code}</div>
    <div class="m-word ${r.tag}">${r.word}</div>
    <div class="m-line">${r.line}</div>
    <div class="m-btns">
      ${r.win && !last ? `<button class="m-big" data-act="next">DALEJ — MISJA ${nextM.n}: ${nextM.code} ▶</button>` : ''}
      ${r.win && last  ? `<div class="m-won">ŚWIAT I ZAKOŃCZONY — GRA DOWOLNA OTWARTA</div>` : ''}
      <button class="m-big ${r.win?'alt':''}" data-act="retry">${r.win?'POWTÓRZ':'POWTÓRZ MISJĘ'}</button>
      <button class="m-mini" data-act="menu">MENU</button>
    </div>`;
}
