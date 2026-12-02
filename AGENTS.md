# AGENTS.md

## Projektüberblick

**YFStart** ist eine Chrome-Erweiterung (Manifest V3) für eine eigene „Neuer Tab“-Seite mit Suche, Rechner, Wetter, Shortcuts, Gruppen und Steuerung von PCs über [YFRemote](https://github.com/YannikFroehlich/YFRemote.Server).

- **Tech-Stack:** Reines Vanilla-JavaScript (native ES-Module), HTML und CSS – **kein Build-Schritt, kein Bundler, keine npm-Abhängigkeiten**.
- **Sprache:** UI-Texte, Fehlermeldungen und Kommentare sind auf **Deutsch**.

## Dateistruktur

### Root
- `manifest.json` – Manifest V3 mit fester Extension-ID (`key` für Chrome-Sync), `newtab`-Override, Service Worker und optionalen Berechtigungen (`bookmarks`, Host-Permissions).
- `newtab.html` / `newtab.css` – Oberfläche und Styling der „Neuer Tab“-Seite.
- `newtab.js` – Einstiegspunkt (`type="module"`): Uhr, Update-Hinweis, Initialisierung aller Module.
- `calc.js` / `calc.test.js` – Rechen-Parser ohne `eval` (bewusst als klassisches Script + CommonJS-Export für `node calc.test.js`).
- `background.js` – Service Worker zum Öffnen der YFRemote-Bildschirmansicht inkl. Token-Übernahme und Fenster-Vollbild.
- `yfremote-bridge.js` – Content-Script im unsichtbaren `/health`-iframe für Pairing, REST-Aufrufe, Uploads und WebSockets mit passendem Origin.
- `fullscreen-flag.js` – MAIN-World-Script für CSS-Vollbild im YFRemote-Client bei `#yfstart-fullscreen`.
- `icons/` – Extension-Icons (`16.png`, `32.png`, `48.png`, `128.png`).
- `vendor/fontawesome/` – Lokal eingebundenes Font Awesome Free inkl. gekürzter `icons.json`.
- `README.md` / `PRIVACY.md` – Nutzer-Dokumentation und Datenschutzhinweise (bei neuen Features oder Berechtigungen mitpflegen).

### ES-Module (`js/`)
- `js/constants.js` – Konfigurationskonstanten (`GOOGLE_APPS`, `DEFAULT_SHORTCUTS`, `ACTIONS`, `STEP_ONLY`, `DEFAULT_DESIGN`, `THEMES`, `ENGINES`).
- `js/dom.js` – DOM- und Hilfsfunktionen (`$`, `uid`, `h`, `fa`, `toast`, `readableOn`, `normalizeLink`, `normalizePcUrl`, `shrinkImage`, Favicon-Fallback).
- `js/state.js` – Zentraler Zustand (`state`, `ui`), `storage`-Abstraktion, `applyDesign`, `load`/`save` und Google-Konto-Sync (Chunking in `chrome.storage.sync`).
- `js/yfremote.js` – Host-Permissions, Bridge-Kommunikation, Health-Check, Aktionen/Abläufe, Live-Anzeige (Stats, Media, Cover, Timer, Vorschau), Zwischenablage und Datei-Upload.
- `js/tiles.js` – Rendering von Shortcuts, Gruppen, PC-Karten, „Alle PCs“ und Drag-and-Drop-Sortierung.
- `js/fa-picker.js` – Font-Awesome-Suche, Vorschläge und Markenfarben.
- `js/editors.js` – Kachel-, PC- und Gruppen-Dialoge.
- `js/settings.js` – Einstellungs-/Design-Dialog mit Live-Vorschau und Abbrechen-Rollback.
- `js/search.js` – Suche mit Google-Vorschlägen, Rechner-Anbindung, Google-Apps-Menü und Tastenkürzeln (`/`, `1`–`9`, `Esc`).
- `js/weather.js` – Open-Meteo-Wetteranzeige (inkl. Cache und 6-Tage-Vorhersage) und Wetter-Dialog.
- `js/backup.js` – JSON-Export/-Import, Gruppen-Import und Chrome-Lesezeichen-Import.

## Architektur- & Entwicklungsregeln

1. **Kein Build-Schritt:** Code muss direkt von Chrome geladen werden können (native ES-Module über `<script type="module">`, kein TypeScript/Transpiler).
2. **Kein `eval` / Inline-JS:** Chrome-Extensions (CSP in MV3) verbieten `eval` und Inline-Event-Handler im HTML.
3. **Sync & Datenschutz:** Kopplungs-Tokens (`pc.token`), Hintergrundbilder (`bgImage`) und hochgeladene Icons (`data:`-URLs) bleiben strikt lokal und werden weder gesynct noch ungefragt exportiert. `key` in `manifest.json` nicht ändern.
4. **Permissions minimal halten:** Neue Host- oder Chrome-Berechtigungen möglichst über `optional_permissions` / `optional_host_permissions` erst bei Bedarf anfragen.
5. **Versionierung:** Bei Änderungen, die an Nutzer ausgerollt werden sollen, `version` in `manifest.json` erhöhen (der Update-Hinweis prüft die `manifest.json` auf GitHub).
6. **Abhängigkeitsrichtung:** Keine zirkulären Imports zwischen Modulen in `js/`.

## Prüfung nach Änderungen

```powershell
node calc.test.js
Get-ChildItem newtab.js, js\*.js, background.js, yfremote-bridge.js, fullscreen-flag.js | ForEach-Object { node --check $_.FullName }
```

Zum Testen im Browser: `chrome://extensions` öffnen, Entwicklermodus aktivieren, den Ordner als entpackte Erweiterung laden bzw. dort neu laden (⟳).
