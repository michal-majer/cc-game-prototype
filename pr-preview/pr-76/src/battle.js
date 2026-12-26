/* =========================================================================
   FRONT — BITWA WYPRAWY (tryb główny, roguelike)

   Partia i kampania każą budować bazę. Tu bazy się nie buduje: gracz ma TALIĘ
   oddziałów i wrzuca je na drogę, a one same idą i walczą. Cała decyzja to
   CO, KIEDY i czy linia ma iść, stać, czy się cofnąć. Bitwa trwa 2–4 minuty.

   Czym to ma wygrywać z grami, z których bierze pomysł:
     · POSIŁKI WYCHODZĄ Z PRZEDOSTATNIEGO ZDOBYTEGO PUNKTU, nie z bazy na końcu
       mapy — między kliknięciem a walką są sekundy, a nie pół minuty marszu.
       Przedostatniego, nie ostatniego: atakujący ma dalej niż obrońca, więc
       przepychanka się nie zamienia w lawinę.
     · Punkty na drodze dają RÓŻNE rzeczy (config.SECT_KINDS wybiera bryłę,
       PUNKT niżej mówi, co daje w wyprawie), więc każda mapa gra się inaczej.
     · AWANSE W TRAKCIE: zabici dają doświadczenie, a co próg wybierasz 1 z 3.
     · Mury pękają z czasem, więc żadna bitwa nie stoi w miejscu.
     · REZERWA PRACUJE: niewydane kredyty przyspieszają dochód, więc „poczekaj”
       jest ruchem, a nie przerwą między kliknięciami (jak odsetki w mapach UMS).
     · ROZKAZY WAŻĄ: „Trzymaj” zatrzymuje w miejscu i okopuje, „Cofnij” naprawdę schodzi z ognia i leczy,
       a odparty szturm otwiera okno na kontratak pod „Naprzód”.
     · BOSS UPRZEDZA o swoim ciosie, a na każdy jest dobra odpowiedź.
     · STANY ŁĄCZĄ KARTY: płonie, namierzony, ogłuszony, weteran, poległy, okopany, pełna
       rezerwa, ranny sztab. Jedne rzeczy stany wywołują, inne z nich żyją, a gra nigdzie
       nie mówi, co z czym złożyć (uwaga gracza z 23.12.2026: „Buildy nie mogą być oczywiste,
       raczej mechaniki muszą dać możliwość”).

   Silnik jest ten sam co wszędzie (sim.js): jednostki, kontry, pociski. Ten
   plik zastępuje tylko gospodarkę i dowódcę wroga. Stan bitwy siedzi w S.kr
   (null = to nie wyprawa); trwały stan wyprawy trzyma run.js.
   ========================================================================= */

import { U, CO, BASE_R, BAS_X, LANE_Y, CAP_R, isSoldier, isArmored, hitsAir, clamp, roadHalf, roadY, LOOSE, TTK_MUL, SPD_MUL } from './config.js';
import { S, SECT, say } from './state.js';
import { spawn, dmgTo, distTo, MUR_X, RB_BAS } from './sim.js';
import { bombRun, cluster, enemyStrike, RALLY } from './orders.js';
import { explode } from './effects.js';
import { boom, siren, strzal, sygnal, zRadia } from './audio.js';
import { BAZA, zBudynku } from './baza.js';

/* WARTOŚĆ jednostki w kredytach: tyle płaci za nią dowódca wroga i z tego liczy
   się doświadczenie oraz łup. To te same liczby, co ceny kart gracza (run.CARDS):
   ta sama jednostka kosztuje i umie tyle samo po obu stronach.                 */
export const VAL = { inf:42, rkt:90, lazik:60, ogn:68, snip:110, med:60, tank:68, arty:100, heli:80, kolos:90 };
const BELKA = { inf:5.5, rkt:5, lazik:6, tank:6, arty:7, kolos:6.5, snip:5, ogn:8, med:5, heli:6 };      // ile trzeba nabić na belkę weterana: tym więcej, im mocniejsza jednostka
/* MNIEJ, ALE MOCNIEJSZYCH. W wyprawie jeden żołnierz jest wart kilku z gry dowolnej (zdrowie, ogień,
   leczenie, po obu stronach), a oddziały są o tyle mniejsze. Drugi raz ścięte o połowę 23.12.2026
   („może mniej jednostek, żeby pojedyncze jednostki miały większy sens”): czołg jest teraz jednym
   czołgiem, a nie parą, i strata jednego medyka to strata, a nie szum.
   Trzeci raz tego samego dnia: „limit jednostek jest dziwny” i „zawsze powinno spawnować po 1, chyba że
   umiejętności to zwiększają”. Karta wystawia teraz JEDNĄ jednostkę, mocniejszą o tyle, ile ubyło ludzi,
   a limit to po prostu liczba jednostek na polu (RB.CAP), bez ukrytych punktów za typ. Więcej naraz dają
   tylko umiejętności: „Pospolite ruszenie”, „Pełne drużyny”, „Podwójny rozkaz”.
   RAZY: o ile większy jest jeden żołnierz od tego, pod którego dobierano stałe obrażenia (bomby,
   ogień, miny, działa bastionu). One rosną tak samo, inaczej wsparcie straciłoby połowę siły.   */
export const KREPA = { inf:4.5, rkt:4.7, lazik:2.9, tank:2.05, arty:2.9, kolos:1.1, snip:3.2, ogn:4.6, med:4.4, heli:2.1 };
const RAZY = { inf:2.9, rkt:3, lazik:2.2, tank:2, arty:1.95, kolos:1.1, snip:2.3, ogn:2.9, med:2.1, heli:2.1 };
const kr1 = t => KREPA[t] || 1, bz = (k, t) => RB.BAZA[k + ':' + t] || 1;
export const razy = u => u.boss ? 1 : RAZY[u.type] || 1;
/* To samo dla głębokości. Wojsko wroga ma na trzecim froncie prawie trzy razy więcej życia (K.eHp), a bomby, ogień i wybuchy
   miały wszędzie tyle samo obrażeń: w pomiarze nalot, ostrzał i trofea od wybuchów były tam gorsze niż nic. */
export const razyE = u => u.boss ? 1 + (S.kr.eHp - 1)*0.5 : razy(u)*bz('hp', u.type)*S.kr.eHp;

/* TRZY GRUPY CELÓW. Uwaga gracza z 23.12.2026: „strategie nie mają dużego sensu, chyba nie widać, jak kontrować, bo jednostki
   dość zróżnicowane”. Każdy typ miał własną listę typów, które bije, więc trzeba było pamiętać dziesięć list. Teraz liczy
   się tylko, czy cel to człowiek, pojazd czy maszyna w powietrzu, a to widać po samej sylwetce. Ta sama ikona stoi przy
   wrogu na górze ekranu i na karcie, która go bije. Liczba to mnożnik obrażeń, dla obu stron taki sam (sim.dmgTo).
   Źle dobrana broń bije o połowę słabiej: bez tego wybór karty był bez znaczenia.                                    */
export const GRUPA = { z:{ n:'ludzie', b:'ludzi', ico:'wojsko' }, p:{ n:'pojazdy', b:'pojazdy', ico:'pancerz' }, l:{ n:'lotnictwo', b:'lotnictwo', ico:'nalot' } };
export const grupa = t => U[t] && U[t].air ? 'l' : isSoldier(t) ? 'z' : 'p';
export const BIJE = { inf:{ z:1, p:0.65, l:0.6 }, rkt:{ z:0.45, p:2.4, l:2.3 }, lazik:{ z:1.9, p:0.6, l:0.6 }, ogn:{ z:1.8, p:0.4 }, snip:{ z:2.6, p:0.55, l:2.3 },
  tank:{ z:1.9, p:0.85 }, arty:{ z:0.6, p:1.9 }, kolos:{ z:2.5, p:1 }, heli:{ z:0.6, p:2.3, l:1.2 }, med:{ z:0, p:0, l:0 } };
/* Mnożnik jednego trafienia. Wyjątki od trzech grup są dwa (gracz 26.12.2026: „rakieterzy są mega skuteczni na opancerzone, a innych nie widać,
   żeby tak wymiatały, nawet na bossa”):
   KLEK — maszyny słabiej trafiają przyczajonego rakietowca, więc dalej z nim przegrywają, a całą resztę ludzi mogą kosić mocniej;
   NAB  — na bossa przewaga i słabość broni liczą się tylko w części (`za`, `zla`), a blacha wcale: jego siłą jest zdrowie, i bije go całe wojsko. */
export function krTraf(src, t){
  const m = BIJE[src][grupa(t.type)] || 0.5, P = RB.NAB; if (t.boss) return m > 1 ? 1 + (m - 1)*P.za : 1 - (1 - m)*P.zla;
  return t.type === 'rkt' && MASZ[src] ? m*RB.KLEK : m; }
const MASZ = { lazik:1, tank:1, kolos:1, heli:1 };
export const bije = t => ['z', 'p', 'l'].filter(g => BIJE[t] && BIJE[t][g] >= 1.5);
/* KTO KOGO KŁADZIE JEDEN NA JEDNEGO. Prośba gracza z 24.12.2026: „sprawdź każdą jednostkę ze sobą 1v1 i upewniaj się, że jest
   uczciwy papier, kamień, nożyce”. Zasada: ludzie z bronią biją rakietowca, rakietowiec bije wszystko, co jeździ i lata, a maszyny
   biją ludzi. Haubica bije z daleka to, co wolne, a z bliska jest bezbronna. Tabela nie jest życzeniem: tools/pojedynki-test.mjs
   rozgrywa wszystkie 36 par po obu stronach pola i krzyczy, gdy któraś wychodzi inaczej. Z niej biorą się znak na karcie
   (ocena) i to, czym odpowiada dowódca wroga (pickE). Zmieniasz BIJE, BAZA albo BRON: puść ten test.                            */
export const KLADZIE = { inf:['rkt','arty'], rkt:['lazik','tank','arty','kolos','heli'], ogn:['inf','rkt','arty'], snip:['inf','rkt','ogn','heli'], lazik:['inf','ogn','snip','arty'],
  tank:['inf','ogn','snip','lazik'], arty:['snip','tank','kolos'], kolos:['inf','ogn','snip','lazik','tank'], heli:['inf','ogn','lazik','tank','arty','kolos'], med:[] };
export const ginieOd = t => Object.keys(KLADZIE).filter(k => KLADZIE[k].includes(t));

export const RB = {
  /* TEMPO (uwaga gracza z 23.12.2026: „za szybko pojawia się duża armia”). Po 30 sekundach stało na polu
     37 jednostek, więc bitwa od razu była kupą. Obie strony zarabiają teraz wolniej, limity są niższe,
     a między rzutami wroga jest przerwa. Pilnuje tego wiersz „tłok” w laboratorium.               */
  TEMPO:0.8,                   // cała bitwa biegnie wolniej niż zegar (gracz 23.12.2026: „za szybkie to wszystko”); game.js, nie zmienia balansu
  SPD:1.25,                    // marsz trochę szybszy niż w partii
  START:130, INC:5, FLAG:1.2,  // kredyty na start · dochód/s · dochód za punkt
  /* Z BAZY NA FRONT: gdy w promieniu r nie ma wroga, kolumna idzie równo tempem v (px/s), ale nikt więcej niż k razy szybciej
     od siebie. Gracz 23.12.2026: „jakieś za szybkie animacje, jednostki speedują do punktów”: wcześniej każdy szedł 2,4 raza
     szybciej, więc łazik przelatywał pole. Szybcy trochę czekają na resztę, a wolni się nie wloką. */
  MARSZ:{ r:360, v:62, k:1.5 },
  /* LIMIT. Gracz 24.12.2026: „zależy mi na zwiększeniu limitu jednostek”. Sam wyższy limit byłby prezentem, więc rośnie z trzech
     źródeł, z których dwa trzeba wybrać: 12 ma każdy (było 10), koszary w bazie dają 3 albo 6 (BUD.kosz), przeprawa 2. Wróg dostał to samo. */
  CAP:12, E_CAP:[9, 0.4, 16], // najwyżej tyle jednostek na polu; u wroga: na początku · o ile więcej z każdą bitwą w głąb · najwyżej
  /* BAZA NA POLU (baza.js). hp, take — życie budynku i jaką część obrażeń bierze (jak HQ_TAKE) · pocisk — ile budynku zabiera jeden
     pocisk z działa przy punkcie · co — co który strzał idzie w budynek zamiast w sztab (drugi: gdy wróg ma ciężką baterię) · od — w której
     sekundzie najwcześniej · kosz, raf, dz (co ile sekund strzela działobitnia), gn (co który pocisk strąca gniazdo) — poziom I i II. */
  BUD:{ hp:320, take:0.42, pocisk:0.27, co:[3, 2], od:25, kosz:[0, 3, 6], raf:[0, 1, 2], dz:[0, 24, 13], dzN:5, dzD:130, gn:[0, 3, 2] },
  /* BAZA WROGA: co daje mu każdy budynek. kosz: miejsca i dochód · fab: o ile głębiej liczy się próg ciężkiego sprzętu i ile razy
     częściej go bierze · lot: co ile sekund nalot (co drugi na bazę) i ile bomb · bat: siła dział · rad: o ile częściej kontruje ·
     um: siła załóg i mur.                                                                                                       */
  WB:{ kosz:[3, 1.12], fab:[3, 2.6], lot:[36, 6], bat:1.5, rad:0.25, um:[1.4, 1.2] },
  /* POPRAWKI DO TABELI U, TYLKO W WYPRAWIE (U jest wspólna z grą dowolną). Liczą się po obu stronach. Do 24.12.2026 miał je
     tylko gracz i nasz czołg bił taki sam czołg wroga w 100% pojedynków, więc żadna kontra nie była uczciwa.
     Bossowie też je mają. Klucze jak w trofeach. 25.12.2026 („balans 1v1 jest taki sobie”): układ był cały, ale wyniki skrajne. Snajper kładł
     piechura jednym strzałem, więc na pełnym zdrowiu, a w grupie trzech snajperów przegrywało z trzema miotaczami. Teraz strzela częściej
     i słabiej, miotacz ma mniej zdrowia, piechur trochę więcej i nie odbija się od pojazdów, a haubica słabiej bije ludzi z bliska.                                                                        */
  BAZA:{ 'hp:inf':1.12, 'hp:rkt':1.25, 'hp:ogn':0.8, 'hp:snip':1.4, 'hp:med':1.2, 'hp:lazik':0.9, 'dmg:lazik':1.1, 'dmg:ogn':1.12, 'hp:tank':1.15, 'dmg:tank':1.3, 'hp:arty':1.6, 'dmg:arty':2.9, 'spd:arty':1.5, 'hp:kolos':1.4, 'dmg:kolos':1.35, 'hp:heli':1.35, 'dmg:heli':1.45 },
  /* BROŃ: [zasięg, sekundy między strzałami, prędkość pocisku, jak długo stoi po strzale].
     Gracz 23.12.2026: „czołgi czy rakieterzy praktycznie 0 zasięgu, bardzo dziwnie to wygląda”. Pomiar: czołg
     strzelał średnio z 62 px, a sam ma 44 px długości, więc lufy prawie się stykały. Zasięgi są tu ok. dwa razy
     dłuższe, a ciężka broń strzela rzadziej i mocniej (obrażenia na sekundę zostają, patrz `uzbroj`), żeby
     każdy strzał miał czas na przygotowanie, lot i odrzut. Kto kogo sięga pierwszy, zostaje jak w tabeli U.  */
  BRON:{ inf:[84, 1.35, 0, 0.7], lazik:[108, 1.0, 0, 0.6], ogn:[60, 0.48, 0, 0.5], rkt:[200, 2.4, 150, 1.0], tank:[158, 2.4, 620, 0.8], kolos:[165, 2.6, 560, 0.9],
         snip:[285, 2.8, 0, 0.8], arty:[300, 4.8, 240, 0.9], heli:[158, 1.1, 0, 0.5], med:[125] },
  CAP_RATE:12, CAP_N:[0.5, 0.2, 0.7, 2],      // przejmowanie z rąk wroga: 24 s w pojedynkę, 15 s w trzech, 10 s w sześciu (gracz 23.12.2026: „przejmowanie budynków jest za szybkie”; było 12, 9 i 6)
  XP:95, XP_K:2.3, XP_D:0.16, // próg pierwszego awansu · ile razy większy jest następny · o ile rośnie z głębokością (dalej wroga jest więcej)
  AW:3,                        // tyle awansów w bitwie i koniec: decyzja ma ważyć
  LOOT:0.10,                   // ułamek wartości zabitego, który wraca w kredytach
  CRACK:{ from:120, per:0.022, low:0.45, max:4 },          // mury: do 120 s twarde, potem coraz kruchsze, żeby odparte oblężenie nie ciągnęło się bez końca
  SKLAD:0.15,                  // o ile tańsze są karty, gdy trzymamy Skład
  REZ:{ co:50, co1:35, max:3, inc:0.9 }, // rezerwa: każde pełne 50 kredytów w kasie (do trzech) dokłada tyle do dochodu na sekundę
  /* „Trzymaj”: po `po` sekundach w miejscu wojsko dostaje tylko k obrażeń. Trafiony i ci obok (r) robią wypad najwyżej o `wypad`
     przed linię, żeby odpowiedzieć ogniem, i wracają. Gracz 23.12.2026: „atakowane jednostki nie zawsze reagują” — miotacz
     sięga na 60, a piechur bił go z 84 i miotacz stał bezczynnie; pod ogniem było tak przez 17–36% czasu. */
  TRZYMAJ:{ po:1.2, k:0.74, wypad:170, pam:2.5, r:120 },
  /* ROZKAZY WROGA (gracz 23.12.2026: „przeciwnik też może trzymać pozycję (i powinien)”). Dowódca okopuje się przy swoim
     wysuniętym punkcie i rusza, gdy zbierze `atak` razy więcej siły niż my, na szturm albo po stracony punkt. Słabszy niż
     `sila` naszej wraca na linię. min — najkrócej w jednym rozkazie · smycz — ile wolno wyjść przed linię · mur — linia pod bastionem. */
  WROG:{ min:14, sila:0.75, smycz:70, mur:170, przebija:{ arty:1, ogn:1 } },
  /* ZBIÓRKA (gracz 24.12.2026: „trochę za łatwo, idę jak walec: fale za małe albo za słabo kontrują, albo SI powinna zbierać
     fale jednostek w grupy”). Pomiar przed zmianą: na pierwszym froncie w miejscu starcia mieliśmy 3,5 raza więcej siły, a wróg
     ginął w grupkach po 2,2 sztuki, bo każdy rzut szedł prosto pod lufy całej naszej armii. Teraz, gdy jego linia jest w ogniu
     (nasi bliżej niż r), posiłki stają `za` px za nią i czekają na resztę. Grupa rusza, gdy ma `atak` naszej siły, od `ile` naszej siły także po stracony
     punkt (w ciągu `rew` s) albo gdy dojdzie wzmocniony rzut (`zew` s), przy pełnym limicie, gdy sami na nią wejdziemy
     (`przy`) i po `czekaj` s. Słabsza czeka dalej: czterech na dwunastu to nie atak, tylko prezent. Od `szt` jednostek to szturm: idzie do końca, a odparty otwiera okno na kontratak.
     Gdy stoimy bliżej niż `brama` od muru, rzuty czekają ZA MUREM i robią wypad razem: wcześniej wychodziły po dwóch pod lufy
     dziesięciu naszych, więc oblężenie i cała „Obrona” były bez zagrożenia. `murT` — najdłużej tyle czekają. */
  ZBIOR:{ r:330, za:300, przy:150, ile:0.6, atak:0.9, min:3, czekaj:50, obrona:20, zew:20, rew:14, szt:4, kol:220, brama:470, murT:26 },
  /* KONTRUDERZENIE (gracz 25.12.2026: „powinno być bardziej przeciąganie liny”, „nigdy wróg nie pokonał całkowicie mojej grupy”,
     „brakuje takiego wygrania na żyletki”). Pomiar botem, który gra jak on: my rozbijaliśmy trzy grupy wroga na bitwę, on naszą
     w 2–8% bitew, bo jego ludzie ginęli po kilku, a nasi przeżywali i rośli. Teraz każdy zabity wróg i każdy zdobyty punkt zasila jego
     ODWODY (`zab` ceny zabitego, `pkt`, a do tego `baza` na sekundę), a każdy nasz poległy je zmniejsza (`str`): kto wygrywa gładko, ten
     ściąga na siebie więcej. Gdy odwody i czekająca grupa mają `k` naszej siły (`kd`: dalej w głąb trochę mniej, `kw`: weteran też, bo tam wróg i tak jest mocny), ruszają wszystkie naraz, dobrane przeciw nam
     (`kontra`) i ponad limit pola, zapowiedziane `tell` s wcześniej razem ze składem. od, co — najwcześniej w bitwie i przerwa między uderzeniami.
     ile — najwyżej tylu; na resztę idą lepsi (vk) · gas — o tyle wolniej zbierają każde następne, więc bitwa ma dwa, trzy przesilenia i koniec.
     ROZBITA GRUPA: z siły co najmniej `min` zostało `reszta`. Wróg nie ma wtedy odwodów, a my dostajemy `kr` kredytów i gotowe karty. */
  KU:{ baza:6, zab:1.6, pkt:40, str:1.3, k:1.9, kd:-0.05, kw:0.2, od:35, co:50, tell:9, ile:14, kontra:0.75, min:300, reszta:0.22, kr:120, gas:0.5 },
  /* ROZPOZNANIE: dowódca pamięta, co wysyłaliśmy przez ostatnie pół minuty (`pam` — czas połowicznego zaniku), a na początku bitwy to, czym
     graliśmy w poprzednich (spec.znaja). `slabe` — o ile rzadziej bierze to, co od naszego wojska ginie · `tyl` — najwyżej taka część
     grupy to strzelcy z daleka: samych snajperów piechota po prostu zadeptywała. */
  ZNA:{ pam:35, waga:0.5, slabe:1.1, tyl:0.5 },
  COFNIJ:{ spd:1.45, heal:0.045 }, // odwrót: tempo marszu · jaką część zdrowia na sekundę odzyskuje ten, kto już zszedł za linię
  ODWET:{ t:10, dmg:1.35, spd:1.3, ile:0.7 },     // odparty szturm (tyle z niego padło): przez t sekund „Naprzód” bije i idzie mocniej
  E:{ boss:0.47, rate:6.3, depth:0.25, ramp:1.05, t:190, tired:150, drop:0.03, flag:0.65, vk:0.215, moc:0.15, luk:0.17, luk0:11, pulse:19, elite:3, szturm:1.6, wywiad:7, odp:0.35, odpD:0.03, zapas:[210, 12] },      // wywiad: ile sekund przed rzutem widać jego skład
  /* ZAŁOGI PUNKTÓW (uwaga gracza z 23.12.2026: „zdobycie punktów kontrolnych powinno być jakimś wyzwaniem, bardzo szybko
     można dojść do 3”; pomiar: pierwszy padał w 6. sekundzie, drugi w 12.–18.). bank + głębokość·vk: ile warta jest załoga,
     waga: pierwszy, środkowe i ostatni punkt, tarcza: tyle obrażeń bierze okopana, czuj/smycz: skąd widzi i jak daleko wychodzi. */
  ZAL:{ bank:70, vk:7, waga:[0.45, 0.9, 1.25], boss:0.6, tarcza:0.8, czuj:60, smycz:60 },
  WYBOR:{ t:11, um:45, lup:80, co:2.6, dmg:40, vk:3, r:330, opor:0.4 },      // decyzja po zdobyciu: czas · cena działa · łup za spalenie · działo: co ile s, obrażenia (+głębokość·vk), zasięg · o ile wolniej wróg odbija umocniony
  ODSIECZ:{ od:0.45, bank:34, vk:5, d:1 },      // gdy tyle punktu już przejęte, wróg śle odsiecz tej wartości (od głębokości d)
  /* DESANT NA TYŁY. Bez niego punkt raz zajęty był zajęty na zawsze: pomiar dawał 3–8% odbitych, bo front dawno
     poszedł dalej. Co every sekund wróg zrzuca kilku ludzi na jeden z naszych budynków i zapowiada to z wyprzedzeniem.
     Odpowiedzi są trzy: działo przy budynku, jednostka wysłana z bazy (droga prowadzi przez budynek) albo ogień. */
  DYW:{ od:1, first:24, every:36, vk:0.5, warn:4, bank:44, bvk:4 },
  KONTRA:{ t:7, bank:24, vk:2.5, kr:25 },       // zajęty punkt: premia w kredytach, a za t sekund rusza kontratak wart tyle więcej
  DZIALA:{ every:18, first:13, dmg:10, vk:0.6, fly:2.4 },     // działo przy każdym punkcie wroga bije w sztab: patrz dziala()
  /* BASTION PADA W TRZECH ODCINKACH. Gracz 23.12.2026: „bastion pęka za szybko”: od pierwszego trafienia do upadku mijało
     4–14 s, a bywało, że padał od jednej salwy. Na każdym progu zamyka bramy (osłona: tyle sekund bierze ułamek k) i rzuca
     odwody, a żadna salwa nie przebije dwóch progów naraz. Siłę muru ma run.battleMission. */
  ODWODY:[0.66, 0.33], ODW:{ bank:70, vk:9, cz:0.28, ile:6 }, MUR:{ oslona:6, k:0.1 },
  /* DOŚWIADCZENIE KONTA (spec.wet z run.weteran: 0 nowy gracz, 0,2 po kilku wyprawach, 0,9 po dwóch wygranych, najwyżej 1,5). Pierwszy front wygrywał każdy, więc weteran zaczyna tak, jakby był
     `prog` głębiej (dodatek znika do bossa drugiego frontu), a obrońcy murów i działo bastionu rosną od `gar` do pełnej siły. */
  WET:{ prog:2, gar:0.45 },
  KLEK:0.4, NAB:{ za:0.4, zla:0.35 },      // patrz krTraf
  /* OBLĘŻENIE. Gracz 24.12.2026: „nadal za łatwo, jak dojdę do bastionu to już gg”. Pomiar: kto doszedł pod mury, wygrywał 98%
     bitew (na pierwszym froncie 100%), miał tam 11 razy więcej siły i nie tracił już nic ze sztabu, a mur padał po 32 s. Teraz, gdy
     ostatni punkt przepadł i stoimy pod murami, z bramy wychodzi GARNIZON: bank + głębokość·vk + `cz` naszej siły na polu, najwyżej
     `ile` sztuk, dobrany przeciw nam (`kontra`: z jaką szansą każdy z nich). Okopuje się `linia` px przed murem i nie rusza stamtąd. Droga z bastionu jest
     krótka, więc wróg dostaje `zold` razy więcej kredytów. Co `co` s bastion bije SALWĄ w największe skupisko (CIOS.salwa). Te same trzy
     liczby ma ODW: odwody wychodzą, gdy pęka odcinek muru, i idą od razu do ataku. Im większą armię przyprowadzisz, tym więcej ich czeka. */
  OBL:{ bank:170, vk:15, cz:0.55, ile:8, kontra:0.7, linia:150, zold:1.35, first:8, co:20, zasieg:430, min:3, nowy:0.5,
    hq:{ first:9, every:13, dmg:30, vk:1.6, r:330 } },
  KOF:{ bank:110, vk:12, cz:0, ile:6, po:2.5, max:1, uzup:0.3 },
  CIOS:{ co:18, first:7, open:1.7, openT:7 },     // ciosy bossa: co ile sekund · pierwszy po wejściu · ile razy więcej obrażeń bierze odsłonięty i jak długo
  /* STANY. Płonący traci d + k·zdrowie na sekundę, namierzony dostaje więcej od wszystkiego, a po
     ogłuszeniu przez `res` sekund nie da się ogłuszyć drugi raz (inaczej cztery wyrzutnie zamrażały czołg). */
  PAL:{ t:6, d:18, k:0.024, cap:3000, r:90 }, NAM:{ t:8, k:1.6 }, OGL:{ res:1.6 },
  /* KOMBINACJA. Gracz 23.12.2026: „gra musi bardziej karać za niebudowanie dobrych combo, ulepszenia muszą mieć większe
     znaczenie”. Pomiar przed zmianą: talia zbierana pod jeden pomysł wygrywała 3 z 24 wypraw, losowa 2 z 18, czyli wybór
     nic nie ważył. Po pierwszej poprawce talia pod dwa stany dalej nie wygrywała częściej (9/40 wobec 9/40), bo tylko 17%
     jej obrażeń trafiało w taki cel: stąd dłuższe stany i namierzanie także sąsiadów. Cel, na którym leżą dwa stany naraz, bierze tyle razy więcej od wszystkiego, a przy trzech
     jeszcze więcej (indeks — ile stanów). Żadna karta nie robi tego sama. LVK: o ile mocniejszy jest każdy poziom karty. */
  KOMBO:[1, 1, 2.2, 3.5], LVK:0.5, TERMIT:2, ZARZ:{ r:130, k:0.5 }, ODL:{ r:240, n:3, k:1.7 }, LANC:{ r:120, d:130 }, PRZEWOD:10, OKOP:{ rate:1.3, take:0.65 },
  MUSZTRA:{ po:8, t:6, k:1.7 }, KAPITAL:0.2, GARSTKA:{ n:4, k:1.8 }, NOZ:1.1, TASMA:{ k:0.15, max:4 }, WEKSEL:{ k:1, min:0.15 }, KREW:15, SMUGA:3, LOWCA:{ k:1.4, kr:12 }, KADLUB:[2, 3], WSPOL:1.5, BUTELKI:[1, 3], ZRYW:{ take:0.7 }, ECHO:{ t:3, k:1 },
  HQ_TAKE:0.42,                // sztab przechodzi z bitwy do bitwy, więc nie może znikać w sekundę
};

/* Co daje punkt w WYPRAWIE (nazwa bryły z SECT_KINDS → premia). */
/* BUDYNKI PRZY DRODZE. Uwaga gracza z 23.12.2026: „nie bardzo wiadomo, co dają, muszą być bardziej strategiczne, a walka
   o nie bardziej zażarta”. Każdy robi jedną rzecz, której skutek widać, i robi ją dla tego, kto go trzyma: k/ks — co daje
   nam (zdanie / napis przy budynku), w/ws — co daje im. Po zdobyciu gracz ma chwilę na decyzję (RB.WYBOR): postawić przy
   nim działo i trzymać, czy go spalić za gotówkę i nie dać go już nikomu. Wróg śle odsiecz, gdy traci punkt, i wraca po niego. */
export const PUNKT = {
  sztab:   { n:'Kasa polowa', ico:'kredyty',  k:'+3 kredyty na sekundę',         ks:'+3 kr./s',          w:'wystawiają więcej wojska',    ws:'więcej ich wojska' },
  sklad:   { n:'Skład',       ico:'sklad',    k:'karty tańsze o 15%',           ks:'tańsze karty',      w:'atakują częściej',            ws:'częstsze ataki' },
  wieza:   { n:'Łączność',    ico:'lacznosc', k:'wsparcie wraca o 80% szybciej', ks:'szybsze wsparcie',  w:'wzywają naloty',              ws:'wzywa naloty' },
  bateria: { n:'Bateria',     ico:'bateria',  k:'strzela do wroga',              ks:'strzela do nich',   w:'strzela do Twoich',           ws:'strzela do Twoich' },
  most:    { n:'Przeprawa',   ico:'most',     k:'dwie jednostki więcej na polu', ks:'+2 miejsca na polu', w:'mieszczą więcej wojska',     ws:'więcej ich na polu' },
};
const ich = kind => { let n = 0; for (const q of SECT) if (q.kind === kind && q.own === -1) n++; return n; };
const owned = kind => { let n = 0; for (const q of SECT) if (q.kind === kind && q.own === 1) n++; return n; };

/* ------------------------------ MODYFIKATORY ------------------------------
   Trofea, awanse i ulepszenia mówią jednym językiem: { dmg:1.15, 'hp:foot':1.2 }.
   Klucz bez dwukropka działa na wszystkich, z klasą (foot / arm / veh) albo
   typem — tylko na nich. Wszystko się MNOŻY, więc kolejność nie ma znaczenia. */
const cls = t => isSoldier(t) ? 'foot' : isArmored(t) ? 'arm' : 'veh';
export function addMods(m){ for (const k in m) S.kr.m[k] = k === 'cap' ? (S.kr.m.cap || 0) + m.cap : (S.kr.m[k] == null ? 1 : S.kr.m[k])*m[k]; }      // cap: dodatkowe miejsca, sumują się
const M = k => { const v = S.kr.m[k]; return v == null ? 1 : v; };
const MT = (k, t) => M(k)*M(k + ':' + cls(t))*M(k + ':' + t);
export const has = id => !!(S.kr && S.kr.flags[id]);

const spc = t => S.kr.flags['s_' + t] | 0;                 // specjalizacja karty (run.SPEC): 0 żadna · 1 · 2
const m3 = (t, a, b) => S.kr.flags['m_' + t] ? b : a;      // karta na poziomie III: jej droga działa mocniej (run.SPEC.d3)
/* ile stanów naraz ma na sobie ten wróg i ile razy więcej przez to bierze */
export const stanow = t => (t.ogT > 0 ? 1 : 0) + (t.nmT > 0 ? 1 : 0) + (t.stunT > 0 ? 1 : 0);
export const kombo = t => RB.KOMBO[stanow(t)];
const namK = t => t.nmT > 0 ? RB.NAM.k*(has('odlamki') ? RB.ODL.k : 1) : 1;

/* --------------------------------- STANY ----------------------------------
   Trzy stany wroga, każdy widać na polu (scene3d.krFx): płomienie, celownik, iskry.
   `src` — czyj to ogień: do statystyki „najlepszy oddział”.                    */
const cel = u => u.side === 'e' && u.hp > 0 && !!U[u.type];
export function podpal(u, src){ if (!cel(u)) return; u.ogM = (src === 'ogn' && spc('ogn') === 1) || (src === 'arty' && spc('arty') === 1) ? Math.max(u.ogT > 0 ? u.ogM || 1 : 1, m3(src, 1, 2)) : u.ogT > 0 ? u.ogM || 1 : 1; u.ogT = RB.PAL.t; if (src) u.ogS = src; }
export function namierz(u, ile = 0){ if (!cel(u)) return; u.nmT = RB.NAM.t; if (ile) for (const o of blisko(u, 120).slice(0, ile)) o.nmT = RB.NAM.t; }
export function oglusz(u, t){ if (!cel(u) || u.boss || S.kr.t < (u.ogR || 0)) return; u.stunT = Math.max(u.stunT || 0, t); u.ogR = S.kr.t + t + RB.OGL.res; }
const blisko = (u, r) => obok(u.x, u.y, r).filter(o => o !== u && U[o.type]).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y));
const obok = (x, y, r, side = 'e') => S.units.filter(o => o.side === side && o.hp > 0 && Math.hypot(o.x - x, o.y - y) < r);
const skroc = (L, s) => { for (const c of L) if (c.cd > 0) c.cd = Math.max(0.01, c.cd - s*cdSpd(c)); };      // 0,01: gotowość ogłasza dopiero następny krok
function stany(dt){
  const K = S.kr, P = RB.PAL, ter = has('termit') ? RB.TERMIT : 1;
  for (const u of S.units){
    if (u.nmT > 0) u.nmT -= dt;
    if (u.ogT > 0 && u.hp > 0){ u.ogT -= dt; const d = (P.d*razyE(u) + P.k*Math.min(P.cap, u.maxHp)*razy(u))*ter*(u.ogM || 1)*namK(u)*kombo(u)*dt; u.hp -= d; if (u.ogS) K.dmgBy[u.ogS] = (K.dmgBy[u.ogS] || 0) + d; }
  }
  // to, co działa na całe wojsko naraz, liczy się raz na krok, a nie przy każdym strzale
  const n = supplyN(), hk = S.hq.hp/S.hq.maxHp;
  K.moc = (has('kapital') ? 1 + RB.KAPITAL*rezK() : 1)*(has('garstka') && n <= RB.GARSTKA.n ? RB.GARSTKA.k : 1)*(has('noz') ? 1 + RB.NOZ*Math.max(0, 1 - hk) : 1);
  if (K.muszT > 0) K.muszT -= dt;
  K.oparcie = spc('kolos') === 1 ? S.units.filter(u => u.side === 'p' && u.type === 'kolos' && u.hp > 0) : null;
  for (let i = K.echo.length - 1; i >= 0; i--){ const e = K.echo[i]; if ((e.t -= dt) > 0) continue; K.echo.splice(i, 1); SUPPORT[e.id](e.x, e.y, e.k, e.c); }
}
const supplyN = () => { let n = 0; for (const u of S.units) if (u.side === 'p' && u.hp > 0) n++; for (const q of S.kr.q) if (q.side === 'p') n++; return n; };

// --- to, o co pyta sim.js ---
export const krHp = (t, side) => kr1(t)*bz('hp', t)*(side === 'p' ? MT('hp', t) : S.kr.eHp);
export const krHeal = u => kr1(u.type);
export const krOut = u => {
  if (u.side !== 'p') return kr1(u.type)*bz('dmg', u.type)*S.kr.eDmg*(u.vk || 1);
  let k = kr1(u.type)*bz('dmg', u.type)*MT('dmg', u.type)*(u.vk || 1)*(1 + 0.12*(u.rank || 0))*S.kr.moc;
  if (S.kr.stance === 2) k *= M('dmgN')*(has('szarza') ? 1.3 : 1)*(S.kr.odwet > 0 ? RB.ODWET.dmg : 1);
  return k;
};
export const krRate = u => u.side !== 'p' ? 1 : MT('rate', u.type)*(S.kr.muszT > 0 ? RB.MUSZTRA.k : 1)*(u.healT > 0 && spc('med') === 1 ? m3('med', 1.4, 1.9) : 1)*(u.type === 'tank' && spc('tank') === 1 && okopany(u) ? m3('tank', RB.KADLUB[0], RB.KADLUB[1]) : 1)*(has('okop') && okopany(u) ? RB.OKOP.rate : 1);
/* ILE RAZY MOCNIEJSZA OD ZWYKŁEJ jest teraz ta jednostka: poziom karty, belki, trofea, awanse,
   Zastrzyk. Z tej liczby scena (ataki3d.js) bierze wielkość błysku, smugi i strugi: co jest
   lepsze, to widać (uwaga gracza z 23.12.2026).                                          */
export const krMoc = u => !S.kr ? (u.vk || 1)*(1 + 0.1*(u.rank || 0)) : u.side !== 'p' ? (u.boss ? 1.9 : u.elite ? 1.45 : 1) : u.type === 'med' ? u.vk || 1 : krOut(u)/kr1(u.type)/(RB.BAZA['dmg:' + u.type] || 1)*krRate(u);
export const spcFx = t => S.kr ? spc(t) : 0;
export const krSpd = u => RB.SPD*bz('spd', u.type)*(u.side === 'p' ? MT('spd', u.type)*(S.kr.stance === 2 ? (has('szarza') ? 1.2 : 1)*(S.kr.odwet > 0 ? RB.ODWET.spd : 1) : S.kr.stance ? 1 : RB.COFNIJ.spd) : S.kr.eSpd)*(u.boss ? 0.62 : u.mf || 1);
/* ODWRÓT: kto jest przed linią, gdy pada „Cofnij”, przestaje strzelać i schodzi.
   Wcześniej jednostka z celem w zasięgu biła się dalej, więc rozkaz nic nie zmieniał
   dokładnie wtedy, kiedy był potrzebny: pod nalotem i pod ciosem bossa.          */
export const krOdwrot = u => u.side === 'p' && S.kr.stance === 0 && u.x > S.kr.lineX + 14;
export const okopany = u => u.dug >= RB.TRZYMAJ.po;
export function crackK(){ const C = RB.CRACK, t = S.kr.t; return t < C.from ? C.low + (1 - C.low)*t/C.from : Math.min(C.max, 1 + (t - C.from)*C.per); }
const wMur = d => { const b = S.bastion, P = RB.ODWODY, prog = S.kr.odw < P.length ? b.maxHp*P[S.kr.odw] : 0; return Math.min(d*(b.shield > 0 ? RB.MUR.k : 1), Math.max(0, b.hp - prog)); };
export function krTake(t, d, src){
  const K = S.kr;
  if (t.baza) return d*RB.BUD.take;                               // przed pytaniem o typ: bryła „arty” i haubica mają tę samą nazwę
  if (t === S.bastion){ d = wMur(d*crackK()*M('siege')*(K.boss && !K.boss.dead ? 0.1 : 1)); if (src) K.dmgBy[src] = (K.dmgBy[src] || 0) + d*0.35; return d; }
  if (t.type === 'hq' && t.c != null) return d*RB.HQ_TAKE*M('hqdef')*Math.max(1, crackK()*0.7);
  if (t.side === 'p' && U[t.type]){
    d *= MT('take', t.type);
    if (K.shield > 0) d *= 0.4;
    if (S.rally > 0) d *= RB.ZRYW.take;
    if (K.stance === 1) d *= M('takeT')*(has('okop') ? RB.OKOP.take : 1);
    if (okopany(t)) d *= RB.TRZYMAJ.k;
    if (K.oparcie && K.oparcie.some(k => k !== t && Math.hypot(k.x - t.x, k.y - t.y) < 130)) d *= m3('kolos', 0.65, 0.45);
  } else if (t.side === 'e'){
    if (src && has('lowca') && !isSoldier(t.type)) d *= RB.LOWCA.k;
    if (t.boss && K.boss && K.boss.open > 0) d *= RB.CIOS.open;
    if (okopany(t) && !RB.WROG.przebija[src]) d *= t.zal ? RB.ZAL.tarcza : RB.TRZYMAJ.k;      // haubica i miotacz wybierają z okopu; wsparcie i ogień w ogóle tędy nie idą
    d *= stanK(t);
    if (src === 'lazik' && spc('lazik') === 2 && (t.ogT > 0 || t.stunT > 0)) d *= m3('lazik', 2.4, 4);
    if (src === 'arty' && spc('arty') === 2 && t.nmT > 0) d *= m3('arty', 3, 5);
    t.od = src || null;                                        // kto uderzył ostatni: o to pyta krDeath
    // K.wart, K.wBoss: tylko do pomiaru (tools/wartosc-test.mjs)
    if (src){ const z = Math.min(d, Math.max(0, t.hp)), w = t.boss ? K.wBoss : K.wart, g = grupa(t.type); K.dmgBy[src] = (K.dmgBy[src] || 0) + z; if (U[t.type]){ const v = z/t.maxHp*(t.boss ? 1 : VAL[t.type] || 0); w[src] = (w[src] || 0) + v; if (!t.boss) K.wart[src + g] = (K.wart[src + g] || 0) + v; } trafiony(t, d, src); }
  }
  return d;
}
/* Haubica z drogą „Według współrzędnych”: najbliższy namierzony w wydłużonym zasięgu, ale nie tuż przed lufą. */
export function krWspol(u, zas){ if (spc('arty') !== 2) return null; let b = null, bd = zas*RB.WSPOL;
  for (const o of S.units) if (o.side === 'e' && o.nmT > 0 && o.hp > 0 && !o.air){ const d = Math.hypot(o.x - u.x, o.y - u.y); if (d < bd && d >= (U.arty.minR || 0)){ bd = d; b = o; } } return b; }
const stanK = t => namK(t)*(t.ogT > 0 && has('termit') ? RB.TERMIT : 1)*kombo(t);
/* Co zostawia po sobie trafienie. Specjalizacje opisuje run.SPEC. */
function trafiony(t, d, src){
  const K = S.kr, s = spc(src);
  if (has('a_zap') && ++K.strz % 5 === 0) podpal(t, src);
  if (!s) return;
  if (src === 'inf'){ if (s === 1 && ++K.strzI % 2 === 0){ podpal(t, src); for (const o of blisko(t, 120).slice(0, m3('inf', RB.BUTELKI[0], RB.BUTELKI[1]))) podpal(o, src); } }
  else if (src === 'rkt') s === 1 ? namierz(t, m3('rkt', 2, 4)) : isSoldier(t.type) || oglusz(t, m3('rkt', 1.8, 3.2));
  else if (src === 'ogn'){ if (s === 1) podpal(t, src); }
  else if (src === 'snip'){ if (s === 1) namierz(t, m3('snip', 2, 4)); }
  else if (src === 'arty'){ if (s === 1) podpal(t, src); }
  else if (src === 'heli'){ if (s === 1) namierz(t, m3('heli', 2, 4)); }
}

/* -------------------------------- START ----------------------------------- */
/* spec — bitwa z mapy wyprawy (run.js): { act, depth, kind, doc, affix, T };
   deck — karty z poziomami; mods/flags — suma trofeów.                         */
/* Tabela U jest wspólna z budowaniem bazy; buildField przywraca ją z migawki przed każdą misją, więc tu wolno ją przestawić. */
function uzbroj(){ for (const t in RB.BRON){ const [r, takt, lot, po] = RB.BRON[t], d = U[t]; d.range = r; if (takt){ const k = takt/(d.rate*TTK_MUL); d.rate *= k; d.dmg *= k; d.po = po; } if (lot) d.proj = lot; } U.arty.minR = 130; U.rkt.gaz = 330; }
/* Pierwsza bitwa w życiu gracza uczy: sama piechota, bez premii. Kto już grał, od razu dostaje przeciwnika z drugiej bitwy. */
const wet = spec => spec.nowy ? 0 : spec.wet ?? 1, garM = spec => (RB.WET.gar + (1 - RB.WET.gar)*wet(spec))*(wprawa(spec) ? 1 : RB.OBL.nowy);
const wprawa = spec => spec.nowy ? spec.depth : Math.max(1, spec.depth);
export function initBattle(spec, deck, mods, flags, over){
  uzbroj();
  S.kr = {
    spec, t:0, m:{}, flags:{ ...flags }, stance:2, lineX:BAS_X - 80, q:[], rain:[], fires:[], shield:0,
    cards:[], sup:[], xp:0, lvl:0, need:Math.round(RB.XP*(1 + spec.depth*RB.XP_D)), kills:0, lost:0, sent:0,
    eHp:1, eDmg:1, eSpd:1, eBank:0, ePulse:9, eN:0, eStrike:26, next:null, batT:{},
    boss:null, won:false, endT:0, picks:0, waves:0, plan:null,
    nalN:0, odwet:0, szt:null, odparte:0, dmgBy:{}, wart:{}, wBoss:{}, cel:null, cios:null,
    pula:0, ku:null, kuP:0, zna:{}, moc:1, muszT:0, stT:0, echo:[], hist:[], pod:0, medN:0, strz:0, strzI:0, zdob:0, wetN:0, kontry:0, oparcie:null,
  };
  const K = S.kr, E = RB.E;
  addMods(mods || {});
  K.cards = deck.u.map(c => ({ ...c, cd:0, used:0 }));
  K.sup = deck.s.map(c => ({ ...c, cd:c.cdMax*0.45*(has('gotowe') ? 0 : 1), used:0 }));
  /* ŁUK TRUDNOŚCI. Talia rośnie szybciej niż prosta: poziomy kart, trofea i specjalizacje się MNOŻĄ, więc przy
     liniowym wrogu trzeci front był łatwiejszy od końcówki pierwszego (pomiar 23.12.2026). K.d to
     głębokość po tej poprawce (przy bossie drugiego frontu równa prawdziwej, wcześniej niższa, dalej
     wyższa) i z niej liczy się cała siła przeciwnika.                                            */
  const d = K.d = spec.depth*(1 + E.luk*spec.depth)/(1 + E.luk*E.luk0) + RB.WET.prog*wet(spec)*Math.max(0, 1 - spec.depth/E.luk0); const w = 1 + E.moc*Math.min(1, wprawa(spec)/2); K.eHp = (1 + d*E.vk)*w; K.eDmg = (1 + d*E.vk*0.62)*w;
  K.eInc = 1; K.eBank = 20 + d*4.5; K.dz = {}; K.shots = []; K.odw = 0;
  K.bud = { ...(spec.baza ? spec.baza.stoi : {}) }; K.brak = new Set(spec.baza ? spec.baza.brak : []); K.wb = new Set(spec.wrog || []); K.zburz = []; K.salN = 0; K.gnN = 0; K.dzB = {}; K.celB = null; K.dzT = 9;
  for (const t in spec.znaja || {}) K.zna[t] = spec.znaja[t]*RB.KU.min;
  const A = spec.affix && AFFIX[spec.affix]; if (A && A.f) A.f(K);
  bazaWroga(K); if (mam('lotnisko') > 1) K.strikes = 0;
  if (spec.kind === 'obrona') K.eInc *= 1.22;
  K.hq0 = S.hq.hp;
  if (has('kronika')) K.picks = K.lvl = 1;                    // pierwszy awans od razu: wybór na wejściu, a nie czwarty, którego nikt nie dożył
  if (spec.cel) K.cel = { ...spec.cel, st:0 };
  if (over) Object.assign(K, over);
  S.money = Math.round((RB.START)*M('start'));
  S.kr.eSt = 1; S.kr.eStT = 9; S.kr.eT = 0; S.kr.eLine = BAS_X - RB.WROG.mur; S.kr.eQ = null; S.kr.rew = 0; S.kr.zbX = S.kr.eLine; S.kr.zbN = 0; S.kr.zbT = 0; S.kr.zew = 0; S.kr.sztN = 0; S.kr.mur = []; S.kr.murT = 0; S.kr.zb = null;
  S.eStance = 'push'; S.speed = Math.max(1, S.speed);
  zalogi(spec);
  setLine();
  if (mam('fabryka') > 1){ const c = K.cards.filter(c => !isSoldier(c.type)).sort((a, b) => b.vk*VAL[b.type] - a.vk*VAL[a.type])[0]; if (c){ const p = outAt('p'); K.q.push({ side:'p', type:c.type, t:0.4, vk:c.vk, x:p.x, y:p.y }); } }      // fabryka II: jeden wóz stoi już pod bramą
  return K;
}

/* ------------------------------ BAZA NA POLU ------------------------------
   K.bud — co stoi (id → poziom), K.brak — co leży w gruzach od poprzedniej bitwy, K.wb — co postawił wróg. */
export const mam = id => (S.kr && S.kr.bud && S.kr.bud[id]) || 0;
const wbud = id => !!(S.kr && S.kr.wb && S.kr.wb.has(id));
const bezBudynku = karta => { const b = zBudynku(karta); return !!b && !mam(b) && S.kr.brak.has(b); };      // karta z gruzów milczy; bez wpisu w `brak` (laboratorium, testy) działa
function bazaWroga(K){
  const W = RB.WB, b = S.bastion;
  if (wbud('koszary')) K.eInc *= W.kosz[1];
  if (wbud('lotnisko')) K.strikes = Math.min(K.strikes || 99, W.lot[0]);
  if (wbud('umocnienia')) b.maxHp = b.hp = Math.round(b.maxHp*W.um[1]);
}
/* W CO BIJE DZIAŁO. Co trzeci strzał idzie w budynek, zawsze w ten sam, dopóki stoi: gracz widzi nad działem, co jest zagrożone i za ile
   sekund, więc może wybrać, który punkt zdobyć najpierw. Odpowiedzi: wejść na punkt, zająć go albo mieć gniazdo rakiet. */
const stoja = () => S.buildings.filter(b => b.baza && b.hp > 0);
function celuj(q){
  const K = S.kr, n = ++K.salN, co = RB.BUD.co[wbud('bateria') ? 1 : 0]; K.dzB[q.x] = null;
  if (K.spec.nowy || K.t < RB.BUD.od - RB.DZIALA.first || n % co) return;
  if (!K.celB || K.celB.hp <= 0){ const L = stoja(); if (!L.length) return; K.celB = L[(Math.random()*L.length) | 0]; }
  K.dzB[q.x] = K.celB;
}
export const krCel = q => { const b = S.kr.dzB[q.x]; return b && b.hp > 0 ? BAZA[b.baza].kogo : 'sztab'; };
export function krBudynek(b){                                      // sim: budynek padł
  const K = S.kr, id = b.baza; delete K.bud[id]; K.brak.add(id); K.zburz.push(id); if (K.celB === b) K.celB = null;
  explode(b.x, b.y, 44, CO.warn); S.shake = Math.max(S.shake, 14); sygnal('stracone'); say('Zniszczone: ' + BAZA[id].n, 'bad');
  S.waveFlash = { title:'Zniszczone: ' + BAZA[id].n, sub:'Nie działa, dopóki go nie naprawisz po bitwie', zly:1 };
}
/* GNIAZDO RAKIET: co trzeci (na poziomie II co drugi) pocisk lecący do nas pęka w powietrzu. */
function straci(){ const K = S.kr, g = RB.BUD.gn[mam('gniazdo')]; return !!g && ++K.gnN % g === 0; }
function pociski(dt){
  const K = S.kr;
  for (let i = K.shots.length - 1; i >= 0; i--){ const s = K.shots[i]; s.t -= dt;
    if (s.z && s.t < s.T*0.2){ K.shots.splice(i, 1); const j = S.projs.indexOf(s.p); if (j >= 0) S.projs.splice(j, 1); if (S.booms) { const g = stoja().find(o => o.baza === 'gniazdo'); S.booms.push({ x:s.p.x, y:s.p.y, n:90, c:g ? { x:g.x, y:g.y } : null, k:'niebo' }); } boom(0.2); continue; }
    if (s.t > 0) continue; K.shots.splice(i, 1);
    const b = s.b && s.b.hp > 0 ? s.b : null;
    if (b){ b.hp -= b.maxHp*RB.BUD.pocisk*s.k; b.flash = 1; K.budHit = b.baza; explode(b.x, b.y, 26, CO.warn); boom(0.3); if (b.hp > 0) say('Trafione: ' + BAZA[b.baza].n, 'bad'); continue; }
    const d = Math.round(s.d*M('hqdef')); S.hq.hp -= d; S.hq.flash = 1; K.hqHit = d; K.dzN = (K.dzN || 0) + d; explode(S.hq.x, S.hq.y, 26, CO.warn); boom(0.18); }
}
/* DZIAŁOBITNIA: nasze własne działa z bazy. Bije w największą grupę, jaka stoi na polu, także przy dalekim punkcie. */
function dzialobitnia(dt){
  const K = S.kr, B = RB.BUD, co = B.dz[mam('dzialobitnia')]; if (!co || (K.dzT -= dt) > 0) return;
  const b = stoja().find(o => o.baza === 'dzialobitnia'), L = S.units.filter(u => u.side === 'e' && u.hp > 0 && !u.air); if (!b || !L.length){ K.dzT = 1; return; }
  let best = null, bn = 0; for (const u of L){ let n = 0; for (const o of L) if (Math.hypot(o.x - u.x, o.y - u.y) < 90) n += VAL[o.type] || 0; if (n > bn){ bn = n; best = u; } }
  K.dzT = co; b.ax = best.x; b.ay = best.y; b.cd = 1; const T = 1.9;
  for (let i = 0; i < B.dzN; i++){ const tx = best.x + Math.random()*70 - 35, ty = best.y + Math.random()*50 - 25; S.projs.push({ x:b.x + 30, y:b.y - 10 + i*5, x0:b.x + 30, y0:b.y - 10 + i*5, tx, ty, tgt:null, spd:Math.hypot(tx - b.x, ty - b.y)/(T + i*0.12), side:'p', src:'arty', dmg:B.dzD*K.eHp, arc:1, mark:1, sztab:1, g:1 }); }
  strzal('arty', b.x); explode(b.x + 40, b.y, 14, CO.warn); say('Działobitnia strzela', 'good');
}

/* KTO TRZYMA PUNKTY NA POCZĄTKU. W natarciu wszystkie są ich i przy każdym stoi okopana załoga, inna
   zależnie od rodzaju punktu, z każdym kolejnym punktem mocniejsza. W obronie jest odwrotnie: punkty
   poza ostatnim są nasze i to wróg po nie idzie.                                                   */
export const ZALOGA = { sztab:['inf','inf','rkt','med'], sklad:['inf','tank','inf','rkt'], wieza:['snip','inf','inf','snip'], bateria:['rkt','inf','arty','rkt'], most:['inf','ogn','lazik','tank'] };
export function skladZalogi(kind, i, n, d, k = 1){
  const Z = RB.ZAL, L = ZALOGA[kind] || ZALOGA.sztab, out = []; let left = (Z.bank + d*Z.vk)*k*(i === 0 ? Z.waga[0] : i === n - 1 ? Z.waga[2] : Z.waga[1]);
  for (let j = 0; j < 12; j++){ let t = L[j % L.length]; if ((FROM[t] || 0) > d) t = j % 3 === 2 && d >= 1 ? 'rkt' : 'inf'; if (out.length && left < VAL[t]*0.6) break; left -= VAL[t]; out.push(t); }
  return out;
}
function zalogi(spec){
  const K = S.kr, L = SECT.slice().sort((a, b) => a.x - b.x), obr = spec.kind === 'obrona', T = (S.mission && S.mission.zaloga) || 1;
  L.forEach((q, i) => { q.own = obr && i < L.length - 1 ? 1 : -1; q.cap = q.own*100; if (obr) return;
    skladZalogi(q.kind, i, L.length, K.d, T*(spec.kind === 'boss' ? RB.ZAL.boss : 1)*(wbud('umocnienia') ? RB.WB.um[0] : 1)).forEach((t, j, A) => { const s = A.length > 1 ? (j/(A.length - 1)*2 - 1)*0.8 : 0, x = q.x + (isSoldier(t) ? 6 : 44) + (j % 2)*22, u = spawn(t, 'e', x, roadY(0, x) + s*roadHalf(x)*LOOSE.E, 0, null, 1);
      if (u){ u.slot = s; u.zal = q; u.zx = x; u.dug = 3; } }); });
}

/* Dowódca wroga ma STYL, widoczny na mapie przed bitwą — po to jest talia. */
export const STYLE = {
  fala:   { n:'Fala',      ico:['inf','ogn'],    d:'dużo piechoty, miotacze i medycy', w:{ inf:10, rkt:1, ogn:4, med:1.5, lazik:2, tank:1 }, g:'z' },
  pancer: { n:'Pancerni',  ico:['tank','kolos'], d:'czołgi i kolosy, mało piechoty',   w:{ inf:3, lazik:4, tank:8, kolos:3, rkt:1 }, g:'p' },
  ogien:  { n:'Ogniowi',   ico:['arty','snip'],  d:'artyleria, snajperzy, rakiety',    w:{ inf:4, rkt:5, arty:4, snip:4, tank:1 }, g:'z' },
  lot:    { n:'Lotni',     ico:['heli','lazik'], d:'śmigłowce i łaziki',               w:{ inf:4, lazik:5, heli:5, rkt:2 }, g:'l' },
};
const FROM = { rkt:1, lazik:1, ogn:2, tank:2, snip:4, med:3, arty:4, heli:7, kolos:9 };      // od której głębokości wyprawy typ w ogóle się pojawia

export const AFFIX = {
  pancerz: { n:'Gruba blacha', d:'Wojsko wroga wytrzymuje więcej.', f:K => { K.eHp *= 1.06 + 0.1*K.spec.act; } },
  furia:   { n:'Furia',        d:'Wojsko wroga bije mocniej i idzie szybciej.', f:K => { K.eDmg *= 1.05 + 0.09*K.spec.act; K.eSpd *= 1.15; } },
  roj:     { n:'Rój',          d:'Przeciwnik wystawia więcej wojska.', f:K => { K.eInc *= 1.06 + 0.09*K.spec.act; } },
  niebo:   { n:'Ich niebo',    d:'Regularne naloty na największe skupisko.', f:K => { K.strikes = 27 - 3*K.spec.act; } },
};

export const BOSS = [
  { t:'kolos', n:'Taran',    sc:1.5,  hp:10, dmg:1.3, cios:['szarza'], d:'Opancerzony kolos. Gdy bierze rozpęd, cofnij wojsko.' },
  { t:'heli',  n:'Szerszeń', sc:1.75, hp:5,  dmg:0.6,  cios:['nawala'], d:'Ciężki śmigłowiec, czołgi i haubice go nie dosięgną. Rakiety przeczekaj na „Trzymaj”.' },
  { t:'kolos', n:'Behemot',  sc:2.0,  hp:32,  dmg:1.5,  cios:['szarza', 'nawala'], d:'Ruchoma twierdza z osłoną lotniczą. Szarżuje i zasypuje rakietami na zmianę.' },
];
/* CIOS BOSSA: zapowiedź na ziemi, chwila na jeden rozkaz, uderzenie. Dobra odpowiedź
   (`rada`: 0 cofnij, 1 trzymaj) nie tylko ratuje wojsko, ale też ODSŁANIA bossa: przez
   kilka sekund bierze dużo więcej obrażeń. Bez tego boss był workiem zdrowia i na jego
   ciosy nie dało się nic zrobić. Jedno dotknięcie, za to we właściwej chwili.        */
export const CIOS = {
  szarza: { n:'Szarża', rada:0, tell:3.4, r:128, dmg:210, stun:1.6, t:'Cofnij wojsko!' },
  nawala: { n:'Rakiety', rada:1, tell:2.8, r:215, n0:20, dmg:60, dug:0.3, t:'Trzymaj i przeczekaj!' },
  salwa:  { n:'Salwa z bastionu', rada:1, tell:3.2, r:165, n0:16, dmg:52, t:'Trzymaj i przeczekaj!' },      // bije ją mur, nie boss: patrz oblezenie()
};

/* --------------------------------- GRACZ ---------------------------------- */
export const supplyK = side => { let s = 0; for (const u of S.units) if (u.side === side && u.hp > 0 && !u.boss) s++; for (const q of S.kr.q) if (q.side === side && !q.boss) s++; return s; };
export const capK = () => RB.CAP + (S.kr.m.cap || 0) + 2*owned('most') + RB.BUD.kosz[mam('koszary')];
/* CENA zależy też od tego, co poszło przed chwilą: „Taśma” nagradza powtarzanie, „Trójka” różnorodność. */
const trojka = c => { const h = S.kr.hist, n = h.length; return has('mieszanka') && n >= 2 && h[n-1] !== h[n-2] && h[n-1] !== c.type && h[n-2] !== c.type; };
export const costOf = c => Math.round(c.cost*MT('cost', c.type)*(has('tasma') && S.kr.hist[S.kr.hist.length - 1] === c.type ? 1 - RB.TASMA.k*Math.min(RB.TASMA.max, S.kr.pod) : 1)*(trojka(c) ? 0.5 : 1)*(owned('sklad') ? 1 - RB.SKLAD : 1));
/* WEKSEL: czego brakuje w kasie, dopłaca sztab swoją wytrzymałością (ale nie do zera). Zwraca, ile jej zejdzie. */
export const weksel = c => { const br = costOf(c) - S.money; return br > 0 && has('weksel') && c.kind !== 'sup' ? Math.ceil(br*RB.WEKSEL.k) : 0; };
const stacNaWeksel = c => { const w = weksel(c); return w > 0 && S.hq.hp - w > S.hq.maxHp*RB.WEKSEL.min; };
export const rezMax = () => RB.REZ.max + (has('skarbiec') ? 2 : 0);
export const rezK = () => Math.min(rezMax(), Math.floor(S.money/(has('skarbiec') ? RB.REZ.co1 : RB.REZ.co)));      // ile progów rezerwy jest teraz pełnych
export const incomeK = () => (RB.INC + RB.REZ.inc*rezK() + RB.FLAG*SECT.filter(q => q.own === 1).length*M('flag') + 3*owned('sztab') + RB.BUD.raf[mam('rafineria')])*M('inc');
export const cdSpd = c => c.kind === 'sup' ? M('cdS')*(1 + 0.8*owned('wieza')) : M('cdU')*M('cdU:' + c.type);

export function cardBlock(c){
  if (S.state !== 'play' || !S.ready || S.kr.endT > 0) return 'Nie teraz';
  if (bezBudynku(c.id)) return 'Zniszczone: ' + BAZA[zBudynku(c.id)].n;
  if (c.cd > 0) return 'Gotowe za ' + Math.ceil(c.cd/cdSpd(c)) + ' s';
  if (c.kind === 'sup') return '';
  if (S.money < costOf(c) && !stacNaWeksel(c)) return 'Za mało kredytów';
  if (supplyK('p') >= capK()) return 'Na polu mieści się ' + capK() + ' jednostek';
  return '';
}
/* SKĄD WYCHODZĄ POSIŁKI: zawsze z własnej bazy. Do 23.12.2026 wychodziły spod przedostatniego zdobytego punktu, żeby nie
   iść długo; gracz: „jak dla mnie zawsze z bazy jednostki powinny wychodzić”. Drogę skraca teraz marsz: kto nie ma
   wroga w pobliżu (RB.MARSZ.r), idzie dużo szybciej. Po drodze mija własne budynki, więc odbija je z desantu.      */
const outAt = side => side === 'p' ? { x:BASE_R - 18, y:LANE_Y } : { x:S.bastion.x - 46, y:LANE_Y };
function marsz(dt){
  const K = S.kr; if ((K.marT = (K.marT || 0) - dt) > 0) return; K.marT = 0.2;
  for (const u of S.units){ u.mar = !u.boss && !u.zal; if (u.mar) for (const o of S.units) if (o.side !== u.side && o.hp > 0 && Math.abs(o.x - u.x) < (u.nat ? RB.ZBIOR.kol : RB.MARSZ.r)){ u.mar = false; break; }
    const cel = u.mar ? clamp(RB.MARSZ.v/(U[u.type].spd*SPD_MUL*RB.SPD), u.nat ? 0.55 : 0.8, RB.MARSZ.k) : 1; u.mf = (u.mf || 1) + (cel - (u.mf || 1))*0.3; }      // płynnie, bez szarpnięcia
}
export function deploy(i){
  const K = S.kr, c = K.cards[i]; if (!c) return '';
  const why = cardBlock(c); if (why) return why;
  const w = weksel(c), tr = trojka(c); if (w){ S.hq.hp -= w; S.hq.flash = 1; K.hqHit = w; K.weks = (K.weks || 0) + w; }
  S.money = Math.max(0, S.money - costOf(c)); c.cd = tr ? 0 : c.cdMax; c.used++; K.sent++;
  K.pod = K.hist[K.hist.length - 1] === c.type ? K.pod + 1 : 1; if (tr) K.hist = []; else { K.hist.push(c.type); if (K.hist.length > 2) K.hist.shift(); }
  // jedna karta to jedna jednostka; więcej dają tylko umiejętności, i to tyle, ile jest miejsca na polu
  let n = c.n + (M('n:' + cls(c.type)) > 1 && isSoldier(c.type) && c.used % 2 === 0 ? 1 : 0);
  if (has('trzeci') && c.used % 5 === 0) n *= 2;
  n = Math.max(1, Math.min(n, capK() - supplyK('p')));
  const p = outAt('p');
  K.zna[c.type] = (K.zna[c.type] || 0) + VAL[c.type]*n; K.uzyte = K.uzyte || {}; K.uzyte[c.type] = (K.uzyte[c.type] || 0) + VAL[c.type]*n;
  for (let j = 0; j < n; j++) K.q.push({ side:'p', type:c.type, t:j*0.13, vk:c.vk, x:p.x, y:p.y, j, n });
  explode(p.x, p.y, 9, CO.blue, 'puff'); zRadia();
  return '';
}
export function useSupport(i, x, y){
  const K = S.kr, c = K.sup[i]; if (!c) return '';
  const why = cardBlock(c); if (why) return why;
  if (c.aim && x == null){ S.aim = S.aim === c.id ? null : c.id; K.aimI = i; return ''; }
  const p = SUPPORT[c.id], k = c.vk*M('sup');
  p(x, y, k, c); c.cd = c.cdMax; c.used++; S.aim = null;
  if (has('echo')) K.echo.push({ t:RB.ECHO.t, id:c.id, x, y, k:k*RB.ECHO.k, c });
  return '';
}
export function aimK(x, y){ const K = S.kr; return useSupport(K.aimI, clamp(x, BASE_R - 60, BAS_X + 30), clamp(y, roadY(0, x) - 190, roadY(0, x) + 190)); }

const SUPPORT = {
  // ostrzał: co drugi pocisk idzie za celem, bo oddział w marszu wychodził z okręgu i salwa zabijała 1,3 z 2,5 wroga
  nalot(x, y, k){ bombRun('p', x, y, 0.9, k*2.4); say('Nalot w drodze', 'good'); },
  ostrzal(x, y, k){ for (let i = 0; i < 16; i++) S.kr.rain.push({ t:0.7 + i*0.17, x:x + (Math.random()*2 - 1)*88, y:y + (Math.random()*2 - 1)*62, dmg:40*k, za:i % 2 ? { x, y } : null }); S.strikes.push({ kind:'krag', side:'p', x, y, r:92, t:3.5, T:3.5, n:0, ghost:true }); },
  napalm(x, y, k){ S.planes.push({ x:x - 860, y, v:950, side:'p', t:0 }); for (let i = 0; i < 5; i++) S.kr.fires.push({ x:x + (i - 2)*34, y:y + (i % 2 ? 14 : -14), r:46, t:7, wait:0.82 + i*0.06, dps:74*k }); },
  desant(x, y, k, c){ x = Math.min(x, BAS_X - 95); const L = ['inf','rkt', ...(c.lvl > 1 ? ['ogn'] : []), ...(c.lvl > 2 ? ['inf'] : [])];
    const X = clamp(x, BASE_R + 40, S.bastion.x - 190);
    L.forEach((t, i) => S.drops.push({ type:t, x:X + (i % 4)*18 - 27, y:roadY(0, X) + (y - roadY(0, x))*0.6 + ((i/4) | 0)*26 - 13, road:0, t:-i*0.09, vk:k }));
    S.planes.push({ x:X - 820, y, v:900, side:'p', t:0 }); say('Desant w drodze', 'good'); },
  zryw(x, y, k){ S.rally = 12; for (const u of S.units) if (u.side === 'p'){ u.hp = Math.min(u.maxHp, u.hp + u.maxHp*0.75*k); u.flash = 1; } S.shake = Math.max(S.shake, 6); siren(); },
  oslona(x, y, k){ S.kr.shield = Math.max(S.kr.shield, 11*k); for (const u of S.units) if (u.side === 'p') u.flash = 1; boom(0.2); },
  impuls(x, y, k){ for (const u of obok(x, y, 118)){ oglusz(u, 5*Math.min(1.5, k)); if (has('a_obs')) namierz(u); u.hp -= (isSoldier(u.type) ? 25 : 70)*k*razyE(u)*stanK(u); } explode(x, y, 70, CO.blue, 'shock'); boom(0.5, x); S.shake = Math.max(S.shake, 8); },
  zrzut(x, y, k){ S.money += Math.round(90*k); for (const c of S.kr.cards) c.cd = 0; const p = outAt('p'); S.planes.push({ x:p.x - 820, y:p.y, v:900, side:'p', t:0 }); explode(p.x, p.y, 12, CO.blue, 'puff'); say('Zrzut dotarł', 'good'); },
};

/* TRZY ROZKAZY zamiast suwaka: cofnij · trzymaj · naprzód. „Trzymaj” znaczy TUTAJ: linia
   staje tam, gdzie w chwili kliknięcia jest czoło wojska (uwaga gracza z 23.12.2026: wcześniej
   wojsko schodziło do ostatniego zdobytego punktu, więc zatrzymanie było odwrotem). Do
   punktu schodzi się na „Cofnij”: najbliższego zdobytego, który leży wyraźnie za czołem.   */
export const STAN = [ { n:'Cofnij', ico:'cofnij', d:'Wojsko schodzi z ognia, a za linią się leczy.' }, { n:'Trzymaj', ico:'trzymaj', d:'Wojsko staje tam, gdzie jest, okopuje się i dostaje o 26% mniej obrażeń.' }, { n:'Naprzód', ico:'naprzod', d:'Wojsko naciera. Po odpartym szturmie bije o 35% mocniej.' } ];
export function setStanceK(i){ const K = S.kr; if (!K || K.stance === i) return; if (has('musztra') && K.t - K.stT >= RB.MUSZTRA.po) K.muszT = RB.MUSZTRA.t; K.stT = K.t; K.stance = i; K.czolo = i < 2 ? czolo() : null; setLine(); }
// czoło wojska: nie pojedynczy łazik, który wyrwał się do przodu, tylko miejsce, gdzie idzie pierwsza grupa
function czolo(){ const L = S.units.filter(u => u.side === 'p' && u.hp > 0 && !u.air).map(u => u.x).sort((a, b) => b - a); return L.length ? Math.max(BASE_R + 50, L[Math.min(L.length - 1, Math.floor(L.length*0.15))] + 8) : null; }
function setLine(){
  const K = S.kr, L = SECT.slice().sort((a, b) => a.x - b.x); let k = 0;
  while (k < L.length && L[k].own === 1) k++;
  const at = i => i < 0 ? BASE_R + 50 : L[i].x + 34;
  if (K.stance === 2) K.lineX = BAS_X - 80;                       // przedpole murów: dalej idzie tylko ten, kto ma w co strzelać
  else if (K.stance === 1) K.lineX = Math.min(K.czolo == null ? at(k - 1) : K.czolo, S.bastion.target && !(K.salP > 0) ? BAS_X - MUR_X - RB_BAS.range - 60 : BAS_X);      // nikt nie stoi bezczynnie pod działami bastionu, ale pod salwą okopuje się tam, gdzie jest
  else { let i = k - 1; while (i >= 0 && K.czolo != null && at(i) > K.czolo - 90) i--; K.lineX = K.czolo == null ? at(i) : Math.max(at(i), K.czolo - 260); }      // jeden odwrót nie oddaje całego odcinka drogi
}

/* DOKĄD WOLNO TEMU ŻOŁNIERZOWI. „Naprzód” idzie od punktu do punktu: kto dojdzie do niezajętego, staje i go
   bierze, a dopiero potem rusza dalej. Bez tego łaziki mijały ostatni punkt i ginęły same pod murem, a działo
   dalej biło w sztab. Nikt się nie cofa: liczy się pierwszy niezajęty punkt PRZED nim.                     */
export function krLinia(u){
  const K = S.kr; if (K.stance !== 2) return K.lineX;
  let x = K.lineX; for (const q of SECT) if (q.own !== 1 && !q.spal && q.x + 44 > u.x - 12 && q.x + 44 < x) x = q.x + 44;
  return x;
}

/* -------------------------------- KROK ------------------------------------ */
export function runTick(dt){
  const K = S.kr; S.wave = 1;                                     // reszta silnika pyta „czy już się zaczęło"
  if (K.nauka && !K.sent) return;                                 // pierwsza bitwa w życiu gracza czeka, aż wyśle pierwszy oddział
  K.t += dt;
  if (K.endT > 0){ K.endT -= dt; if (K.endT <= 0) K.won = true; }
  S.money = Math.min(999, S.money + incomeK()*dt);
  for (const c of K.cards) if (c.cd > 0) c.cd = Math.max(0, c.cd - dt*cdSpd(c));
  for (const c of K.sup) if (c.cd > 0){ c.cd = Math.max(0, c.cd - dt*cdSpd(c)); if (!c.cd){ say('Gotowe: ' + c.n, 'good'); sygnal('gotowe'); } }
  if (K.shield > 0) K.shield -= dt;
  { const z = 0.5**(dt/RB.ZNA.pam); for (const t in K.zna) K.zna[t] *= z; }
  if (S.bastion.shield > 0) S.bastion.shield = Math.max(0, S.bastion.shield - dt);      // bramy zamknięte na RB.MUR.oslona sekund; bez tego osłona z pierwszego progu trwała do końca bitwy
  if (K.odwet > 0) K.odwet -= dt;
  rozkazy(dt); stany(dt); cios(dt); celTick();
  if (has('naprawa')) S.hq.hp = Math.min(S.hq.maxHp, S.hq.hp + dt*0.5);
  flags(dt); setLine(); batteries(dt); marsz(dt); dywersja(dt); umocnienia(dt);
  if (!K.endT){ director(dt); dowodca(dt); kontruderzenie(dt); dziala(dt); dzialobitnia(dt); odwody(); oblezenie(dt); }
  /* OSTATNIA LINIA: gdy sztab straci w tej bitwie trzecią część siebie, raz strzela
     wszystkim, co ma. Przegrana ma boleć, ale jedno zachwianie nie kończy wyprawy. */
  if (!K.last && S.hq.hp > 0 && S.hq.hp < K.hq0*0.66){ K.last = true; S.money += 90; S.waveFlash = { title:'Ostatnia linia', sub:'Sztab odrzuca atak. +90 kredytów' }; siren(); boom(1); S.shake = 22;
    for (const u of S.units) if (u.side === 'e' && u.x < BASE_R + 420){ u.hp -= u.boss ? 200 : 130*razy(u); u.x += u.boss ? 0 : 46; u.stunT = 1.6; } for (let i = 0; i < 9; i++) explode(BASE_R + 40 + i*42, LANE_Y + (i % 3 - 1)*60, 34, CO.warn); for (const c of K.cards) c.cd = 0; }
  // wejścia na pole: jeden po drugim, każdy na swoje miejsce w szyku
  for (let i = 0; i < K.q.length; i++){ const q = K.q[i]; q.t -= dt; if (q.t > 0) continue;
    const u = spawn(q.type, q.side, q.x + (Math.random()*16 - 8), q.y + (Math.random()*30 - 15), 0, null, q.vk || 1);
    if (q.gar){ u.zal = K.gar; u.zx = q.gar; } if (q.nat) u.nat = 1; if (q.wzm) u.wzm = q.wzm; if (q.szt){ u.szt = q.szt; naMiny(u); }
    if (q.side === 'p') u.lvl = clamp(1 + Math.round(((q.vk || 1) - 1)/RB.LVK), 1, 3);      // poziom karty: scena rysuje go na żołnierzu
    if (q.back) u.back = 1;
    if (q.boss){ u.boss = q.boss; u.sc = q.boss.sc; u.maxHp = u.hp = Math.round(u.hp*q.boss.hp); u.vk = q.boss.dmg; u.slot = 0; K.boss = { u, def:q.boss, dead:false, cd:RB.CIOS.first, i:0, open:0 }; }
    if (q.elite){ u.elite = true; u.maxHp = u.hp = Math.round(u.hp*1.5); u.sc = 1.18; }
    K.q.splice(i--, 1); }
  // deszcz pocisków i napalm
  for (let i = K.rain.length - 1; i >= 0; i--){ const r = K.rain[i]; r.t -= dt; if (r.t > 0) continue; if (r.za){ const L = obok(r.za.x, r.za.y, 150); if (L.length){ const o = L[Math.random()*L.length | 0]; r.x = o.x + Math.random()*24 - 12; r.y = o.y + Math.random()*24 - 12; } } if (r.e) hitNas(r.x, r.y, 40, r.dmg); else hitArea(r.x, r.y, 36, r.dmg, 5); explode(r.x, r.y, 20, CO.warn); boom(0.22, r.x); S.shake = Math.max(S.shake, 4); K.rain.splice(i, 1); }
  for (let i = K.fires.length - 1; i >= 0; i--){ const f = K.fires[i]; if (f.wait > 0){ f.wait -= dt; if (f.wait <= 0){ explode(f.x, f.y, 24, CO.warn); boom(0.3, f.x); } continue; }
    f.t -= dt; for (const u of S.units) if (u.side === 'e' && !u.air && Math.hypot(u.x - f.x, u.y - f.y) < f.r){ u.hp -= f.dps*dt*razyE(u)*stanK(u); podpal(u); if (has('a_obs')) namierz(u); } if (f.t <= 0) K.fires.splice(i, 1); }
  if (K.boss && !K.boss.dead && K.boss.u.hp <= 0){ K.boss.dead = true; S.shake = 26; for (let i = 0; i < 5; i++) explode(K.boss.u.x + Math.random()*70 - 35, K.boss.u.y + Math.random()*50 - 25, 46, CO.warn); boom(1); triumph(K.boss.def.n + ' ROZBITY'); }
  if (K.spec.kind === 'obrona' && !K.endT && K.t >= K.spec.T) triumph('POZYCJA UTRZYMANA');
}
/* ILE NAPRAWDĘ JEST WARTA JEDNOSTKA: cena razy pierwiastek z tego, ile razy ma więcej zdrowia i ognia od zwykłej. Dowódca liczył wcześniej
   same ceny, więc piechura na poziomie III z trofeami brał za zwykłego i ruszał na dwa razy silniejszych od siebie. */
const mocU = u => (VAL[u.type] || 0)*Math.max(0, u.hp)/u.maxHp*Math.sqrt(Math.max(0.05, u.maxHp/(U[u.type].hp*kr1(u.type)*bz('hp', u.type))*(u.type === 'med' ? 1 : krOut(u)/(kr1(u.type)*bz('dmg', u.type))*krRate(u))));
/* Obie siły na polu (bez załóg punktów): dla laboratorium. */
export function sily(){ let p = 0, e = 0, nat = 0; for (const u of S.units) if (u.hp > 0 && U[u.type] && u.type !== 'med'){ if (u.side === 'p') p += mocU(u); else if (wPolu(u)){ e += mocU(u); if (u.nat) nat += mocU(u); } } return { p, e, nat }; }
const mocE = t => (VAL[t] || 0)*Math.sqrt(S.kr.eHp*S.kr.eDmg);
/* KONTRUDERZENIE i rozbita grupa: patrz RB.KU. K.pula — odwody wroga w kredytach, K.ku — zapowiedziane uderzenie { t, L, vk, n }. */
const kuGra = () => wprawa(S.kr.spec) > 0 && S.kr.spec.kind !== 'boss';
const doPuli = v => { const K = S.kr; if (kuGra()) K.pula = Math.max(0, K.pula + (v > 0 ? v*RB.KU.gas**(K.kuN || 0) : v)); };
function kontruderzenie(dt){
  const K = S.kr, P = RB.KU, E = Math.sqrt(K.eHp*K.eDmg); if (!wprawa(K.spec)) return;
  doPuli((P.baza + K.d*0.1)*dt); if (K.ku){ if ((K.ku.t -= dt) <= 0) uderzaj(); return; }
  if ((K.kuT = (K.kuT || 0) - dt) > 0) return; K.kuT = 0.5;
  let p = 0, g = 0; for (const u of S.units) if (u.hp > 0 && U[u.type]){ if (u.side === 'p') p += mocU(u); else if (wPolu(u)) g += mocU(u); }
  K.szP = Math.max(K.szP || 0, p);
  if (K.szP >= P.min*E && p <= K.szP*P.reszta) return rozbici(p);
  if (!kuGra() || K.t < P.od || K.t - (K.kuOst ?? -99) < P.co || p < P.min*E || K.cios) return;
  const chce = p*(P.k + P.kd*K.d - P.kw*wet(K.spec)); K.kuP = clamp((K.pula*E + g*0.7)/chce, 0, 1); if (K.kuP < 1) return;
  const bank = Math.min(K.pula, chce/E), L = []; let left = bank; while (L.length < P.ile && left > 22){ const t = pickE(left, L, P.kontra); L.push(t); left -= VAL[t]; } if (L.length < 4) return;
  const war = L.reduce((s, t) => s + VAL[t], 0), n = {}; for (const t of L) n[t] = (n[t] || 0) + 1;
  K.pula = Math.max(0, K.pula - bank); K.kuP = 0; K.kuN = (K.kuN || 0) + 1; K.kuOst = K.t + P.tell;
  K.ku = { t:P.tell, L, vk:clamp(bank/war, 1, 2), n:Object.entries(n).sort((a, b) => b[1]*VAL[b[0]] - a[1]*VAL[a[0]]) };
  S.waveFlash = { title:'Kontruderzenie', sub:'Ściągnęli odwody: ' + L.length + '. Wyjdą razem za ' + P.tell + ' s', zly:1 }; siren();
}
function uderzaj(){
  const K = S.kr, { L, vk } = K.ku, p = outAt('e'), G = S.units.filter(krStoi), id = K.sztN + 1, mur = K.mur.length < RB.ZBIOR.szt ? 0 : K.mur.length; K.ku = null; wypad(); ruszaj(G, true); K.sztN = Math.max(K.sztN, id);
  const szt = K.sztN; for (const u of G) u.szt = szt; L.forEach((t, i) => K.q.push({ side:'e', type:t, t:i*0.16, x:p.x, y:p.y, vk, nat:1, szt, elite:vk > 1.25 && i % 3 === 0 }));
  K.szt = { id:szt, all:L.length + G.length + mur, dead:0 }; K.warned = true; S.waveFlash = { title:'Kontruderzenie', sub:'Ruszyli razem: ' + (L.length + G.length + mur) + '. „Trzymaj” okopie wojsko.' }; siren(); S.shake = Math.max(S.shake, 10);
}
function rozbici(p){
  const K = S.kr, P = RB.KU; K.szP = p; K.pula = 0; K.rozb = (K.rozb || 0) + 1; S.money = Math.min(999, S.money + P.kr); for (const c of K.cards) c.cd = 0;
  S.waveFlash = { title:'Grupa rozbita', sub:'Ze sztabu: +' + P.kr + ' kredytów i gotowe karty', zly:1 }; sygnal('stracone'); S.shake = Math.max(S.shake, 12);
}
/* DOWÓDCA WROGA: 1 zbiera siły i trzyma linię, 2 atakuje. Kto dostał rozkaz ataku (`nat`), idzie; reszta stoi na linii (`lin`)
   albo na zbiórce. Boss i ci z desantu idą zawsze, załogi punktów nigdy.                                                    */
const wPolu = u => u.side === 'e' && u.hp > 0 && !u.boss && !u.zal && !u.tyl;
export const krStoi = u => wPolu(u) && !u.nat;
export const krLiniaE = u => (u.lin ? S.kr.eLine : S.kr.zbX) + (u.hD == null ? (u.hD = (U[u.type].range > 200 ? 70 : isSoldier(u.type) ? 24 : 0) + Math.random()*46) : u.hD);      // strzelcy z daleka stoją z tyłu
const eCap = () => Math.min(RB.E_CAP[2], Math.floor(RB.E_CAP[0] + RB.E_CAP[1]*S.kr.spec.depth)) + (wbud('koszary') ? RB.WB.kosz[0] : 0);
/* Co widać z tej grupy na pasku i na polu: skład, ile sztuk, jak blisko rozkazu do ataku (k: 0–1) i gdzie stoi (x; za murem: mur). */
function pokazZbiorke(L, k, x, mur){ const K = S.kr; if (L.length < 2){ K.zb = null; return; } const n = {}; for (const t of L) n[t] = (n[t] || 0) + 1;
  const lista = Object.entries(n).sort((a, b) => b[1]*VAL[b[0]] - a[1]*VAL[a[0]]); K.zb = { lista, klucz:(mur ? 'm' : 'z') + lista.join(), n:L.length, k:clamp(k, 0, 1), x, mur }; }
function odwolaj(){ const K = S.kr; K.eSt = 1; K.eStT = 0; for (const u of S.units) if (u.nat && !u.boss){ u.nat = 0; u.szt = 0; } }
function ruszaj(G, cicho){
  const K = S.kr, Z = RB.ZBIOR; K.eSt = 2; K.eStT = 0; K.rew = 0; K.zbT = 0; K.zew = 0; if (!K.mur.length) K.zb = null; for (const u of G){ u.nat = 1; u.lin = 0; u.dug = 0; }
  if (cicho || G.length < Z.szt){ if (!cicho && G.length > 1) say('Wróg rusza do ataku', 'bad'); return; }
  K.szt = { id:++K.sztN, all:G.length, dead:0 }; K.warned = true;
  for (const u of G){ u.szt = K.sztN; naMiny(u); }
  S.waveFlash = { title:'Szturm', sub:'Ruszyli razem: ' + G.length + '. „Trzymaj” okopie wojsko.' }; say('Wróg rusza do szturmu', 'bad'); siren();
}
const naMiny = u => { if (has('miny')){ oglusz(u, 2.5); u.hp -= u.maxHp*0.35; explode(u.x, u.y, 14, CO.warn); } };
/* WYPAD ZZA MURU: wszystko, co czekało w środku, wychodzi naraz. */
function wypad(){
  const K = S.kr, L = K.mur; if (!L.length) return; K.mur = []; K.murT = 0; K.zew = 0; K.rew = 0; K.eSt = 2; K.eStT = 0; const p = outAt('e'); let szt = 0;
  if (L.length >= RB.ZBIOR.szt){ szt = ++K.sztN; K.szt = { id:szt, all:L.length, dead:0 }; K.warned = true; S.waveFlash = { title:'Wypad z bastionu', sub:'Wychodzą razem: ' + L.length + '. „Trzymaj” okopie wojsko.' }; siren(); }
  L.forEach((q, i) => K.q.push({ ...q, t:i*0.16, x:p.x, y:p.y, nat:1, szt })); say('Wypad z bastionu', 'bad');
}
function dowodca(dt){
  const K = S.kr, W = RB.WROG, Z = RB.ZBIOR, obr = K.spec.kind === 'obrona'; K.eStT += dt; if (K.zew > 0) K.zew = Math.max(0.01, K.zew - dt); if (K.rew) K.rewT += dt; if (K.zbN) K.zbT += dt;
  if ((K.eT -= dt) > 0) return; K.eT = 0.4;
  // linia: najdalej wysunięty punkt, do którego mają drogę od bastionu; punkt odbity z desantu za naszymi plecami to nie linia
  let q = null, q2 = null; for (const o of SECT.slice().sort((a, b) => b.x - a.x)){ if (o.spal) continue; if (o.own !== -1) break; q2 = q; q = o; }
  if (q !== K.eQ){ K.eQ = q; for (const u of S.units) u.lin = 0; }
  K.eLine = q ? q.x - 6 : BAS_X - W.mur;
  if (K.boss && !K.boss.dead){ K.eSt = 2; K.zb = null; for (const u of S.units) if (krStoi(u)) u.nat = 1; return; }
  let p = 0, a = 0, szt = 0, czolo = 0; const G = [];
  for (const u of S.units) if (u.hp > 0){ const v = U[u.type] ? mocU(u) : 0; if (u.side === 'p'){ p += v; czolo = Math.max(czolo, u.x); } else if (wPolu(u) && u.nat){ a += v; if (u.szt) szt++; } }
  const ogien = czolo > K.eLine - Z.r;
  K.brama = czolo > BAS_X - Z.brama;
  if (K.mur.length){ K.murT += 0.4; const m = K.mur.reduce((n, q) => n + mocE(q.type), 0); if (!K.brama || m + a >= p*Z.atak || K.murT > Z.murT || polemE() >= eCap()) wypad(); }
  if (!K.rew) K.zbX = !ogien ? K.eLine : q ? Math.min(q2 ? Math.max((q.x + q2.x)/2, q.x + Z.za) : q.x + Z.za, BAS_X - 100) : K.eLine;      // po stracie punktu stoją, gdzie stali: zaraz po niego idą
  let g = 0; for (const u of S.units) if (krStoi(u)){ if (!ogien && Math.abs(u.x - K.eLine) < 130) u.lin = 1; if (u.x < K.zbX + 190){ G.push(u); g += mocU(u); } }
  K.zbN = G.length; if (!G.length) K.zbT = 0;
  const czekaj = obr ? Z.obrona : Z.czekaj, doA = m => m/Math.max(1, p*Z.atak);
  if (K.mur.length) pokazZbiorke(K.mur.map(q => q.type), Math.max(doA(K.mur.reduce((n, q) => n + mocE(q.type), 0) + a), K.murT/Z.murT), BAS_X, true); else pokazZbiorke(G.map(u => u.type), Math.max(doA(g), K.zbT/czekaj), K.zbX + 20, false);
  if (K.eSt === 2 && K.eStT > (szt ? 1e9 : a > 0 ? W.min : 1) && a < p*W.sila) odwolaj();
  if (!G.length) return;
  const wzm = K.zew > 0 ? S.units.filter(u => krStoi(u) && u.wzm === K.eN) : [], doszli = K.zew > 0 && (K.zew < 0.1 || (K.zew < Z.zew - 2 && wzm.every(u => u.x < K.zbX + 190)));
  if ((!q && ogien) || czolo > K.zbX - Z.przy) return ruszaj(G, !q);                        // weszliśmy na zbiórkę albo pod mury: biją się wszyscy, bez rozkazu
  if (K.eStT < 4) return;
  if (K.rew && K.rewT > Z.rew) K.rew = 0; if (doszli) K.zew = 0;
  if (((doszli || K.rew) && g >= p*Z.ile) || (G.length >= Z.min && (g >= p*Z.atak || K.zbT > czekaj || polemE() >= eCap()))) ruszaj(G);
}
/* Co robią rozkazy z tymi, którzy już stoją na polu (reszta jest w krOut, krSpd i krTake). */
function rozkazy(dt){
  const K = S.kr, h = RB.COFNIJ.heal*dt, T = RB.TRZYMAJ;
  if ((K.pomT = (K.pomT || 0) - dt) <= 0){ K.pomT = 0.3; for (const u of S.units) if (u.bity > T.pam - 0.4) for (const o of S.units) if (o.side === u.side && !(o.bity > 1) && Math.abs(o.x - u.x) < T.r) o.bity = 1; }      // sąsiad trafionego też rusza
  for (const u of S.units) if (u.bity > 0) u.bity -= dt;
  for (const u of S.units) if (u.side === 'p'){
    u.dug = (K.stance === 1 || (u.type === 'tank' && spc('tank') === 1)) && !(u.moveT > 0) ? Math.min(3, (u.dug || 0) + dt) : 0;
    if (K.stance === 0 && u.x <= K.lineX + 40 && u.hp < u.maxHp && !(u.fireT > 0)){ u.hp = Math.min(u.maxHp, u.hp + u.maxHp*h); u.healT = 0.2; }
  } else if (!u.zal) u.dug = krStoi(u) && !(u.moveT > 0) ? Math.min(3, (u.dug || 0) + dt) : 0;
}
/* Ciosy bossa: patrz CIOS. K.cios = { id, x, y, t } od zapowiedzi do uderzenia. */
function cios(dt){
  const K = S.kr, b = K.boss, P = RB.CIOS; if (!b || b.dead || K.endT){ if (K.endT || !(K.cios && K.cios.mur)) K.cios = null; return; }
  const u = b.u; if (b.open > 0) b.open -= dt;
  if (b.dash > 0){ b.dash -= dt; const y0 = roadY(0, u.x); u.x -= 330*dt; u.y += roadY(0, u.x) - y0; }
  if (K.cios){ const c = K.cios, D = CIOS[c.id]; c.t -= dt; u.wind = 0.1; if (c.t <= 0){ K.cios = null; uderz(c, D); } return; }
  if (!b.def.cios || (b.cd -= dt) > 0) return;
  const id = b.def.cios[b.i % b.def.cios.length], D = CIOS[id], nasi = S.units.filter(o => o.side === 'p' && o.hp > 0 && Math.abs(o.x - u.x) < 260);
  if (!nasi.length || (K.plan && K.plan.big && K.ePulse < 9)){ b.cd = 0.5; return; }      // nie bije w puste pole ani w tę samą chwilę, co zapowiedź szturmu
  let x = u.x - 78, y = u.y; if (id === 'nawala'){ x = y = 0; for (const o of nasi){ x += o.x/nasi.length; y += o.y/nasi.length; } }
  b.i++; b.cd = P.co; K.cios = { id, x, y, r:D.r, t:D.tell, rada:D.rada };
  S.strikes.push({ kind:'krag', side:'e', x, y, r:D.r, t:D.tell, T:D.tell, n:0, ghost:true, cios:id });
  S.waveFlash = { title:b.def.n + ': ' + D.n.toLowerCase(), sub:D.t, zly:1 }; sygnal('alarm'); S.shake = Math.max(S.shake, 6);
}
function uderz(c, D){
  const K = S.kr, b = K.boss, w = S.units.filter(o => o.side === 'p' && o.hp > 0 && Math.hypot(o.x - c.x, o.y - c.y) < D.r); let dobrze;
  const moc = K.eDmg*(0.65 + 0.2*K.spec.bi);                       // pierwszy boss uczy odpowiadać, trzeci za brak odpowiedzi karze
  if (c.id === 'szarza'){
    for (const o of w){ dmgTo(o, D.dmg*(U[o.type].arm ? 1.25 : 1)*razy(o)*moc, null, true); o.stunT = Math.max(o.stunT || 0, D.stun); }
    b.dash = 0.3; explode(c.x, c.y, D.r*0.8, CO.warn, 'shock'); boom(0.8, c.x); S.shake = Math.max(S.shake, 18); dobrze = w.length <= 1;
  } else {
    for (let i = 0; i < D.n0; i++) K.rain.push({ e:1, t:0.1 + i*0.12, x:c.x + (Math.random()*2 - 1)*D.r*0.85, y:c.y + (Math.random()*2 - 1)*D.r*0.4, dmg:D.dmg*moc });
    boom(0.5, c.x); S.shake = Math.max(S.shake, 9); dobrze = w.length > 0 && w.filter(okopany).length >= w.length*0.6;
  }
  if (dobrze){ b.open = RB.CIOS.openT; b.ile = (b.ile || 0) + 1; S.waveFlash = { title:b.def.n + ' odsłonięty', sub:'Teraz bierze dużo więcej obrażeń. Naprzód!' }; sygnal('zdobyte'); }
}
/* DZIAŁA PRZY PUNKTACH. Sztab ostrzeliwuje każdy punkt, który trzyma wróg: przy nim stoi czerwone
   działo, nad nim odlicza zegar. Gdy przy punkcie stoi nasze wojsko, działo milczy, a po odbiciu
   znika. Wcześniej rakiety leciały z bastionu przez całą mapę i nie dało się na to nic poradzić
   („dlaczego bastion strzela do bazy”, 23.12.2026). Bastion bije teraz tylko pod swoimi murami. */
export const dzialoXY = q => ({ x:q.x + 40, y:roadY(0, q.x + 40) + roadHalf(q.x + 40)*0.8 });
function dziala(dt){
  const K = S.kr, A = RB.DZIALA;
  for (const q of SECT){
    if (q.own !== -1){ K.dz[q.x] = null; continue; }
    if (K.dz[q.x] == null){ K.dz[q.x] = A.first + Math.random()*4; celuj(q); }
    if (q.nasi > 0 || (K.dz[q.x] -= dt) > 0) continue;
    const { x, y } = dzialoXY(q), b = K.dzB[q.x] && K.dzB[q.x].hp > 0 ? K.dzB[q.x] : null, C = b || S.hq, k = wbud('bateria') ? RB.WB.bat : 1; q.strz = 1;
    K.dz[q.x] = A.every; const p = { x:x - 14, y, x0:x - 14, y0:y, tx:C.x, ty:C.y, tgt:null, spd:(x - C.x)/A.fly, side:'e', src:'arty', dmg:0, arc:1, sztab:1, g:b ? 2 : 1.5 };
    K.shots.push({ t:A.fly, T:A.fly, d:(A.dmg + K.spec.depth*A.vk)*k, b, k:b && k > 1 ? 1.2 : 1, p, z:straci() }); S.projs.push(p); strzal('arty', x); boom(0.14, x); celuj(q);
  }
  pociski(dt);
}
/* Ile naszej siły stoi na polu: w kredytach, z poziomami kart i tym, co zostało z pasków życia. */
const naszaSila = () => { let p = 0; for (const u of S.units) if (u.side === 'p' && u.hp > 0) p += (VAL[u.type] || 0)*(u.vk > 1 ? u.vk : 1)*u.hp/u.maxHp; return p; };
/* Obrońcy murów: garnizon i odwody. Mają własne miejsca, ponad limit pola, i chętniej niż zwykły rzut kontrują to, co przyprowadziliśmy. */
function obroncy(O, k){ const out = []; let left = (O.bank + S.kr.d*O.vk + O.cz*naszaSila())*k; const ile = O.ile + (S.kr.d/8 | 0); while (out.length < ile && (!out.length || left > 22)){ const t = pickE(left, out, RB.OBL.kontra); out.push(t); left -= VAL[t]; } return out; }
function odwody(){
  const K = S.kr, b = S.bastion, P = RB.ODWODY; if (!b.target || K.odw >= P.length || b.hp > b.maxHp*P[K.odw]) return;
  K.odw++; wypad(); b.shield = RB.MUR.oslona; explode(b.x - 30, b.y, 50, CO.red); boom(0.7, b.x); const L = obroncy(RB.ODW, M('odw')*garM(K.spec)); wyjdzE(L, true, 0, 1);
  S.waveFlash = { title:'Odwody', sub:'Bastion zamyka bramy na ' + RB.MUR.oslona + ' s. Atakują: ' + L.length }; siren(); S.shake = Math.max(S.shake, 10);
}
function naMury(L){ const K = S.kr, X = K.gar.x, p = outAt('e'); L.forEach((t, i) => K.q.push({ side:'e', type:t, t:i*0.22, x:p.x, y:p.y + (i % 3 - 1)*46, gar:X + (U[t].range > 200 ? 62 : isSoldier(t) ? 0 : 26) + (i % 2)*16, elite:!i && t !== 'inf' && t !== 'rkt' })); }
/* DZIAŁO BASTIONU: odkąd padł ostatni punkt, w sztab bije sam mur. Reguła ta sama, co przy punktach: milczy, póki nasi stoją pod nim. */
function dzialoMuru(dt){
  const K = S.kr, H = RB.OBL.hq, b = S.bastion; K.murN = 0; for (const u of S.units) if (u.side === 'p' && u.hp > 0 && !u.air && u.x > BAS_X - H.r) K.murN++;
  if (!wprawa(K.spec)) return; if (SECT.some(q => q.own === -1 && !q.spal)){ K.dzM = null; return; }      // odbity punkt ma swoje działo, mur wtedy nie strzela
  K.dzM ??= H.first; if (K.murN || (K.dzM -= dt) > 0) return;
  K.dzM = H.every; const fly = RB.DZIALA.fly*1.15, x = b.x - MUR_X, p = { x, y:b.y, x0:x, y0:b.y, tx:S.hq.x, ty:S.hq.y, tgt:null, spd:(x - S.hq.x)/fly, side:'e', src:'arty', dmg:0, arc:1, sztab:1, g:2 };
  K.shots.push({ t:fly, T:fly, d:(H.dmg + K.spec.depth*H.vk)*garM(K.spec), p, z:straci() }); S.projs.push(p); explode(x, b.y, 26, CO.warn); strzal('arty', x); boom(0.4, x); S.shake = Math.max(S.shake, 5);
}
/* OBLĘŻENIE: patrz RB.OBL. K.gar — punkt, którego pilnuje garnizon (taki sam jak punkt przy drodze, tylko nie do zdobycia). */
function oblezenie(dt){
  const K = S.kr, O = RB.OBL, b = S.bastion, D = CIOS.salwa; if (!b.target || b.dead || K.spec.kind === 'boss' || K.spec.kind === 'obrona') return;
  if (K.salP > 0) K.salP -= dt;
  if (K.gar) dzialoMuru(dt);
  if (!K.gar){ if (!K.brama || SECT.some(q => q.own === -1 && !q.spal && q.x > BAS_X - O.zasieg)) return;
    K.gar = { x:BAS_X - O.linia, own:-1 }; K.garT = K.t; K.salT = O.first; K.kof = 0; const L = obroncy(O, garM(K.spec)); K.garN = L.length; naMury(L);
    S.waveFlash = { title:'Obrona murów', sub:wprawa(K.spec) ? 'Garnizon: ' + L.length + '. Stój pod murem, a działo bastionu milczy.' : 'Garnizon okopuje się przed bastionem: ' + L.length }; say('Garnizon wychodzi bronić bastionu', 'bad'); siren(); return; }
  /* KONTROFENSYWA: oblężenie, które się załamało, kosztuje. Kto stracił pod murem całe czoło, ten zaraz broni zdobytych punktów. */
  let pod = 0; for (const u of S.units) if (u.side === 'p' && u.hp > 0 && u.x > BAS_X - O.zasieg) pod++;
  if (pod >= O.min) K.podM = 1; K.podT = pod ? 0 : (K.podT || 0) + dt;
  if (K.podM && K.podT > RB.KOF.po && K.kof < RB.KOF.max && wprawa(K.spec)){ K.podM = 0; K.kof++; K.salT = O.first; wypad(); const L = obroncy(RB.KOF, garM(K.spec)), id = ++K.sztN, p = outAt('e'); L.forEach((t, i) => K.q.push({ side:'e', type:t, t:i*0.2, x:p.x, y:p.y, nat:1, szt:id, elite:!i && t !== 'inf' && t !== 'rkt' })); K.szt = { id, all:L.length, dead:0 }; K.warned = true;
    let g = 0; for (const u of S.units) if (u.zal === K.gar && u.hp > 0) g++; const br = Math.ceil(K.garN*RB.KOF.uzup) - g; if (br > 0) naMury(obroncy({ ...O, ile:br }, garM(K.spec)));
    S.waveFlash = { title:'Kontrofensywa', sub:'Oblężenie odparte. Idą po Twoje punkty: ' + L.length }; say('Wróg rusza do kontrofensywy', 'bad'); siren(); return; }
  if (!wprawa(K.spec)) return;                                    // pierwsza bitwa w życiu: garnizon tak, salwy jeszcze nie
  if (K.cios){ const c = K.cios; if ((c.t -= dt) > 0) return; K.cios = null; b.ax = c.x; b.ay = c.y;
    for (const s of [-1, 1]) explode(b.x - MUR_X, b.y + s*110, 22, CO.warn); strzal('arty', b.x); boom(0.5, b.x); S.shake = Math.max(S.shake, 8);
    for (let i = 0; i < D.n0; i++) K.rain.push({ e:1, t:0.25 + i*0.1, x:c.x + (Math.random()*2 - 1)*D.r*0.85, y:c.y + (Math.random()*2 - 1)*D.r*0.45, dmg:D.dmg*K.eDmg }); return; }
  if (b.shield > 0 || (K.salT -= dt) > 0) return;
  const L = S.units.filter(u => u.side === 'p' && u.hp > 0 && !u.air && u.x > BAS_X - O.zasieg); if (L.length < O.min){ K.salT = 1; return; }
  let G = []; for (const u of L){ const A = L.filter(o => Math.hypot(o.x - u.x, o.y - u.y) < D.r*0.7); if (A.length > G.length) G = A; }
  const x = G.reduce((s, u) => s + u.x, 0)/G.length, y = G.reduce((s, u) => s + u.y, 0)/G.length; K.salT = O.co; K.salP = D.tell + 2.2;
  K.cios = { id:'salwa', mur:1, x, y, r:D.r, t:D.tell, rada:D.rada }; S.strikes.push({ kind:'krag', side:'e', x, y, r:D.r, t:D.tell, T:D.tell, n:0, ghost:true, cios:'salwa' }); say(D.n + '. ' + D.t, 'bad'); sygnal('alarm');
}
function hitArea(x, y, r, dmg, max){
  let n = 0; for (const u of S.units) if (u.side === 'e' && Math.hypot(u.x - x, u.y - y) < r && n < max){ n++; u.hp -= dmg*(U[u.type].arm ? 0.8 : 1)*razyE(u)*stanK(u); u.flash = 1; if (has('a_obs')) namierz(u); }
  if (!S.bastion.dead && S.bastion.target && distTo({ x, y }, S.bastion) < r) S.bastion.hp -= wMur(dmg*0.6*crackK()*M('siege'));
}
function hitNas(x, y, r, dmg){ let n = 0; for (const u of S.units) if (u.side === 'p' && u.hp > 0 && n < 5 && Math.hypot(u.x - x, u.y - y) < r){ n++; dmgTo(u, dmg*razy(u)*(okopany(u) ? CIOS.nawala.dug/RB.TRZYMAJ.k : 1), null, true); } }
/* KONIEC BITWY MA CHWILĘ DLA SIEBIE: czas zwalnia, resztka wroga pada, a dopiero
   potem przychodzi ekran nagrody.                                              */
export function triumph(txt){
  const K = S.kr; if (K.endT) return; K.endT = 1.5; K.endTxt = txt; S.slow = 0.42; S.aim = null;
  S.waveFlash = { title:txt, sub:'' }; sygnal('wygrana'); K.q = K.q.filter(q => q.side === 'p');
  for (const u of S.units) if (u.side === 'e') u.doom = 0.1 + Math.random()*1.1;
}

/* PUNKTY: kto stoi sam, ten przejmuje; im więcej nas, tym szybciej (do ×2). */
function flags(dt){
  for (const q of SECT){
    if (q.spal){ q.nasi = 0; continue; }
    let p = 0, e = 0;
    for (const u of S.units) if (u.hp > 0 && !u.air && Math.abs(u.x - q.x) < CAP_R*0.72) u.side === 'p' ? p++ : e++;
    q.nasi = p;
    const N = RB.CAP_N, ile = n => clamp(N[0] + n*N[1], N[2], N[3]), v = RB.CAP_RATE*dt*(p && !e ? ile(p)*M('capt') : e && !p ? -ile(e)*(q.um ? RB.WYBOR.opor : 1) : 0);
    if (q.own === -1 && p && !q.ods && q.cap > -100 + 100*RB.ODSIECZ.od) odsiecz(q);
    q.cap = clamp(q.cap + v, -100, 100);
    const o = q.cap >= 100 ? 1 : q.cap <= -100 ? -1 : (q.own === 1 && q.cap > 0) || (q.own === -1 && q.cap < 0) ? q.own : 0;
    if (o === q.own) continue;
    const was = q.own; q.own = o; const P = PUNKT[q.kind]; if (was === -1){ const d = dzialoXY(q); explode(d.x, d.y, 30, CO.warn); boom(0.4, d.x); }
    if (o === 1){ say('Zdobyte: ' + P.n + ', ' + P.k, 'good'); kontratak(P, q); S.kr.wyb = S.kr.endT || S.kr.spec.kind === 'boss' ? null : { q, t:RB.WYBOR.t }; boom(0.2, q.x); sygnal('zdobyte'); q.pop = 1; gainXp(16); S.kr.zdob++; if (has('zdobycz')) S.money += 60; if (has('drugafala')) for (let j = 0; j < 1; j++) S.kr.q.push({ side:'p', type:'inf', t:0.2 + j*0.2, vk:1, x:q.x - 20, y:q.y - 20 + j*20 }); }
    else if (was === 1){ q.um = 0; say('Stracone: ' + P.n, 'bad'); sygnal('stracone'); }
    else if (o === -1){ say('Wróg odbił: ' + P.n + '. Stąd ostrzela sztab', 'bad'); q.pop = 1; q.ods = 0; zostaw(q); }
    else if (was === -1) say('Działo zniszczone: ' + P.n, 'good');
  }
}
/* ZDOBYTY PUNKT TO DOPIERO POŁOWA: jest premia, ale wróg od razu szykuje rzut, żeby go odbić. */
function kontratak(P, q){
  const K = S.kr, C = RB.KONTRA; if (q.zd) return; q.zd = 1; doPuli(RB.KU.pkt);      // raz na punkt: odbijanie w kółko nie jest źródłem dochodu
  S.money = Math.min(999, S.money + C.kr); if (K.endT || K.spec.kind === 'obrona') return;
  K.eBank += (C.bank + K.d*C.vk)*(K.spec.kind === 'boss' ? 0.5 : 1); if (K.ePulse > C.t) K.ePulse = C.t; K.rew = 1; K.rewT = 0;
  S.waveFlash = { title:'Zdobyte: ' + P.n, sub:P.k[0].toUpperCase() + P.k.slice(1) + '. Zaraz wrócą po ten punkt' };
}
/* ODSIECZ: tracony punkt woła o pomoc, więc nikt nie zajmuje go z marszu. Przychodzi zza punktu, od strony bastionu. */
function odsiecz(q){
  const K = S.kr, O = RB.ODSIECZ; q.ods = 1; if (K.d < O.d || K.endT || K.spec.kind === 'boss' || K.spec.kind === 'obrona') return;
  const x = Math.min(q.x + 250, BAS_X - 70); let left = O.bank + K.d*O.vk;
  for (let i = 0; i < 4 && (!i || left > 20); i++){ const t = pickE(left, []); left -= VAL[t]; K.q.push({ side:'e', type:t, t:0.2 + i*0.5, x, y:roadY(0, x), nat:1 }); }
  say('Odsiecz! Wróg broni: ' + PUNKT[q.kind].n, 'bad'); siren();
}
// odbity punkt dostaje z powrotem załogę: zostaje przy nim najbliższy żołnierz
function zostaw(q){ let b = null, bd = 90; for (const u of S.units) if (u.side === 'e' && u.hp > 0 && !u.air && !u.boss && Math.abs(u.x - q.x) < bd){ bd = Math.abs(u.x - q.x); b = u; } if (b){ b.zal = q; b.zx = q.x + 6; b.dug = 3; } }
/* CO ZROBIĆ ZE ZDOBYTYM PUNKTEM: działo, które go broni, albo ogień i gotówka. Bez decyzji zostaje, jak jest. */
export function umocnij(){
  const K = S.kr, w = K.wyb; if (!w) return ''; if (S.money < RB.WYBOR.um) return 'Za mało kredytów';
  S.money -= RB.WYBOR.um; w.q.um = 1; w.q.umT = 1.2; K.wyb = null; const d = dzialoXY(w.q); explode(d.x, d.y, 16, CO.blue, 'puff'); boom(0.25, d.x); say('Działo stoi: ' + PUNKT[w.q.kind].n, 'good'); return '';
}
export function spal(){
  const K = S.kr, w = K.wyb; if (!w) return ''; const q = w.q; S.money = Math.min(999, S.money + RB.WYBOR.lup); q.own = 0; q.cap = 0; q.spal = 1; q.um = 0; q.pop = 1; K.wyb = null;
  for (let i = 0; i < 5; i++) explode(q.x + Math.random()*60 - 30, q.y - roadHalf(q.x)*0.7 + Math.random()*30 - 15, 26 + Math.random()*14, CO.warn); boom(0.7, q.x); S.shake = Math.max(S.shake, 9); say('Spalone: ' + PUNKT[q.kind].n + '. Nikt z tego nie skorzysta', 'good'); return '';
}
function dywersja(dt){
  const K = S.kr, D = RB.DYW, spok = K.endT || mam('lotnisko') > 1 || K.d < D.od || K.spec.kind === 'boss' || K.spec.kind === 'obrona';
  for (const q of SECT){ if (!q.des) continue; if (q.des > 2) q.des = Math.max(2, q.des - dt); else q.des = q.own === 1 && S.units.some(u => u.tyl === q && u.hp > 0) ? 2 : 0; }
  const n = K.dy; if (n){ if (spok || n.q.own !== 1){ K.dy = null; return; }
    if ((n.t -= dt) <= 0){ K.dy = null; n.L.forEach((t, i) => S.drops.push({ type:t, side:'e', q:n.q, x:n.q.x + 12 + i*17, y:roadY(0, n.q.x) + (i % 2 ? 24 : -20), road:0, t:-i*0.15 })); S.planes.push({ x:n.q.x + 820, y:n.q.y, v:-900, side:'e', t:0 }); }
    return; }
  if (spok) return; const L = SECT.filter(q => q.own === 1 && !q.spal); if (!L.length) return;
  if ((K.dyT = (K.dyT == null ? D.first : K.dyT) - dt) > 0) return; K.dyT = Math.max(22, D.every - K.d*D.vk);
  const w = q => (q.um ? 1 : 1.8)*(S.units.filter(u => u.side === 'p' && u.hp > 0 && Math.abs(u.x - q.x) < 170).length > 2 ? 0.25 : 1); let s = 0; for (const q of L) s += w(q);      // najchętniej tam, gdzie nikt nie pilnuje
  let x = Math.random()*s, q = L[0]; for (const o of L){ q = o; if ((x -= w(o)) <= 0) break; }
  const out = []; let left = D.bank + K.d*D.bvk; while (out.length < 4 && (!out.length || left > 22)){ const P = ['inf', 'inf', 'rkt', 'ogn'].filter(t => (FROM[t] || 0) <= K.d), t = P[(Math.random()*P.length) | 0]; out.push(t); left -= VAL[t]; }
  K.dy = { q, t:D.warn, L:out }; q.des = D.warn + 6; say('Desant wroga leci na: ' + PUNKT[q.kind].n, 'bad'); siren();
}
function umocnienia(dt){
  const K = S.kr, W = RB.WYBOR; if (K.wyb && ((K.wyb.t -= dt) <= 0 || K.wyb.q.own !== 1 || K.endT)) K.wyb = null;
  for (const q of SECT) if (q.um && q.own === 1 && !((q.umT -= dt) > 0)){
    const { x, y } = dzialoXY(q); let t = null, bd = W.r; for (const u of S.units) if (u.side === 'e' && u.hp > 0 && !u.air){ const d = Math.hypot(u.x - x, u.y - y); if (d < bd){ bd = d; t = u; } }
    if (!t){ q.umT = 0.3; continue; } q.umT = W.co; q.strzP = 1; q.ax = t.x; q.ay = t.y;
    S.projs.push({ x:x + 20, y, tx:t.x, ty:t.y, tgt:t, spd:560, side:'p', src:'tank', dmg:W.dmg + K.d*W.vk, dzialo:1 }); strzal('tank', x);
  }
}
function batteries(dt){
  for (const q of SECT){ if (q.kind !== 'bateria' || !q.own) continue;
    const t = S.kr.batT[q.x] = (S.kr.batT[q.x] == null ? 3 : S.kr.batT[q.x]) - dt; if (t > 0) continue;
    const foe = q.own === 1 ? 'e' : 'p', list = S.units.filter(u => u.side === foe && u.hp > 0 && !u.air && Math.abs(u.x - q.x) < 520);
    if (!list.length){ S.kr.batT[q.x] = 0.6; continue; }
    const u = list[(Math.random()*list.length) | 0]; S.kr.batT[q.x] = 5.2;
    for (let i = 0; i < 3; i++) S.projs.push({ x:q.x - 10, y:q.y - roadHalf(q.x)*0.7, x0:q.x - 10, y0:q.y - roadHalf(q.x)*0.7, tx:u.x + Math.random()*50 - 25, ty:u.y + Math.random()*36 - 18, tgt:null, spd:250 - i*22, side:q.own === 1 ? 'p' : 'e', src:'arty', dmg:35*(q.own === 1 ? M('sup') : S.kr.eDmg), arc:1, mark:1 });
  }
}

/* DOWÓDCA WROGA. Ma dochód (rośnie z głębokością wyprawy i z czasem bitwy),
   zbiera na RZUT i wydaje go naraz — pole oddycha: nacisk, przerwa na Twój ruch,
   nacisk. Co trzeci rzut jest wzmocniony i zapowiedziany z wyprzedzeniem.
   Skład idzie za stylem, ale część jednostek odpowiada na to, co masz na polu (KLADZIE), na dalszych
   frontach coraz większa (RB.E.odp): jedna wyuczona karta przestaje tam wystarczać.          */
const TYLNE = { snip:1, arty:1, med:1 }, CIEZKIE = { tank:1, arty:1, kolos:1 }, FROM_I = { inf:0, ...FROM };
function pickE(bank, out, kontra){
  const od = t => (FROM[t] || 0) - (CIEZKIE[t] && wbud('fabryka') ? RB.WB.fab[0] : 0) - (t === 'heli' && wbud('lotnisko') ? 3 : 0);
  const K = S.kr, st = STYLE[K.spec.doc], d = wprawa(K.spec) + K.t/90, mine = {}; let all = 70;
  for (const u of S.units) if (u.side === 'e' && !u.boss){ const v = VAL[u.type] || 0; mine[u.type] = (mine[u.type] || 0) + v; all += v; }
  for (const t of out){ mine[t] = (mine[t] || 0) + VAL[t]; all += VAL[t]; }
  const dosc = t => t !== 'inf' && (mine[t] || 0) > all*(t === 'med' ? 0.12 : 0.42);      // żaden typ nie zalewa pola: skład ma być mieszany
  let tyl = 0; for (const t in mine) if (TYLNE[t]) tyl += mine[t]; const zaTyl = t => TYLNE[t] && tyl + VAL[t]*0.5 > all*RB.ZNA.tyl;      // strzelcy muszą mieć kogo mieć przed sobą
  /* KONTRA liczy cały nasz skład, a nie tylko typ, którego jest najwięcej: ile z niego ten rodzaj kładzie, minus ile z niego
     kładzie jego (KLADZIE). Mieszana armia jest więc trudna do skontrowania, a dziesięciu takich samych nie. */
  const n = {}; let w = 0; const dol = (t, v) => { if (t !== 'med'){ n[t] = (n[t] || 0) + v; w += v; } };
  for (const u of S.units) if (u.side === 'p' && u.hp > 0 && VAL[u.type]) dol(u.type, VAL[u.type]*(u.vk || 1));
  for (const t in K.zna) dol(t, K.zna[t]*RB.ZNA.waga);
  const ile = t => { let v = 0; if (w > 60) for (const o in n) v += (KLADZIE[t].includes(o) ? 1 : KLADZIE[o] && KLADZIE[o].includes(t) ? -1 : 0)*n[o]/w; return v; }, moze = t => d >= od(t) && VAL[t] <= bank*1.6 && !dosc(t) && !zaTyl(t);
  if (Math.random() < (kontra || RB.E.odp + Math.min(0.4, d*RB.E.odpD) + (wbud('radar') ? RB.WB.rad : 0))){
    const C = []; let sc = 0; for (const t in KLADZIE) if (moze(t)){ const v = ile(t); if (v > 0.15){ C.push([t, v*v]); sc += v*v; } }
    let r = Math.random()*sc; for (const [t, v] of C){ r -= v; if (r <= 0) return t; }
  }
  // skład idzie za stylem, ale nawet w stylu „fala” nikt nie wysyła piechoty wprost pod czołgi, jeżeli ma co innego
  let sum = 0; const L = [], waga = t => (CIEZKIE[t] && wbud('fabryka') ? Math.max(3, st.w[t] || 0)*RB.WB.fab[1] : st.w[t] || 0)*clamp(1 + RB.ZNA.slabe*ile(t), 0.15, 2);
  for (const t in FROM_I) if (waga(t) && moze(t)){ const x = waga(t); sum += x; L.push([t, x]); }
  let r = Math.random()*sum; for (const [t, w] of L){ r -= w; if (r <= 0) return t; } return 'inf';
}
/* Limit wroga liczy tych w polu, bez załóg przy punktach. Wcześniej załogi zajmowały mu miejsca: stał zablokowany z pełną
   kasą, a kto rozbił załogę ostrzałem, ten odblokowywał mu wojsko i miał gorzej niż gracz bez ostrzału (18/32 wobec 28/32). */
const polemE = () => { let n = 0; for (const u of S.units) if (u.side === 'e' && u.hp > 0 && !u.boss && !u.zal) n++; for (const q of S.kr.q) if (q.side === 'e' && !q.boss) n++; return n + S.kr.mur.length; };
function skladE(bank){
  const out = []; let left = bank, guard = 0, room = eCap() + 2*ich('most') - polemE();
  while (left > 6 && guard++ < 40 && room > 0){ const t = pickE(left, out), v = VAL[t]; left -= v; room--; out.push(t); }
  return { out, left };      // przebrany bank zostaje długiem: następny rzut będzie o tyle mniejszy
}
function wyjdzE(out, elite, wzm, nat){
  const K = S.kr, p = outAt('e'), L = out.map((t, i) => ({ side:'e', type:t, t:i*0.16, x:p.x, y:p.y, wzm, nat, elite:elite && t !== 'inf' && t !== 'rkt' && Math.random() < 0.5 }));
  if (K.brama && !nat && !(K.boss && !K.boss.dead)) K.mur.push(...L); else K.q.push(...L);
}
/* WYWIAD: skład rzutu zapada kilka sekund przed wejściem i jest widoczny na pasku.
   Bez tego kontra była odpowiedzią po fakcie, a nie planem: gracz widział wroga
   dopiero w ogniu. Kasa, która jeszcze wpłynie, jest wydana z góry. Premia szturmu powiększa RZUT, nie zapas:
   wcześniej mnożyła też to, co zostało, zapas rósł do 114 tysięcy i zabijanie wroga niczego nie zmieniało.  */
function planuj(doch){
  const K = S.kr, big = (K.eN + 1) % RB.E.elite === 0, t = Math.max(0, K.ePulse), wplynie = doch*t, ma = K.eBank + wplynie, bud = ma*(big ? RB.E.szturm*(has('zwiad') ? 0.85 : 1) : 1), { out, left } = skladE(bud);
  const n = {}; for (const k of out) n[k] = (n[k] || 0) + 1;
  K.plan = { out, big, n:Object.entries(n).sort((a, b) => b[1]*VAL[b[0]] - a[1]*VAL[a[0]]) }; K.eBank = Math.min(ma, ma - (bud - left)*ma/Math.max(1, bud)) - wplynie;
}
/* CO STOI PO TAMTEJ STRONIE, w trzech grupach (GRUPA): ile sztuk i jaka część siły, razem z tym, co zaraz wyjdzie.
   Załogi dalekich punktów się nie liczą, bo jeszcze nikomu nie zagrażają.                                     */
export function sklad(){
  const K = S.kr, n = { z:0, p:0, l:0 }, w = { z:0, p:0, l:0 }, typ = {}; let all = 0;
  const dod = (t, v, ile) => { const g = grupa(t); n[g] += ile; w[g] += v; typ[t] = (typ[t] || 0) + v; all += v; };
  for (const u of S.units) if (u.side === 'e' && u.hp > 0 && !(u.zal && u.x > S.frontX + 330)) dod(u.type, u.boss ? 200 : VAL[u.type] || 0, 1);
  if (K.plan) for (const t of K.plan.out) dod(t, (VAL[t] || 0)*0.8, 0);
  if (all < 20) return { n, w:{ z:0, p:0, l:0 }, typ:{}, top:'' };
  let top = 'z'; for (const g in w){ w[g] /= all; if (w[g] > w[top]) top = g; }
  for (const t in typ) typ[t] /= all;
  return { n, w, typ, top };
}
/* Jak karta wypada przeciw temu: jaką część ich siły kładzie w pojedynku, minus jaka część kładzie ją (KLADZIE).
   k: 1 dobra · 0 zwykła · −1 zginie. Wcześniej liczyło się samo „kogo rani mocno”, więc przy rakietowcach zielony był czołg, który od nich ginie. */
export function ocena(typ, s = sklad()){
  if (!s.top || !BIJE[typ]) return { k:0 };
  if (typ === 'med') return { k:0 };
  let v = 0; for (const t in s.typ) v += s.typ[t]*(KLADZIE[typ].includes(t) ? 1 : KLADZIE[t].includes(typ) ? -1 : 0);
  return { k:v >= 0.4 ? 1 : v <= -0.4 ? -1 : 0 };
}
/* NALOT NA BAZĘ: tylko z ich lotniska. Znacznik na ziemi stoi 4 s, a gniazdo rakiet strąca część bomb. */
function nalotNaBaze(){
  const L = stoja(); if (!L.length) return enemyStrike(2.6);
  const b = L[(Math.random()*L.length) | 0], g = mam('gniazdo'); bombRun('e', b.x, b.y, 4); const k = S.strikes[S.strikes.length - 1]; k.base = true; k.max = Math.max(1, Math.round(RB.WB.lot[1]*(g ? 1 - 1/RB.BUD.gn[g] : 1)));
  say('Nalot na bazę, cel: ' + BAZA[b.baza].n, 'bad'); siren(); return true;
}
function director(dt){
  const K = S.kr, E = RB.E, sp = K.spec;
  let ef = 0; for (const q of SECT) if (q.own === -1) ef++;
  const doch = (E.rate + K.d*E.depth + ef*E.flag)*(sp.kind === 'boss' ? E.boss : 1)*Math.max(0.12, 1 + E.ramp*Math.min(1, K.t/E.t) - Math.max(0, K.t - Math.max(E.tired, K.garT || 0))*E.drop)*K.eInc*(K.gar ? RB.OBL.zold : 1)*(1 + 0.15*ich('sztab'));      // długa bitwa ich wykrwawia
  K.eBank = Math.min(K.eBank + doch*dt, Math.max(K.eBank, E.zapas[0] + K.d*E.zapas[1]));      // ponad to nie odkłada: przy pełnym limicie dochód przepada, więc straty bolą
  if (sp.kind === 'boss' && !K.bossSent && K.t > 14){ K.bossSent = true; const b0 = BOSS[sp.bi], b = { ...b0, hp:b0.hp*sp.bk };
    K.q.push({ side:'e', type:b.t, t:4, x:BAS_X - 60, y:LANE_Y, boss:b }); S.waveFlash = { title:b.n, sub:b.d }; sygnal('boss'); S.shake = 14; say(b.n + ' wchodzi do walki', 'bad'); }
  K.ePulse -= dt*(1 + 0.2*ich('sklad'));
  const big = (K.eN + 1) % E.elite === 0;
  if (!K.plan && K.ePulse < E.wywiad + (has('zwiad') ? 5 : 0)) planuj(doch);
  if (K.ePulse <= 0){ K.eN++; wyjdzE(K.plan.out, big, K.eN); if (big && K.plan.out.length){ K.zew = RB.ZBIOR.zew; say('Duży rzut dołącza do grupy', 'bad'); } K.plan = null; K.ePulse = E.pulse*(0.85 + Math.random()*0.3)*(big ? 1.35 : 1)*(1 - 0.02*Math.min(12, sp.depth)); }
  const every = mam('lotnisko') > 1 ? 0 : K.strikes || (sp.kind === 'boss' && sp.bi === 2 ? 24 : ich('wieza') && K.d >= 1 ? 34 : 0);
  if (every){ K.eStrike -= dt; if (K.eStrike <= 0) K.eStrike = (wbud('lotnisko') && ++K.nalN % 2 === 0 ? nalotNaBaze() : enemyStrike(2.6)) ? every : 3; }
}

/* ------------------------- ZABICI, DOŚWIADCZENIE, AWANSE ------------------- */
export function krDeath(u){
  const K = S.kr;
  if (spc('kolos') === 2) for (const o of obok(u.x, u.y, 150, 'p')) if (o.type === 'kolos'){ o.hp = Math.min(o.maxHp, o.hp + o.maxHp*m3('kolos', 0.1, 0.2)); o.healT = 0.3; }
  if (u.side === 'p'){ K.lost++; doPuli(-RB.KU.str*(VAL[u.type] || 0));
    const s = spc(u.type);
    if (!u.back && ((has('powrot') && Math.random() < 0.25) || (spc('med') === 2 && isSoldier(u.type) && u.type !== 'med' && S.units.some(o => o.side === 'p' && o.type === 'med' && o.hp > 0) && ++K.medN % m3('med', 3, 2) === 0))) K.q.push({ side:'p', type:u.type, t:1.2, vk:u.vk, back:1, ...outAt('p') });
    if (has('ostatni')) { for (const o of obok(u.x, u.y, 44)) o.hp -= 60*razyE(o)*stanK(o); explode(u.x, u.y, 16, CO.warn); }
    if (has('krew')) S.money += RB.KREW;
    if (has('gwardia') && u.rank > 0){ let b = null, bd = 300; for (const o of S.units) if (o.side === 'p' && o.hp > 0 && !(o.rank >= 3)){ const d = Math.hypot(o.x - u.x, o.y - u.y); if (d < bd){ bd = d; b = o; } } if (b) belki(b, Math.min(3, (b.rank || 0) + u.rank)); }
    if (u.type === 'tank' && s === 2) for (let i = m3('tank', 1, 2); i > 0; i--) K.q.push({ side:'p', type:'inf', t:0.1, vk:u.vk, x:u.x - 8, y:u.y - 8 });
    if (u.type === 'ogn' && s === 2){ for (const o of obok(u.x, u.y, 66)){ o.hp -= m3('ogn', 60, 120)*(u.vk || 1)*razyE(o)*stanK(o); podpal(o, 'ogn'); } explode(u.x, u.y, 30, CO.warn); boom(0.3, u.x); }
    return; }
  K.kills++; doPuli(RB.KU.zab*(VAL[u.type] || 0));
  // stany przechodzą dalej i oddają coś w zamian: to z tych kilku linijek rosną talie
  if (u.ogT > 0 && has('zarzewie')){ for (const o of obok(u.x, u.y, RB.ZARZ.r)) if (o !== u){ o.hp -= RB.ZARZ.k*Math.min(o.maxHp, u.maxHp)*(o.boss ? 0.2 : 1); podpal(o, u.ogS); } explode(u.x, u.y, 12, CO.warn); }
  if (u.nmT > 0 && has('odlamki')) for (const o of obok(u.x, u.y, RB.ODL.r).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y)).slice(0, RB.ODL.n)) namierz(o);
  if (u.nmT > 0 && has('amunicja')) skroc(K.cards, RB.SMUGA);
  if (u.stunT > 0 && has('przewod')) skroc(K.sup, RB.PRZEWOD);
  if (u.od === 'snip' && spc('snip') === 2) skroc(K.sup, m3('snip', 4, 8));
  if (u.od === 'heli' && spc('heli') === 2) skroc(K.cards, m3('heli', 4, 8));
  // SZTURM ODPARTY: przeciwnik wydał wszystko naraz i nie ma czym się bronić. To chwila na kontratak.
  if (u.szt && K.szt && u.szt === K.szt.id && !K.endT && ++K.szt.dead >= K.szt.all*RB.ODWET.ile){ K.szt = null; K.warned = false; odwolaj(); K.odparte++; K.odwet = RB.ODWET.t*(has('rozpacz') ? 2 : 1); if (has('rozpacz')) S.money += 140; S.waveFlash = { title:'Szturm odparty', sub:'Kontratak: „Naprzód” bije teraz o 35% mocniej' }; sygnal('zdobyte'); }
  const v = (VAL[u.type] || 8)*(u.elite ? 1.6 : 1), pay = Math.max(1, Math.round(v*RB.LOOT*M('loot')*(u.od === 'lazik' && spc('lazik') === 1 ? m3('lazik', 4, 7) : 1)) + (u.nmT > 0 && has('lowca') ? RB.LOWCA.kr : 0));
  S.money += pay; if (S.pops.length < 30) S.pops.push({ x:u.x, y:u.y, n:pay, t:0 });
  if (has('lancuch') && isSoldier(u.type) === false){ for (const o of S.units) if (o.side === 'e' && o !== u && o.hp > 0 && Math.hypot(o.x - u.x, o.y - u.y) < RB.LANC.r) o.hp -= RB.LANC.d*razyE(o)*stanK(o); explode(u.x, u.y, 30, CO.warn); }
  // najbliższy strzelający dostaje belkę: weterani rodzą się z walki, a nie z czasu
  let best = null, bd = 260; for (const o of S.units) if (o.side === 'p' && o.fireT > 0){ const d = Math.abs(o.x - u.x) + Math.abs(o.y - u.y); if (d < bd){ bd = d; best = o; } }
  if (best){ best.kv = (best.kv || 0) + v; const r = Math.min(3, Math.floor(best.kv/(26 + 14*BELKA[best.type]))); if (r > (best.rank || 0)) belki(best, r); }
  gainXp(v);
}
function belki(u, r){ if (!u.rank) S.kr.wetN++; const a = u.maxHp*0.12*(r - (u.rank || 0)); u.rank = r; u.maxHp += a; u.hp += a; u.flash = 1; }
export const awMax = () => RB.AW + (has('kronika') ? 1 : 0) + (mam('laboratorium') > 1 ? 1 : 0);
function gainXp(v){
  const K = S.kr; if (K.endT || K.lvl >= awMax()) return; K.xp += v*M('xp');
  if (K.xp < K.need) return;
  K.xp -= K.need; K.need = Math.round(K.need*RB.XP_K); K.lvl++; K.picks++;
}
/* AWANS zatrzymuje walkę na jedną decyzję: mało razy (RB.AW), za to mocno.
   Wcześniej wypadał co kilkanaście sekund, do dziewięciu w bitwie, i dawał +20%
   czegoś, więc gracz klikał na ślepo. Teraz każda z trzech kart jest z innej grupy
   (`k`), żadna się nie powtarza, a karta pokazuje, których oddziałów z talii dotyczy.
   Ekran jest wspólny z kartami partii (hud.renderCards), więc klawisze 1–3 i dotyk
   działają bez osobnego kodu.                                                       */
export const AWANS = [
  { n:'Celne oko',        k:'Wojsko',  ico:'rozpoznanie', d:'Całe wojsko +30% obrażeń.',                                    m:{ dmg:1.3 } },
  { n:'Sanitariusze',     k:'Wojsko',  ico:'krzyz',       d:'Całe wojsko leczy się od razu do pełna i +20% wytrzymałości.', m:{ hp:1.2 }, f:() => { for (const u of S.units) if (u.side === 'p') u.hp = u.maxHp; } },
  { n:'Kamizelki',        k:'Żołnierze', ico:'helm',      d:'+60% wytrzymałości, ale idą o 10% wolniej.',                   m:{ 'hp:foot':1.6, 'spd:foot':0.9 }, c:'foot' },
  { n:'Nawała',           k:'Żołnierze', ico:'amunicja',  d:'Strzelają o 50% szybciej, ale tracą 15% wytrzymałości.',       m:{ 'rate:foot':1.5, 'hp:foot':0.85 }, c:'foot' },
  { n:'Pełne drużyny',    k:'Żołnierze', ico:'wojsko',    d:'Co druga karta żołnierza wystawia dwóch zamiast jednego.',                     m:{ 'n:foot':2 }, c:'foot' },
  { n:'Kompozyt',         k:'Pancerz', ico:'plyty',       d:'Czołgi i kolosy +65% wytrzymałości, ale jadą o 10% wolniej.',  m:{ 'hp:arm':1.65, 'spd:arm':0.9 }, c:'arm' },
  { n:'Pociski rdzeniowe',k:'Pancerz', ico:'pocisk',      d:'Czołgi i kolosy +55% obrażeń.',                                m:{ 'dmg:arm':1.55 }, c:'arm' },
  { n:'Tuning',           k:'Pojazdy', ico:'turbo',       d:'Łaziki, haubice i śmigłowce +50% ognia i +20% marszu.',        m:{ 'rate:veh':1.5, 'spd:veh':1.2 }, c:'veh' },
  { n:'Natarcie',         k:'Rozkazy', ico:'naprzod',     d:'Przy rozkazie „Naprzód” całe wojsko +45% obrażeń.',            m:{ dmgN:1.45 } },
  { n:'Okopy',            k:'Rozkazy', ico:'worki',       d:'Przy rozkazie „Trzymaj” całe wojsko dostaje o 40% mniej obrażeń.', m:{ takeT:0.6 } },
  { n:'Kontrakt',         k:'Zaplecze', ico:'bank',       d:'Dochód +50%.',                                                 m:{ inc:1.5 } },
  { n:'Front płaci',      k:'Zaplecze', ico:'choragiew',  d:'Zdobyte punkty płacą trzy razy tyle.',                         m:{ flag:3 } },
  { n:'Łączność',         k:'Zaplecze', ico:'lacznosc',   d:'Wsparcie wraca o 70% szybciej.',                               m:{ cdS:1.7 } },
  { n:'Pobór',            k:'Zaplecze', ico:'koszary',    d:'Na polu mieszczą się 4 jednostki więcej, a karty są o 12% tańsze.', m:{ cap:4, cost:0.88 } },
  { n:'Kasa wojenna',     k:'Zaplecze', ico:'kredyty',    d:'Od razu 260 kredytów.',                                        f:() => { S.money += 260; } },
  { n:'Saperzy szturmowi',k:'Wróg',    ico:'granat',      d:'Mury bastionu pękają o 70% szybciej, a jego odwody są o połowę mniejsze.', m:{ siege:1.7, odw:0.5 }, bas:true },
  { n:'Zapalniki',        k:'Wróg',    ico:'amunicja',    d:'Co piąty strzał Twojego wojska podpala cel.',                    m:{}, f:() => { S.kr.flags.a_zap = 1; } },
  { n:'Obserwatorzy',     k:'Wróg',    ico:'rozpoznanie', d:'Kogo trafi Twoje wsparcie, ten jest namierzony.',               m:{}, f:() => { S.kr.flags.a_obs = 1; } },
];
export function openAwans(){
  const K = S.kr, T = K.taken ||= new Set(), cl = new Set(K.cards.map(c => cls(c.type))); K.picks--;
  const pool = AWANS.filter(a => (!a.c || cl.has(a.c)) && !T.has(a.n) && !(a.bas && !(S.bastion.target && K.spec.kind !== 'boss'))), pick = [];
  while (pick.length < 3 && pool.length){
    const nowe = pool.filter(a => !pick.some(p => p.k === a.k)), L = nowe.length ? nowe : pool, gr = [...new Set(L.map(a => a.k))], g = gr[(Math.random()*gr.length) | 0], w = L.filter(a => a.k === g), a = w[(Math.random()*w.length) | 0];
    pick.push(a); pool.splice(pool.indexOf(a), 1); }
  S.draft = pick.map(a => ({ ...a, repeat:true, kto:a.c ? K.cards.filter(c => cls(c.type) === a.c).map(c => c.type) : null, f:() => { T.add(a.n); if (a.m) addMods(a.m); if (a.f) a.f(); } }));
  S.draftT = 'Awans ' + K.lvl + ' z ' + awMax(); S.draftS = 'Działa do końca tej bitwy';
  S.state = 'draft'; sygnal('awans');
}

/* CEL DODATKOWY: jedno zdanie na mapie, zero dodatkowych kliknięć, trochę żołdu.
   Każe zagrać tę samą bitwę inaczej (szybciej, oszczędniej, bez strat), więc
   dziesiąta bitwa wyprawy nie jest powtórką pierwszej. Nie blokuje niczego.
     p(depth) — próg · t(p) — napis · zle(K, p) — już się nie uda · ok(K, p) — na koniec bitwy
     st(K, p) — stan na pasku bitwy
     kind — w jakich bitwach ma sens (domyślnie: tam, gdzie zdobywa się bastion)       */
const mm = s => Math.floor(s/60) + ':' + String(s % 60).padStart(2, '0');
const weterani = () => S.units.filter(u => u.side === 'p' && u.hp > 0 && u.rank >= 1).length;
export const CELE = {
  czas:    { ico:'czas',      p:d => 100 + 5*Math.min(10, d), t:p => 'Wygraj przed ' + mm(p),                      zle:(K, p) => K.t > p, ok:() => true, st:(K, p) => mm(Math.max(0, Math.ceil(p - K.t))) },
  sztab:   { ico:'schron',    p:d => Math.round((75 + d*5)/10)*10, t:p => 'Sztab straci najwyżej ' + p,                  zle:(K, p) => K.hq0 - S.hq.hp > p, ok:() => true, st:(K, p) => Math.max(0, Math.ceil(K.hq0 - S.hq.hp)) + '/' + p, kind:['walka', 'elita', 'obrona', 'boss'] },
  karty:   { ico:'wojsko',    p:d => 12 + Math.min(5, d),           t:p => 'Wyślij najwyżej ' + p + ' jednostek',         zle:(K, p) => K.sent > p, ok:() => true, st:(K, p) => K.sent + '/' + p },
  punkty:  { ico:'punkt',     p:() => 0,                           t:() => 'Zajmij wszystkie punkty naraz',              ok:K => K.celOk, juz:() => SECT.every(q => q.own === 1), st:() => SECT.filter(q => q.own === 1).length + '/' + SECT.length, kind:['walka', 'elita', 'obrona', 'boss'] },
  szturm:  { ico:'mur',       p:d => d < 5 ? 1 : 2,                t:p => p > 1 ? 'Odeprzyj dwa szturmy' : 'Odeprzyj szturm', ok:(K, p) => K.odparte >= p, juz:(K, p) => K.odparte >= p, st:(K, p) => Math.min(p, K.odparte) + '/' + p, kind:['walka', 'elita', 'obrona', 'boss'] },
  weteran: { ico:'gwiazda',   p:() => 2,                           t:p => 'Zachowaj do końca ' + p + ' weteranów',        ok:(K, p) => weterani() >= p, st:(K, p) => weterani() + '/' + p, kind:['walka', 'elita', 'obrona', 'boss'] },
};
export const celTxt = c => CELE[c.id].t(c.p);
function celTick(){ const K = S.kr, c = K.cel; if (!c || c.st || K.endT) return; const D = CELE[c.id];
  if (D.zle && D.zle(K, c.p)) c.st = -1; else if (D.juz && D.juz(K, c.p)){ K.celOk = true; c.st = 1; say('Cel dodatkowy zaliczony', 'good'); } }
export function celWynik(){ const K = S.kr, c = K.cel; if (!c) return null; if (!c.st) c.st = CELE[c.id].ok(K, c.p) ? 1 : -1; return c; }
/* NAJLEPSZY ODDZIAŁ bitwy: kto zadał najwięcej obrażeń i jaką część całości. */
export function najlepszy(){ const K = S.kr; let s = 0, b = null; for (const t in K.dmgBy){ s += K.dmgBy[t]; if (!b || K.dmgBy[t] > K.dmgBy[b]) b = t; } return b && s > 0 ? { t:b, k:K.dmgBy[b]/s } : null; }
