# prost im App Store und bei Google Play

Diese Anleitung führt vom Code bis zur veröffentlichten App mit Werbung. Was nur du machen kannst (Konten, Zahlungen,
Formulare in den Stores), steht als **Du:** da.

## So ist die App gebaut

```
mobile/          Die Store-App: Expo (SDK 58) / React Native 0.88
  App.tsx        Zeigt die Web-App offline in einer WebView, dazu alles Native:
                 Werbung, Einwilligung, Haptik, Bildschirm an, Teilen, Android-Zurück, Speicher-Kopie, Splash
  src/ads.ts     AdMob: erst Einwilligung (UMP), dann Apples Tracking-Frage (ATT, nur wenn Werbung erscheinen kann), dann das SDK
  src/config.ts  Werbe-IDs (aus Umgebungsvariablen; ohne sie Googles Test-Anzeigen), Häufigkeit
  app.config.ts  Name, Bundle-ID, Icons, Berechtigungen, AdMob-App-IDs
  eas.json       Build-Profile für EAS (Expos Cloud-Builds: kein Mac nötig)
src/lib/native.ts  Die Gegenseite in der Web-App (Nachrichten zwischen Web und App)
src/net/cloud.ts   Supabase: Backup-Code und geteilte Party-Bretter
supabase/        Datenbank-Schema mit Zugriffsregeln (getestet in supabase/tests)
public/privacy.html  Datenschutzerklärung + Impressum (Vorlage, ausfüllen!)
```

Die Spiele selbst sind dieselbe Web-App wie auf der Website. `npm run build:app` packt sie in **eine** HTML-Datei
(Skripte, Styles, Schriften, Bilder inklusive). Die App liefert sie im Paket mit, sie läuft also komplett offline.
Ein Fix an einem Spiel gilt damit für Website und App gleichzeitig.

Unterschiede in der App:

- Werbung: Interstitial **nur nach einem Spiel**, höchstens alle 4 Minuten, nie in den ersten 3 Minuten.
  Es gibt keine Banner.
- Echte Haptik auf dem iPhone. Der Browser kann dort nicht vibrieren.
- Der Bildschirm bleibt während eines Spiels an.
- Teilen über das System-Menü.
- Android-Zurück verhält sich wie der Knopf oben links: Er fragt im Spiel nach und schließt die App auf der Startseite.
- **Entschärfte Inhalte** (`src/i18n/store.ts`). Die Website bleibt, wie sie ist. In der App gilt:

  | Website | App |
  | --- | --- |
  | Shots, „Exen“, „Glas leer“, „Trink aus“, „Ex!“ | Schlucke, „Großer Schluck“ = 3 Schlucke, „Trink 3!“ |
  | Mystery Shot (gemixt) | Mystery-Aufgabe (harmlose Aufgabe oder 2 Schlucke) |
  | Wasserfall | Prost-Runde (alle trinken 1) |
  | King's Cup: Becher füllen und austrinken | Könige sind Toasts (alle 1), der 4. König: 3 Schlucke |
  | Rulebreaker: Kippglas füllen und auf ex | Kippglas = 2, das 4. = 3 |
  | Pyramide „×2“ (bis 32 Schlucke) | entfällt; „Nehmen oder Verdoppeln“ endet bei 4 |
  | F*ck the Dealer 🤬, Arschloch 💩, Hose runter 👖 | Schlag den Dealer 🎴, Bettler 🃏, Einunddreißig 🎯 |
  | Popo-Klaps 🍑 | High Five 🙌 |
  | Tschick-Flip 🚬, Snus-Wurf | Schachtel-Flip 📦, Dosen-Wurf |

  Dazu sagt die Altersabfrage gleich auf dem ersten Bildschirm: „Mit dabei: Partyspiele für Erwachsene. Alkohol ist kein Muss.“
  Ein Test (`src/i18n/store.test.ts`) prüft jeden Text der App in beiden Sprachen. Ein neuer Text mit „Shot“, „Ex“
  oder „Arschloch“ fällt dort durch, bis er eine Store-Fassung hat.

## 1. Konten (Du)

| Was | Kosten | Wofür |
| --- | --- | --- |
| [Apple Developer Program](https://developer.apple.com/programs/) | 99 USD/Jahr | App Store, TestFlight |
| [Google Play Console](https://play.google.com/console/signup) | 25 USD einmalig | Google Play |
| [Expo-Konto](https://expo.dev/signup) | kostenlos (begrenzte Builds/Monat) | Builds in der Cloud, Upload in die Stores |
| [AdMob](https://admob.google.com/) | kostenlos | Werbung, Auszahlung |
| [Supabase](https://supabase.com/) | kostenlos (Free Tier) | Backup-Code, geteilte Bretter |

Für Google Play gilt: Neue **private** Entwicklerkonten müssen vor dem ersten Release einen **geschlossenen Test mit
mindestens 12 Testern über 14 Tage** am Stück machen. Plane dafür rund drei Wochen ein.

Beide Stores fragen nach dem **Händlerstatus (EU, DSA)**. Wer mit der App Geld verdient (Werbung), ist in der Regel
Händler. Dann sind Name, Adresse, Telefon und E-Mail im Store öffentlich sichtbar.

## 2. App-Kennung festlegen

In `mobile/app.config.ts` stehen `com.moritzherb.prost` (iOS-Bundle-ID und Android-Paketname) und der Name `prost`.
Nach dem ersten Release lassen sich beide Kennungen **nicht mehr ändern**. Ändere sie jetzt, falls du etwas anderes willst.
Der Anzeigename im Store muss eindeutig sein. Ist „prost“ schon vergeben, nimm z. B. „prost Trinkspiele“.

## 3. Lokal starten und bauen

```bash
npm ci                       # im Repo-Hauptordner
cd mobile && npm ci
npx eas-cli login            # Du: mit deinem Expo-Konto
npx eas-cli init             # legt das Projekt an, gibt eine Projekt-ID aus
```

Die Projekt-ID trägst du in `mobile/app.config.ts` unter `extra.eas.projectId` ein. Alternativ setzt du sie als
Umgebungsvariable `EAS_PROJECT_ID`.

```bash
npm run check                                              # Web-App bauen, Typen prüfen, iOS + Android bündeln
npx eas-cli device:create                                  # eigenes iPhone anmelden (nur einmal)
npx eas-cli build --profile preview --platform ios         # Test-App fürs eigene iPhone
npx eas-cli build --profile preview --platform android     # APK zum direkt Installieren
```

Expo Go reicht **nicht**: Die App nutzt native Module (AdMob). Zum Testen nimmst du auf beiden Handys das Profil
`preview`: Es spricht nur mit Staging, und der Build bricht ab, wenn etwas anderes eingestellt ist
(`docs/STAGING_SETUP.md`). Beim ersten iOS-Build fragt EAS nach deinem Apple-Konto (bezahlte Mitgliedschaft). Das
Profil `development` ist nur zum Programmieren: Diese App lädt ihre Seite von deinem Computer.

## 4. AdMob einrichten (Du)

1. In AdMob **zwei Apps** anlegen, je eine für iOS und Android. Zuerst gibst du an, dass sie noch nicht im Store
   sind. Notiere die **App-IDs** (`ca-app-pub-…~…`).
2. Je App einen **Anzeigenblock** anlegen (*Interstitial*; Banner gibt es nicht). Notiere die **Block-IDs**
   (`ca-app-pub-…/…`). Für das freiwillige Werbevideo nach einem Spiel (mehr Dice über das Glücksrad) je App
   zusätzlich einen Block *Mit Prämie* (Rewarded) anlegen und darin die **serverseitige Überprüfung (SSV)** mit der
   Callback-URL `https://<projekt>.supabase.co/functions/v1/admob-ssv` einschalten. Die Prämie in AdMob ist egal: Wie
   viele Coins es gibt, entscheidet der Server. Es gibt zwei getrennte Angebote mit eigenen Tickets und eigener
   Abrechnung, beide über denselben Block und dieselbe Callback-URL:
   - **Glücksrad nach dem Spiel:** Der Server dreht vor dem Video (x2 50 %, x3 30 %, x5 20 %, kein x1). Nach dem
     bestätigten Callback gibt es den Grundbetrag des Spiels mal (Multiplikator - 1) dazu. Kein Tageslimit, keine
     Wartezeit.
   - **Werbevideo für Coins im Shop:** nur für bestätigte Konten (Apple, Google oder bestätigte E-Mail-Adresse);
     Gäste bekommen darüber keine Coins (`20270103000000_standalone_ad_verified.sql`). Höchstens 3 bestätigte
     Videos pro Spieler und UTC-Tag, neu ab 00:00 UTC.
     Abgebrochene oder nicht bestätigte Videos zählen nicht. Jedes bestätigte Video bringt 5 Dice, also höchstens
     15 am Tag (`private.ad_rules.standalone_coins`, gesetzt in `20270102000000_standalone_ad_reward.sql`).

   Damit nur unsere eigenen Blöcke zählen, bekommt der Server ihre Nummern (der Teil nach dem Schrägstrich, beide mit
   Komma getrennt). Ohne diese Variable zahlt kein Video:
   `supabase secrets set ADMOB_SSV_UNITS=<iOS>,<Android> --project-ref <projekt>`
   Der Server bietet beide Videos erst an, wenn `private.ad_rules.enabled` auf `true` steht; das ist eine Freigabe für
   ein Release und bleibt bis dahin aus.
3. **Datenschutz & Mitteilungen → DSGVO**: Eine Einwilligungsmitteilung für beide Apps erstellen und
   **veröffentlichen**. Ohne sie zeigt die App in der EU kein Einwilligungsformular, und Google liefert dort kaum
   Werbung aus. Optional für iOS: unter „IDFA-Erläuterung“ eine Vorab-Erklärung zur Apple-Frage.
4. Die IDs in Expo eintragen (expo.dev → Projekt → **Environment variables**, Umgebung *production*, Sichtbarkeit
   „Plain text“):

   | Variable | Wert |
   | --- | --- |
   | `ADMOB_IOS_APP_ID` | iOS-App-ID |
   | `ADMOB_ANDROID_APP_ID` | Android-App-ID |
   | `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL` | iOS Interstitial-Block |
   | `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL` | Android Interstitial-Block |
   | `EXPO_PUBLIC_ADMOB_IOS_REWARDED` | iOS Block mit Prämie |
   | `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED` | Android Block mit Prämie |

   In jedem Development-Build laufen **Googles Test-Anzeigen**. Fehlt in einem Release-Build eine Block-ID, zeigt die
   App an dieser Stelle gar keine Werbung (früher liefen dann Test-Anzeigen). Klick nie auf echte Anzeigen
   in deiner eigenen App: Das gilt als ungültige Zugriffe und kann das AdMob-Konto sperren. Eigene Testgeräte trägst du
   in AdMob unter *Einstellungen → Testgeräte* ein.
5. Nutzt du später **Vermittlung (Mediation)** mit weiteren Werbenetzwerken, gehören deren SKAdNetwork-IDs aus
   [Googles Liste](https://developers.google.com/admob/ios/3p-skadnetworks) in `skAdNetworkItems` in
   `app.config.ts`. Für reines AdMob reicht die eingetragene ID von Google.

### Anmelden mit Apple und Google (Konten, Phase 4)

Die Store-App holt nur das ID-Token von Apple oder Google; die Seite gibt es Supabase. Beides braucht einen neuen
nativen Build (die Module sind neu) und diese Einstellungen:

1. **Apple**: Im Apple-Developer-Konto beim App-ID die Fähigkeit *Sign in with Apple* einschalten (`usesAppleSignIn`
   steht in `app.config.ts`). In Supabase den Apple-Anbieter einschalten und die Bundle-ID als Client-ID eintragen.
2. **Google**: In der Google Cloud Console OAuth-Clients anlegen: einen „Web“-Client (dessen ID prüft Supabase), einen
   iOS-Client mit der Bundle-ID und einen Android-Client mit Paketname und SHA-1 des Signaturschlüssels (EAS →
   Credentials). In Supabase den Google-Anbieter mit der Web- und der iOS-Client-ID
   einschalten und **„Skip nonce check“ einschalten**: Die App kann Supabase für Google keine Nonce mitgeben, sonst
   kann die Anmeldung auf dem iPhone scheitern (`docs/PHASE4_ACCOUNTS.md`, 4.3; am Gerät noch nicht getestet).
3. Variablen in Expo (Umgebung *production*, „Plain text“; es sind öffentliche Werte):

   | Variable | Wert |
   | --- | --- |
   | `GOOGLE_WEB_CLIENT_ID` | Web-Client-ID (`….apps.googleusercontent.com`) |
   | `GOOGLE_IOS_CLIENT_ID` | iOS-Client-ID |
   | `GOOGLE_IOS_URL_SCHEME` | die umgedrehte iOS-Client-ID (`com.googleusercontent.apps.…`) |

   Ohne diese Variablen bietet die App Google nicht an; Apple bleibt auf dem iPhone.
4. In Supabase unter *Authentication* „Manual linking“ einschalten: Damit wird ein Gast zum Konto, ohne seine ID zu
   wechseln.
5. **Konto löschen mit Apple:** Im Apple-Developer-Konto unter *Keys* einen Schlüssel für *Sign in with Apple* anlegen
   und in Supabase bei den Edge Functions vier Secrets eintragen: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`
   (Text der .p8-Datei) und `APPLE_CLIENT_ID` (Bundle-ID). Damit meldet die App das Konto beim Löschen auch bei Apple
   ab (`docs/PHASE4_ACCOUNTS.md`, „Deleting an Apple account“). Noch nicht mit Apple getestet.

**Adresse der Website in der App:** Raum-Links, Einladungen und der Datenschutz-Link zeigen nur dann auf
`https://moritzherb.github.io/prost/`, wenn der Build die Produktions-Datenbank benutzt (`webUrl` in `vite.config.ts`).
Bekommt die Produktion eine eigene Adresse, für die Website oder für Supabase, muss sie dort geändert werden.

### „prost bewerten“

Der Knopf in den Einstellungen öffnet direkt das Schreiben einer Bewertung im Store. Für iOS braucht die App dafür
ihre App-Store-ID (die Zahl in der App-Store-Adresse, App Store Connect → App → *Allgemein → App-Informationen →
Apple-ID*). Als Variable in Expo eintragen (Umgebung *production*, „Plain text“):

| Variable | Wert |
| --- | --- |
| `EXPO_PUBLIC_APP_STORE_ID` | z. B. `1234567890` |

Ohne sie zeigt iOS stattdessen Apples eigenes Bewertungsfenster, das Apple nur wenige Male im Jahr erlaubt (danach
passiert beim Tippen nichts). Android öffnet immer die Seite der App im Play Store.

## 5. Ad Verification: app-ads.txt (Du)

AdMob prüft, ob die App wirklich dir gehört. Dafür liest es eine Datei `app-ads.txt` im **Hauptverzeichnis der
Website**, die im Store-Eintrag als Entwickler-Website steht. Vorlage: `docs/app-ads.txt`. Darin ersetzt du
`pub-0000000000000000` durch deine Publisher-ID (AdMob → Einstellungen → Kontoinformationen).

**Achtung GitHub Pages:** `https://moritzherb.github.io/prost/app-ads.txt` wird **nicht** gelesen, weil sie in
einem Unterordner liegt. Die Datei muss unter `https://moritzherb.github.io/app-ads.txt` liegen. Am einfachsten geht das so:

1. Neues öffentliches Repo **`moritzherb.github.io`** anlegen.
2. Dort `app-ads.txt` (mit deiner Publisher-ID) und eine kleine `index.html` ablegen, die z. B. auf `/prost/`
   weiterleitet. Dann *Settings → Pages* aktivieren.
3. In **beiden** Store-Einträgen als Website `https://moritzherb.github.io/` eintragen. Bei Google Play heißt das
   Feld „Website“, bei Apple „Marketing-URL“ bzw. „Support-URL“.
4. Ist die App im Store, verknüpfst du sie in AdMob mit dem Store-Eintrag (*App-Einstellungen → App-Store-Details*).
   AdMob crawlt danach (das dauert 24 Stunden oder länger), prüft die App und schaltet sie frei. Bis dahin kommen nur
   wenige Anzeigen.

Mit eigener Domain (z. B. `prost-app.de`) gilt dasselbe: Die Datei gehört nach `https://prost-app.de/app-ads.txt`.

## 6. Supabase einrichten (Du, optional)

Supabase trägt drei Dinge: die **Online-Räume** (Supabase Realtime statt öffentlicher Test-Server), den
„Backup-Code“ und „Brett teilen“. Ohne Supabase läuft die App weiter, dann aber mit den öffentlichen MQTT-Servern
für die Räume und ohne Backup und Teilen. Für die Store-Version solltest du Supabase also einrichten.

1. Das Projekt gibt es schon: `prost`, Region **Irland (eu-west-1)**. Kein zweites anlegen.
2. Datenbank: Schritt für Schritt nach `docs/PRODUCTION_MIGRATION_PLAN.md`, erst nach deiner Freigabe. Nichts von Hand im
   *SQL Editor* ausführen und kein `supabase db push` ohne diesen Plan: Die erste Migration ist schon da, steht aber
   nicht in der Migrationsliste.
3. *Authentication → Sign In / Providers*: **„Allow anonymous sign-ins“** einschalten. CAPTCHA unter
   *Attack Protection* noch **nicht** aktivieren: Die App schickt nur dann einen Captcha-Token, wenn beim Bauen ein Anbieter
   eingetragen war, sonst käme kein neuer Gast mehr zustande. Reihenfolge für den Start: `docs/CAPTCHA.md`.
4. *Realtime → Settings*: **„Allow public access“** muss an sein. Die Räume nutzen öffentliche Kanäle, und die
   Raum-Codes sind zufällig.
5. *Project Settings → API*: Projekt-URL und den **publishable/anon key** kopieren. Dieser Key ist öffentlich gedacht;
   die Regeln in der Datenbank schützen die Daten. Den Service-Role-Key gibst du **nie** heraus. Eintragen musst du beide Werte an drei Stellen:
   - Website: GitHub-Repo → *Settings → Secrets and variables → Actions → Variables*: `VITE_SUPABASE_URL`,
     `VITE_SUPABASE_ANON_KEY`.
   - App: dieselben zwei Variablen in den Expo Environment variables (production).
   - Lokal: `.env.local` (Vorlage: `.env.example`).

   **Wichtig:** Setz die Werte für Website **und** App. Nur dann treffen sich beide im selben Raum-Server. Ohne die
   Werte nutzt eine Seite die öffentlichen MQTT-Server, und Handys mit App und Browser finden sich nicht.

**Kosten der Räume:** Supabase zählt Realtime-Nachrichten, und zwar jede gesendete und jede zugestellte.
Gemessen: Ein Raum mit 4 Handys braucht im Leerlauf rund 3 Nachrichten pro Sekunde, mit 8 Handys gut 7. Jede
Verbindung hat einen eigenen Zweier-Kanal (Host und Gast), deshalb bekommt niemand die Nachrichten der anderen mit.
Im Spiel ersetzen die Spielzüge die „bin noch da“-Meldungen. Der Free-Plan (2 Mio. Nachrichten im Monat, 200
gleichzeitige Verbindungen) reicht damit für etwa 170 Stunden Vierer-Runden oder 75 Stunden Achter-Runden im Monat.
Wächst die App, kommt der Pro-Plan (25 USD im Monat, 5 Mio. Nachrichten und 500 Verbindungen inklusive, danach
etwa 2,50 USD je weitere Million). Die aktuellen Grenzen stehen unter [supabase.com/pricing](https://supabase.com/pricing),
die eigene Nutzung unter *Reports → Realtime*.

## 7. Datenschutzerklärung (Du)

In `public/privacy.html` alle `[ … ]` ausfüllen: Name, Anschrift, E-Mail, Datum und Supabase-Region. Danach wird sie
mit der Website unter `https://moritzherb.github.io/prost/privacy.html` veröffentlicht. Diese URL kommt in beide
Store-Einträge und in AdMob. In der App ist sie unter *Einstellungen → Datenschutz* verlinkt. Die Vorlage ist keine
Rechtsberatung. Lass sie prüfen, vor allem das Impressum, das in Deutschland für Apps mit Werbung Pflicht ist.

## 8. App Store (Du)

```bash
cd mobile
npx eas-cli build --profile production --platform ios
npx eas-cli submit --platform ios          # lädt den Build zu App Store Connect / TestFlight hoch
```

In App Store Connect:

- **Altersfreigabe**: den Fragebogen ehrlich ausfüllen. „Alkohol, Tabak oder Drogen: Konsum oder Verweise“ ist
  *häufig*, das ergibt **18+**.
- **App-Datenschutz** („Datenschutz-Etiketten“): Google AdMob erhebt laut Googles Leitfaden u. a. Geräte-ID,
  Werbedaten, Produktinteraktion, Absturz- und Leistungsdaten sowie den groben Standort (über die IP). Diese Daten
  werden *zum Tracking* genutzt, sofern der Nutzer zustimmt. Prüfe das mit
  [Googles Anleitung](https://developers.google.com/admob/ios/privacy/data-disclosure). Die App selbst sammelt nichts
  weiter. Supabase speichert Backup-Inhalte nur, wenn der Nutzer das will.
- **Premium / Käufe (RevenueCat):** zusätzlich „Käufe → Kaufverlauf“ und „Kennungen → Nutzer-ID“ (App-Funktionalität, kein Tracking) angeben. Vorbereitung und offene Punkte: `docs/PREMIUM_STORE_PRIVACY.md`.
- **Hinweise für die Prüfung** (App Review Information → Notes), z. B.:
  > prost is a party game collection for adults (18+, age check on first start). Every sip can be water or a soft
  > drink – the app says so in Settings → "Play nice". No tobacco content in the app. Ads only appear between games,
  > never during play. No account needed.
- Screenshots für iPhone 6,9″ und 6,5″.

## 9. Google Play (Du)

```bash
npx eas-cli build --profile production --platform android
npx eas-cli submit --platform android     # beim ersten Mal: AAB in der Play Console selbst hochladen
```

In der Play Console:

- **Einstufung** (IARC-Fragebogen): Alkohol-Bezug, kein echtes Glücksspiel. Das ergibt meist USK 16/18 bzw. PEGI 16/18.
- **Zielgruppe**: nur **18+**, also nicht für Kinder.
- **Werbung**: „Ja, meine App enthält Werbung“.
- **Datensicherheit**: Geräte- oder andere IDs, App-Interaktionen und Diagnosedaten werden über das AdMob-SDK erhoben
  und zu Werbezwecken mit Google geteilt. Die Übertragung ist verschlüsselt, und Nutzer können Löschung beantragen
  (Einstellungen → „Meine Daten auf dem Server löschen“). Siehe
  [Googles Angaben zum SDK](https://developers.google.com/admob/android/privacy/play-data-disclosure).
- **Premium / Käufe (RevenueCat):** zusätzlich „Finanzinformationen → Kaufverlauf“ und „Nutzer-IDs“ (App-Funktionalität, nicht geteilt) angeben. Vorbereitung: `docs/PREMIUM_STORE_PRIVACY.md`.
- **Geschlossener Test** mit 12+ Testern über 14 Tage (siehe oben), danach Produktion beantragen.

## 10. Richtlinien-Check

| Regel | Stand in der App |
| --- | --- |
| Apple 1.4.3: kein Tabak, kein Aufruf zu übermäßigem Alkohol | In der App kein Tabak, keine Shots, kein Exen, kein Mixen; höchstens 3 Schlucke am Stück, Pyramide ohne ×2. Altersabfrage 18+ mit „jeder Schluck darf auch Wasser sein“, „Fair bleiben“-Hinweise |
| Apple 4.2: nicht nur eine verpackte Website | Spiele offline im Paket, dazu native Haptik, Teilen, Werbung, Zurück-Taste und Bildschirm an |
| Apple 5.1.2 / ATT | Tracking-Frage vor personalisierter Werbung, Text (Englisch und Deutsch) in `app.config.ts`. Sie kommt nur mit Einwilligung und Anzeigen-ID, nicht mit Premium oder No Ads. Die *IDFA-Erläuterung* in AdMob stellt dieselbe Frage aus Googles Formular heraus, auch bei Premium: vor dem Einschalten entscheiden |
| Apple 5.1.1: Datenschutz-Link in der App | Einstellungen → Datenschutz |
| Apple 2.5.18 / 3.2.2: Werbung | Nicht im Spiel, schließbar, als Werbung erkennbar (Google-Formate) |
| DSGVO / UMP | Einwilligung vor der ersten Anzeigenanfrage, änderbar unter Einstellungen → Werbe-Einstellungen |
| AdMob: Alkohol, Fluchen, Anzügliches | Googles *Publisher Restrictions* begrenzen die Werbung bei „unverantwortlichem Alkoholkonsum“, und viele Werbekunden schließen Fluchen und Anzügliches aus. Genau das ist in der App entschärft (siehe Tabelle oben). Die App fordert Werbung bis Einstufung *MA* an, also für Erwachsene, mit der größten Auswahl an Werbekunden. |
| Store-Texte (Du) | Im Store-Eintrag „Partyspiele für Erwachsene“ schreiben, nicht „sich betrinken“. Screenshots ohne Shots oder Exen. Mehr Werbekunden bekommst du mit der Einwilligung: In AdMob die *IDFA-Erläuterung* für iOS einschalten. |
| AdMob: ungültige Zugriffe | Test-Anzeigen in Entwicklung, nie selbst klicken |
| Google Play: Familien-Richtlinie | Zielgruppe 18+, keine Kinder-Werbung (`tagForChildDirectedTreatment: false`) |

## 11. Was hier automatisch geprüft wird

- `npm test`: Spiel-Logik, Übersetzungen, Store-Variante ohne Tabak, Backup/Codes und die **Datenbank-Regeln**
  (`supabase/tests`: echtes Postgres mit Supabase-Rollen).
- CI-Job „mobile“: Web-App als Einzeldatei bauen, App-Typen prüfen, App für iOS und Android bündeln.

Nicht automatisch geprüft (nur auf echten Geräten möglich): Werbung und Einwilligungsformular in Aktion, Apples
Tracking-Frage, Haptik und Tastatur auf echten Telefonen. Mach deshalb vor dem Release einen Durchgang mit dem
`preview`-Build auf deinem iPhone und einem Android-Handy.
