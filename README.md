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

## Android-Version veröffentlichen

1. `version` in `package.json` erhöhen und nach `main` bringen.
2. `npm run release` baut lokal eine signierte APK und legt sie als GitHub-Release ab.

Der Signaturschlüssel entsteht beim ersten Mal im Benutzerordner unter `.triple1gang`. Er gehört nicht ins Repo und muss gesichert werden: Android installiert Updates nur mit demselben Schlüssel.

`npm run apk` baut nur, ohne zu veröffentlichen.

## Installieren und aktualisieren

- **Android:** In [Obtainium](https://github.com/ImranR98/Obtainium) „App hinzufügen“ wählen und `https://github.com/Rn11/Triple1Gang-Darts-App` eintragen. Neue Releases werden dort als Update angeboten.
- **Windows:** Die Datei `...-windows.html` aus dem [neuesten Release](https://github.com/Rn11/Triple1Gang-Darts-App/releases/latest) laden und im Browser öffnen. Vor dem Wechsel auf eine neue Datei unter Optionen eine Sicherung erstellen.
