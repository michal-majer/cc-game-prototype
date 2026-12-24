/* =========================================================================
   FRONT — reklamy za nagrodę. Gra nie zna żadnej sieci reklamowej: pyta tylko,
   czy reklama jest, i czeka, czy gracz obejrzał ją do końca.

   Dostawcę wstawia opakowanie gry (aplikacja na telefon albo portal), zanim
   wczyta się game.js:
     window.frontReklamy = { gotowa(){ return true }, async pokaz(miejsce){ return true } }
   `pokaz` oddaje true tylko po obejrzeniu do końca. Bez dostawcy przycisków
   z reklamą nie ma wcale, więc zwykła strona zostaje bez reklam.
   `?reklama=test` wstawia planszę zastępczą, żeby dało się sprawdzić przebieg.

   ZASADY (docs/plan-wydania.md): reklama tylko na życzenie, nigdy w trakcie
   bitwy, nagroda napisana na przycisku i zawsze ograniczona liczbą.
     szansa — sztab padł: powtórka bitwy z połową sztabu, raz na wyprawę
     karty  — trzy inne karty po bitwie, raz na front
     slawa  — podwójna sława na koniec
     korpus — zablokowany korpus na jedną wyprawę, każdy raz dziennie
   W ROZKAZIE DNIA reklama nie zmienia wyniku: zostaje w nim tylko sława.
   ========================================================================= */
import { S } from './state.js';
import { maPakiet } from './zakup.js';
import { setQuiet, przyciszMuzyke } from './audio.js';

const W = typeof window === 'undefined' ? {} : window;
let trwa = false;
const dostawca = () => W.frontReklamy || null;

export function jestReklama(){ if (maPakiet()) return true; try { const d = dostawca(); return !!d && !trwa && !!d.gotowa(); } catch (e) { return false; } }

export async function reklama(miejsce){
  if (maPakiet()) return true;                             // pakiet (zakup.js): ta sama nagroda i te same limity, bez reklamy
  if (!jestReklama()) return false;
  trwa = true; setQuiet(true); przyciszMuzyke(true);
  try { return (await dostawca().pokaz(miejsce)) === true; }
  catch (e) { return false; }
  finally { trwa = false; setQuiet(!!S.demo); przyciszMuzyke(false); }
}

/* Plansza zastępcza: trzy sekundy, przed końcem da się wyjść bez nagrody. */
const plansza = () => new Promise(ok => {
  const el = document.createElement('div'); el.className = 'plansza'; el.id = 'reklama'; let s = 3;
  el.innerHTML = '<b>Tu będzie reklama</b><span></span><button class="kgo alt">Zamknij bez nagrody</button>';
  const opis = () => el.children[1].textContent = 'Nagroda za ' + s + ' s', koniec = v => { clearInterval(z); el.remove(); ok(v); };
  const z = setInterval(() => { if (--s <= 0) koniec(true); else opis(); }, 1000);
  opis(); el.lastElementChild.addEventListener('click', () => koniec(false)); document.body.append(el);
});
if (W.location && new URLSearchParams(W.location.search).get('reklama') === 'test' && !W.frontReklamy) W.frontReklamy = { gotowa:() => true, pokaz:plansza };
