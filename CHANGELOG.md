# Changelog

## v3.1 — 1. Dezember 2026

Passkeys und Passwort statt E-Mail/Google als primäre Anmeldung, Registrierung nur mit Einladungscode.

- Registrierung: Benutzername (eindeutig, unabhängig von Groß-/Kleinschreibung), Einladungscode, danach Passkey (WebAuthn, `residentKey`/`userVerification` preferred) und/oder Passwort (mindestens 10 Zeichen, PBKDF2-SHA-256, eigener Salt)
- Anmeldung: „Mit Passkey anmelden“ (discoverable credentials) oder Benutzername + Passwort; fehlgeschlagene Passwortversuche werden begrenzt und sperren kurz
- Unter Konto: weitere Passkeys anlegen, Passwort setzen oder ändern
- Das zuerst registrierte Konto (mit Benutzername) wird Admin und kann unter Konto Nutzer sehen/deaktivieren sowie den Einladungscode ersetzen (Hash in D1, hat Vorrang vor dem Secret)
- E-Mail- und Google-Codepfade bleiben im Worker, sind aber weiterhin deaktiviert, solange die jeweiligen Secrets fehlen
- Herausforderungen (WebAuthn) werden serverseitig mit Ablaufzeit gespeichert und nur einmal verwendet (`@simplewebauthn/server`)
- Datenschutz, README und `docs/ANMELDUNG.md` angepasst; Passkeys speichern nur öffentliche Schlüssel
- Service-Worker-Cache `fitnessbuddy-v7`

## v3 — 1. Dezember 2026

Multi-User-Konten, damit die App mit Freundinnen und Freunden geteilt werden kann.

- E-Mail-Anmeldung ohne Passwort: 6-stelliger Code und Magic Link, Codes nur als Hash, kurze Gültigkeit, Rate-Limits
- Google-Anmeldung (OIDC, Authorization Code + PKCE, state, nonce, ID-Token-Prüfung), sobald Client-ID und Secret gesetzt sind
- HttpOnly-Sitzungscookies (`Secure`, `SameSite=Lax`), Token nur gehasht in D1, Ablauf und Rotation bei neuer Anmeldung, CSRF-Token für Änderungen
- Trainings sind je Konto getrennt (`user_id`). Additive D1-Migration, keine gelöschten Daten. Der bisherige API-Schlüssel bleibt vorübergehend gültig und hängt am Besitzer-Konto
- Oberfläche: Anmelden/Konto, Abmelden, Datenexport, Konto löschen, Hinweis zum Hochladen lokaler Trainings. Katalog und Ratgeber bleiben öffentlich, Offline ohne Konto weiterhin möglich
- Datenschutz-Seite und Impressum-Platzhalter
- Service-Worker-Cache `fitnessbuddy-v6`; `/api` und `/auth` werden nicht gecacht

Was du noch einrichten musst: siehe `docs/ANMELDUNG.md` (Resend und/oder Google-Client). Im Cloudflare-Konto gibt es derzeit keine Domain, daher ist Resend der praktikable Mail-Weg.

## v2 — 1. Dezember 2026

Elf Features, die das Logging verkürzen oder die App im Home-Gym sinnvoller machen. Bestehende Trainings bleiben erhalten; die D1-Migration fügt nur Spalten hinzu.

1. **Letztes Training und kluges Vorausfüllen.** Ein Tap übernimmt die letzte Kraft-Einheit; jeder Satz bekommt die Zahlen von zuletzt, nicht nur den ersten Satz.
2. **Doppelprogression.** Nach einer sauberen Einheit schlägt die App mehr Wiederholungen oder — wenn 15 Wdh. bei unter 15 kg stehen — das nächste Gewicht vor. Bei 15 kg und oben in der Spanne: Tempo, Pausen, einseitige Varianten.
3. **Automatischer Pausen-Timer.** Startet weiter nach dem Abhaken eines Satzes, jetzt mit Vibration, kurzem Ton und Screen Wake Lock (soweit Safari/iOS das zulässt).
4. **Sprach-Logging auf Deutsch.** „12 Wiederholungen 15 Kilo“, „nochmal dasselbe“. Braucht eine Nutzeraktion. Auf älteren iPhones oder in manchen Home-Screen-PWAs kann die Web Speech API aussetzen — Tippen bleibt der Hauptweg.
5. **Training erzeugen.** Zeit (20–60 min), Geräte und Ziel ergeben einen Vorschlag aus dem 100er-Katalog, vorausgefüllt aus der Historie.
6. **Serien und Rekorde.** Wochen-Serie (mindestens zwei Einheiten) und automatisch erkannte Bestleistungen (Gewicht, Wiederholungen, Satzvolumen), Toast nach dem Speichern.
7. **Fortschritt.** Balkendiagramm der Sätze je Woche und Volumen (Sätze) pro Muskelgruppe in der laufenden Woche.
8. **Zone-2-Logger.** Minuten plus Pulsbereich (Standard 122–140 bpm) und ein anpassbares Wochenziel. Kein Live-Puls aus HealthKit — das kann eine PWA auf dem iPhone nicht.
9. **Kurzbefehle.** `?start=tag1|tag2|tag3|last|zone2|generator` und entsprechende Einträge in `manifest.webmanifest`. Anleitung unter Mehr.
10. **Deload- und Erholungshinweise.** Zum Beispiel nach sehr vielen Krafttagen, einem Volumensprung oder einer längeren Pause. Hinweise, keine Diagnose.
11. **Trainingskarte teilen.** PNG über die Web Share API, sonst Download.

Service-Worker-Cache: `fitnessbuddy-v5`. Schema: additive Spalten `duration_min` und `kind`.

Bewusst nicht gebaut: HealthKit/Apple Watch, Live Activities, Web-Push als Pausen-Alarm, Cloud-KI-Coach. Begründung: HealthKit und Live Activities sind in einer iPhone-PWA nicht verfügbar; Web-Push als Pausen-Alarm ist auf iOS unzuverlässig; ein Cloud-KI-Coach wäre teurer und weniger nachvollziehbar als die lokalen Regeln.
