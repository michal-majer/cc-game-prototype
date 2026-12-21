/* =========================================================================
   FRONT — PANEL ROZKAZÓW (DOM). Cztery przyciski nad suwakiem linii, punkty
   rozkazów jako kreski nad nimi, celowanie i ostrzeżenie o głowicy wroga.
   Zasady rozkazów siedzą w orders.js; tu jest tylko to, co gracz widzi i klika.
   ========================================================================= */

import { S } from './state.js';
import { ORD } from './config.js';
import { isWar } from './campaign.js';
import { ORDERS, orderById, orderBlock, costOf, fireOrder, siloState } from './orders.js';
import { supply, supCap, reserve, crack } from './sim.js';
import { resumeAudio } from './audio.js';
import { toast } from './hud.js';

const qs = id => document.getElementById(id);
const touch = () => matchMedia('(hover: none)').matches;

// przycisk albo klawisz: rozkaz bez celu leci od razu, celowany przechodzi w celowanie
export function pressOrder(id){
  const o = orderById(id), why = orderBlock(o);
  if (S.aim === id){ S.aim = null; return; }
  if (why){ toast(why); return; }
  if (!o.aim){ fireOrder(id); return; }
  S.sel = null; S.upSel = null; S.moveSel = null; S.aim = id;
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
  el.innerHTML = `<div id="ord-pts" title="punkty rozkazów"></div><div id="ord-row">`
    + ORDERS.map(o => `<button class="ord" data-o="${o.id}"><i class="cdn"></i><span class="k">${o.key}</span><span class="ic">${o.ico}</span>`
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
  const p = S.ord;
  let pips = ''; for (let i = 0; i < ORD.MAX; i++) pips += `<i class="${i < p.pts ? 'f' : ''}"${i === p.pts ? ` style="--p:${Math.round(p.acc*20)*5}%"` : ''}></i>`;
  set(qs('ord-pts'), 'html', pips);
  for (const b of qs('ord-row').children){
    const o = orderById(b.dataset.o), why = orderBlock(o), s = o.silo ? siloState() : null;
    const left = o.silo ? (s ? s.left/ORD.SILO : 1) : Math.max(0, (p.cd[o.id] || 0)/o.cd);
    b.classList.toggle('no', !!why); b.classList.toggle('aim', S.aim === o.id); b.classList.toggle('hot', !!o.silo && !why);
    set(b.querySelector('.cdn'), 'height', Math.round(left*100) + '%');
    set(b.querySelector('.oc'), 'text', o.silo ? (!s ? 'silos' : !s.b.powered ? 'prąd!' : s.left > 0 ? Math.ceil(s.left) + ' s' : 'GOTOWA')
      : left > 0 ? Math.ceil(p.cd[o.id]) + ' s' : '●'.repeat(costOf(o)));
  }
  const tip = qs('ord-tip'), t = S.aim || el._h;
  tip.classList.toggle('hidden', !t);
  if (t){ const o = orderById(t); set(tip, 'html', S.aim ? `<b>${o.name}</b> — wskaż miejsce na polu · ${touch() ? 'dotknij przycisku, żeby odłożyć' : '[Esc] anuluje'}` : `<b>${o.name}</b> · ${o.silo ? 'z SILOSU' : costOf(o) + ' pkt'} · ${o.d}`); }
}
function updateArmy(){
  const n = supply('p'), cap = supCap('p'), r = reserve('p'), full = n >= cap - 1;
  set(qs('army'), 'text', Math.floor(n) + ' / ' + cap);
  set(qs('army'), 'color', full ? 'var(--warn)' : '');
  set(qs('army-bar'), 'width', Math.min(100, 100*n/cap) + '%');
  set(qs('army-note'), 'text', full ? 'LIMIT · odwód ' + r : r ? 'wychodzi ' + r : 'limit zaopatrzenia');
}
function updateThreat(on){
  const el = qs('threat'), s = S.eSilo, k = crack();
  const war = on && (s || k > 1);
  el.classList.toggle('hidden', !war); if (!war) return;
  const stop = s && S.basHurtT > 0, t = s ? Math.max(0, Math.ceil(s.left)) : 0;
  el.classList.toggle('hot', !!s && !stop && t <= 20);
  set(el, 'html', (s ? `<b>☢ ICH GŁOWICA ${Math.floor(t/60)}:${String(t % 60).padStart(2, '0')}</b><span>${stop ? 'WSTRZYMANA — bijesz w bastion' : 'ostrzał bastionu zatrzymuje zegar'}</span>` : '')
    + (k > 1 ? `<span class="cr">MURY PĘKAJĄ · bastion i sztab: obrażenia ×${k.toFixed(1)}</span>` : ''));
}
