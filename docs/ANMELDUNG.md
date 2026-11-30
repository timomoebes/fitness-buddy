# Anmeldung einrichten (für Timo)

Die App unterstützt Konten mit E-Mail-Code (oder Magic Link) und optional „Mit Google anmelden“. Katalog und Ratgeber bleiben öffentlich. Ohne die folgenden Schritte können sich Freundinnen und Freunde noch nicht anmelden.

Live-Adresse: `https://fitness-buddy.timomoebes11.workers.dev`

## 1. E-Mail-Versand (Resend, empfohlen)

Im Cloudflare-Konto gibt es derzeit **keine eigene Domain** (keine Zone). Der Cloudflare Email Service kann deshalb keine Login-Mails an beliebige Adressen schicken: Dafür müsste zuerst eine Domain ins Konto und in Email Sending.

**Praktischer Weg (Resend, kostenloser Einstieg):**

1. Konto auf [https://resend.com](https://resend.com) anlegen (mit deiner Gmail-Adresse möglich).
2. Einen API-Schlüssel erzeugen (*API Keys*).
3. Unter *Domains* idealerweise eine eigene Domain verifizieren (DNS: SPF, DKIM). Ohne eigene Domain erlaubt Resend typischerweise nur das Testen mit `onboarding@resend.dev` an die eigene Registrierungsadresse — für Freundinnen brauchst du die verifizierte Domain.
4. Absender festlegen, z. B. `FitnessBuddy <anmeldung@deine-domain.de>`.
5. Im Cloudflare-Dashboard unter *Workers* → *fitness-buddy* → *Settings* → *Variables* zwei Secrets setzen (Werte nicht ins Git und nicht in den Chat schreiben):

   - `RESEND_API_KEY` — der Resend-Schlüssel
   - `EMAIL_FROM` — der Absender wie oben

   Alternativ lokal (Wert wird abgefragt, nicht in der Config gespeichert):

   ```bash
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put EMAIL_FROM
   ```

6. Danach den Worker neu veröffentlichen oder die Secrets einfach setzen — sie gelten für die nächste Anfrage.

Wenn du später eine Domain bei Cloudflare hast, kann statt Resend das Binding `send_email` genutzt werden. Die App erkennt `RESEND_API_KEY` oder ein Email-Binding automatisch.

## 2. Google-Anmeldung (OAuth 2.0 / OIDC)

Das geht nur in deiner Google-Cloud-Konsole; den Client-Secret bitte über ein Secret-Feld (Dashboard oder `wrangler secret put`) eintragen, nicht im Chat.

1. [Google Cloud Console](https://console.cloud.google.com/) öffnen und ein Projekt anlegen oder wählen (z. B. „FitnessBuddy“).
2. *APIs & Services* → *OAuth consent screen*:
   - User Type: **External**
   - App-Name: FitnessBuddy
   - Support- und Entwickler-E-Mail: deine Adresse
   - Testherausgeber reicht zuerst; Testnutzer:innen (Gmail-Adressen der Freunde) unter *Test users* eintragen, solange die App nicht verifiziert ist
   - Scopes: `openid`, `email`, `profile` (in der App bereits so beantragt)
3. *APIs & Services* → *Credentials* → *Create credentials* → *OAuth client ID*
   - Typ: **Web application**
   - Authorized JavaScript origins: `https://fitness-buddy.timomoebes11.workers.dev`
   - Authorized redirect URIs (genau so, ohne Slash am Ende):

     `https://fitness-buddy.timomoebes11.workers.dev/auth/google/callback`
4. Client-ID und Client-Secret notieren.
5. Als Worker-Secrets setzen (wieder: nicht in den Chat):

   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

6. Die Live-App lädt `/auth/config`. Sobald beide Secrets gesetzt sind, erscheint der Knopf „Mit Google anmelden“.

„Anmelden mit Apple“ ist in der Datenbank vorbereitet (`identities.provider`), aber noch nicht angebunden.

## 3. Bereits gesetzte Secrets

Beim Deploy wurde `SESSION_SECRET` gesetzt (Cookie-/Hash-Material). Der bisherige `API_KEY` bleibt vorübergehend gültig und ist an dein Besitzer-Konto gebunden (`OWNER_EMAIL`, Standard: die Gmail-Adresse des Cloudflare-Kontos). Freundinnen sollen den API-Schlüssel **nicht** bekommen; sie nutzen E-Mail oder Google.

## 4. Impressum

`/impressum.html` ist ein sichtbarer Platzhalter (Name, Anschrift, Kontakt). Bitte dort deine Anbieterangaben eintragen.
