# FRONT: plan, żeby gra na siebie zarobiła

Stan na 23.12.2026. Kierunek po rozmowie z właścicielem: **telefon i reklamy**. Wcześniejsza wersja tego
planu stawiała na płatną grę na Steamie; Steam zostaje jako możliwy drugi krok.

## Co sprzedajemy

Bitwę lądową, która wygląda jak z Red Alerta, a gra się w nią jak w Warpipsa: 1–2 minuty na bitwę,
15–20 minut na wyprawę, jedna ręka na telefonie. Mało kliknięć, każde waży.

## Same reklamy nie wystarczą

| co | liczba | źródło |
|---|---|---|
| Reklama za nagrodę, 1000 obejrzeń, Europa | ok. 5,1 $ Android, 8,9 $ iOS (Q4 2024, odczyt z wykresu) | [Appodeal przez Playio](https://blog.playio.co/mobile-game-ecpm-benchmarks-2026) |
| To samo w USA | ok. 16,5 $ Android, 19,6 $ iOS | [Playio](https://blog.playio.co/rewarded-ad-benchmarks-2026) |
| Gracze, którzy wracają: następnego dnia, po 7 i po 30 dniach | 22%, 3,4–3,9%, ok. 0,7% (mediana) | [GameAnalytics przez GGA](https://gamegrowthadvisor.com/blog/2026-03-17-mobile-game-kpis-benchmarks-2026/) |
| Koszt jednej kupionej instalacji, strategie | 1,03 $ (średnia ze świata, dane z 2025) | [Adjust przez GGA](https://gamegrowthadvisor.com/blog/2026-03-17-mobile-game-kpis-benchmarks-2026/) |
| Skąd mają pieniądze gry akcji i strategie hybrid-casual | 82% zakupy, 18% reklamy | [Sensor Tower przez GGA](https://gamegrowthadvisor.com/blog/2026-04-16-hybrid-casual-game-design-strategy-2026/) |

Rachunek przy medianie powrotów i trzech reklamach na dzień gry (to moje założenie): gracz gra średnio
dwa dni i zostawia **3–5 centów w Europie, 10–12 centów w USA**. Kupiona instalacja kosztuje około dolara.
Wnioski:

1. **Nie kupujemy instalacji**, dopóki gracz nie jest wart więcej, niż kosztuje. Ruch musi być darmowy.
2. **Reklamy są dodatkiem, zarabia zakup.** Jeden uczciwy pakiet: bez reklam (nagrody zostają za darmo)
   i wszystkie korpusy od razu, około 4,99 $. Przy 2% kupujących (założenie) to 8 centów na instalację,
   czyli więcej niż same reklamy w Europie.
3. **Powroty są ważniejsze niż liczba reklam.** Rozkaz dnia i sława mają większy wpływ na przychód
   niż piąte miejsce na reklamę.

## Zasady reklam

Wszystkie są w kodzie (`src/reklama.js`, limity w `src/run.js`).

| miejsce | nagroda | limit |
|---|---|---|
| Sztab padł | powtórka bitwy, sztab ma co najmniej połowę wytrzymałości | raz na wyprawę |
| Nagroda po bitwie | trzy inne karty | raz na front |
| Koniec wyprawy | podwójna sława, czyli szybsze odblokowania | raz na wyprawę |
| Zablokowany korpus | jedna wyprawa tym korpusem | każdy raz dziennie |

- Reklama tylko na życzenie i nigdy w trakcie bitwy. Nagroda jest napisana na przycisku.
- Żaden korpus, karta ani trofeum nie jest tylko za reklamę: wszystko da się odblokować graniem.
- W Rozkazie dnia reklama nie zmienia wyniku, bo wtedy tabela nic by nie znaczyła.
- Gdy reklamy nie ma, przycisku nie ma. To też wymóg portali
  ([CrazyGames](https://docs.crazygames.com/requirements/ads/)).
- Reklam wymuszonych między bitwami nie dokładamy, dopóki nie zmierzymy powrotów bez nich.

## Kolejność

1. **CrazyGames albo Poki.** Gra już działa w przeglądarce, a portal sam przyprowadza graczy i daje reklamy.
   Najtańszy sposób, żeby poznać prawdziwe powroty. Potrzebne konto spółki na portalu.
2. **Pomiar.** Ilu kończy pierwszą bitwę, ilu zaczyna drugą wyprawę, ilu wraca jutro, ilu ogląda reklamę i gdzie.
3. **Android przez Capacitor + AdMob**, potem iOS. Potrzebne konta w Google Play i AdMob, polityka
   prywatności i okno zgody na reklamy (RODO). Najpierw test wydajności na słabszym telefonie.
4. **Pakiet za 4,99 $** razem z wersją na Androida.
5. **Treść:** odblokowania kończą się przy 700 sławy, a podwajanie za reklamę to jeszcze przyspiesza.
   Potrzeba czwartego i piątego korpusu, około 20 trofeów i trzech bossów więcej.
6. **Chiński uproszczony i kolejne języki**, gdy angielska wersja pokaże zainteresowanie. To jeden plik na język.
7. **Steam** jako wydanie bez reklam, jeśli gra się przyjmie na telefonach.

## Kiedy przestać dokładać pieniędzy

- Mniej niż 60% nowych graczy kończy pierwszą bitwę: poprawiamy wejście w grę, nie treść.
- Następnego dnia wraca mniej niż 22% (mediana rynku): poprawiamy powód do powrotu, nie reklamy.
- Reklamę ogląda mniej niż 15% grających: nagrody są źle dobrane.

Pierwszy i trzeci próg to moja propozycja, nie norma branżowa.
