# S3E Projektplattform

Stempel-App für die Elektriker, Projektdatenbank und Management-Dashboard der S3 Real Estate Engineering GmbH.
Konzept: https://claude.ai/artifact/5z4yW9XYdbMLmnca34fiPM

## Stand (Version 0.1, Schritt 2 des Konzepts)

- **Stempel-App** (`/app`, iPhone-Web-App): Projekt wählen, sortiert nach Entfernung zum Standort, Ein- und Ausstempeln mit GPS-Punkt, Markierung bei mehr als 300 m Abstand zur Baustelle, optionale Pausen (von/bis oder Dauer), Bautagesbericht als Text, Pflicht je nach Mitarbeiter.
- **Management-Dashboard** (`/dashboard`): Benutzerverwaltung (anlegen, E-Mail, Handynummer, Rolle, Funktion, Berichtspflicht, Passwort zurücksetzen, sperren, Geräte abmelden), Einsätze der letzten 7 Tage mit GPS-Link, Abgleich mit Odoo per Knopfdruck.
- **Projektdatenbank** (PostgreSQL): Mitarbeiter, Projekte, Einsätze, Pausen, Berichte, Material, Änderungs- und Übertragungsprotokoll.
- **Odoo** (Mandant S3, Unternehmen 2): Projekte und Mitarbeiter werden geholt; Einsätze gehen als Anwesenheit und Stundenzettel nach Odoo, sobald `ODOO_PUSH_ENABLED=true`.
- **Schnittstelle**: alle Funktionen unter `/api/v1/...`, damit später eine native App dieselbe Logik nutzt.

Noch nicht enthalten: Fotos, Sprachnachricht und Transkription, Materialerfassung in der App, Kundenunterschrift und Versand, Einsatzplanung, Kartenansicht, PAJ-GPS.

## Lokal starten (Mac)

Voraussetzungen: [Node.js 22](https://nodejs.org) und eine PostgreSQL-Datenbank, am einfachsten [Postgres.app](https://postgresapp.com) oder Docker (`docker compose up -d`).

```bash
cp .env.example .env          # Werte eintragen, v. a. SESSION_SECRET und ODOO_API_KEY
npm install
npm run db:migrate
npm run user:admin -- "René Seedorff" deine@email.at EinSicheresPasswort
npm run dev                   # http://localhost:3000
```

Mit Postgres.app: Datenbank `s3e` anlegen und `DATABASE_URL=postgres://localhost:5432/s3e` setzen.

Am iPhone im selben WLAN: `npm run dev -- -H 0.0.0.0`, dann `http://<IP-des-Mac>:3000` in Safari öffnen. GPS im Browser funktioniert nur über HTTPS oder localhost; für echte Tests am Handy daher die Cloud-Version oder einen HTTPS-Tunnel verwenden.

## Odoo

- API-Schlüssel in Odoo unter *Mein Profil → Kontosicherheit → API-Schlüssel* anlegen und als `ODOO_API_KEY` eintragen, `ODOO_LOGIN` ist die zugehörige Anmelde-E-Mail.
- Es werden nur Projekte und Mitarbeiter mit Unternehmen = `ODOO_COMPANY_ID` (2 = S3) geholt.
- `ODOO_PUSH_ENABLED` erst auf `true` setzen, wenn das Schreiben auf einer Test-Datenbank (odoo.sh-Staging) geprüft ist.
- Für den späteren Umzug auf ein eigenes S3-Odoo nur `ODOO_URL`, `ODOO_DB`, `ODOO_API_KEY` und `ODOO_COMPANY_ID` ändern.
