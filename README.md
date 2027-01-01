# TRIPLE 1 GANG Darts App

Darts-Zähler für Android, iPhone, iPad und Windows: X01, Cricket, Killer, Rund um die Uhr und der eigene Modus DartPG, dazu Spielerprofile, Statistiken und Turniere (Liga, K.-o. mit Losers-Bracket, Schweizer System). Läuft ohne Internet, alle Daten liegen auf dem Gerät. Wer will, gleicht sie über eine Online-Gruppe mit anderen Geräten ab.

## Entwickeln

```
npm install
npm run dev      # Entwicklungsserver, auch im WLAN erreichbar
npm run ci       # Typprüfung, Tests und Build (lokal, keine GitHub Actions)
```

`npm run build` erzeugt `dist/index.html`, eine einzige Datei mit der ganzen App. Unter Windows reicht ein Doppelklick darauf.

## Aufbau

- `src/engine/`: Spielregeln ohne Oberfläche. Gespeichert werden nur die Eingaben, Stand, Sieger und Statistik werden immer daraus berechnet. Darum sind Zurücknehmen und Korrigieren jederzeit möglich, auch nach dem Matchende.
- `src/engine/plan.ts`: freie Tage und Termine für Turniere. Ein Termin gehört zu Turnier, Spiel und Paarung und gilt nicht mehr, wenn sich die Paarung ändert.
- `src/engine/draw.ts`: Turniere nachträglich ändern (tauschen, neu auslosen, Teilnehmer ersetzen). Ergebnisse gelten weiter, solange Spielnummer und Paarung stimmen. `open` im Turnier sind freigehaltene Plätze mit Namen, `draw` festgelegte Paarungen im Schweizer System. Versionen vor 0.15.0 kennen beides nicht: Sie zeigen „Unbekannt“ und die ursprünglichen Paarungen.
- Reihenfolge fürs nächste Spiel: `saveMatch` legt sie beim Matchende in `settings.setup` ab (`planNext`), `startMatch` beim Start. So bleibt sie auch nach einem Abbruch stehen.
- `src/engine/fit.ts`: verteilt die Spielerfelder auf den Bildschirm und rechnet aus, wie groß die Zahlen werden können.
- `src/engine/training.ts`: Practice-Mode (Scoring und Check-outs). Trainings sind eine eigene Tabelle und zählen nicht zur Statistik.
- `src/engine/practice.ts`: Statistik nur aus Trainings.
- `src/engine/aim.ts`: schätzt aus den getroffenen Feldern das Ziel (wahrscheinlichste Folge je Leg) und den typischen Abstand davon in mm. In einer Simulation mit bekannten Zielen lag die Streuung bei guten Spielern unter 1 mm daneben, bei sehr breiter Streuung schätzt sie gut 1 cm zu niedrig.
- `src/engine/records.ts`: Rekordbuch. Quoten und Durchschnitte haben eine Mindestanzahl (`min`), die mit den Matches aller Spieler wächst (`needed`), sie gilt auch für die Kronen.
- `src/demo.ts` und `src/ui/Preview.tsx`: Layout-Vorschau im Browser. Sie lädt die App mit Beispieldaten in einem Rahmen, ohne den Speicher anzufassen.
- `src/ui/Sizes.tsx`: Größen der Spielansicht mit Vorschau, auch in der Android-App. Sie zeigt die echten Bausteine aus `Game.tsx`, verkleinert per `transform`.
- `src/ui/`: Oberfläche (Preact).
- `src/store.ts`: Speicherung in IndexedDB, Sicherung und Wiederherstellung. Das Testspiel (`db.test`) liegt bewusst neben den Matches, damit es nirgends mitzählt.
- Was zur Statistik zählt, entscheiden nur `ratedMatches`, `isRated`, `counts` und `ratedProfiles` in `src/store.ts`: Profile mit `guest` und Matches vor `statsFrom()` fehlen in Statistik, Rekorden, Titeln und Meilensteinen. Turniere und Reihenfolge rechnen weiter mit allen Matches.
- `src/sync.ts`: Abgleich der Online-Gruppe.
- `src/ui/Places.tsx`: mehrere Gruppen auf einem Gerät, siehe unten.
- `tests/`: Regeltests und Abgleichtests.

Klassen und Special Darts für DartPG stehen in `src/engine/dartpg-data.ts`.

## Online-Gruppe

Unter Optionen erstellt ein Gerät eine Gruppe, die anderen treten mit dem Code bei. Abgeglichen werden Profile, Turniere, Termine und Matches, Einstellungen nicht. Name und Kürzel der Gruppe liegen als eigener Eintrag `group_info` bei den Daten.

- Gespeichert wird immer zuerst lokal. Änderungen und Löschungen warten in IndexedDB (`out:`-Einträge), bis sie hochgeladen sind. Bei gleichzeitigen Änderungen gewinnt die spätere (`mod`).
- `src/sync.ts` nutzt die REST-Schnittstelle von Firestore statt des Firebase-SDKs, damit es ab WebView 57 läuft und klein bleibt.
- Den Schutz übernehmen der zufällige 12-stellige Code und `firestore.rules`. Die Werte in `src/firebase.ts` sind nicht geheim. Änderungen an den Regeln müssen in der [Firebase-Konsole](https://console.firebase.google.com/project/tripe1darts/firestore/rules) eingefügt werden.
- Kostenlos sind 50.000 Lese- und 20.000 Schreibzugriffe am Tag. Ein Beitritt liest jeden Eintrag einmal (bei 5000 Matches rund 5000), danach kommt nur noch Neues. Nach einem App-Update wird darum nur ab dem ersten Eintrag neu geladen, den die alte Version nicht lesen konnte (`missed`).
- Neue Regeln vor dem Release in der Konsole einfügen: Lehnt der Server einen Eintrag ab, hält das den ganzen Abgleich auf.
- Fehlt `group_info` auf dem Server, trägt das nächste Gerät, das den Namen noch kennt, ihn nach (`healInfo`, ein Lesezugriff je Start).
- „Ältere Matches ausschließen“ steht als `since` ebenfalls in `group_info`. Benennt ein Gerät mit einer Version vor 0.14.0 die Gruppe um, geht der Wert verloren.
- „Statistik zurücksetzen“ in den Optionen gleicht erst ab und legt dann für jedes Match einen Löscheintrag an. So bleiben die Matches auch weg, wenn ein Gerät mit alten Daten neu beitritt. Einträge nur in der Konsole zu löschen reicht nicht, die Geräte laden ihre Kopien beim Beitritt wieder hoch.
- **Admin-Mode:** Beim Erstellen legt man eine Admin-PIN fest, in Gruppen ohne Admin tut es das erste Gerät in den Optionen. Der Prüfwert der PIN liegt als `group_admin` bei den Daten, `isAdmin()` in `src/store.ts` sagt, ob ein Gerät alles darf (ohne Gruppe immer). Nur im Admin-Mode gibt es mehr als ein Profil pro Gerät, das Zusammenführen und Löschen von Profilen (sonst entsteht ein Löschantrag, Feld `wish`) und „Statistik zurücksetzen“. Das prüft die App, nicht der Server: Es schützt vor Versehen, nicht vor Angreifern mit Gruppencode, und Versionen vor 0.12.0 kennen es nicht.
- PIN vergessen und nirgends mehr Admin: in der Konsole unter `groups/<Code>/items/group_admin` das Feld `d` leeren und `u` auf die aktuelle Zeit setzen. Danach kann die Gruppe eine neue PIN festlegen. Den Eintrag nicht löschen, das bemerken die Geräte nicht.
- Jedes Gerät meldet sich als `devices_<Kennung>` beim Start und dann alle 15 Minuten für die Geräteliste.
- **Geräten Profile zuordnen:** Der Admin schreibt `devices_<Kennung>-own` mit `own:<Profil>`, das Gerät übernimmt es beim nächsten Abgleich einmal (`takeGiven`). Kein JSON, damit Versionen vor 0.14.0 den Eintrag übergehen.
- **Hauptgeräte:** Ihre Kennungen stehen als `mains` in `group_info`. Ist die Liste nicht leer, bekommt jedes Match, das auf einem anderen Gerät gespielt oder korrigiert wird, das Feld `wait` mit der Gerätekennung (`judge` in `src/store.ts`). Es wird normal hochgeladen, aber andere Geräte zeigen es nicht (`shownMatches`), und es zählt weder zur Statistik noch im Turnier, bis ein Admin `wait` entfernt (`accept`). Versionen vor 0.15.0 kennen das nicht: Ihre Matches zählen sofort, und sie zeigen auch ungeprüfte an. Benennt eine alte Version die Gruppe um, gehen die Hauptgeräte verloren.
- Beim Verlassen bleiben die Daten auf dem Gerät und in der Gruppe. Ganz löschen lässt sich eine Gruppe nur in der Konsole.

Abgleich und Regeln gegen den Emulator testen (braucht Java 21 oder neuer):

```
npx firebase-tools@14 emulators:start --only firestore,auth --project demo-darts
VITE_FIREBASE_EMULATOR=127.0.0.1 npx vitest run tests/sync.test.ts tests/places.test.ts
```

## Mehrere Gruppen auf einem Gerät

Ein Gerät kann beliebig viele Gruppen haben, online oder nur lokal, und ohne Code zwischen ihnen wechseln. Profile, Matches, Turniere, Trainings, Admin-Mode und Gerätekennung sind je Gruppe getrennt.

- Jede Gruppe hat eine eigene IndexedDB: die erste `triple1gang` (so wie vor der Funktion, darum braucht es keine Umwandlung), weitere `triple1gang-<Kennung>`. Welche es gibt und welche offen ist, steht als `places` in der ersten.
- Geladen und abgeglichen wird nur die offene Gruppe. Beim Wechsel lädt die Seite neu (`restart`), damit nichts von der alten im Speicher bleibt. Was noch nicht hochgeladen ist, wartet in seiner Gruppe.
- Einstellungen gelten fürs Gerät und ziehen beim Wechsel mit um, außer den Teilen, die Spieler nennen (`moveSettings`).
- Wer einer Gruppe beitritt und schon Daten hat, wird gefragt, ob sie getrennt bleiben oder mitkommen.
- „Vom Gerät löschen“ trägt die Gruppe in `trash` ein, der nächste Start entfernt ihre Datenbank. Online ändert das nichts.
- Eine Sicherung enthält nur die offene Gruppe.
- Neue Datenbank-Versionen müssen für jede Gruppe gelten, `openPlace` öffnet sie alle.

## Alte Geräte

Eine einzige APK für alle Geräte ab Android 5 (API 21). Die Hülle in `android/` kommt ohne Bibliotheken aus. Entscheidend ist die Version von „Android System WebView“: nötig ist Chrome 57 oder neuer, darunter zeigt die App einen Hinweis zum Aktualisieren.

- Der Build senkt die JavaScript-Syntax ab, fehlende Funktionen ergänzt `src/polyfills.ts`.
- CSS braucht Rückfallwerte für `clamp()`, `env()` und Flexbox-`gap` (Klasse `nogap`). Kein `:has()` oder `color-mix()`, `dvh` nur in `@supports`.
- `fr`-Zeilen in einem per Flexbox gestreckten Grid füllen in Chrome 64 die Höhe nicht, Prozenthöhen darin gelten auch nicht. Darum liegt das Eingabefeld im Querformat absolut in `.padbox`.
- Jedes Gerät startet mit allen Effekten. `src/perf.ts` misst die Bildrate, solange ein Effekt läuft, `src/engine/quality.ts` bewertet sie: Ruckelt es zu lange oder zu oft (unter 30 Bilder pro Sekunde), sinkt die Stufe, läuft es länger flüssig (ab 50), steigt sie wieder. Das Spiel selbst darf davon nie abhängen.
- Rechenarbeit bleibt klein: `replay` rechnet im offenen Match nur das laufende Leg neu, `computeStats` merkt sich die Beiträge je Match. Match-, Leg- und Dart-Objekte darum nie verändern, nur ersetzen.
- Beendete Matches liegen in IndexedDB als kurzer Text (`src/engine/pack.ts`) zusammen mit ihrer fertig gerechneten Statistik, so startet die App auch mit vielen Matches schnell. `prepare` in `src/store.ts` wandelt neue im Hintergrund um, in kurzen Schritten und nie beim Tippen. Jeder Zugriff auf `legs` packt ein Match neu aus. `viewOf` behält nur die letzten 4 Spielverläufe, für Listen reicht `winnerOf`. Sicherung und Online-Gruppe bleiben ungepackt.
- Die gespeicherte Statistik gilt nur für die `version`, die sie gerechnet hat. Nach einem Update rechnet der erste Start alles neu. Beim Entwickeln an `replay` oder der Statistik darum die Daten der Seite löschen, sonst bleiben die alten Zahlen stehen.
- In die APK kommt nur `dist/index.html`.
- `targetSdkVersion` regelmäßig anheben (`android/app/build.gradle`), sonst verweigert ein neues Android stille Updates über Obtainium. Ab Ziel 35 liegt die App hinter Leisten, Kameraloch und Tastatur, ab Ziel 36 entfällt `onBackPressed`. Beides fängt `MainActivity.java` nur auf diesen Android-Versionen ab.
- Die Adresse `https://localhost` in `MainActivity.java` nie ändern, daran hängen die gespeicherten Daten.

## Android-Version veröffentlichen

1. `version` in `package.json` erhöhen, Neuigkeiten in `release-notes/<version>.md` schreiben und beides nach `main` bringen.
2. `npm run release` baut lokal eine signierte APK und legt sie als GitHub-Release ab.

Der Signaturschlüssel entsteht beim ersten Mal im Benutzerordner unter `.triple1gang`. Er gehört nicht ins Repo und muss gesichert werden: Android installiert Updates nur mit demselben Schlüssel.

`npm run apk` baut nur, ohne zu veröffentlichen.

## Web-App für iPhone und iPad

`npm run web` baut `dist/` und legt es auf den Branch `gh-pages`, den GitHub Pages unter https://rn11.github.io/Triple1Gang-Darts-App/ ausliefert. `npm run release` erledigt das am Ende mit. Die Adresse nie ändern, daran hängen die gespeicherten Daten.

`public/sw.js` holt beim Start die neueste Version und fällt ohne Netz oder nach vier Sekunden auf die gespeicherte zurück.

## Installieren und aktualisieren

- **Android:** In [Obtainium](https://github.com/ImranR98/Obtainium) „App hinzufügen“ wählen und `https://github.com/Rn11/Triple1Gang-Darts-App` eintragen. Neue Releases werden dort als Update angeboten. Ohne Rückfrage im Hintergrund klappt das ab Android 12 nur, wenn die installierte Version zuletzt über Obtainium kam. Obtainium selbst braucht Android 8. Auf älteren Geräten die APK aus dem [neuesten Release](https://github.com/Rn11/Triple1Gang-Darts-App/releases/latest) direkt laden und über die alte Version installieren, die Daten bleiben erhalten.
- **iPhone und iPad:** https://rn11.github.io/Triple1Gang-Darts-App/ in Safari öffnen, „Teilen“ und „Zum Home-Bildschirm“ wählen, danach immer über das neue Symbol starten. Updates kommen beim Start von selbst. Browser und Home-Bildschirm-App haben getrennte Daten.
- **Windows:** Die Datei `...-windows.html` aus dem [neuesten Release](https://github.com/Rn11/Triple1Gang-Darts-App/releases/latest) laden und im Browser öffnen. Vor dem Wechsel auf eine neue Datei unter Optionen eine Sicherung erstellen. Danach die alte nicht mehr öffnen, sie kann die Daten der neuen nicht lesen.

## Grafiken und Töne

Oktopus, Custard und Karotte in `src/ui/emoji.tsx` stammen aus [Twemoji](https://github.com/discord/twemoji), Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Die Bilder der Effekte in `src/ui/art.ts` (Robbe, Huhn, Schnecke und andere) stammen ebenfalls aus Twemoji ([jdecked/twemoji](https://github.com/jdecked/twemoji)), gleiche Lizenz. Ghettoblaster, Zielflagge und Note sind selbst gezeichnet.

Die Partytröte `src/ui/party-horn.mp3` ist keine Aufnahme, sondern wird von `scripts/party-horn.mjs` berechnet. Sie darf frei verwendet und weitergegeben werden ([CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.de)).
