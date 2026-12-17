# Hinweise für Claude

- Sprache der Oberfläche, Fehlermeldungen und Doku: Deutsch (Österreich).
- Nur der Odoo-Mandant S3 Real Estate Engineering GmbH (company id 2) ist relevant, nie Enlivion GmbH (id 1).
- API-first: Geschäftslogik gehört in `src/app/api/v1/**` bzw. `src/lib/**`, nicht in die Oberfläche (spätere native App).
- Datenbank: reines SQL über `pg`, Schemaänderungen nur als neue Datei in `db/migrations/` (nie bestehende ändern).
- Nichts nach Odoo schreiben, solange `ODOO_PUSH_ENABLED` nicht ausdrücklich `true` ist.
- Prüfen mit `npm run typecheck` und `npm run build`.
