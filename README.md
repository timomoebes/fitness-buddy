# FitnessBuddy

Mobile-first Mini-Web-App (installierbare PWA) mit 100 Home-Gym-Übungen, Trainingsprotokoll und deutschsprachigem Ratgeber zu Herzfrequenz-Zonen. Der Katalog und die Artikel laufen offline. Der Trainingsverlauf kann optional über einen Cloudflare Worker mit D1 geräteübergreifend synchronisiert werden.

**Live:** [https://fitness-buddy.timomoebes11.workers.dev/](https://fitness-buddy.timomoebes11.workers.dev/)

Das ist ein Startplan fürs Training zu Hause, keine medizinische Beratung. Bei Schmerzen aufhören. Die Demovideos in den Übungsdetails sind öffentliche YouTube-Clips Dritter.

## Funktionen

- 100 Übungen für Kurzhanteln (10–15 kg), 10-kg-Kettlebell, Eigengewicht und verstellbare Bank (flach, schräg, negativ)
- Filter nach Muskelgruppe, Gerät, Bankwinkel und Niveau sowie Suche
- Detailansicht mit Technik-Tipp, Muskelangabe und geprüftem YouTube-Link
- Favoriten
- Trainingsprotokoll (Sätze, Wiederholungen, Gewicht, optionale Notiz und Pulsbereich) plus Verlauf
- 3-Tage-Split als Vorlagen; letztes Training mit einem Tippen wiederholen, Sätze aus der Historie vorausfüllen
- Automatische Steigerungsvorschläge (Doppelprogression, passend zu 10–15 kg)
- Pausen-Timer startet nach einem abgehakten Satz, mit Vibration, Ton und Screen Wake Lock
- Optionales Sprach-Logging auf Deutsch („12 Wiederholungen 15 Kilo“)
- Training erzeugen nach Zeit, Gerät und Ziel
- Rekorde, Wochen-Serie, Diagramme und Sätze pro Muskelgruppe
- Zone-2-Logger mit Pulsbereich (Standard 122–140 bpm) und Wochenziel
- iOS-Kurzbefehle und PWA-Shortcuts über URL-Parameter (`?start=tag1`, `last`, `zone2`, `generator`)
- Hinweise zu Deload und Erholung
- Trainingskarte als Bild teilen
- Sektion „Überraschung“ mit vier kurzen Clips zum Setup
- Ratgeber mit Herzfrequenz-Artikel, interaktivem Zonen-Rechner und weiteren Kurzguides
- Offline-PWA (`localStorage` als Cache); Cloud-Sync mit Offline-Warteschlange, wenn ein API-Schlüssel hinterlegt ist
- Export und Import des Verlaufs als JSON oder CSV (auch ohne Cloud)
- Optional: Konto mit Passkey (Face ID/Touch ID) oder Benutzername und Passwort, Einladungscode bei der Registrierung, Sitzung per Cookie; ohne Konto bleibt die App lokal nutzbar. E-Mail- und Google-Anmeldung sind vorbereitet, aber standardmäßig aus.
- Datenschutz-Seite und Impressum-Platzhalter

## Lokal starten

Im Projektordner einen einfachen Webserver starten, zum Beispiel:

```bash
python3 -m http.server 4173
```

Dann [http://127.0.0.1:4173](http://127.0.0.1:4173) im Browser öffnen. `index.html` direkt als Datei zu öffnen wird vom Service Worker oft blockiert.

**iPhone:** In Safari teilen und **Zum Home-Bildschirm** wählen. Die App läuft danach im eigenen Fenster. Übungskatalog, Vorschaubilder und Ratgeber funktionieren offline; YouTube-Demos brauchen eine Verbindung. Ohne API-Schlüssel bleibt der Verlauf nur auf diesem Gerät.

## Projektstruktur

| Pfad | Inhalt |
| --- | --- |
| `index.html`, `app.js`, `styles.css`, `sw.js` | PWA-Oberfläche |
| `data.js` | Die 100 Übungen |
| `sync.js` | Offline-Warteschlange, Sync, Export/Import |
| `auth.js`, `auth-local.js`, `auth-client.js` | Konten, Sessions, Passkeys, Passwort, Einladungscode; E-Mail/Google vorbereitet |
| `docs/ANMELDUNG.md` | Einladungscode, Passkeys, optionale E-Mail/Google-Einrichtung |
| `migrate-v4.sql` | Additive D1-Migration (Username, Passkeys, Admin) |
| `datenschutz.html`, `impressum.html` | Rechtstexte (Impressum ist ein Platzhalter) |
| `v2-lib.js` | Steigerung, Generator, Rekorde, Sprache, Teile-Karte |
| `migrate-v2.sql` | Additive D1-Migration (`duration_min`, `kind`) |
| `ratgeber/` | Statische, suchmaschinenfreundliche Artikel plus Zonen-Rechner |
| `worker.js`, `schema.sql` | API und D1-Schema |
| `wrangler.example.jsonc` | Vorlage für die Cloudflare-Config |
| `thumbs/`, `videos/`, `icons/` | Vorschaubilder, Kurzfilme, App-Icons |

Die Datei `wrangler.jsonc` mit echten Ressourcen-IDs gehört **nicht** ins Repository. Lokal die Beispiel-Datei kopieren:

```bash
cp wrangler.example.jsonc wrangler.jsonc
```

Danach in `wrangler.jsonc` die `database_id` der eigenen D1-Datenbank eintragen.

## Deploy auf Cloudflare

Voraussetzungen: ein Cloudflare-Konto, [Wrangler](https://developers.cloudflare.com/workers/wrangler/) (`npx wrangler@4`) und Anmeldung mit `npx wrangler login`.

1. Datenbank anlegen und die ausgegebene UUID in `wrangler.jsonc` eintragen:

   ```bash
   npx wrangler d1 create fitness-buddy-db
   npx wrangler d1 execute fitness-buddy-db --remote --file=schema.sql
   # Bestehende Datenbank (nichts löschen): zuerst sichern, dann
   npx wrangler d1 execute fitness-buddy-db --remote --file=migrate-v2.sql
   npx wrangler d1 execute fitness-buddy-db --remote --file=migrate-v3.sql
   npx wrangler d1 execute fitness-buddy-db --remote --file=migrate-v4.sql
   ```

2. Einen langen zufälligen API-Schlüssel erzeugen und als Worker-Secret setzen (Wert nicht in die Config oder ins Git schreiben):

   ```bash
   openssl rand -base64 48
   npx wrangler secret put API_KEY
   ```

3. Veröffentlichen:

   ```bash
   npx wrangler deploy
   ```

Die App erscheint typischerweise unter `https://fitness-buddy.<dein-subdomain>.workers.dev/`. In `sitemap.xml` und `robots.txt` steht aktuell die bestehende Live-URL; bei einem eigenen Deployment diese Domain anpassen.

Der API-Schlüssel wird in der App unter **Mehr** einmal eingetragen und nur auf diesem Gerät gespeichert. Ohne Schlüssel bleibt der Verlauf lokal.

## API

Alle Routen unter `/api/*` verlangen den Header `Authorization: Bearer <API_KEY>` oder `X-API-Key`. Ohne gültigen Schlüssel antwortet die API mit `401`. Katalog und Ratgeber sind bewusst öffentlich (unter anderem für Suche und Zitate).

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/health` | Öffentlich: Status (Passkeys/Passwort aktiv, E-Mail/Google falls eingerichtet) |
| `GET` | `/api/workouts` | Alle Trainings listen |
| `GET` | `/api/workouts/:id` | Ein Training inkl. Sätze |
| `POST` | `/api/workouts` | Anlegen oder aktualisieren (Upsert über die ID) |
| `PUT` | `/api/workouts/:id` | Vorhandenes Training ändern |
| `DELETE` | `/api/workouts/:id` | Löschen |
| `GET` | `/api/export?format=json` oder `csv` | Komplett-Export |
| `POST` | `/api/import` | Import eines JSON-Arrays bzw. `{ "workouts": [...] }` |

Auth (Cookies, nicht den API-Schlüssel): `POST /auth/register`, `POST /auth/password/login`, `POST /auth/password/change`, `POST /auth/passkey/register/options`, `POST /auth/passkey/register/verify`, `POST /auth/passkey/login/options`, `POST /auth/passkey/login/verify`, `GET /auth/passkey/list`, `POST /auth/passkey/delete`, `GET /auth/admin/users`, `POST /auth/admin/users/disable`, `POST /auth/admin/invite`, `GET /auth/me`, `POST /auth/logout`, `DELETE /auth/account`, `GET /auth/config`. E-Mail- und Google-Routen bleiben vorhanden, sind aber ohne die jeweiligen Secrets deaktiviert.

Ein Training enthält Datum, Name, Zeitstempel, optionale Notiz, optionalen Pulsbereich (`hrLow`/`hrHigh`), optional `kind` (`strength` oder `zone2`), optional `durationMin` (Minuten, vor allem Zone 2) und `items` mit Übungs-ID (`n`) sowie Sätzen (`reps`, `weight`, `notes`, `done`).

## Konten für Freundinnen und Freunde

Registrierung braucht einen Einladungscode (Worker-Secret `INVITE_CODE`, später unter Konto durch den Admin änderbar). Anmelden geht mit Passkey oder mit Benutzername und Passwort. Das zuerst registrierte Konto (mit Benutzername) wird Admin. Details stehen in [docs/ANMELDUNG.md](docs/ANMELDUNG.md). Secrets und den Einladungscode nie ins Repository oder in den Chat legen.

Bestehende Zugriffe über den persönlichen API-Schlüssel funktionieren vorübergehend weiter und gehören zum Besitzer-Konto.

## Sicherheit

- Den API-Schlüssel nie ins Repository, in Issues oder in Screenshots legen.
- `.gitignore` schließt unter anderem `.dev.vars`, `*.env`, `wrangler.jsonc`, Schlüssel- und Secret-Dateien aus.
- Wer die App öffentlich teilt, schützt damit den **Verlauf**, nicht den Übungskatalog. Für eine Anmeldung per E-Mail-Code (Cloudflare Access) wäre eine eigene Domain und eine Zero-Trust-Konfiguration nötig.
- Das Secret `API_KEY` nur über `wrangler secret put` oder die Cloudflare-Oberfläche setzen, nie in `wrangler.jsonc`.

## Lizenz

[MIT](LICENSE) © 2026 Timo Möbes
