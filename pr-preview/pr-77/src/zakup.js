/* =========================================================================
   FRONT — PAKIET DOWÓDCY: jeden zakup, raz na zawsze.
   Daje wszystkie korpusy od razu i nagrody bez oglądania reklam. Karty i trofea
   dalej zdobywa się graniem, a wynik ROZKAZU DNIA od pakietu nie zależy.

   Gra nie zna żadnego sklepu. Dostawcę wstawia opakowanie, zanim wczyta się game.js:
     window.frontSklep = {
       cena: '4,99 €',               // napis prosto ze sklepu, w walucie gracza
       kupione(){ return false },    // jedyne źródło prawdy: zwrot pieniędzy cofa pakiet
       async kup(){}, async przywroc(){}
     }
   Bez dostawcy gra nie wspomina o pakiecie. `?sklep=test` wstawia próbny zakup
   bez pieniędzy, pamiętany do zamknięcia karty.
   ========================================================================= */
const W = typeof window === 'undefined' ? {} : window;
const sklep = () => W.frontSklep || null;
let trwa = false;

export function maPakiet(){ try { const s = sklep(); return !!s && s.kupione() === true; } catch (e) { return false; } }
export const cenaPakietu = () => { const s = sklep(); return s && !maPakiet() ? String(s.cena || '') : ''; };
async function przez(co){
  if (trwa || !sklep()) return maPakiet();
  trwa = true; try { await sklep()[co](); } catch (e) {} finally { trwa = false; }
  return maPakiet();                                       // liczy się to, co mówi sklep, a nie to, że okno się zamknęło
}
export const kupPakiet = () => przez('kup');
export const przywrocPakiet = () => przez('przywroc');

const PROBA = 'front.sklep.test';
const okno = () => new Promise(ok => {
  const el = document.createElement('div'); el.className = 'plansza';
  el.innerHTML = '<b>Tu otworzy się sklep</b><span>To próba, nic nie płacisz.</span><button class="kgo">Kup na próbę</button><button class="kgo alt">Rezygnuję</button>';
  const [, , tak, nie] = el.children; tak.onclick = () => { sessionStorage.setItem(PROBA, '1'); el.remove(); ok(); }; nie.onclick = () => { el.remove(); ok(); }; document.body.append(el);
});
if (W.location && new URLSearchParams(W.location.search).get('sklep') === 'test' && !W.frontSklep)
  W.frontSklep = { cena:'4,99 €', kupione:() => sessionStorage.getItem(PROBA) === '1', kup:okno, przywroc:async () => {} };
