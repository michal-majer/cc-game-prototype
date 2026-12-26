# FRONT: plan, żeby gra na siebie zarobiła

Stan na 23.12.2026. Kierunek po rozmowie z właścicielem: **telefon i reklamy**. Wcześniejsza wersja tego
planu stawiała na płatną grę na Steamie; Steam zostaje jako możliwy drugi krok.

## Co sprzedajemy

Bitwę lądową, która wygląda jak z Red Alerta, a gra się w nią jak w Warpipsa: 1–2 minuty na bitwę,
15–20 minut na wyprawę, jedna ręka na telefonie. Mało kliknięć, każde waży.

## Na czym zarabiamy

Na **reklamach za nagrodę**, które gracz sam włącza (druga szansa, inne karty, podwójna sława, korpus na
próbę), i na **pakiecie dowódcy za 4,99 €**, który tych reklam już nie wymaga. Nie kupujemy reklam, żeby przyprowadzać graczy (decyzja właściciela, 23.12.2026).

| co | liczba | źródło |
|---|---|---|
| Reklama za nagrodę, 1000 obejrzeń, Europa | ok. 5,1 $ Android, 8,9 $ iOS (Q4 2024, odczyt z wykresu) | [Appodeal przez Playio](https://blog.playio.co/mobile-game-ecpm-benchmarks-2026) |
| To samo w USA | ok. 16,5 $ Android, 19,6 $ iOS | [Playio](https://blog.playio.co/rewarded-ad-benchmarks-2026) |
| Gracze, którzy wracają: następnego dnia, po 7 i po 30 dniach | 22%, 3,4–3,9%, ok. 0,7% (mediana) | [GameAnalytics przez GGA](https://gamegrowthadvisor.com/blog/2026-03-17-mobile-game-kpis-benchmarks-2026/) |

**Ile to daje.** Dwie różne liczby, których nie wolno mylić (trzy reklamy na gracza dziennie to założenie):

| z samych reklam | Europa | USA |
|---|---|---|
| 1000 osób **zainstalowało** grę | ok. 30–55 $ łącznie | ok. 100–115 $ łącznie |
| 1000 osób gra **codziennie**, przez miesiąc | ok. 460–800 $ | ok. 1500–1800 $ |

Przy medianie powrotów gracz gra średnio dwa dni, więc żeby codziennie grało 1000 osób, musi przychodzić
około 500 nowych dziennie, czyli 15 000 miesięcznie. Przychód rośnie z trzech rzeczy, w tej kolejności:
ilu przychodzi, ilu wraca, ile reklam ogląda jeden gracz.

W jednej wyprawie jest najwyżej sześć okazji: próba korpusu, trzy razy inne karty, druga szansa i sława.
Więcej miejsc dokładamy dopiero, gdy pomiar pokaże, że te są używane.

## Pakiet dowódcy, 4,99 €

Jeden zakup, raz na zawsze (`src/zakup.js`): wszystkie korpusy od razu i te same nagrody bez oglądania
reklam, z tymi samymi limitami. Karty i trofea dalej zdobywa się graniem, a wynik Rozkazu dnia od pakietu
nie zależy, więc nikt nie kupuje przewagi w porównaniu ze znajomymi.

- Oferta stoi na ekranie wyboru korpusu. Druga, jedna linijka, pojawia się na końcu wyprawy próbnej, gdy
  gracz wygrał albo doszedł do drugiego frontu. Nigdy w bitwie ani po szybkiej porażce.
- Cenę podaje sklep, w walucie gracza. Zwrot pieniędzy cofa pakiet. „Przywróć zakup” jest obok ceny.
- Z 4,99 € po VAT 23% i 15% prowizji sklepu (założenie) zostaje ok. 3,45 €. Gdyby kupiło 1–2% graczy
  (też założenie), to ok. 35–70 € na 1000 instalacji, czyli mniej więcej tyle co reklamy w Europie.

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
- Powód do powrotu to zadania na dziś, Rozkaz dnia i następne odblokowanie. Bez energii, skrzynek i kar za opuszczony dzień.
- Reklam wymuszonych między bitwami nie dokładamy, dopóki nie zmierzymy powrotów bez nich.

## Kolejność

1. **CrazyGames albo Poki.** Gra już działa w przeglądarce, a portal sam przyprowadza graczy i daje reklamy.
   Najtańszy sposób, żeby poznać prawdziwe powroty. Potrzebne konto spółki na portalu.
2. **Pomiar.** Ilu kończy pierwszą bitwę, ilu zaczyna drugą wyprawę, ilu wraca jutro, ilu ogląda reklamę i gdzie.
3. **Android przez Capacitor + AdMob + pakiet przez Google Play**, potem iOS. Potrzebne konta w Google Play i AdMob, polityka
   prywatności i okno zgody na reklamy (RODO). Najpierw test wydajności na słabszym telefonie.
4. **Treść:** jest pięć korpusów, 18 nowych trofeów i odblokowania do 2700 sławy (wcześniej 700), a po nich zostają
   stopnie i medale. Brakuje trzech bossów więcej: dziś każda wyprawa kończy się na tej samej trójce.
5. **Chiński uproszczony i kolejne języki**, gdy angielska wersja pokaże zainteresowanie. To jeden plik na język.
6. **Do rozważenia później:** Steam jako wydanie bez reklam.

## Kiedy przestać dokładać pieniędzy

- Mniej niż 60% nowych graczy kończy pierwszą bitwę: poprawiamy wejście w grę, nie treść.
- Następnego dnia wraca mniej niż 22% (mediana rynku): poprawiamy powód do powrotu, nie reklamy.
- Reklamę ogląda mniej niż 15% grających: nagrody są źle dobrane.

Pierwszy i trzeci próg to moja propozycja, nie norma branżowa.
