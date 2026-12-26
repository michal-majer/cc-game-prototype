# FRONT — prototyp

Strategiczny auto-battler / dieslowe RTS z boku. Budujesz budynki na siatce,
jednostki maszerują i walczą same — Ty podejmujesz decyzje ekonomiczne,
przestrzenne i kontrujące, oraz ustawiasz linię natarcia. Główny tryb to **WYPRAWA**:
roguelike, w którym zamiast budować bazę wrzucasz na front oddziały z talii (opis niżej).

Pole walki to **scena 3D zrobiona w kodzie** (three.js): modele, tekstury, teren,
dym i wybuchy — bez ani jednego pliku z grafiką. HUD jest w DOM, a paski i etykiety nad
polem rysuje PixiJS. Gra celuje w **telefony
i reklamy za nagrodę** (decyzja 23.12.2026, `docs/plan-wydania.md`); przeglądarka zostaje, a Steam jest
możliwym drugim krokiem.

**Mapa jest dużo większa od ekranu i przewijana** (misja 6 to 3 600 px korytarza).
Kamera jest oknem, nie skalowaniem do ekranu: domyślnie jedzie za frontem, misja
startuje na bazie, a minimapa nad suwakiem linii pokazuje całość i okno widoku.
`⌖ FRONT` / `⌂ BAZA` (klawisze `F` / `B`) wracają do prowadzenia, przeciągnięcie
pola je zwalnia, kółko przybliża. Widok jest **izometryczny** (droga biegnie po
przekątnej ekranu); `◇ IZO` / `T` przełącza na dawny, płaski skos.

**Zostajemy w przeglądarce — nie przepisujemy na Unity** (decyzja 14.09.2026). Kod jest
skończony, a wszystko, co realnie poprawia grę, jest niezależne od silnika. Od 30.11.2026
samo pole rysuje three.js zamiast PixiJS — to wymiana jednego modułu (render), nie gry:
symulacja, dane misji i HUD nie wiedzą, czym są rysowane. Konsole nie
są celem: jeśli Steam pójdzie dobrze, port robi wydawca za udział w przychodzie.
Precedens: Vampire Survivors powstał w Phaserze i trafił na Steam w Electronie, a porty
na konsole przyszły dopiero po sukcesie. Pełne uzasadnienie i koszty odrzuconej drogi:
`decyzje/2026-09-14-silnik-front-pixijs.md` w repozytorium Ikar.

## Uruchomienie

ESM, three.js i PixiJS wczytywane lokalnie z `vendor/` — nie ma bundlera ani
`npm install`, ale moduły ES wymagają serwera HTTP (nie `file://`):

```bash
python3 -m http.server 8000
# otwórz http://localhost:8000
```

To wszystko. Zero zależności do instalowania.

## Sterowanie

- **Pole (Pixi):** przeciągnij palcem/myszą, żeby przewinąć. Pinch / kółko = zoom.
- **Budynek** (gdy nic nie trzymasz) → panel: ulepsz, przesuń, napraw, rozbierz.
- **Budowanie myszą:** kafel → kratka.
- **Budowanie palcem** (`src/place.js`): kafel → kamera najeżdża na bazę i kładzie ducha budynku
  w rozsądnym miejscu → przeciągnij go albo stuknij kratkę → **POSTAW**. Kafel można też wyciągnąć
  z paska wprost na pole. Duch sam dociąga do wolnych kratek, a po postawieniu kamera wraca.
- **✂ ROZBIÓRKA** → tap na budynek (zwrot 50%) albo na żyłę (zaoranie).
- **Suwak linii** (nazwy OBRONA…NATARCIE) → ustawia, jak daleko wychodzą Twoi.
- **Rozkaz drogowy** (przyciski po prawej nad paskiem budowy): nazwa drogi ściąga na
  nią całą armię, WG BAZY puszcza każdego drogą, którą wskazuje wiersz jego budynku
  (w kampanii: ROZDZIEL, po równo). Każdy przycisk pokazuje cele swojej
  drogi i ile z nich trzymasz. Widoczne tylko tam, gdzie dróg jest więcej niż jedna.
- **Kamera:** `⌖ FRONT` jedzie za linią styku, `⌂ BAZA` wraca na siatkę, przeciągnięcie
  pola zwalnia prowadzenie. **Minimapa** nad suwakiem linii: klik = przewiń tam.
- **Klawiatura:** `1–5` linia, `←/→` linia, `Spacja` GOTÓW / natarcie / odwrót,
  `+/−` prędkość, `1/2/3` wybór karty, `Z/X/C/V` drogi, `F/B` kamera, `T` kąt kamery, `Esc` odznacz / menu.
- **Rozkazy generała** (gra dowolna, przyciski nad suwakiem linii): `Q` zryw, `W` desant,
  `E` nalot, `R` głowica. Rozkaz celowany wskazujesz tapnięciem w pole; palcem możesz przytrzymać
  i przesunąć znacznik, odpala puszczenie. `Esc` albo prawy przycisk myszy go odkłada.

## Struktura

```
index.html        #stage (płótno sceny 3D + nakładka) + cały HUD jako DOM overlay
style.css         HUD: mobile-first, ostry i klikalny na dotyk
run.css           ekrany i pasek wyprawy
vendor/
  three.module.min.js   three.js r170 (MIT) — scena 3D pola walki
  pixi.min.mjs          PixiJS 8 — nakładka 2D nad sceną (paski, etykiety, siatka)
src/
  config.js       WSZYSTKIE stałe i tablice balansu (+ BAL = 4 liczby ruchome)
  state.js        S — jeden współdzielony obiekt stanu + say() + SECT
  effects.js      wybuchy (cząsteczki)
  economy.js      ruda: układ żył, odrost, liczby dla HUD-u
  harvesters.js   harwestery: kursy, wybór żyły albo złoża na froncie, odwrót, straty
  place.js        STAWIANIE: akcje na budynkach i tryb palca (duch, przeciąganie, POSTAW)
  layout.js       USTAWIENIE: droga z wiersza, rząd z kolumny, premie od sąsiadów
  sectors.js      cele na drogach: przejmowanie i zysk każdego rodzaju
  buildings.js    stawianie, moc, poziomy, technologia, walidacja kratek
  enemy.js        AI wroga, bastion, wywiad, kontry
  cards.js        talia (ulepszenia ze sztabu) + otwarcia
  doctrine.js     doktryna gracza (doktryny wroga są w config)
  twists.js       haczyki misji i zrzuty
  baza.js         baza wyprawy: budynki nasze i wroga (dane)
  run.js          WYPRAWA: mapa, karty, trofea, sklepy, zdarzenia (zasady bez obrazu)
  battle.js       bitwa wyprawy: oddziały z kart, wsparcie, awanse, rozkazy, stany na polu
  kariera.js      KARIERA: stopnie, zadania na dziś i medale (to, co zostaje między wyprawami)
  sim.js          rdzeń: obrażenia, spawn, fala, krok update(dt), linia
  orders.js       rozkazy generała, silos i lotnictwo wroga (zasady)
  render.js       kamera pod kątem (rzut równoległy) + nakładka z informacją + teren
  scene3d.js      SCENA 3D: światła, cienie, instancje jednostek, dym i ogień, postprocess
  mesh3d.js       BRYŁY Z KODU: budynki, twierdza, drzewa, ruda (klocki → siatki)
  kit3d.js        WARSZTAT JEDNOSTEK: fazowane bryły, toczenie, gąsienice, wypiekany cień zakamarków
  ataki3d.js      WYGLĄD ATAKÓW: płomień, wiązka medyka, serie, odrzut i to, że lepszy strzela okazalej
  units3d.js      MODELE JEDNOSTEK, harwestera i samolotów (trzy stopnie szczegółu)
  unitworker.js   wątek w tle, który te modele buduje, żeby bitwa się nie zacinała
  surface3d.js    POWIERZCHNIE Z KODU: tekstury pieczone na GPU + materiały pancerza, liści, gruntu
  ground.js       TEREN Z KODU: wysokości, mapa sterująca gruntu, rozstawienie drzew, lejów, zapór
  hud.js          HUD w DOM (paski, pasek budowy, suwak, karty, log)
  ordersui.js     panel rozkazów, celowanie, limit armii, zegar głowicy wroga (DOM)
  runui.js        ekrany wyprawy: dobór, mapa, nagroda, droga karty, magazyn, warsztat, skład, kariera
  staffmap.js     mapa sztabowa: rzeźba, lasy, rzeki i żywa linia frontu
  skin.js         ramki, przyciski i panele rysowane w kodzie
  icons.js        własne ikony (pismo składane przez tools/ikony.py)
  input.js        dotyk/mysz (pan/tap) + przyciski + klawiatura
  meta.js         warianty pola (modyfikatory) + eskalacja między runami
                  (localStorage) + metryki i RAPORT KOŃCOWY do analizy
  missions.js     DANE misji i światów (zero logiki rozgrywki)
  campaign.js     ramka misji: cel z danych, punkt kontrolny, migawka, ocena, postęp
  menu.js         menu · wybór misji · odprawa · ocena sztabu (DOM)
  game.js         punkt wejścia: budowa pola pod misję + pętla; ładowany z index.html
  audio.js        DŹWIĘK Z KODU: broń, sygnały, muzyka idąca za walką; rejestr własnych próbek
  drgania.js      DRGANIA telefonu, tam gdzie przeglądarka to umie
  reklama.js      REKLAMY ZA NAGRODĘ: wtyczka na dostawcę, bez niego nie ma żadnych przycisków
  zakup.js        PAKIET DOWÓDCY: jednorazowy zakup, też wtyczka na dostawcę
  i18n.js         JĘZYK: warstwa na wyjściu (DOM i napisy na polu), polski zostaje w kodzie
  lang/en.js      słownik angielski
assets/fonts/     Saira i szablon (OFL) oraz pismo z ikonami
assets/           stare arkusze PNG (nieużywane) i miejsce na dźwięki — patrz assets/README.md
```

Zależności idą w jedną stronę:
`config → state → (economy · sectors · buildings · enemy · cards · sim · meta) → render · hud · input → game`.
Obraz ma własny łańcuszek obok: `surface3d → mesh3d · kit3d → units3d → scene3d · ground → render`.
Cały balans jest w `src/config.js` — te same stałe co w oryginale.

## Warianty runu, eskalacja i raport (meta.js)

Każdy run to nie tylko losowa doktryna wroga — na starcie losują się **warianty
pola** (modyfikatory: twardszy bastion, szybsze fale, mgła wojny, cięższe
pancerze, żyzne złoża…), więc dwa runy tej samej doktryny grają inaczej.
**Eskalacja** rośnie o 1 z każdą **wygraną** (porażka jej nie podnosi), do sufitu 15
(trzymana w `localStorage` pod `front.meta`): front stopniowo się zaostrza, a wariantów
losuje się więcej naraz (1 → 2 → 3). Dorzuć nowe warianty do tablicy `MODIFIERS`
w `src/meta.js`. Początek partii to walka piechoty: pierwsze trzy budynki każdej
doktryny to baraki, kontry wywiadu ruszają od 5. fali, linia startuje na PRZEDPOLU.

Na **koniec runu** powstaje raport: skrót na ekranie końca (**⧉ KOPIUJ RAPORT**
kopiuje pełny JSON), pełny obiekt w konsoli (F12) i historia ostatnich 30 runów
w `localStorage`. Raport ma **rozbicie dochodu** wg źródła (ruda, sektory, baza, łupy
z bastionu, złom, karty) plus sumę wydatków — to jest podstawa do balansu ekonomii. Z konsoli: `__front.meta()` (podgląd), `__front.resetMeta()`
(zerowanie eskalacji) — dostępne pod `?debug` w URL.

## Reklamy za nagrodę

`src/reklama.js` nie zna żadnej sieci. Dostawcę wstawia opakowanie gry przed wczytaniem `game.js`:

```js
window.frontReklamy = { gotowa: () => true, pokaz: async miejsce => true };   // true = obejrzana do końca
```

Miejsca: `szansa`, `karty`, `slawa`, `korpus`. Limity i nagrody są w `run.js`, żeby dało się je sprawdzić
bez ekranu. Bez dostawcy gra nie pokazuje ani jednego przycisku z reklamą. `?reklama=test` wstawia
planszę zastępczą na trzy sekundy i pozwala przejść cały obieg.

**Pakiet dowódcy** (`src/zakup.js`) działa tak samo: opakowanie wstawia `window.frontSklep` z ceną, stanem
zakupu i funkcjami `kup` oraz `przywroc`. Pakiet otwiera korpusy i daje nagrody z reklam bez reklam.
Po udanej wyprawie próbnej (wygrana albo drugi front, `ofertaPoProbie` w `run.js`) ostatni ekran pyta o niego
jedną linijką, która rozwija się w pełną ofertę.
O tym, czy gracz go ma, decyduje tylko sklep; gra niczego nie zapisuje. `?sklep=test` to zakup na próbę.

## Laboratorium wyprawy

`tools/wyprawa-test.mjs` rozgrywa całe wyprawy w samym Node, bez przeglądarki i instalowania
czegokolwiek: ładuje prawdziwe `src/`, a obraz i interfejs podmienia na atrapy. Wyprawa to 5–10 s.

```bash
RUNS=8 BOT=sredni node tools/wyprawa-test.mjs                 # typowy gracz
ROZKAZ=1 RUNS=6 BOT=sredni node tools/wyprawa-test.mjs        # sześć kolejnych rozkazów dnia
POPRAWKI="E.rate=6;DZIALA.dmg=20" node tools/wyprawa-test.mjs  # próba innych liczb bez zmiany kodu
TYLKO=inf FRONTY=2 node tools/wyprawa-test.mjs  # bot wysyła tylko te karty (po przecinku), wyprawa kończy się na drugim bossie
```

`tools/sila-test.mjs` mierzy pojedyncze klocki: losuje talię, trofea i wsparcie, rozgrywa jedną bitwę
i porównuje stratę sztabu z daną kartą i bez niej (plus znaczy, że karta pomaga). Awanse i drogi z poziomu II czytaj
ostrożnie: zależą od przebiegu bitwy, a w losowej talii droga rzadko ma się z czym spotkać.

```bash
for z in 1 2 3 4; do JSON=1 N=120 GLEB=9 BOT=kolej ZIARNO=$((z*100)) node tools/sila-test.mjs > s$z.json & done; wait
PLIKI="s1.json s2.json s3.json s4.json" node tools/sila-test.mjs      # jedna tabela z 480 bitew
```

`BOT=kolej` wysyła karty równo po kolei, więc mierzy karty, a nie gust bota. `SKNERA=0/50/100/150` każe
botowi `gracz` trzymać taką rezerwę, a `ROZKAZY=0` zabiera mu „Trzymaj” przed szturmem i „Cofnij”, gdy jest słabszy.
Wiersz `tłok` pilnuje, ile jednostek stoi na polu: powyżej 25 po pół minuty bitwa robi się kupą.

`PLAN=ogien|cel|polegli|okop|kasa|wsparcie|jedna` każe botowi ciągnąć karty, drogi i trofea w jedną stronę.
To sposób na pomiar, czy z mechanik da się złożyć różne talie. Gra tych nazw nie zna i graczowi ich nie pokazuje.
`NOWY=1` to pierwsza gra w życiu: dwa oddziały, bez doboru.

`KATALOG=ścieżka` ładuje `src/` z innego katalogu, na przykład
z `git worktree` starszej wersji, i pozwala porównać dwie wersje gry tym samym botem.

`BAZA=koszary,rafineria` mówi botowi, co ma stawiać najpierw, `BAZA=0` każe mu nie budować nic, a bez tej zmiennej kolejność jest losowa.
Wiersze `baza, front N` pokazują liczbę budynków, ile z nich ginie w bitwie, limit pola i bazę wroga.

Boty pokazują różnice między wersjami, nie trudność dla człowieka. Małe próby mocno się wahają:
o balansie mów dopiero od kilkunastu wypraw, licząc je równolegle z różnym `ZIARNO`.

## Bot testowy (balans)

`tools/bot-test.js` rozgrywa partie w przeglądarce bez okna i wypisuje wynik każdej:
fala, czas gry, najniższy stan sztabu, stracone obiekty, szczyt sił obu stron. Służy do
sprawdzenia po zmianie balansu, czy partia ma koniec i czy da się ją wygrać.

```bash
npm i playwright                                 # raz
node tools/bot-test.js                           # 4 partie gry dowolnej
RUNS=5 MISJA=m2 node tools/bot-test.js           # jedna misja od zera, pięć razy
KAMPANIA=1 RUNS=1 node tools/bot-test.js         # m1→m6 z PRZENIESIONĄ bazą
```

**Bez serwera HTTP** — skrypt sam podaje pliki gry przeglądarce. **Symulacja liczy się
wprost**, nie w tempie klatek (ten sam krok 0,05 s co w grze), więc dziesięciominutowa
misja to kilka sekund, a cała kampania — pół minuty. Wszystkie zmienne (`STYL`, `BUDOWA`,
`PATCH`, `MASA`, `TRACE`…) są opisane w nagłówku pliku.

Dwie rzeczy, które wyszły dopiero przy pomiarze 29.11.2026:

- **Kolejność budowy waży więcej niż plan fal.** Stary porządek bota nigdy nie odkładał
  na radar ani fabrykę (gniazdo za 180 zawsze było w zasięgu) i przez całą misję grał
  czterema barakami piechoty. `BUDOWA=auto` gra więc misje bez suwaka profilem obronnym
  (gniazda przy froncie), a resztę idąc po drzewku techniki; `BUDOWA=stary` zostaje,
  żeby zmierzyć gracza, który nie przeczytał odprawy.
- **Mierz kampanię, nie misję.** Baza przechodzi dalej, więc wynik misji N zależy od
  tego, z czym gracz wyszedł z N−1. Ten sam plan misji 4 dawał 0/13 po starym finale
  dwójki i 6/8 po nowym. Pięć powtórek z jednego punktu kontrolnego to jedna próbka —
  niezależne przejścia całej kampanii (`KAMPANIA=1 RUNS=1`, kilka razy) to dopiero pomiar.

Bot nie kituje, nie naprawia i nie przesuwa budynków — pokazuje dolną granicę, nie grę człowieka.
Pomiar z 13.09.2026 (gra dowolna): 8 partii, 0 zwycięstw, bastion 0–3%.
Pomiar z 15.09.2026 (misja 6): porażka, fala 39–42, 18–19 min, bastion 0%, a armia
stoi 643 px od bastionu od 8. fali — wróg skaluje się szybciej (269 jednostek na
polu wobec 182). Rozbiór na liczby: `FRONT.md` §3, „Pomiar 15.09.2026".

## Kampania

Gra startuje **menu**: KAMPANIA (Świat I — „PIERWSZY FRONT", sześć misji) albo
GRA DOWOLNA (otwiera się po przejściu świata). Misja to jeden krok frontu: cel
z danych, własna siatka, własny pasek budowy, własny wróg. Baza przechodzi między
misjami; „POWTÓRZ" wraca do **punktu kontrolnego** na start misji, nie do początku
świata.

Ocena po misji to **jedno słowo i dwie–trzy liczby** (`PRZEŁAMANIE · Fala 8 ·
Straty 12`), nie gwiazdki — i **nie bramkuje postępu, tylko odblokowuje**.

To jedna ramka dla obu trybów: gra dowolna to rekord `SKIRMISH` w `src/missions.js`,
a nie drugi silnik. **Nowa misja = wpis w tabeli, nie nowy kod** — jeśli dodanie misji
wymaga dotknięcia `sim.js`, ramka jest zepsuta.

```
src/missions.js   DANE: sześć misji Świata I + gra dowolna (zero logiki)
src/campaign.js   RAMKA: cel z danych, punkt kontrolny, migawka, ocena, postęp
src/menu.js       EKRANY: menu · wybór misji · odprawa · ocena sztabu
```

Pełny projekt gry — kształt pola 1/3/1, treść każdej misji, co odrzucone i dlaczego,
kolejność robót: **`FRONT.md`**. Rozkazy generała (aktywne moce) są w grze dowolnej:
opis niżej, pierwotny pomysł z generałami w `docs/rozkazy.md`.

### Misja kampanii jest autorska, nie losowana

Układ złóż (`ore`) i plan fal (`waves`) każdej misji są **zapisane z ręki** —
inaczej nie da się jej zbalansować ani zmierzyć.

```js
ore:['....#.',                              // # ruda · o uboga · . puste
     '......',
     '..#...'],
waves:[{t:45, inf:2}, {t:38, inf:3}, …],    // t = sekundy DO tej fali
```

Przy planie wróg się nie rozbudowuje, a szturm kończy się tam, gdzie kończy się
lista. Losowanie (ruda, doktryna, warianty pola, eskalacja) zostaje **grze dowolnej**.
Wszystkie sześć misji ma dziś plan z ręki; `checkWavePlan` pilnuje trzech błędów
w danych, których nie widać po liczbach (plan krótszy od terminu, `after` poza
planem, odstęp fali ≥ 60 s). Misja może też **dopisać** wymaganie budynku
(`reqAdd`) albo je **zdjąć** (`reqDrop`) — finał korzysta z drugiego, żeby
bateria artylerii wymagała fabryki zamiast laboratorium.

Skala planu to **liczba budynków wroga na falę**: proceduralny przeciwnik
wystawia jedną jednostkę na budynek i rośnie o ~1 budynek na falę, więc plan,
który brzmi groźnie, bywa trzykrotnie za ciężki. Krzywe z misji obronnych nie
przenoszą się na polowe — tam armia jest rozciągnięta na trzy drogi i ma jeszcze
nacierać.

Krzywe są **kalibrowane botem**, nie na wyczucie:

| | wygrane | czas | sztab min | stracone obiekty |
|---|---|---|---|---|
| M1 | 3/3 | 2:14 | 100% | 0 |
| M2 | 3/3 | 5:57 | 55% | 13 |
| M3 | 1–2/3 | 3:03 | 100% | 0 |
| M4 | 3/5 | 5:51 | 64% | 11 |
| M5 | 2/5 | 6:25 | 81–93% | 14 |
| M6 | **0/2 — nieprzechodnia** | 38:00 | 100% | 0 |

**Ta tabela jest sprzed zmiany tempa walki** (`TTK_MUL` 1.6: wolniejsze zabijanie
nakłada fale na siebie i osłabia działa bazy) i była mierzona innym botem. Stan
z 29.11.2026, dziesięć niezależnych kampanii z przeniesioną bazą, bot idący po drzewku:

| | przed poprawką | po poprawce | czas | uwagi |
|---|---|---|---|---|
| M1 | 10/10 | 10/10 | 1:03 | |
| M2 | zła obrona 0/15 · dobra 3/3 | zła 5/5 (sztab 11–76%) · dobra 5/5 | 4:36 | finał 26+6 → 20+5 |
| M3 | 12/19, wygrane w 1:39 przed pierwszym szpicem | 16/16 | 2:33 | cel zalicza się od fali 5, nie 3 |
| M4 | 0/13 — kampania tu stawała | 14/16 | 4:38 | fale bez zmian — wynik robi baza z M2 i M3 |
| M5 | (bot nie dochodził) | 10/10 | 4:43 | **spacerek**: 55 jednostek na 10 wroga |
| M6 | (bot nie dochodził) | 10/10 | **3:49–5:53** | **za krótko**: cel to 12–18 min |

Dwie zmiany w danych: lżejszy finał misji 2 (klif w ostatnich trzydziestu sekundach)
i późniejsza bramka celu w misji 3. **Misje 5 i 6 zostały nietknięte i są za łatwe dla
rozbudowanej bazy** — a masą fal łatwo to przestrzelić: przy ×1,5 bot wygrywa piątkę
4/5 i finał w 7–9 minut (raz pat na 25), przy ×2,0 piątkę 1/5, przy ×2,5 nigdy; słabsza
baza ma ten próg niżej. To decyzja projektowa, nie liczba do podkręcenia (szczegóły:
`FRONT.md` §3b, „Pomiar 29.11.2026").

Bot to dolna granica — nie kituje, nie rozgrywa suwaka, nie przesuwa budynków.
Wyzwanie robi **rytm (szpice i oddechy), nie masa**: przy potrójnej liczbie
piechoty, ale równym strumieniu, bot wygrywał ze sztabem na 100%. Krzywa jest
też związana z **kosztem kratki** — powrót działek na siatkę zabrał misji 2 cały
stopień trudności (ta sama krzywa: 0/3 zamiast 3/3), a klif jest ostry: +1 s na
falę to wciąż 0/3, +2 s to 3/3. Szczegóły i pomiary: `FRONT.md` §3b.

### Siatka bazy, działka i PRZESUŃ

Działko (GNIAZDO RAK.) **stoi na kratce** i konkuruje o nią z rafinerią i barakiem —
to jest jego prawdziwa cena. Osobne stanowiska przed bazą były tu przez chwilę
i zdejmowały decyzję: skoro nic nie kosztują poza kredytami, stawia się je zawsze.

Pomyłkę odkręca **PRZESUŃ** (od misji 2): budynek idzie na inną kratkę za **25 %
wkładu** (kupno + ulepszenia) i jest przez **3 s martwy**. Rozbiórka jest wyjściem
z martwego budynku, PRZESUŃ — z martwego układu.

Siatka bazy rośnie przez całą kampanię i **nigdy się nie kurczy**: 18 kratek w misji 1
(6×3, najciaśniej), 24, 30→35, 35→42, potem 42. Każdy zajęty cel na drodze daje raz
nową kolumnę — **miejsce jest nagrodą za teren, nie stanem wyjściowym**.

### Przejście między misjami

Nowa misja to nie nowa plansza. Budynki, ulepszenia, kredyty i wyeksploatowane
złoża zostają; dochodzi plansza (dłuższe pole, drogi, cele) i przestawia się widok
przy zachowanym zoomie. Armia ginie — front zostaje za nami, wojsko odbudowujesz.

### Rozmiar mapy

Długość korytarza to **jedna liczba w danych misji** (`len`), a wszystko na nim —
stanice, mini-sztaby, progi kształtu, przyczółek wroga — podane jest **ułamkami**
tej długości. Skaluje się z mapą także promień przejmowania i prędkość marszu
(`SPD_MUL`, wykładnik 0.6 — większa mapa to realnie dłuższy przemarsz, nie ten sam).

**Zasięgi broni i rozmiary jednostek NIE skalują się.** W zasięgach zakodowane są
kontry; przeskalowanie ich rozjechałoby wszystkie luki między jednostkami. Warstwa
taktyczna zostaje identyczna — zmienia się tylko, ile jej mieści się na mapie.

### Drogi (kształt pola 1/3/1)

Za wąskim gardłem przy bazie korytarz rozchodzi się na **niezależne drogi** i zbiega
dopiero w leju przed bastionem:

```
        /-- DROGA GÓRNA ---- [MOST] --------- [BATERIA] --\
 BAZA -|--- DROGA ŚRODKOWA ------- [WĘZEŁ] ---------------|-- LEJ -- BASTION
        \-- DROGA DOLNA -- [SKŁAD] ------ [WIEŻA] -------/
```

**Każda droga ma swoje cele, a każdy rodzaj daje co innego:** MINI-SZTAB kredyty,
MOST moc, SKŁAD kratki, WIEŻA radar, BATERIA ścina fale wroga o 25%. Do tego każdy
zajęty cel daje raz nowe kratki. Dlatego „którą drogą" jest decyzją o zysku, nie
o kierunku — a `ROZDZIEL` i `CAŁOŚĆ NA GÓRNĄ` to realnie różne plany.

Drogi są **od siebie oddalone** (390 px między osiami, w środku pola 530) i **różnej
długości** — łuk zewnętrznych dróg w misji 4 daje 2 540 px traktu wobec 2 048 środkowej,
czyli 24% dłuższy przemarsz za lepszy cel. (Do 30.11.2026 było 300 px i 15%: w rzucie
pod kątem trzy drogi zlewały się w jedno pole. Bot po zmianie: misja 4 — 7/8, misje 5
i 6 — 8/8, czyli jak przedtem.)

**Przydział do drogi jest rozkazem** — zmieniasz go dowolnie i w każdej chwili
(przyciski dróg, klawisze `Z/X/C/V`). Przerzut kosztuje czas przeprawy, nie kredyty.
Skupienie armii na jednej drodze przestawia też kamerę na tę drogę. Przy kształcie
`'1'` droga jest jedna i cały mechanizm jest niewidoczny.

## Wyprawa: tryb główny, roguelike

Decyzja z 22.12.2026: rozgrywka ma iść w stronę Warpipsa (wrzucasz oddziały z talii, one walczą
same), z rogalikową wyprawą dookoła, i być od niego lepsza obrazem i tempem. Partie z budową bazy
zostają w menu bez zmian. Oba tryby jadą na tym samym silniku i tej samej scenie.

| plik | co robi |
|---|---|
| `src/battle.js` | bitwa: talia, dochód, punkty na drodze, awanse, dowódca wroga, bossowie. Stan w `S.kr` (`null` = to nie wyprawa) |
| `src/run.js` | wyprawa: karty, trofea, mapa węzłów, zdarzenia, magazyn, sława i zapis (`front.wyprawa`, `front.wyprawa.meta`) |
| `src/baza.js` | baza między bitwami: budynki, ceny, co otwierają, i to samo dla wroga (same dane) |
| `src/kariera.js` | stopnie, trzy zadania na dziś i medale; wszystko płaci sławą (`front.kariera`) |
| `src/runui.js`, `run.css` | ekrany między bitwami i pasek bitwy; klasyczny HUD schodzi wtedy z ekranu (`body.run`) |

**Bitwa** trwa zwykle 2–3,5 minuty. Cała biegnie na 80% zegara (`RB.TEMPO`, uwaga gracza z 23.12.2026: „za szybkie to wszystko”). Zasady, które robią tempo:
- **jedna karta = jedna jednostka** (uwagi gracza z 23.12.2026: „może mniej jednostek”, „nie wiem, czy nie zawsze powinno
  spawnować po 1, chyba że umiejętności to zwiększają”, „limit jednostek jest dziwny”). Więcej wystawiają tylko droga
  „Pospolite ruszenie”, awans „Pełne drużyny” i trofea. Limit to zwykła liczba jednostek na polu (`RB.CAP`, 12, było 10), bez wag.
  Żołnierz jest za to wart kilka razy tyle co w grze dowolnej (`battle.KREPA`, po obu stronach; obrażenia od min, ognia
  i wsparcia skaluje `razy`). Laboratorium wypisuje tempo w wierszu `tempo`;
- **trzy grupy celów, trzy kontry** (`battle.GRUPA`, `BIJE`): ludzie, pojazdy, lotnictwo. Każda karta jedne bije mocno, inne słabo,
  i mówi to wprost („Bije”, „Słabo”). Pasek pod mapą frontu liczy wroga w tych samych trzech grupach, karta zapala zielony znak,
  gdy bije to, co stoi na polu, a iskry pokazują trafienie mocne i odbite. Wróg też kontruje: w co trzecim wyborze, a w głębi
  wyprawy częściej, bierze jednostkę, która najlepiej radzi sobie z całym Twoim wojskiem na polu (`RB.E.odp`, `odpD`),
  więc jedna karta w kółko się nie opłaca;
- **papier, kamień, nożyce jeden na jednego** (`battle.KLADZIE`, prośba gracza z 24.12.2026): ludzie z bronią > rakietowiec >
  wszystko, co jeździ i lata > ludzie. Pełna tabela niżej. Pilnuje jej `tools/pojedynki-test.mjs`;
- **rezerwa pracuje** (`RB.REZ`): każde 50 kredytów w kasie, do trzech razy, przyspiesza dochód. Czekanie na
  lepszą kartę jest ruchem, a nie przerwą;
- **rozkazy ważą**: „Trzymaj” zatrzymuje wojsko tam, gdzie jest, i po chwili je okopuje (−26% obrażeń),
  „Cofnij” schodzi z ognia do najbliższego punktu z tyłu, najwyżej o 260 px, i leczy za linią;
- **kontratak**: szturm to co najmniej cztery jednostki wroga, które ruszyły razem (patrz „Zbiórka” niżej). Gdy padnie 70% jego
  składu, przez 10 s „Naprzód” bije o 35% mocniej;
- **ciosy bossa** (`battle.CIOS`): zapowiedź na ziemi i jedna dobra odpowiedź, szarża każe się cofnąć, a rakiety
  przeczekać na „Trzymaj”. Dobra odpowiedź odsłania bossa: przez 7 s bierze o 70% więcej obrażeń;
- **wszyscy wychodzą ze swojej bazy** (uwaga gracza: „zawsze z bazy jednostki powinny wychodzić”). Drogę do frontu pokonują
  równą kolumną (`RB.MARSZ`: 62 px/s, nikt nie idzie więcej niż 1,5 raza szybciej od siebie). Wcześniejsze 2,4 raza wyglądało
  jak ślizganie: nogi nie nadążały przez 23% czasu, teraz przez 2%. Kamera trzyma się naszej czołówki (`render.krWidok`);
- **budynki przy drodze** (`battle.PUNKT`, uwaga gracza: „nie bardzo wiadomo, co dają, muszą być bardziej strategiczne, a walka
  o nie bardziej zażarta”). Każdy robi jedną rzecz dla tego, kto go trzyma, i napis przy nim mówi jaką: kasa polowa płaci,
  skład obniża ceny kart, łączność przyspiesza wsparcie, bateria strzela, przeprawa daje miejsca. Dopóki trzyma go wróg, to samo działa
  przeciw Tobie. Punktów broni okopana załoga (`RB.ZAL`), a samo przejęcie trwa 24 s w pojedynkę i 15 s w trzech (`RB.CAP_N`). Po zdobyciu masz 11 s na decyzję (`RB.WYBOR`): działo za 45,
  które trzyma punkt, albo ogień, 80 kredytów od ręki i budynek stracony dla obu stron. Wróg wraca: odsieczą w trakcie
  zdobywania (`RB.ODSIECZ`), kontratakiem (`RB.KONTRA`) i desantem na zdobyte tyły, zapowiedzianym 4 s wcześniej (`RB.DYW`).
  Bez działa i bez reakcji odbija co trzeci–czwarty punkt, przy dziale co dziesiąty.
  Skład obniża ceny o 15% (`RB.SKLAD`). Do 24.12.2026 skracał powrót kart, co nic nie dawało: sam cooldown blokuje kartę przez
  ok. 5% czasu, resztę robią kredyty i limit wojska. Cooldown pilnuje różnorodności: bez niego ta sama karta szła drugi raz
  z rzędu w 55% przypadków zamiast 19%;
- **sztab ostrzeliwują działa przy punktach wroga** (`RB.DZIALA`, `battle.dziala`): przy każdym punkcie, który trzyma wróg,
  stoi czerwone działo z licznikiem „w sztab za N s”. Milknie, gdy tylko wejdziesz w strefę punktu, a wybucha, gdy go odbijesz.
  Wcześniej rakiety leciały w sztab znikąd i gracz pytał, „dlaczego bastion strzela do bazy”. Bastion strzela do wojska
  pod murami, a w sztab dopiero podczas oblężenia i też z licznikiem (niżej). Sztab ma jedną wytrzymałość na całą wyprawę, więc przeciąganie bitwy kosztuje;
- **„Naprzód” idzie od punktu do punktu** (`battle.krLinia`): oddział najpierw zajmuje punkt po drodze, dopiero potem rusza na mury;
- **mury są odcinkiem, nie kropką** (`sim.mur`, `sim.celY`): każdy strzela w kawałek ściany przed sobą. Wcześniej wszyscy celowali
  w jej środek i pod bastionem się przepychali (strzelało 78% wojska pod murami, teraz 93%). Zasięg bastionu to 150 px od ściany, rysuje
  go czerwona linia, a haubica i snajper biją dalej. Wojsko staje pod ścianą i nie wchodzi w środek;
- bastion pada w trzech odcinkach: przy 66% i 33% zamyka bramy (6 s osłony) i rzuca odwody, a jedna salwa nie przebije dwóch
  progów (`RB.MUR`, `wMur`). Od dojścia pod mury do końca bitwy mija zwykle 70–100 s, z tego 40–50 s od pierwszego trafienia w mur (kiedyś całe oblężenie trwało 4–14 s, gracz: „bastion pęka za szybko”).
  Mury kruszeją z czasem (`RB.CRACK`), a po 150 s wróg się wykrwawia (`RB.E.tired`), więc żadna bitwa nie stoi w miejscu;
- osłonę widać **na murach**: ściany świecą lodowym błękitem i gasną razem z licznikiem, a pociski odbijają się od nich iskrami
  (`scene3d.oslonaMuru`, `surface3d` FOSL). Dawny pierścień na ziemi wyglądał jak efekt wokół naszych żołnierzy;
- do 24.12.2026 licznik osłony w wyprawie stał w miejscu: osłona z pierwszego progu trwała do końca bitwy (średnio 50 s zamiast 12),
  a salwy bastionu, które na nią czekają, po tym progu już nie padały. Po naprawie salw jest 2,0 zamiast 1,2 na oblężenie, a mur ma
  o 40% więcej życia (`run.mission`). Trudność została ta sama (`BOT=gracz`, 48 wypraw na komórkę, błąd ok. ±7 punktów):
  `SLAWA=120` 29% → 29% wygranych, `SILNY=1.45 SLAWA=700 WYGRANE=2` 42% → 44%;
- gdy sztab straci trzecią część siebie w jednej bitwie, raz odrzuca atak (OSTATNIA LINIA);
- **awans to decyzja, nie odruch**: najwyżej trzy w bitwie (`RB.AW`), każdy mocny, z trzech różnych grup,
  z ikonami oddziałów, których dotyczy. Dwa z nich działają tylko przy rozkazie „Naprzód” albo „Trzymaj”.
  Przez pierwsze 0,45 s karta nie przyjmuje dotyku, bo wyskakuje pod palcem;
- **wywiad**: skład rzutu zapada do 7 s przed wejściem (`battle.planuj`, `RB.E.wywiad`) i stoi na pasku
  pod mapą frontu, a karty dostają znak, czy to biją, czy od tego giną (`battle.ocena`). Kontra jest
  dzięki temu planem, a nie odpowiedzią po fakcie. Gdy nic nie wychodzi, ten sam pasek pokazuje grupę, która zbiera się do ataku.

**Pierwsza gra** pomija wybór korpusu, dobór i mapę: z menu prosto do bitwy z dwoma oddziałami, która czeka, aż gracz wyśle
pierwszy oddział. Dymki `NAUKA` (`runui.js`) stoją przy tym, o czym mówią, pojawiają się, gdy to ma
sens, i znikają, gdy gracz to zrobił. Kolejne bitwy nie mają żadnych podpowiedzi.

**Rozkaz dnia** (`run.rozkaz`, menu albo `?rozkaz` w adresie): jeden front, na dany dzień ten sam dla
wszystkich (korpus, dwa trofea, mapa, nagrody i boss z ziarna daty), wszystkie karty odblokowane,
5–10 minut. Liczy się pierwsza próba, następne są treningiem. Wynik to punkty i rząd kolorowych
kwadratów do wklejenia znajomym; osobny zapis `front.rozkaz` nie rusza zwykłej wyprawy.
Ten sam przebieg dostaje ten sam los (`run.los`), ale bitwa jest już zwykłą losową bitwą.

**Wyprawa** to trzy fronty (zielona dolina, piaski, biała północ), każdy z mapą rozgałęzionych
węzłów i bossem. Karta ma trzy poziomy, ta sama karta drugi raz podnosi poziom. Trofea to mnożniki
albo flagi zmieniające zasady; wszystko mówi jednym słownikiem (`battle.addMods`: `dmg`, `hp:foot`,
`rate:veh`…), więc nowe trofeum to jeden wiersz w `run.TROF`. Przerwana bitwa czeka na mapie
i zaczyna się od nowa; nie da się jej ominąć.

**Cele dodatkowe** (`battle.CELE`): każda bitwa poza pierwszą ma jeden, widoczny na mapie i na pasku bitwy
(czas, straty sztabu, liczba oddziałów, komplet punktów, odparte szturmy, weterani). Zaliczony daje 16 żołdu.

**Siedem terenów** (`run.TEREN`). Uwaga gracza z 23.12.2026: „3 mapki takie same, wygląda jak powtórka tego samego” i „chyba
dłuższa plansza”. Teren zmienia kształt drogi, długość, liczbę i rodzaj budynków oraz to, co stoi przy drodze (`ground.js`).
Po drugiej prośbie o dłuższą planszę wszystkie urosły o jedną trzecią (2100–3500 px).
Sąsiednie węzły na mapie dostają różne tereny, a opis węzła mówi, jaki i co na nim jest do zajęcia.

**Zasięgi i rytm strzału** (`RB.BRON`). Uwaga gracza: „czołgi czy rakietowcy praktycznie 0 zasięgu, musi być fajna animacja
ataku, odpowiedni czas dla każdej jednostki”. Każda broń ma w wyprawie własny zasięg, takt i czas po strzale: rakietowiec
klęka, strzela raz na 2,4 s i przeładowuje, czołg bije co 2,4 s, piechota seriami. Ruch rozpisuje `ataki3d.RYTM`.

**Reset wyprawy**: „Zacznij wyprawę od nowa” stoi pod mapą i w pauzie. Karty i trofea przepadają, sława za wygrane bitwy zostaje.

**Zalążek zamiast gotowej talii.** Uwaga gracza z 23.12.2026: „Może nie powinniśmy zaczynać z 4 jednostkami a 2-3?”.
Korpus daje dwa oddziały, jedno wsparcie i jedno trofeum. Trzeci oddział wybierasz z trzech przed pierwszą bitwą,
czwarty przychodzi z nagród, piąte miejsce otwiera trzecia wygrana bitwa, a szóste pierwszy boss (gracz, 25.12.2026: „limit 4 jednostek
to za mało, przy drugiej części wyprawy jest dość nudno”; wcześniej było cztery przez cały front i pięć do końca). Przy każdej bitwie na mapie stoi jedna pewna
nagroda (`run.rozpisz`), więc trasa jest wyborem talii, a „Losuj od nowa” wymienia propozycje za żołd.

**Talie wynikają z mechanik.** Uwagi gracza z 23.12.2026: „brakuje mi różnych buildów, wygląda to dość losowo”
i „Buildy nie mogą być oczywiste - raczej mechaniki muszą dać możliwość”. Dlatego nie ma nazwanych taktyk, kompletów,
progów „3 z 5” ani podpowiedzi „to pasuje do Twojej talii”. Są za to klocki, które o sobie nawzajem nie wiedzą:

- **stany na polu** (`battle.stany`): płonie, namierzony, ogłuszony, okopany. Jedne karty je wywołują, inne z nich żyją;
- **drogi** (`run.SPEC`): na poziomie II każda karta wybiera jedną z dwóch, na całą wyprawę. Razem dwadzieścia;
- **trofea od zasobów**: polegli, kolejność kart, niewydana kasa, rany sztabu, mała armia, zmiana rozkazu, drugie
  uderzenie wsparcia. Trofeum nie jest proponowane, gdy w talii nic nie mogłoby go uruchomić (`gdy`), i to jedyny filtr.

Cel w dwóch stanach naraz bierze 2,2 raza więcej obrażeń, w trzech 3,5 (`RB.KOMBO`), i ma nad sobą „×2,2”. Na poziomie III droga działa mocniej (`d3`).
Ekran tłumaczy słowa użyte w opisie („Płonie: traci zdrowie przez 6 s”), ale nigdy nie mówi, co z czym łączyć.
Nowy klocek dopisuj tak samo: ma wywoływać stan albo z niego korzystać, a nie wymieniać z nazwy inną kartę.

**Kariera** (`kariera.js`): trzynaście stopni, trzy zadania na dany dzień, dwanaście medali po trzy stopnie. Płaci sławą,
czyli tą samą walutą, która odblokowuje karty, trofea i pięć korpusów (`run.TOR`, do 2700 sławy). Świadomie nie ma energii,
skrzynek, odliczania ani kary za opuszczony dzień. Po przegranej pierwszy przycisk to „Jeszcze raz” tym samym korpusem.

**Sterowanie:** `1–6` karty, `Q/W` wsparcie, `A/S/D` cofnij, trzymaj, naprzód, `Spacja` trzymaj albo
naprzód, `F` kamera na front, `Tab` prędkość, `Esc` pauza. Na telefonie wszystko jest pod kciukiem.

**Nowe jednostki** (tylko w wyprawie, `U[..].run`): snajper, miotacz ognia, medyk, śmigłowiec.
Śmigłowca trafiają tylko piechota, rakietowcy, snajperzy, łaziki i inne śmigłowce (`config.hitsAir`).

**Krainy** (`mission.biom`): barwę gruntu miesza shader (`surface3d.groundMat`, `uBio`), resztę
(liście, kurz, tonacja, pogoda) opisuje `BIOM` w `scene3d.js`.

**Rozkazy wroga** (`battle.dowodca`, `RB.WROG`; gracz: „przeciwnik też może trzymać pozycję i powinien”). Dowódca okopuje się
przy swoim wysuniętym punkcie. Okopany bierze o 26% mniej, ale haubica, miotacz i wsparcie biją go bez osłony.

**Zbiórka** (`RB.ZBIOR`, 24.12.2026; gracz: „idę jak walec, fale przeciwników chyba są za małe albo za słabo kontrują. Albo SI powinna
zbierać fale jednostek w grupy”). Pomiar przyznał mu rację: na pierwszym froncie w miejscu starcia mieliśmy trzy razy więcej siły,
a wróg ginął w grupkach po dwóch, bo każdy rzut szedł prosto pod lufy. Teraz:

- gdy linia wroga jest w ogniu, posiłki stają 300 px za nią i czekają na resztę. Grupa rusza, gdy ma 90% naszej siły, gdy dojdzie do niej
  duży (co trzeci) rzut, gdy straci punkt, gdy skończy się limit albo po 50 s. Za słaba czeka dalej;
- cztery jednostki naraz to **szturm**: baner mówi, ile ich idzie, i podpowiada „Trzymaj”. Szturm idzie do końca, a odparty otwiera kontratak;
- gdy stoimy pod bastionem, rzuty czekają **za murem** i robią wypad razem, najpóźniej po 26 s;
- gracz widzi to z wyprzedzeniem: pasek pod mapą frontu ma skład grupy i postęp do rozkazu, na mapie stoi znacznik z liczbą, a na polu
  krąg w miejscu zbiórki. W stojącą grupę można uderzyć wsparciem albo wejść na nią, zanim urośnie. Wtedy bije się od razu, bez szturmu.

Limit wroga (`E_CAP`) to 9 jednostek na początku i do 16 w głębi wyprawy, a jego koszary dodają 3. Liczy tylko tych w polu. Gdy liczył też załogi punktów, rozbicie załogi ostrzałem odblokowywało mu wojsko
i gracz z ostrzałem wygrywał rzadziej niż bez niego.

**Kontruderzenie** (`RB.KU`, `battle.kontruderzenie`, 26.12.2026; gracz: „powinno być bardziej przeciąganie liny”, „nigdy wróg nie pokonał
całkowicie mojej grupy”, „brakuje takiego wygrania na żyletki”). Pomiar botem, który gra jak on, dał to samo: my rozbijaliśmy trzy grupy
wroga na bitwę, on naszą w 1–8% bitew. Teraz:

- wróg zbiera **odwody**: z czasem, za każdego swojego zabitego i za każdy stracony punkt. Każdy nasz poległy je zmniejsza, więc kto wygrywa
  gładko, ten ściąga na siebie więcej, a kto przegrywa, dostaje chwilę oddechu;
- gdy odwody i czekająca grupa mają ponad dwa razy tyle siły, co nasze wojsko, wychodzą wszystkie naraz, dobrane przeciw nam i ponad limit pola.
  Pasek i baner pokazują skład i odliczanie 9 s wcześniej: czas na „Trzymaj”, „Cofnij”, wsparcie albo właściwą kartę;
- każde następne zbiera się dwa razy wolniej (`gas`), więc bitwa ma jedno, dwa przesilenia i koniec. Odparte otwiera kontratak, jak każdy szturm;
- **rozbita grupa**: gdy z naszego wojska zostanie 22%, odwody wroga są puste, a sztab daje 120 kredytów i gotowe karty;
- siłę liczy się prawdziwą (`mocU`: poziom, trofea, belki), a nie ceną. Dowódca ruszał wcześniej na dwa razy silniejszych od siebie.

W bitwach z bossem i w pierwszej bitwie nowego gracza kontruderzeń nie ma.

**Wróg pamięta** (`RB.ZNA`, `run.rozpoznaja`): przez pół minuty to, co wysyłaliśmy w tej bitwie, a między bitwami udział każdej jednostki
w wydanych kredytach. Pierwsze rzuty dobiera pod to, a mapa mówi, co „Rozpoznali”. Rzadziej wysyła też to, co od naszego wojska ginie,
a strzelcy z daleka to najwyżej połowa jego składu, żeby mieli kogo mieć przed sobą. Okopani odpowiadają temu, kto bije ich spoza zasięgu
(`sim.odlegly`): wcześniej snajper i haubica rozbijały załogi za darmo.

| `BOT=gracz` | front 1 | front 2 | cała wyprawa | nasza grupa rozbita (front 1 / 2 / 3) |
|---|---|---|---|---|
| gracz, który to zgłosił: `SILNY=1.7 SLAWA=300 WYGRANE=0`, przed | 100% | 98% | 78% | w 1 / 5 / 8% bitew |
| ten sam, po | 100% | 88% | 63% | w 12 / 27 / 18% bitew, wygrywa z nich 100 / 88 / 50% |
| sama piechota (`TYLKO=inf`), przed | 83% | 50% | – | w 3 / 41% bitew |
| sama piechota, po | 46% | 13% | – | w 69 / 80% bitew |
| słabszy bot: `SILNY=1 SLAWA=120`, przed → po | 79% → 88% | – | – | w 11 → 42% bitew |
| weteran: `SILNY=1.45 SLAWA=700 WYGRANE=2`, przed → po | 88% → 86% | 42% → 32% | 19% → 7% | – |

Próby po 12–40 wypraw, błąd ±8–14 punktów. Koszt: bitwy są o ok. 30 s dłuższe (131 → 164 s na froncie 1, 157 → 201 s na froncie 2).
Pierwsza bitwa nowego gracza: 40/40, bez zmian.

**Oblężenie** (`RB.OBL`, `RB.ODW`, `RB.KOF`, `battle.oblezenie`; gracz, 24.12.2026: „nadal za łatwo, jak dojdę do bastionu to już gg”).
Pomiar: kto doszedł pod mury, wygrywał 98% bitew, miał tam 11 razy więcej siły i nie tracił już nic ze sztabu, bo wróg bez punktów nie miał
ani kredytów, ani dział. Teraz, gdy padnie ostatni punkt i stoimy pod murami:

- wychodzi **garnizon** i okopuje się przed bramą. Jest dobrany przeciw naszemu wojsku i rośnie razem z nim (`cz`), więc większa armia
  spotyka większą obronę. Ma miejsca ponad limit pola;
- **działo bastionu** bije w sztab co 13 s, ale milczy, gdy ktokolwiek z naszych (poza śmigłowcem) stoi pod murem (330 px). To ta sama reguła, co przy punktach.
  Zegar jest na polu i na pasku bastionu, a zielona linia pokazuje, dokąd dojść. Gdy wróg odbije punkt, strzela działo przy punkcie, a to milknie;
- co 20 s **salwa** w największe skupisko wojska: krąg na ziemi, 3,2 s na „Trzymaj” (te same kręgi i ta sama rada, co przy ciosach bossa);
- odwody z progów 66% i 33% też rosną z naszą armią;
- **kontrofensywa**, raz na bitwę: gdy pod murem nie został nikt z naszych, szturm idzie odbić punkty, a garnizon uzupełnia straty.

W bitwach z bossem i w obronie tego nie ma. W pierwszej bitwie nowego gracza garnizon jest o ponad trzy czwarte mniejszy, a działo, salwy i kontrofensywa się nie włączają.

**Baza między bitwami** (`baza.js`, `run.buduj`, `battle.RB.BUD`, `RB.WB`; gracz, 24.12.2026: „trochę łatwo - myślę czy wyprawa nie
powinna mieć rozwoju bazy między misjami”, potem „zależy mi na zwiększeniu limitu jednostek i pogłębianie strategii - więc musi być
trudniej”). Próba przed budową: baza, która tylko dodaje procenty, podnosiła wygrane z 48% do 75%, czyli ułatwiała. Dlatego:
- **jedna budowa po każdej bitwie, za żołd**, z tej samej kasy co magazyn. Miejsc jest sześć, budynków osiem, każdy ma dwa poziomy;
- **wybierasz z trzech propozycji** (`run.ofertaBud`; gracz, 26.12.2026: „dostajemy od razu wszystkie możliwości i w sumie nie wiadomo co
  wybrać”; wcześniej było widać wszystkie osiem kafli, a opis dopiero po dotknięciu). Karta mówi, po co to jest („Więcej wojska na polu”), co robi i co się
  zmieni u Ciebie („Limit wojska 12 → 15”). To fakt, a nie rada. Pierwsza budowa to zawsze trzy nowe budynki. Działobitnia, gniazdo i laboratorium
  dochodzą po dwóch wygranych (`od` w `baza.js`), laboratorium dopiero przy karcie na poziomie II, warsztat po pierwszej stracie. Jest wśród nich
  najwyżej jedno ulepszenie, dopóki są nowe budynki, i coś, na co Cię stać, jeśli w ogóle na coś Cię stać. Niewzięte idą na koniec kolejki, a gdy nie budujesz, te same
  propozycje czekają do następnej bitwy, więc na budynek można odłożyć;
- budynek **otwiera** coś, czego bez niego nie ma: fabryka ciężki sprzęt, lotnisko lotnictwo, laboratorium poziom III kart, koszary
  miejsca na polu (12, a z koszarami 15 albo 18). Karty z budynku, którego nie masz, nie wypadają. Nowy budynek daje od razu jedną ze swoich kart;
- budynki **stoją na polu** obok sztabu. Co trzeci pocisk z dział przy punktach leci w budynek, a nad działem widać w który i za ile sekund.
  Zniszczony nie działa i zabiera swoje karty, dopóki go nie naprawisz (za żołd, bez limitu napraw). Odpowiedzi: zdobyć punkt, gniazdo rakiet, warsztat;
- **wróg też buduje**, po jednym po każdej bitwie, i widać to nad mapą razem z tym, co postawi następne. Każda elita to rajd na podany
  z góry budynek: wygrana go burzy albo nie pozwala go postawić;
- pierwszy front jest trudniejszy tylko dla kogoś, kto już wygrywał (`RB.WET.prog`, od kontruderzeń 2 zamiast 4). Pierwsza bitwa w życiu jest bez zmian, nikt nie strzela w niej w bazę.

Pomiar (bot `gracz`, `SILNY=1.45`, 700 sławy, dwie wygrane wyprawy, po 48 wypraw, przed zmianą 64): było 48% wygranych, teraz 27%, gdy bot zaczyna od koszar
i rafinerii, 21%, gdy od lotniska i gniazda, 17% przy budowie na ślepo. Bot, który nic nie buduje, wygrywał 14% na wcześniejszych, łatwiejszych
liczbach. Pierwszy front przechodzi 71–88% wypraw (było 98%). Wróg niszczy średnio 0,8 budynku na bitwę. Nowy gracz: pierwsza bitwa 40 na 40, cała
wyprawa 3 na 24 (przed zmianą 1 na 10). Zapis sprzed bazy dostaje budynki, bez których jego karty by nie działały (`run.dosyp`).
Trzy propozycje zamiast całej listy (26.12.2026, bot bierze z nich losowo) nie zmieniły trudności ponad błąd pomiaru: `SILNY=1.7 SLAWA=300` 13 → 17 na 30 wypraw,
`SILNY=1.45 SLAWA=700 WYGRANE=2` 5 → 3 na 48, pierwszy front nowego gracza (`NOWY=1 SLAWA=0`) 30 → 33 na 42.
W rozkazie dnia wróg zaczyna bez bazy, a gracz ma jedną budowę przed pierwszą bitwą; trudność jest podobna (bot `gracz` 6 na 28, było 4 na 14; `sredni` 6 na 28, było 1 na 14).

**Doświadczenie konta** (`run.weteran`, `RB.WET`). Pierwszy front wygrywał każdy bot, także słaby, a mocniejszy wróg od razu odcinał
nowych graczy. Siła wroga na początku wyprawy i siła oblężenia rosną więc z liczbą **wygranych wypraw**: 0,2 po kilku próbach, 0,55 po jednej
wygranej, 0,9 po dwóch, najwyżej 1,5. Celowo nie ze sławą, bo sława rośnie też od przegranych: przy pierwszej wersji (pełna siła od 300 sławy)
przeciętny bot z 700 sławy kończył 1 wyprawę z 48. Rozkaz dnia ma dla wszystkich stałe 0,2.

**„Trzymaj” odpowiada ogniem:** trafiony i jego sąsiedzi robią wypad do 170 px przed linię i wracają (`RB.TRZYMAJ`).

**Start bitwy** był najdłuższym zacięciem w grze (2,35 s przy procesorze zwolnionym 4×, teraz 1,13 s). Model twierdzy powstaje po
kawałku, gdy na wierzchu jest mapa wyprawy (`mesh3d.grzejTwierdze`, wołane z `game.js`; we wszystkich terenach to ta sama twierdza).
Teren liczy się kolumnami i pamięta oś drogi oraz oczko szumu (`render.kolumna`, `ground.szum`), z wynikiem co do bajtu jak przedtem.
Reszta to pierwsze wgranie modeli i shaderów do karty graficznej.

**Trudność po zmianie oblężenia** (24.12.2026, `BOT=gracz`, 36–96 wypraw na komórkę, błąd ok. ±6 punktów procentowych). `SILNY=1.45` daje botowi
o 45% więcej obrażeń i życia i udaje wprawnego człowieka:

| konto | przed | po |
|---|---|---|
| zwykły bot, `SLAWA=120`, bez wygranych (piechota, pancerny, desant) | 31% | 30% |
| zwykły bot, `SLAWA=700`, bez wygranych (te same) | 17% | 12% |
| `SILNY=1.45 SLAWA=700 WYGRANE=2` (cztery korpusy) | 66% | 44% |
| `SILNY=1.45 SLAWA=700 WYGRANE=4` (trzy korpusy) | jak wyżej | 27% |

- Silny bot z dwiema wygranymi po dojściu pod mury: przewaga 13:1 → 5:1, odrzucony choć raz w 23% → 49% bitew, sztab traci średnio 24 → 89 punktów (z 1000), a od dojścia
  do końca mija 40 → 76 s. Samą bitwę dalej wygrywa zwykle (99% → 96%): przegrywa się wyprawę, bo oblężenia kosztują sztab.
- Koszt: bitew dłuższych niż 5 minut jest 8% zamiast 2% (u zwykłego bota ok. 15%, na drugim froncie 26%). Do obserwacji.
- Pierwsza bitwa nowego gracza: 40/40, 2:09, bez zmian.

**Trudność po zbiórkach** (24.12.2026, przed zmianą oblężenia, `BOT=gracz SLAWA=120`, ziarna 1–711, po 96 wypraw na korpus, błąd ±5 punktów procentowych):

| | piechota | pancerny | desant | ogniowy | razem |
|---|---|---|---|---|---|
| przed (#71) | 57% | 47% | 52% | 51% | 52% |
| po | 41% | 24% | 27% | 34% | 32% |

- Pierwszy front wygrywa się dalej prawie zawsze (99%), ale nie za darmo: straty 5,2 → 9,6 jednostki na bitwę, bitew, w których wróg
  odpycha front o ponad 20% mapy, 23% → 37%, a wróg ginie w grupach po 3,2 zamiast 2,2. Na drugim froncie wygrane 95% → 87%.
- Bitwa trwa o 11 s dłużej (mediana 146 → 157 s), a ponad 5 minut zajmuje 5,5% bitew zamiast 4%.
- Pierwsza bitwa nowego gracza (`NOWY=1 JEDNA=1 BOT=klikacz`): 40/40, ok. 2 minuty, bez zmian.
- Zmierzone przed połączeniem z #71: `SLAWA=700` (piechota, pancerny i desant, 144 wyprawy) 31% → 16%, bot `sredni` z piechotą 56% → 35%,
  rozkaz dnia 9/16 → 3/16 (próba mała). `klikacz` nie wygrywa wyprawy ani przed, ani po.
- Do zrobienia: pancerny i desant straciły więcej niż piechota.

**Balans sprzed zbiórek (24.12.2026, boty z `tools/wyprawa-test.mjs`, po 64 wyprawy na korpus, losowe po 32):**

| bot | piechota | pancerny | desant | ogniowy | karna | co robi |
|---|---|---|---|---|---|---|
| `gracz` | 26/64 | 29/64 | 27/64 | 22/64 | 6/32 (przed #70) | czyta zapowiedź rzutu, trzyma rezerwę, używa rozkazów, podnosi poziomy swoich kart |
| `gracz` z `WYBORY=los` | 2/32 | 3/32 | 4/32 | 7/32 | – | tak samo gra na polu, ale karty, trofea i skład bierze na chybił trafił |

Bez karnej przemyślany wybór wygrywa 104 z 256 (41%), losowy 16 z 128 (13%). Przy 16 wyprawach ta sama komórka potrafi wyjść 5 albo 8, więc
porównuj sumy z co najmniej dwóch ziaren (`ZIARNO`). Pierwsza bitwa nowego gracza jest łatwa (16/16) i trwa ok. 2 minut.

**Powtarzalność.** Do 24.12.2026 to samo `ZIARNO` dawało różne wyprawy: `audio.js` losował ton wybuchu zależnie od prawdziwego zegara
i zjadał liczby losowe. Dźwięk jest teraz atrapą i trzy przebiegi dają identyczny wynik. Starsze liczby w tym pliku mają ten dodatkowy szum.

Co wyrównało korpusy: ogniowy, desant i pancerny zaczynają z oboma oddziałami na poziomie II (`KORPUS.lvl`). Przed #70 dało to na tych
samych ziarnach 24/64 zamiast 11, 24/64 zamiast 14 i 19/64 zamiast 8, a razem z #70 pancerny ma 29/64 (bez łazika na II: 15/64). Zamiana łazika na piechura, miotacza albo snajpera w korpusie pancernym nic
nie dawała. Kompania karna ma zostać najtrudniejsza; bot płaci tam sztabem tylko pod naciskiem i najwyżej 30 punktów za kartę.
Wcześniej pancerny przegrywał przez wsparcie startowe, nie przez czołgi (z ostrzałem 20/60, z dawnym „Zrywem” 13/84),
więc „Zryw” na 12 s zdejmuje teraz 30% obrażeń (`RB.ZRYW`), a ostrzał bije słabiej (40 zamiast 46).

**Czy da się złożyć różne talie** (`BOT=gracz PLAN=…`, 12–16 wypraw na plan, więc tylko orientacyjnie): ogień 12/16, trafiaj
w namierzonych 9/16, wsparcie 12/16, kasa 11/16, polegli 9/16, jedna karta w kółko 9/12, okopywanie 8/12 z korpusem
pancernym i tylko 5/24 z korpusem piechoty. Bez planu: 9/16. Pomiar sprzed zmniejszenia oddziałów i zmian z końca 23.12.2026, do powtórzenia. Kierunek ma więc sens tam, gdzie pasuje do niego początek talii.

**Tempo.** Uwaga gracza z 23.12.2026: „szybko pojawia się duża armia i zaczyna się masshowanie”. Wcześniej średnio stało
na polu 37 jednostek (razem z wrogiem), potem 18–20, a po drugiej uwadze („może mniej jednostek”) jest ich 10–11, po 30 s 13.
Wychodzi 5–7 kart na minutę zamiast 10–11. Zmiana jest w trzech miejscach naraz: wolniejszy dochód obu stron, dłuższa przerwa
między rzutami (`RB.E.pulse`) i mniejsze oddziały mocniejszych żołnierzy (`KREPA`).

**Krzywa trudności** (`RB.E.luk`): siła wroga liczy się z `K.d`, a nie wprost z głębokości, więc początek jest łagodny,
a trzeci akt trudniejszy od drugiego. Wcześniej trzeci akt był łatwiejszy niż boss drugiego.

**Zapas wroga ma sufit** (`RB.E.zapas`). Premia szturmu mnożyła kiedyś cały zapas dowódcy, więc po 200 s miał 114 tysięcy kredytów,
stał zawsze pod limitem i zabijanie go niczego nie zmieniało: silna talia nie wygrywała częściej niż przypadkowa. Teraz dochód wroga
rośnie wolno (`E.depth`), a trudność niesie mocniejszy żołnierz (`E.vk`) i większa grupa (`E_CAP`). `E.moc` to stała premia od drugiej bitwy;
pierwsza bitwa nowego gracza jej nie ma (`battle.wprawa`), a kto już grał, zaczyna od przeciwnika z drugiej.

**Zgranie talii** mierzy `tools/zgranie-test.mjs`: te same karty i poziomy, raz z pasującymi drogami i trofeami, raz z wylosowanymi.
Trofea ogólne (koszary, podwójny rozkaz, tryby, produkcja, bank, zwiad, worki, radiostacja, remont) były lepsze od dopasowanych, więc są słabsze.
Talia „cel” zabijała dość szybko i więcej obrażeń nic jej nie dawało (nawet ×2,2 w namierzonych). Pomogła inna nagroda: „Łowca maszyn” płaci
12 kredytów za zabitego namierzonego, a „Amunicja smugowa” skraca czekanie na karty. Po połączeniu z #67 i #68: „cel” od −15 do +116
zależnie od ziarna (było ok. −57), „ogien” i „stany” wyraźnie na plusie, reszta ok. zera lub trochę powyżej.

**Pojedynki** (`tools/pojedynki-test.mjs`, 26.12.2026, 80 starć na parę, połowa z każdej strony pola). Gracz: „sprawdź każdą jednostkę
ze sobą 1v1 i upewniaj się, że jest uczciwy papier, kamień, nożyce”. Wiersz ✅ wygrywa albo ❌ przegrywa z kolumną, liczba to
procent zdrowia, który średnio zostaje zwycięzcy:

| | Piechur | Rakietowiec | Miotacz | Snajper | Łazik | Czołg | Haubica | Kolos | Śmigłowiec |
|---|---|---|---|---|---|---|---|---|---|
| **Piechur** | – | ✅ 46 | ❌ 80 | ❌ 99 | ❌ 85 | ❌ 92 | ✅ 97 | ❌ 95 | ❌ 63 |
| **Rakietowiec** | ❌ 46 | – | ❌ 84 | ❌ 87 | ✅ 63 | ✅ 51 | ✅ 73 | ✅ 25 | ✅ 75 |
| **Miotacz** | ✅ 80 | ✅ 84 | – | ❌ 88 | ❌ 64 | ❌ 67 | ✅ 99 | ❌ 81 | ❌ 100 |
| **Snajper** | ✅ 99 | ✅ 87 | ✅ 88 | – | ❌ 73 | ❌ 74 | ❌ 47 | ❌ 78 | ✅ 55 |
| **Łazik** | ✅ 85 | ❌ 63 | ✅ 64 | ✅ 73 | – | ❌ 43 | ✅ 93 | ❌ 64 | ❌ 89 |
| **Czołg** | ✅ 92 | ❌ 51 | ✅ 67 | ✅ 74 | ✅ 43 | – | ❌ 33 | ❌ 36 | ❌ 100 |
| **Haubica** | ❌ 97 | ❌ 73 | ❌ 99 | ✅ 47 | ❌ 93 | ✅ 33 | – | ✅ 23 | ❌ 100 |
| **Kolos** | ✅ 95 | ❌ 25 | ✅ 81 | ✅ 78 | ✅ 64 | ✅ 36 | ❌ 23 | – | ❌ 100 |
| **Śmigłowiec** | ✅ 63 | ❌ 75 | ✅ 100 | ❌ 55 | ✅ 89 | ✅ 100 | ✅ 100 | ✅ 100 | – |

Najsłabsza kontra to rakietowiec na kolosa (79% wygranych), haubica na kolosa 93%, reszta 96–100%. Medyk
nie strzela, więc nie ma go w tabeli. Co było wcześniej i czego nie cofać:

- rakietowiec („Bije pojazdy”) przegrywał z łazikiem w 99% i z czołgiem w 82% starć, a śmigłowca nie bił nikt;
- poprawki `RB.BAZA` dostawał tylko gracz, więc nasz czołg zawsze bił taki sam czołg wroga. Teraz liczą się po obu stronach,
  a ceny kart (`run.CARDS`) i wartości u dowódcy wroga (`battle.VAL`) to te same liczby;
- haubica cofała się przed piechurem i co chwilę wychodziła mu o piksel z zasięgu, a to kasowało jego strzał (`sim.js`);
- dowódca wroga i zielony znak na karcie patrzą na typ jednostki, nie na grupę: na rakietowców nie wysyła się już czołgu.

**Poprawka z 26.12.2026** (gracz: „balans 1v1 jest taki sobie”). Układ par był cały, ale w grupie trzy na trzy zawodziły trzy kontry:
piechur i rakietowiec na haubicę po 50%, snajper na miotacza 25%. Teraz nie zawodzi żadna. Snajper strzela częściej i słabiej (co 2,8 s
zamiast 3,3), miotacz ma mniej zdrowia, piechur trochę więcej i mocniej bije pojazdy, haubica słabiej bije ludzi. Dwóch piechurów
z medykiem wygrywa teraz z trzema piechurami w 90–100% starć (było 25%); rakietowcom i miotaczom medyk w tak małej grupie dalej nie pomaga.
Śmigłowca nie osłabiaj na podstawie samych pojedynków: tam zarabia najwięcej, a w całych bitwach był najsłabszą kartą, zanim potaniał (`sila-test.mjs`).
Zmieniasz `BIJE`, `BAZA`, `BRON`, `KREPA` albo ceny:
`SCISLE=1 node tools/pojedynki-test.mjs` kończy się kodem 1, gdy któraś para się odwróci.

**Każda broń wymiata u siebie** (26.12.2026; gracz: „rakieterzy są mega skuteczni na opancerzone, a inne jednostki nie widać, żeby tak
wymiatały, nawet na bossa”). Rakietowiec niszczył czołg dwoma trafieniami w ok. 5 s, a bossów bił z tym samym mnożnikiem ×3,6, więc był odpowiedzią na wszystko.

- rakiety: pojazdy ×3,6 → ×2,4, lotnictwo ×2,9 → ×2,3, cena 78 → 90. Czołg pada od trzech trafień;
- ludzi mocniej koszą czołg i łazik (×1,6 → ×1,9) oraz kolos (×2,5), a śmigłowiec pojazdy (×2,3). Piechur
  pada teraz od dwóch pocisków czołgu albo kolosa (było trzy) i czterech serii łazika (było pięć), więc nie dokładaj mu zdrowia: przy `hp:inf` 1,2 czołg znów
  potrzebuje trzech. Za to piechur potaniał (47 → 42);
- `KLEK`: łazik, czołg, kolos i śmigłowiec trafiają rakietowca za 40%, bo klęczy i jest mały. Bez tego mocniejsze maszyny odwracały kontrę;
- `NAB` (`battle.krTraf`): na bossa przewaga broni liczy się w 40%, słabość w 35%, a pancerz wcale. Rakiety mają na nim ×1,56 zamiast ×3,6,
  a piechur ×0,88 zamiast ×0,65. Zdrowie zabrane pierwszemu bossowi na 100 kredytów: rakietowiec 33 → 16%, łazik 7 → 22%, czołg 4 → 11%,
  piechur 4 → 13%, miotacz 2 → 9% (`tools/wartosc-test.mjs`). Bitwa z bossem trwa tyle samo co przedtem;
- **widać, od czego zginął** (`ataki3d.skosil`): kto ginie od swojej kontry, tego czołg, haubica i kolos wyrzucają w powietrze, snajper zbija z nóg,
  miotacz zostawia w ogniu, a śmigłowiec i działa zawsze zrywają pojazdowi wieżę. Dotąd własny obraz zabicia miała tylko rakieta.

Czołg i łazik miały na ludzi ×2,2 i ×2,1, ale wróg też nimi jeździ: gracz bez doświadczenia przechodził wtedy pierwszy front w 63% wypraw zamiast w 83%.
Przy ×1,9 ma 78%. Nie podnoś ich wyżej bez sprawdzenia `SLAWA=120 SILNY=1 FRONTY=1`.

Gra dowolna ma własny układ i ta zmiana go nie rusza. Tam jednostki zajmują różnie dużo miejsca w armii,
więc jeden na jednego wygrywa po prostu większa: `TRYB=wojna node tools/pojedynki-test.mjs`.

**Siła kart** (`tools/sila-test.mjs`, 400 bitew na głębokości 9, 26.12.2026): snajper +56, haubica +52, rakietowiec +23, śmigłowiec +18,
miotacz +6, medyk −3, kolos −18, czołg −28, piechur −45, łazik −61, błąd ±31. Przed zmianą rakiet dół tabeli to był łazik i kolos (po −71), a haubica
miała +81. Łazik dalej jest najsłabszy. Haubica skacze między pomiarami od −14 do +95, więc jej ceny nie ruszaj po jednym wyniku.

**Śmigłowiec poluje** (`sim.js`). Był najsłabszą kartą (−73 i −40 w dwóch pomiarach), bo strzelał do najbliższego: połowa strzałów szła
w piechotę, którą bije słabo, a co piąty w pojazdy. Teraz z celów w zasięgu wybiera maszynę, po obu stronach. Wrogie śmigłowce uderzyły
przez to w czołgi i kolosy, więc te potaniały (czołg 76 → 72, kolos 98 → 94), tak samo jak śmigłowiec (100 → 95). Boss Szerszeń
strzela jak dawniej, żeby nie zrobił się trudniejszy.

**Korpusy.** Dawne niskie wyniki pancernego to w dużej części błąd bota: miał czołg na liście „coś na pancerz”, więc rakietowca brał w 5
wyprawach na 47. Teraz czyta tabelę `BIJE`. Wyników sprzed tej poprawki nie porównuj z nowymi. Prawdziwa słabość tego korpusu
to lotnictwo: czołg nie strzela w śmigłowce, więc na początku gry (`SLAWA=120`) drugi boss (Szerszeń) zatrzymywał 9 z 40 wypraw,
a korpus piechoty 2 z 41. To pomiar sprzed łazika na poziomie II.

**Paski życia** (`render.pasekKr`). Uwaga gracza z 23.12.2026: „o co chodzi z tym kółkiem pod jednostkami podczas ataku? jakieś
fajne paski życia?”. Kółka ładowania, okopania i leczenia zniknęły. Każda jednostka ma stale pasek: niebieski nasz, czerwony wroga.
Jedna kreska to zawsze 75 zdrowia, więc długość mówi, kto jest twardy, a ramka, kto jest lepszy (stal II, złoto III). Biały ogon
to życie stracone przed chwilą, zielony błysk to leczenie, tarcza z boku to okopanie. Okręgi zostały tylko tam, gdzie coś znaczą
dla gracza: elita i boss, osłona, namierzony cel.

**Atak ma być widać** (`ataki3d.js`). Uwaga gracza z 23.12.2026: „bardziej musi być czuć medyków czy miotaczy ognia, jak coś jest
lepsze, powinno być bardziej widoczne”. Miotacz ma ciągłą strugę, która podpala cel, medyk zieloną wiązkę i krzyżyki nad rannym,
karabiny strzelają seriami, a czołg, haubica i kolos mają ogień z hamulca, kurz i odrzut. O skali decyduje jedna funkcja,
`stopien(u)`: poziom karty i awans z pola. Poziom II to stalowy pancerz, III złoty, i tak samo wygląda ramka karty (`.p2`, `.p3` w `run.css`).

## Gra dowolna: wojna mas, rozkazy, silos

Obie mapy gry dowolnej (`war:true` w `missions.js`) grają na osobnym zestawie liczb `WAR`
i `ORD` w `config.js`. Kampania i demo w menu go nie używają. Wzór: masa z Nexus Wars,
a do tego lotnictwo i superbroń z C&C.

- **Masa z limitem.** Budynek daje dwa razy więcej wojska, a ludzie wychodzą strumieniem.
  Na polu mieści się do 100 zaopatrzenia (piechur 1, czołg 2, kolos 4), nadwyżka czeka w odwodzie.
  Przy pełnym limicie opłaca się technika i ulepszenia (+12% HP i ognia za poziom budynku).
  Z odwodu najlepsi wychodzą pierwsi (`RANK`): kolos, czołg, artyleria, łazik, rakiety, piechota.
  Miejsce na nich czeka, więc piechota nie blokuje czołgów, a z pełnego odwodu wypada najsłabszy.
- **Wróg nie stoi w nieskończoność.** Gdy ma pełny limit i odwód, po 20 s rusza (`WAR.IDLE`),
  nawet jeśli jest słabszy. Inaczej na szerokiej mapie obie armie patrzyły na siebie bez strzału.
- **Zabici płacą.** 3 kr. za piechura, 14 za czołg, 32 za kolosa.
- **Główne uderzenie.** Na ROZWIDLENIACH 65% fali idzie jedną drogą i co dwie fale ją zmienia.
  Droga jest zapowiedziana.
- **Trzy progi technologii** (`TECH` w `config.js`). Każdy otwiera jeden drogi i długo stawiany
  budynek, a próg podnosi też sufit poziomów. Wróg idzie tą samą drabiną, liczoną falami.

  | Próg | Co go otwiera | Co daje | Poziomy do | Wróg |
  |---|---|---|---|---|
  | T1 | start | piechota, rakiety, łaziki, gniazdo KM, armia do 60 | II | start |
  | T2 | RADAR (1500 kr., 130 s) | czołgi, reaktor, gniazdo rakietowe, armia do 80 | III | 14. fala |
  | T3 | LABORATORIUM (3000 kr., 200 s) | artyleria, kolosy, silos, armia do 100 | IV | 30. fala |

- **Rozkazy** (`orders.js`) przychodzą z budynkami. Bez budynku albo bez prądu rozkaz nie
  działa. Każdy ładuje się osobno, szybciej za sektory i gdy wróg ma przewagę:

  | Klawisz | Rozkaz | Daje go | Ładowanie | Co robi |
  |---|---|---|---|---|
  | Q | ZRYW | BARAK | 70 s | +25% HP od razu, przez 9 s szybszy marsz i ogień |
  | W | DESANT | RADAR | 85 s | dziewięciu ludzi na spadochronach, także za linią wroga |
  | E | NALOT | LABORATORIUM | 110 s | osiem bomb wzdłuż drogi, przebija pancerz |
  | R | GŁOWICA | SILOS (1800 kr.) | 160 s | kasuje koło, swoich też |

- **Wróg ma to samo.** Od 14. fali robi naloty na największe skupisko Twoich, z zapowiedzią na
  ziemi. Od 38. fali ładuje głowicę; ostrzał bastionu zatrzymuje jego zegar.
- **Bastion ma progi** przy 66% i 33%: na 9 s osłona i odwody ruszają zza muru. Oblegany zbiera
  siły i robi wypad całą kupą. Twój sztab działa tak samo, a wtedy wszystkie odblokowane rozkazy są od razu gotowe.
- **Partia trwa 15–30 minut** i pilnuje tego pięć reguł:
  - *Twierdze* (`CRACK`): na początku mury przyjmują 12% obrażeń, a działa sztabu i bastionu biją
    ponad dwa razy mocniej. Słabnie to do 43. fali, najszybciej pod koniec (`pow`), a potem mury **pękają**: +35% obrażeń z każdą falą.
  - *Rozciągnięte linie* (`LINE`): im dalej front od własnej bazy, tym mniejszy limit armii,
    do −40%. Obrońca ma więc z czego odepchnąć.
  - *Wyścig zbrojeń* (`GROW`, `ARMS`, `E_BASE`): wróg rozbudowuje się w tempie Twojej armii, do
    24 budynków, i zwalnia, gdy leżysz. Ma więcej budynków niż Ty, ale limit armii o 16% niższy.
  - *Ostatni szturm* (`FINAL`): od 51. fali wróg już się nie cofa.
  - *Ostrzał oblężniczy* (`SIEGE`): od 53. fali co falę obrywa baza, na której połowie stoi front,
    za każdym razem mocniej. To zamyka partie, w których nikt nie dochodzi do murów.

Pomiar botem, 22.12.2026 (20 partii, bot jest dolną granicą gracza): eskalacja 0 daje 8 wygranych
z 10, eskalacja 6 daje 4 z 10. Partie trwają od 14 do 27 minut, zwykle 21–26. T2 wchodzi ok. 5. minuty,
T3 ok. 10.

## Pole walki w 3D, rysowane przez kod

**Gra nie wczytuje ani jednego obrazka ani modelu.** Każda bryła jest złożona w kodzie,
a każda tekstura liczy się na karcie graficznej przy starcie. Wzór to współczesne
Command & Conquer: słoneczne pole, poryta gąsienicami ziemia, czytelne pojazdy w barwie
strony i duże wybuchy. Nazwy, jednostki i znaki są własne.

Jak to jest zrobione:

- **Powierzchnie** (`src/surface3d.js`) — przy starcie shader wypieka tekstury: ziemię,
  trawę, skałę, ściółkę, asfalt, beton, blachę, liście, kłęby dymu i atlas odcisków
  (leje, osmalenia, ślady gąsienic). Pancerz i budynki mają materiał PBR, który odbija
  niebo, a krawędzie płyt same dostają przetarcia i spoiny. Szwy i nity liczą się z wymiarów
  ściany, zacieki idą od okapów, brud siedzi w zakamarkach. Okna, świetliki, żar i słoje
  laboratorium maluje osobny materiał świateł. Słabszy telefon rysuje same szwy (`uDet`).
- **Bryły** (`src/mesh3d.js`) — budowniczy siatek zna skrzynie ze ściętymi krawędziami,
  profile, rury, walce, głazy i belki. Pas na dachu i pancerzu ma barwę strony. Każdy
  obiekt ma siatkę oświetlaną i świecącą (okna, lampy), a pojazdy i działa osobną wieżę.
  Cień otoczenia wypieka się raz, w wierzchołkach. Drzewo to karty z gałęziami, których
  normalne patrzą od środka korony, a po łąkach rosną kępy traw.
- **Scena** (`src/scene3d.js`) — słońce z cieniem i światło nieba; sześć najważniejszych
  lamp w kadrze to prawdziwe światła, reszta kładzie na ziemi plamę blasku. Wieże
  obracają się za celem, budynek w budowie **wyrasta z płyty**, okna gasną bez prądu,
  wraki płoną, a twierdza tym mocniej, im bardziej jest rozbita.
- **Pora dnia** — dzień, niskie słońce świtu albo księżyc w finale. Światło przechodzi
  między nimi w kilka sekund, a w nocy lampy i reflektory grają pierwsze skrzypce.
- **Strzał to pocisk, nie kreska**: symulacja zgłasza odcinek lufa→cel, a scena puszcza
  po nim krótką, jasną smugę od samej lufy; w celu zostają iskry i kurz.
- **Wybuch** ma jądro błysku z językami ognia, iskry-smużki, kulę ognia, która stygnie w dym, odłamki, falę kurzu
  i ślad na ziemi. W wielkiej bitwie nowy dym jest rzadszy, żeby było widać jednostki.
- **Ruda**: kryształów stoi tyle, ile żyła ma zasobów — wydobycie ją przerzedza, odrost
  widać jako dorastanie. Żyły w bazie są złote, bogate złoża na froncie fioletowe.
- **Cele na drogach** to budowle, nie znaczniki: mini-sztab, most, skład, wieża i bateria
  stoją przy trakcie, każda z flagą w barwie właściciela.
- **Rozkaz drogowy widać w polu**: droga, na którą posłałeś całą armię (przyciski po
  prawej albo `Z/X/C`), świeci żółtym obrysem i ma dopisek przy nazwie.
- **Obraz** — scena w szerokim zakresie jasności z wygładzaniem krawędzi, przyciemnienie
  zakamarków (AO), poświata w dwóch skalach, krzywa tonalna i lekkie wyostrzenie.
- **Teren** (`src/ground.js`) — wysokości i mapa sterująca (trawa, skała, ściółka,
  odległość od drogi), z której shader miesza powierzchnie. **Pole gry jest płaskie,
  reszta się wznosi**: skarpy i tarasy po bokach, trakty biegną dolinami. Ta sama mapa
  jest zdjęciem terenu na radarze. Liczone raz na misję.
- **Kamera** (`src/render.js`) — rzut równoległy pod kątem (`VIEWS`: izometria 45°/36°
  albo skos 15°/46°), opisany trzema wektorami ekranu (wschód, południe, góra). Inny kąt
  do próby: `?kat=obrót,pochylenie` w adresie. Dzięki temu „świat → ekran" jest liniowe: tap
  w kratkę, minimapa i nakładka liczą się z tej samej macierzy co scena.
- **Informacja** — paski zdrowia, znaczniki celów, siatka bazy i podgląd budowy to
  nakładka 2D nad sceną, więc nie gaśnie z nocą. Nazwy
  budynków zniknęły z pola (poznaje się je po bryle); napis pojawia się tylko, gdy coś
  jest nie tak: w budowie, przeciążenie, bez złoża.

### Interfejs

HUD trzyma się krawędzi i mówi liczbami i ikonami — pole walki ma wypełniać ekran:

- **panel dowodzenia** (okno od 900 px szerokości) stoi z prawej: radar ze zdjęciem
  terenu i oknem kamery, kredyty, **słup mocy** (wysokość to produkcja, kreska to pobór),
  siatka budowy i wywiad. Przewijanie krawędzią działa też na jego skraju,
- na telefonie te same elementy leżą na dole: pasek budowy, suwak, minimapa,
- **kafel** to render modelu 3D z ceną, liczbą postawionych i zegarem budowy; pełny
  koszt i opis są w dymku — po najechaniu myszą albo po wybraniu kafla na dotyku,
- **zasoby** to cztery tabliczki; drobny druk (rozbicie dochodu, baza wroga) pojawia
  się po najechaniu,
- **dziennik** to najwyżej cztery linijki bez ramki, a każda sama gaśnie po kilkunastu
  sekundach — w spokojnej chwili róg ekranu jest pusty,
- **wywiad** pokazuje tylko to, co wie: bez radaru zostaje sama nazwa doktryny i jej
  słabość, bez linijek „nieznane",
- **na polu** zostały tylko rzeczy, których nie da się wyczytać z brył: tarcza celu
  z łukiem przejmowania (nazwa i zysk dopiero z bliska), narożniki strefy, pasek
  zdrowia u RANNYCH jednostek, napis nad budynkiem tylko wtedy, gdy coś jest nie tak.

`?hud=0` chowa cały interfejs — do zrzutów i zwiastuna.

### Ekran tytułowy: bitwa na żywo

Za menu toczy się **prawdziwa bitwa** — pole finału, gotowa baza i ta sama symulacja co
w grze (`buildDemo` w `game.js`), tylko bez dźwięku, kart i zapisu. Gra jest
auto-battlerem, więc nie potrzeba do tego bota: budynki same wystawiają wojsko.

Pokaz jest **oblężeniem bez końca**. Sztab i twierdza są w nim nie do zdobycia, fale
mają stałą wielkość, obie armie mają sufit, a twierdza dosyła tyle odwodu, ilu naszych
podeszło pod mury. Bez tych czterech rzeczy bitwa się rozjeżdża — kto pierwszy zyska
przewagę, ten po kilku minutach stoi pod cudzą bazą w dwieście luf (pomiar 30.11.2026:
z regulacją linia styku trzyma się 300–650 px od murów przez osiem minut).

Kamera menu wisi blisko nad miejscem, gdzie się strzela, i wolno się przesuwa; kadr
ciąży ku twierdzy, a lewą stronę ekranu zostawia na tytuł i przyciski. Nakładka 2D
(paski, ramki, napisy) jest w menu wyłączona — zostaje sama scena.

**Jakość sama schodzi i sama wraca** (`reguluj` w `scene3d.js`). Jest pięć stopni (`LV`). Zbyt wolne klatki zdejmują jeden, ale jeśli
po zejściu nie jest szybciej, gra wraca na poprzedni, bo winna była nie grafika. Gdy jest zapas, wchodzi wyżej. Uwaga gracza z 23.12.2026:
„na mobilce brzydka grafika”: telefon spadał do gęstości 1,0 bez wygładzania i już tam zostawał. Teraz każdy stopień poza najniższym
ma wygładzanie, gęstość co najmniej 1,25 i wyostrzenie. Gra pamięta stopień przez trzy dni. `?fx=0` w adresie strony zaczyna od
najniższego (słaby sprzęt, bot testowy), `?fx=2` trzyma pełną jakość bez obniżania,
a `?sky=-1`, `0` albo `1` trzyma porę dnia.

**Nowy budynek** = wpis w tabeli `B` (config) i funkcja w `BLD3` (mesh3d.js); miniatura na
pasku budowy robi się sama z modelu. **Nowa jednostka** = wpis w `U` i funkcja w `UNIT3`
(przodem do +x; stronę wroga scena obraca).

## Dźwięk i muzyka

Wszystko robi `src/audio.js` z oscylatorów i szumu, bez plików. Każda broń ma swój głos (`strzal`),
słychać, z której strony i jak daleko od kamery pada strzał (`setEar`), a tłum strzałów jest
przerzedzany, żeby bitwa nie zamieniła się w szum. Sygnały (`sygnal`) mówią to, co wcześniej trzeba
było zauważyć: zdobyty i stracony punkt, awans, gotowe wsparcie, szturm. **Muzyka** ma cztery warstwy
i idzie za walką (`game.nastroj`): menu, marsz, starcie, finał. Dźwięk i muzykę wyłącza się osobno,
w menu i w pauzie (`front.dzwiek`).

Własna próbka: `registerSfx('boom', 'assets/sfx/boom.wav')`. `node tools/dzwiek.js <katalog>` zapisuje
muzykę i wszystkie głosy do WAV i mierzy ich głośność.

## Język

Gra jest pisana po polsku. Przeglądarka ustawiona na inny język dostaje angielski, przełącznik jest
w rogu menu, `?lang=en` wymusza. `src/i18n.js` podmienia napisy dopiero na wyjściu, więc w kodzie
dalej piszesz po polsku i nic nie owijasz w funkcje. Nowy napis dopisz do `src/lang/en.js` (zasady
kluczy w nagłówku), a potem:

```bash
node tools/jezyk.mjs        # wypisze napisy bez tłumaczenia
```

Kolejny język to jeden plik w `src/lang/` i jego kod w `i18n.wybierz`. Kampania nie jest
przetłumaczona, bo nic do niej nie prowadzi.

## Link i ekran telefonu

Gdy gracz wyjdzie z gry w środku bitwy (telefon, inna aplikacja), wyprawa staje w pauzie, a w bitwie ekran nie gaśnie.
Przyciski, sygnały i wsparcie potwierdza krótkie drganie (`src/drgania.js`), wyłączane w menu i w pauzie. iPhone nie
pozwala na to przeglądarce, więc przełącznika tam nie widać.

`index.html` ma kartę linku (plakat `assets/plakat.jpg`), a `manifest.webmanifest` pozwala dodać grę do
ekranu telefonu. Plakat i ikony robi `node tools/plakat.js` z prawdziwej bitwy.

## Decyzje, które widać: kontry, umiejętności, zrzuty, haczyki, doktryny

FRONT to auto-battler: gracz nie steruje jednostkami, więc cała jego gra to **co
postawić, dokąd posłać i jak prowadzić linię**. Te pięć rzeczy ma sprawić, że każda
z tych decyzji jest czytelna w sekundę i coś znaczy.

### Kontry

Jedno źródło prawdy: pole `strong` w tabeli `U` (×2 obrażeń) plus pancerz i `ap`.
Z tych samych danych rysuje się interfejs (`beats`, `fears`, `bBeats` w `config.js`),
więc ekran nie może obiecać kontry, której walka nie liczy.

- **kafel budowy** ma w rogu ikony tego, co bije (w barwie wroga); dymek dodaje „boi się"
  i umiejętność jednostki,
- **plan szturmu** pokazuje fale ikonami, a przy następnej — budynki, którymi ją bić,
- kafel z kontrą na następną falę ma żółty znacznik.

Ikony jednostek to rendery tych samych modeli 3D, które stoją na polu.

### Wojsko, które da się policzyć

Jednostki rozpychają się po **śladzie bryły** (`FOOT`), nie po promieniu z walki — dwa
kolosy stały 22 px od siebie, a każdy ma 52 px długości. Na tym stoi **luźny szyk**
(`LOOSE` w `config.js`): każdy, nasz i wrogi, ma własne miejsce w poprzek drogi, a kto trafi
na kolegę, który już strzela, obchodzi go bokiem. Bez tego cały oddział celował w jeden punkt
i w walce ok. 90% jednostek nachodziło na sąsiada. Teraz to 2–30%. Piechur jest przerysowany
(szerokie barki, hełm z rondem, gruba broń) i rysowany większy niż pojazdy w tej skali.

### Umiejętności

Każdy typ ma jedną (`ab` w tabeli `U`, liczby w `AB`), odpalaną samoczynnie po
odnowieniu. Przed odpaleniem jednostka **ładuje** — światło rosnące u wylotu lufy mówi,
co zaraz się stanie. Obie strony mają te same.

| Jednostka | Umiejętność | Co robi |
|---|---|---|
| Piechota | GRANAT | rzut lobem, odłamki ranią do trzech celów |
| Rakietowiec | SALWA | trzy rakiety naraz |
| Czołg | POCISK BURZĄCY | trafienie z rozpryskiem na sąsiadów celu |
| Łazik | SERIA | przez dwie sekundy strzela trzy razy szybciej |
| Artyleria | ZAPORA OGNIOWA | trzy pociski wokół celu, ze znacznikami upadku |
| Kolos | WSTRZĄS | podwójna salwa ogłusza wszystko wokół celu |

### Zrzuty

W misjach z kilkoma drogami (4–6 i gra dowolna) co kilkadziesiąt sekund na jedną z dróg
spada skrzynia, trochę za linią styku. Bierze ją ten, kto pierwszy dojdzie: nam daje
kredyty, drużynę z rezerwy albo doleczenie armii, wrogowi — drużynę na tej drodze.
Nie spada na drogę, którą już idzie cała armia, więc wymaga rozkazu. Droga ze zrzutem
świeci na przyciskach rozkazu, skrzynia ma zieloną latarnię i znacznik z czasem.

### Haczyk misji

Misja uczy jednej rzeczy (`teach`) i ma jeden haczyk na mapie (`twist`, `src/twists.js`):

| Misja | Haczyk |
|---|---|
| 3 PUNKT | **konwój** — ciężarówki jadą do ich mini-sztabu; przechwycona płaci 80 kr., dowieziona zostawia posiłki. Dosięgnie ich tylko wysunięta linia. |
| 4 ROZWIDLENIE | **zawał** — droga dolna jest zawalona i cicha; w piątej fali wróg go przebija i wychodzi z flanki. |
| 5 POD OSTRZAŁEM | ostrzał drogi z zapowiedzią (był wcześniej). |
| 6 LEJ | **noc i świt** — od czwartej fali noc: radar ślepnie o poziom, wróg szturmuje, pole oświetlają flary ze sztabu. Od ósmej świta. |

### Doktryna gracza

Od misji 3 i w grze dowolnej, nad przyciskiem GOTÓW (`src/doctrine.js`):

| Doktryna | Zmiana | Jak się nią gra |
|---|---|---|
| WOJSKA LINIOWE | brak — punkt odniesienia | po prostu |
| MASA | ×1,5 wojska, −38% wytrzymałości, −15% ognia | linia z przodu, straty nie bolą |
| GWARDIA | ×0,67 wojska, +70% wytrzymałości, +30% ognia, weterani (belka co dwie przeżyte fale, do trzech, każda +12%) | cofaj linię, zanim padną; skupiaj siły |
| SAPERZY | budowa ×0,5, obrona stała +40%, budynki same się naprawiają, armia −15% ognia | wygrywasz bazą i terenem |

Bot mierzy każdą osobno: `DOKTRYNA=gwardia KAMPANIA=1 RUNS=2 node tools/bot-test.js`.

## Ruda (gra dowolna)

Kredyty **przywożą harwestery** (`src/harvesters.js`, liczby w `ORE` w `config.js`): kurs to
dojazd, kopanie, powrót i zrzut, a kwota wpada dopiero przy rafinerii.

- **Miejsce rafinerii** to jej cena: przy stawianiu widać, ile kr./s da w tym punkcie.
- **Ulepszenie** dokłada wóz: rafineria I daje przy żyle ok. 10 kr./s, II ok. 15, III ok. 21.
- **Żyły w bazie są skończone**, ale w grze dowolnej starczają mniej więcej na całą partię:
  dwie rafinerie III dają ok. 20 kr./s przez ponad 20 minut (`WAR.ORE_MAX`, `WAR.REGEN`). Wyczerpaną kratkę można zabudować. Kafelek rudy mówi, na jak
  długo jeszcze starczy.
- **Bogate złoże przed bazą** (ODKRYWKA, PRZEDPOLE): trzymasz cel, więc wozy same tam jadą, do
  trzech naraz. Wróg w pobliżu zawraca je albo niszczy.
- **Bogate złoże w głębi pola** (KOPALNIA, ŚRODEK) ma szyb na miejscu: ok. 10 kr./s, dopóki
  trzymasz cel i nie ma przy nim wroga. Wozy tam nie jeżdżą, bo ginęły pod bastionem.

Poprzednia wersja liczyła wydobycie z całego pola naraz: ruda rosła mimo kopania, a dwie
rafinerie III dawały mniej niż dwie I (17 wobec 20 kr./s).

## Ustawienie budynków (gra dowolna)

Plac ma **10×8** kratek, sztab stoi w środku. Miejsce budynku decyduje o trzech rzeczach
(`src/layout.js`, liczby w `LINK`, `FORM_DEPTH` i `FORM_SPREAD`), a podgląd przy stawianiu
i przenoszeniu pokazuje wszystkie, zanim klikniesz:

- **Wiersz = droga.** Na ROZWIDLENIACH plac dzieli się na pasy GÓRNA / ŚRODKOWA / DOLNA
  i wojsko idzie drogą swojego pasa. Na jednej drodze wiersz to flanka.
- **Kolumna = rząd w szyku.** Prawa strona to pierwsza linia: bliżej wroga, zbiera ogień.
  Tył dochodzi później i strzela zza pleców.
- **Sąsiedzi** (dotyk, także po skosie):

| Zaplecze | Kogo wzmacnia | Premia (sufit) |
|---|---|---|
| ELEKTROWNIA / REAKTOR | budynki z wojskiem | +15% / +30% wojska (45%) |
| LABORATORIUM | budynki z wojskiem | wychodzą weterani (+24% HP i ognia) |
| RADAR | gniazda | +30% zasięgu |
| GNIAZDO | wszystko poza działami | −35% obrażeń |

**Ciasna baza ma swoją cenę**: od 20. fali co drugi nalot wroga idzie na najcenniejsze skupisko
budynków, a jego głowica celuje tam samo. GNIAZDO RAKIETOWE w pobliżu strąca część bomb.
Bot mierzy, ile waży rozstawienie: `USTAW=0` stawia byle gdzie.

## O co chodzi w grze

Bastion po prawej **jest bazą wroga** — im bardziej go rozbijesz, tym słabsze jego
fale. Żyły rudy w bazie się kończą (odrost jest powolny), a kratka pod budynkiem to martwa kratka. Zajęty teren
(sektory) płaci Ci kredyty — a oddany płaci wrogowi. Bez radaru wroga widzisz
dopiero w zwarciu; radar I pokazuje jego kształty na całym polu (typ rozpoznasz
w zwarciu), radar II daje pełną widoczność. Co 3 fale (w grze dowolnej co 4) dostajesz kartę ze sztabu —
jedną z trzech kart (zawsze co najmniej jedna ulepsza armię: dmg/pancerz). Sam sztab
ulepszasz bez limitu, ale jego bonus podbija **działa bazy**, nie polową armię —
skalowanie jednostek idzie właśnie kartami.
