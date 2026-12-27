# TRIPLE 1 GANG Darts App

Darts-Zähler für Android und Windows: X01, Cricket, Killer, Rund um die Uhr und der eigene Modus DartPG, dazu Spielerprofile, Statistiken und Turniere (Liga, K.-o. mit Losers-Bracket, Schweizer System). Läuft ohne Internet, alle Daten bleiben auf dem Gerät.

## Entwickeln

```
npm install
npm run dev      # Entwicklungsserver, auch im WLAN erreichbar
npm run ci       # Typprüfung, Tests und Build (lokal, keine GitHub Actions)
```

`npm run build` erzeugt `dist/index.html`, eine einzige Datei mit der ganzen App. Unter Windows reicht ein Doppelklick darauf.

## Aufbau

- `src/engine/`: Spielregeln ohne Oberfläche. Gespeichert werden nur die Eingaben, Stand, Sieger und Statistik werden immer daraus berechnet. Darum sind Zurücknehmen und Korrigieren jederzeit möglich, auch nach dem Matchende.
- `src/ui/`: Oberfläche (Preact).
- `src/store.ts`: Speicherung in IndexedDB, Sicherung und Wiederherstellung.
- `tests/`: Regeltests.

Klassen und Special Darts für DartPG stehen in `src/engine/dartpg-data.ts`.

## Alte Geräte

Eine einzige APK für alle Geräte ab Android 5 (API 21). Die Hülle in `android/` kommt ohne Bibliotheken aus. Entscheidend ist die Version von „Android System WebView“: nötig ist Chrome 57 oder neuer, darunter zeigt die App einen Hinweis zum Aktualisieren.

- Der Build senkt die JavaScript-Syntax ab, fehlende Funktionen ergänzt `src/polyfills.ts`.
- CSS braucht Rückfallwerte für `clamp()`, `env()` und Flexbox-`gap` (Klasse `nogap`). Kein `:has()`, `dvh` oder `color-mix()`.
- `modern` in `src/native.ts` schaltet auf neueren Geräten Zusatzeffekte frei. Das Spiel selbst darf davon nie abhängen.
- Die Adresse `https://localhost` in `MainActivity.java` nie ändern, daran hängen die gespeicherten Daten.

## Android-Version veröffentlichen

1. `version` in `package.json` erhöhen und nach `main` bringen.
2. `npm run release` baut lokal eine signierte APK und legt sie als GitHub-Release ab.

Der Signaturschlüssel entsteht beim ersten Mal im Benutzerordner unter `.triple1gang`. Er gehört nicht ins Repo und muss gesichert werden: Android installiert Updates nur mit demselben Schlüssel.

`npm run apk` baut nur, ohne zu veröffentlichen.

## Installieren und aktualisieren

- **Android:** In [Obtainium](https://github.com/ImranR98/Obtainium) „App hinzufügen“ wählen und `https://github.com/Rn11/Triple1Gang-Darts-App` eintragen. Neue Releases werden dort als Update angeboten. Obtainium selbst braucht Android 8. Auf älteren Geräten die APK aus dem [neuesten Release](https://github.com/Rn11/Triple1Gang-Darts-App/releases/latest) direkt laden und über die alte Version installieren, die Daten bleiben erhalten.
- **Windows:** Die Datei `...-windows.html` aus dem [neuesten Release](https://github.com/Rn11/Triple1Gang-Darts-App/releases/latest) laden und im Browser öffnen. Vor dem Wechsel auf eine neue Datei unter Optionen eine Sicherung erstellen.
