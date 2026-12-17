#!/bin/bash
# Richtet die S3E Projektplattform zum Testen auf einem Mac ein und startet sie.
# Aufruf im Terminal aus dem Projektordner: bash scripts/setup-mac.sh
set -euo pipefail
[ -f package.json ] || cd "$(dirname "$0")/.."
[ -f package.json ] || { echo "Bitte zuerst in den Ordner s3e-projektplattform wechseln."; exit 1; }

# Keine automatischen Upgrades: auf älteren macOS-Versionen baut Homebrew sonst stundenlang aus dem Quellcode.
export HOMEBREW_NO_INSTALL_UPGRADE=1 HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK=1

echo "== 1/7 Homebrew"
if ! command -v brew >/dev/null 2>&1; then
  for p in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$p" ] && eval "$("$p" shellenv)"; done
fi
if ! command -v brew >/dev/null 2>&1; then
  echo "Homebrew wird installiert (fragt nach deinem Mac-Passwort) ..."
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  for p in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$p" ] && eval "$("$p" shellenv)"; done
fi

echo "== 2/7 Node.js und PostgreSQL"
for p in /opt/homebrew/bin /usr/local/bin; do [ -x "$p/node" ] && export PATH="$p:$PATH"; done
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js fehlt. Bitte den Installer von https://nodejs.org (LTS) ausführen und das Skript erneut starten."
  exit 1
fi
echo "Node.js $(node -v) gefunden."
brew list postgresql@16 >/dev/null 2>&1 || brew install postgresql@16
export PATH="$(brew --prefix postgresql@16)/bin:$PATH"
brew services start postgresql@16 >/dev/null
for i in $(seq 1 20); do pg_isready -q -h localhost && break; sleep 1; done
psql -h localhost -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='s3e'" | grep -q 1 || createdb -h localhost s3e

echo "== 3/7 Einstellungen (.env)"
[ -f .env ] || { echo "Datei .env fehlt im Projektordner."; exit 1; }
DBURL="postgres://$(whoami)@localhost:5432/s3e"
if grep -q '^DATABASE_URL=' .env; then
  sed -i '' "s|^DATABASE_URL=.*|DATABASE_URL=$DBURL|" .env
else
  echo "DATABASE_URL=$DBURL" >> .env
fi
set -a; . ./.env; set +a

echo "== 4/7 Pakete installieren"
npm install --no-audit --no-fund

echo "== 5/7 Datenbank einrichten"
npm run db:migrate

echo "== 6/7 Admin-Zugang"
ADMIN_EMAIL="seedorff@s3re.at"
# Zufallspasswort über Node (eine tr|head-Pipe bricht mit pipefail durch SIGPIPE ab)
ADMIN_PW="$(node -e "const c='abcdefghkmnpqrstuvwxyz23456789';const b=require('crypto').randomBytes(12);process.stdout.write([...b].map(x=>c[x%c.length]).join(''))")"
npm run user:admin -- "René Seedorff" "$ADMIN_EMAIL" "$ADMIN_PW" >/dev/null

echo "== 7/7 App starten"
npm run dev >/tmp/s3e-dev.log 2>&1 &
APP_PID=$!
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3000/login && break; sleep 1; done
JAR="$(mktemp)"
curl -s -c "$JAR" -H 'Content-Type: application/json' -X POST http://localhost:3000/api/v1/auth/login \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PW\"}" >/dev/null
echo "Odoo-Abgleich: $(curl -s -b "$JAR" -X POST http://localhost:3000/api/v1/admin/sync)"
rm -f "$JAR"

cat <<INFO

==============================================
 Die App läuft:   http://localhost:3000
 Anmeldung:       $ADMIN_EMAIL
 Passwort:        $ADMIN_PW
 Stoppen:         dieses Terminalfenster schließen oder Ctrl+C
 Später starten:  npm run dev  (im Projektordner)
==============================================
INFO
open http://localhost:3000 || true
wait $APP_PID
