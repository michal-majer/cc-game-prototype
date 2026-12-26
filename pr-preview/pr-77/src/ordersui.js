/* =========================================================================
   FRONT — PANEL ROZKAZÓW (DOM). Cztery przyciski nad suwakiem linii: zamknięty
   mówi, który budynek go daje, otwarty ładuje się jak zegar. Do tego celowanie
   i ostrzeżenie o głowicy wroga.
   Zasady rozkazów siedzą w orders.js; tu jest tylko to, co gracz widzi i klika.
   ========================================================================= */

import { S } from './state.js';
import { ORD, B, WAR } from './config.js';
import { isWar } from './campaign.js';
import { ORDERS, orderById, orderBlock, orderSrc, leftOf, fireOrder, siloState } from './orders.js';
import { supply, supCap, stretch, reserve, crack, frontK } from './sim.js';
import { resumeAudio } from './audio.js';
import { toast } from './hud.js';
import { I, ic } from './icons.js';
import { cam, setFollow } from './render.js';

const qs = id => document.getElementById(id);
const touch = () => matchMedia('(hover: none)').matches;

// przycisk albo klawisz: rozkaz bez celu leci od razu, celowany przechodzi w celowanie
export function pressOrder(id){
  const o = orderById(id), why = orderBlock(o);
  if (S.aim === id){ S.aim = null; return; }
  if (why){ toast(why); return; }
  if (!o.aim){ fireOrder(id); return; }
  S.sel = null; S.upSel = null; S.moveSel = null; S.aim = id;
  if (S.touch && cam.follow === 'base') setFollow('front');      // na telefonie widać tylko bazę, a rozkaz prawie zawsze idzie na front
}
// tapnięcie w pole przy włączonym celowaniu; true = zjadło tapnięcie
export function aimTap(x, y){
  if (!S.aim) return false;
  const why = fireOrder(S.aim, x, y);
  if (why){ toast(why); if (orderBlock(orderById(S.aim))) S.aim = null; }
  return true;
}

export function initOrders(){
  const el = qs('orders');
  el.innerHTML = `<div id="ord-row">`
    + ORDERS.map(o => `<button class="ord" data-o="${o.id}"><i class="cdn"></i><span class="k">${o.key}</span>${ic(o.ico)}`
      + `<span class="on">${o.name}</span><span class="oc"></span></button>`).join('') + `</div><div id="ord-tip" class="hidden"></div>`;
  el.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b){ resumeAudio(); pressOrder(b.dataset.o); b.blur(); } });
  el.addEventListener('mouseover', e => { const b = e.target.closest('[data-o]'); el._h = b && !touch() ? b.dataset.o : null; });
  el.addEventListener('mouseleave', () => { el._h = null; });
}

const set = (el, k, v) => { if (el['_' + k] !== v){ el['_' + k] = v; if (k === 'html') el.innerHTML = v; else if (k === 'text') el.textContent = v; else el.style[k] = v; } };
export function updateOrders(){
  const on = isWar() && S.state === 'play' && S.ready, el = qs('orders');
  el.classList.toggle('hidden', !on); document.body.classList.toggle('orders-on', on);
  qs('army-stat').classList.toggle('hidden', !isWar());
  if (isWar()) updateArmy();
  updateThreat(on);
  if (!on){ if (S.state !== 'draft') S.aim = null; return; }
  for (const b of qs('ord-row').children){
    const o = orderById(b.dataset.o), why = orderBlock(o), s = o.silo ? siloState() : null;
    const src = orderSrc(o), left = src < 2 ? 0 : o.silo ? s.left/ORD.SILO : 1 - (S.ord.ch[o.id] || 0);
    b.classList.toggle('no', !!why); b.classList.toggle('lock', !src); b.classList.toggle('aim', S.aim === o.id); b.classList.toggle('hot', !!o.silo && !why);
    // chwila, w której rozkaz wraca, ma być widoczna kątem oka
    if (b._why && !why) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); } b._why = why;
    set(b.querySelector('.cdn'), 'height', Math.round(left*100) + '%');
    set(b.querySelector('.ic'), 'text', src ? I[o.ico] : I.klodka);
    set(b.querySelector('.oc'), 'text', !src ? B[o.req].short : src < 2 ? (S.buildings.some(x => x.type === o.req && x.build > 0) ? 'w budowie' : 'brak prądu') : left > 0 ? Math.ceil(o.silo ? s.left : leftOf(o)) + ' s' : 'gotowe');
  }
  const tip = qs('ord-tip'), t = S.aim || el._h;
  tip.classList.toggle('hidden', !t);
  if (t){ const o = orderById(t); set(tip, 'html', S.aim ? `<b>${o.name}.</b> ${touch() ? 'Przytrzymaj pole, przesuń znacznik i puść. Drugie dotknięcie przycisku odkłada.' : 'Wskaż miejsce na polu. Esc odkłada.'}` : `<b>${o.name}.</b> ${o.d} Daje to ${B[o.req].name.toLowerCase()}, ładuje się ${o.silo ? ORD.SILO : o.cd} s.`); }
}
function updateArmy(){
  const n = supply('p'), cap = supCap('p'), r = reserve('p'), full = n >= cap - (r ? 4 : 1);      // na kolosa czekają 4 wolne miejsca, to też jest limit
  set(qs('army'), 'text', Math.floor(n) + ' / ' + cap);
  set(qs('army'), 'color', full ? 'var(--warn)' : '');
  set(qs('army-bar'), 'width', Math.min(100, 100*n/cap) + '%');
  set(qs('army-note'), 'text', stretch('p') > 0.12 ? 'daleko od bazy: −' + Math.round(stretch('p')*100) + '% limitu' : full ? 'limit, czeka ' + r : r ? 'wychodzi ' + r : S.topTier < 3 ? 'T' + (S.topTier + 1) + ' da +20 miejsc' : 'jest miejsce');
}
function updateThreat(on){
  const el = qs('threat'), s = S.eSilo, k = crack();
  const war = on && (s || k > 1);
  el.classList.toggle('hidden', !war); if (!war) return;
  const stop = s && S.basHurtT > 0, t = s ? Math.max(0, Math.ceil(s.left)) : 0;
  el.classList.toggle('hot', !!s && !stop && t <= 20);
  set(el, 'html', (s ? `<b>${ic('glowica')}Ich głowica ${Math.floor(t/60)}:${String(t % 60).padStart(2, '0')}</b><span>${stop ? 'Zegar stoi, bo bijesz w bastion' : 'Bij w bastion, żeby zatrzymać zegar'}</span>` : '')
    + (k > 1 ? `<span class="cr">Mury pękają: obrażenia ×${k.toFixed(1)}</span>` : '')
    + (S.wave >= WAR.SIEGE.from ? `<span class="cr">Artyleria bije w ${frontK() >= 0.5 ? 'ich bastion' : 'Twój sztab'}</span>` : ''));
}
