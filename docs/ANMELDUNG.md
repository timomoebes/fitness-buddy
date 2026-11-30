# Anmeldung einrichten (für Timo)

Die App unterstützt Konten mit **Passkey** (Face ID, Touch ID oder ein anderer Schlüssel des Geräts) und alternativ **Benutzername plus Passwort**. Für die Registrierung ist ein **Einladungscode** nötig. Katalog und Ratgeber bleiben öffentlich und ohne Konto nutzbar, auch offline.

Live-Adresse: `https://fitness-buddy.timomoebes11.workers.dev`

## 1. Einladungscode

Der Code liegt als Worker-Secret `INVITE_CODE`. Nur wer ihn kennt, kann ein Konto anlegen. Den Wert niemals ins Repository, in Issues oder in den Chat schreiben.

```bash
# Wert wird interaktiv abgefragt oder von der Umgebung gelesen, nicht ausgegeben
npx wrangler secret put INVITE_CODE
```

Ein Vergleich erfolgt konstant-zeitlich über einen Hash. Unter **Konto** kann das Admin-Konto den Code später ersetzen; der neue Wert wird nur als Hash in der Datenbank gespeichert und hat dann Vorrang vor dem Secret.

## 2. Erstes Konto (Admin)

Das **zuerst registrierte Konto mit Benutzername** wird automatisch Admin. Bestehende Einträge ohne Benutzername (z. B. das interne Besitzer-Konto für den API-Schlüssel) zählen dafür nicht.

1. Die Live-App öffnen, unter **Mehr** → **Anmelden**.
2. Benutzername wählen, den Einladungscode eintragen.
3. Einen Passkey anlegen („Konto mit Passkey erstellen“) und/oder ein Passwort setzen (mindestens 10 Zeichen).
4. Unter Konto erscheinen Passkeys, Passwort ändern und der Admin-Bereich (Nutzerliste, Deaktivieren, Einladungscode ersetzen).

Freundinnen und Freunde gehen denselben Weg: sie brauchen den aktuellen Einladungscode, wählen einen freien Benutzernamen und legen Passkey und/oder Passwort an. Danach reicht „Mit Passkey anmelden“ oder Benutzername plus Passwort.

## 3. Bereits gesetzte Secrets

Beim Deploy wurden `SESSION_SECRET` (Cookie-/Hash-Material), `API_KEY` und `INVITE_CODE` gesetzt. Der API-Schlüssel bleibt vorübergehend gültig und ist an das Besitzer-Konto gebunden (`OWNER_EMAIL`). Freundinnen sollen den API-Schlüssel **nicht** bekommen; sie nutzen Passkey oder Passwort.

## 4. Optional: E-Mail oder Google (derzeit aus)

Die Codepfade für E-Mail-Code/Magic Link und Google-Anmeldung sind noch im Worker, bleiben aber deaktiviert, solange die Secrets fehlen. Das ist Absicht, bis ein Versanddienst oder ein Google-Client eingerichtet ist.

Wenn du sie später aktivieren willst:

**E-Mail (Resend):** Secrets `RESEND_API_KEY` und `EMAIL_FROM`. Im Cloudflare-Konto gibt es derzeit keine eigene Domain; ohne verifizierte Absenderdomain kann Resend typischerweise nur an die eigene Testadresse senden.

**Google:** In der Google-Cloud-Konsole einen OAuth-Client (Web application) anlegen, JavaScript-Origin `https://fitness-buddy.timomoebes11.workers.dev`, Redirect-URI `https://fitness-buddy.timomoebes11.workers.dev/auth/google/callback`. Secrets `GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET`.

Werte nur über das Dashboard oder `npx wrangler secret put …` setzen, nicht in den Chat.

„Anmelden mit Apple“ ist in der Datenbank vorbereitet (`identities.provider`), aber noch nicht angebunden.

## 5. Impressum

`/impressum.html` ist ein sichtbarer Platzhalter (Name, Anschrift, Kontakt). Bitte dort deine Anbieterangaben eintragen.
