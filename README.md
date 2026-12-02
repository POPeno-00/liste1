# Tourliste (Offline-PWA für iPhone)

Briefe mit der Kamera scannen, nur Straße, Hausnummer, PLZ und Ort behalten, automatisch nach Straßen (Blöcken) sortieren. Komplett offline, keine Daten verlassen das Gerät. Name und Firma werden nie gespeichert.

## Für die Testperson (Text für WhatsApp)

1. Link in Safari öffnen (nicht in WhatsApp selbst).
2. Teilen-Symbol antippen, dann „Zum Home-Bildschirm“, dann „Hinzufügen“.
3. App vom Home-Bildschirm starten. Beim ersten Start einmal mit Internet öffnen und kurz warten, dann läuft sie auch ohne Netz.
4. Kamera erlauben, wenn gefragt wird.
5. Zum Testen nur Zettel mit erfundenen Adressen verwenden, keine echten Briefe.
6. Start antippen, Kamera antippen, Zettel vorhalten. Die App sagt „Block 1, Straße …“. Zettel wegnehmen, nächsten vorhalten.
7. Am Ende Stopp antippen und Statistik ansehen.

Bitte zurückmelden: Wurde die Adresse richtig gelesen? Wie lange dauert ein Brief? Was ist unklar?

## Veröffentlichen mit GitHub Pages (einmalig, kostenlos)

1. Konto auf github.com anlegen. Neutralen Projektnamen wählen, zum Beispiel `liste1`. Das Projekt ist im Gratis-Konto öffentlich, deshalb keine Beschreibung und keinen Bezug zur Post angeben.
2. Neues Projekt (New repository) anlegen, Public, mit „Add a README“ weglassen.
3. „uploading an existing file“ wählen und den **Inhalt** dieses Ordners hochladen (index.html, parser.js, sw.js, manifest.webmanifest, die drei Icons, die Dateien `tesseract.min.js`, `worker.min.js`, die zwei `tesseract-core-…wasm.js` und `deu.traineddata.gz`). Alle Dateien liegen nebeneinander, es gibt keine Unterordner. Dann „Commit changes“.
4. Settings, dann Pages: Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, Save.
5. Nach ein bis zwei Minuten steht der Link oben auf der Pages-Seite: `https://<name>.github.io/<projekt>/`. Diesen Link per WhatsApp schicken.

Bei Änderungen an der App: Dateien neu hochladen und in `sw.js` die Zeile `VERSION` hochzählen (zum Beispiel `tourliste-v2`), sonst bleibt auf den Geräten die alte Fassung.

## Für Entwickler und andere KI: Aufbau

Reine statische Dateien, kein Build-Schritt, keine Server.

| Datei | Aufgabe |
|---|---|
| `index.html` | Oberfläche und gesamte Logik (Liste, Kamera, Tour, Statistik, Export, Einstellungen) |
| `parser.js` | Adress-Erkennung aus OCR-Text, Straßen-Abgleich (Lesefehler korrigieren), Hausnummern-Sortierung. Läuft auch in Node (`module.exports`) |
| `sw.js` | Service Worker, legt alle Dateien beim ersten Öffnen im Cache ab (Offline-Start) |
| `manifest.webmanifest` | Name, Symbole, Vollbild-Modus |
| `tesseract.min.js`, `worker.min.js`, `tesseract-core-lstm.wasm.js`, `tesseract-core-simd-lstm.wasm.js`, `deu.traineddata.gz` | Tesseract.js 5 lokal (Texterkennung, deutsche Sprachdaten 4.0.0_best_int) |

Ablauf eines Scans:

1. `getUserMedia` (Rückkamera) liefert das Video. Ausgewertet wird nur der Bereich im Rahmen (Höhe 24 % bis 70 %, Breite 6 % bis 94 %).
2. Bild in Graustufen mit mehr Kontrast, auf höchstens 1400 px Breite, an `worker.recognize`. Seitenmodus 6 (ein Textblock).
3. `AddrParser.parse(text, bekannteStraßen)` sucht eine Zeile mit 5-stelliger PLZ und Ort, nimmt die Zeile darüber (bis zu zwei Zeilen) mit Straße und Hausnummer. Zeilen mit Postfach, Absender, `·`, Tel, Fax werden übersprungen. Gewinnt der letzte Treffer.
4. Straße wird gegen bekannte Straßen abgeglichen (Levenshtein, Toleranz 1 bis 2). Bekannte Straße: 1 Treffer reicht. Unbekannte: zweimal gleich gelesen.
5. Gleiche Adresse bleibt im Bild: wird nur einmal gespeichert. Erst wenn ein Bild ohne Adresse kommt (Brief weggenommen), darf dieselbe Adresse erneut gespeichert werden. Mehrere Briefe an dieselbe Adresse sind getrennte Einträge.
6. Einstellung „Bestätigung anzeigen“: an = Prüfen-Fenster, aus = sofort speichern (Zickzack-Modus). „Zurück“ nimmt den letzten Brief zurück.
7. Block = Straße. Blocknummer nach erster Erfassung. „Straßen für nächste Tour merken“ behält Blöcke nach „Neue Tour“.

Speicher: IndexedDB `tourliste`, Store `kv`, ein JSON-Eintrag `state` (Briefe, Blöcke, Tour, Einstellungen). Grenze: 250 Briefe (`MAX` in `index.html`).

Export: CSV (Semikolon, UTF-8 mit BOM) über das iOS-Teilen-Fenster, sonst als Download.

Getestet: Parser mit zehn Fällen in Node, Ende-zu-Ende in Chrome mit simulierter Kamera und gedruckten Test-Etiketten (Adressen richtig gelesen, Name und Firma ignoriert), Offline-Neustart mit erhaltenen Daten. Nicht getestet: echtes iPhone, echte Briefe, Handschrift.

Bekannte Grenzen: Handschrift wird schlecht erkannt. Straße und Hausnummer müssen in einer Zeile stehen, Hausnummer am Zeilenende. Safari kann Daten einer lange nicht genutzten Web-App löschen, deshalb am Tourende exportieren. Der erste Start braucht Internet (etwa 9 MB). Vibration gibt es auf iOS-Safari nicht, stattdessen Ton und Rahmen.

Später: Karte (Adressen an Apple Karten oder Google Maps übergeben), Import der Sicherung, automatische Reihenfolge der Straßen.

Lizenzen: Tesseract.js und tesseract.js-core (Apache-2.0), deutsche Sprachdaten (Apache-2.0).
