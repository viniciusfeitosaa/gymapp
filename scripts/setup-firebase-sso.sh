#!/usr/bin/env bash
# Configura Firebase SSO (backend + frontend web + arquivos nativos) e faz deploy Docker.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SECRETS_DIR="$ROOT/secrets"
ENV_FILE="$ROOT/.env"
FRONTEND_ENV="$ROOT/frontend/.env"

SERVICE_ACCOUNT="$SECRETS_DIR/firebase-service-account.json"
GOOGLE_SERVICES="$SECRETS_DIR/google-services.json"
GOOGLE_PLIST="$SECRETS_DIR/GoogleService-Info.plist"
WEB_CONFIG="$SECRETS_DIR/firebase-web-config.json"

ANDROID_DEST="$ROOT/frontend/android/app/google-services.json"
IOS_DEST="$ROOT/frontend/ios/App/App/GoogleService-Info.plist"

usage() {
  cat <<'EOF'
Uso:
  ./scripts/setup-firebase-sso.sh
  ./scripts/setup-firebase-sso.sh /caminho/service-account.json /caminho/google-services.json /caminho/GoogleService-Info.plist [/caminho/firebase-web-config.json]

Coloque os arquivos em secrets/ (nomes padrão) ou passe os caminhos como argumentos.

firebase-web-config.json — objeto exportado do Firebase Console (app Web):
  { "apiKey": "...", "authDomain": "...firebaseapp.com", "projectId": "...", "appId": "1:...:web:..." }

Depois do script:
  - .env raiz com FIREBASE_* e VITE_FIREBASE_*
  - google-services.json + plist copiados para builds mobile
  - docker-compose rebuild frontend + backend
EOF
}

copy_if_arg() {
  local dest="$1"
  shift
  for src in "$@"; do
    if [[ -n "$src" && -f "$src" ]]; then
      mkdir -p "$(dirname "$dest")"
      cp "$src" "$dest"
      chmod 600 "$dest" 2>/dev/null || true
      echo "✓ Copiado: $src → $dest"
      return 0
    fi
  done
  return 1
}

set_env_var() {
  local key="$1"
  local value="$2"
  touch "$ENV_FILE"
  if grep -q "^${key}=" "$ENV_FILE"; then
    python3 - "$key" "$value" "$ENV_FILE" <<'PY'
import re, sys
key, value, path = sys.argv[1:4]
text = open(path).read()
pattern = re.compile(rf'^{re.escape(key)}=.*$', re.M)
line = f'{key}={value}'
text = pattern.sub(line, text) if pattern.search(text) else text.rstrip() + '\n' + line + '\n'
open(path, 'w').write(text)
PY
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

echo "→ Firebase SSO — Gym Code"
echo ""

if [[ -n "${1:-}" ]]; then
  copy_if_arg "$SERVICE_ACCOUNT" "$1" || true
  copy_if_arg "$GOOGLE_SERVICES" "${2:-}" || true
  copy_if_arg "$GOOGLE_PLIST" "${3:-}" || true
  copy_if_arg "$WEB_CONFIG" "${4:-}" || true
fi

missing=0
for f in "$SERVICE_ACCOUNT" "$GOOGLE_SERVICES" "$WEB_CONFIG"; do
  if [[ ! -f "$f" ]]; then
    echo "❌ Falta: $f"
    missing=1
  fi
done

if [[ "$missing" -eq 1 ]]; then
  echo ""
  usage
  echo ""
  echo "Baixe no Firebase Console → Project settings:"
  echo "  1. Service accounts → Generate new private key → secrets/firebase-service-account.json"
  echo "  2. Your apps → Android → google-services.json → secrets/"
  echo "  3. Your apps → Web → copie o firebaseConfig → secrets/firebase-web-config.json"
  echo "  4. (Opcional iOS) GoogleService-Info.plist → secrets/"
  exit 1
fi

python3 <<'PY'
import json, sys
from pathlib import Path

root = Path(sys.argv[1])
sa = json.loads((root / 'secrets/firebase-service-account.json').read_text())
web = json.loads((root / 'secrets/firebase-web-config.json').read_text())

for key in ('project_id', 'client_email', 'private_key'):
    if not sa.get(key):
        raise SystemExit(f"❌ Service account inválida: falta {key}")

for key in ('apiKey', 'authDomain', 'projectId', 'appId'):
    if not web.get(key):
        raise SystemExit(f"❌ firebase-web-config.json: falta {key}")

if sa['project_id'] != web['projectId']:
    print(f"⚠ project_id diferente: SA={sa['project_id']} web={web['projectId']}")

print(f"✓ Projeto: {sa['project_id']}")
print(f"✓ Service account: {sa['client_email']}")
print(f"✓ Web appId: {web['appId']}")
PY
"$ROOT"

PRIVATE_KEY_ESCAPED=$(python3 - "$SERVICE_ACCOUNT" <<'PY'
import json, sys
sa = json.load(open(sys.argv[1]))
print(sa['private_key'].replace('\n', '\\n'))
PY
)

WEB_VARS=$(python3 - "$WEB_CONFIG" <<'PY'
import json, sys
web = json.load(open(sys.argv[1]))
print(web['apiKey'])
print(web['authDomain'])
print(web['projectId'])
print(web['appId'])
PY
)
read -r VITE_API_KEY VITE_AUTH_DOMAIN VITE_PROJECT_ID VITE_APP_ID <<< "$(echo "$WEB_VARS" | tr '\n' ' ')"

SA_VARS=$(python3 - "$SERVICE_ACCOUNT" <<'PY'
import json, sys
sa = json.load(open(sys.argv[1]))
print(sa['project_id'])
print(sa['client_email'])
PY
)
read -r FIREBASE_PROJECT_ID FIREBASE_CLIENT_EMAIL <<< "$(echo "$SA_VARS" | tr '\n' ' ')"

set_env_var "FIREBASE_PROJECT_ID" "$FIREBASE_PROJECT_ID"
set_env_var "FIREBASE_CLIENT_EMAIL" "$FIREBASE_CLIENT_EMAIL"
set_env_var "FIREBASE_PRIVATE_KEY" "\"$PRIVATE_KEY_ESCAPED\""
set_env_var "VITE_FIREBASE_API_KEY" "$VITE_API_KEY"
set_env_var "VITE_FIREBASE_AUTH_DOMAIN" "$VITE_AUTH_DOMAIN"
set_env_var "VITE_FIREBASE_PROJECT_ID" "$VITE_PROJECT_ID"
set_env_var "VITE_FIREBASE_APP_ID" "$VITE_APP_ID"

copy_if_arg "$ANDROID_DEST" "$GOOGLE_SERVICES" || true
if [[ -f "$GOOGLE_PLIST" ]]; then
  copy_if_arg "$IOS_DEST" "$GOOGLE_PLIST" || true
else
  echo "⚠ GoogleService-Info.plist não encontrado — builds iOS precisarão do arquivo depois"
fi

touch "$FRONTEND_ENV"
while IFS='=' read -r key val; do
  if grep -q "^${key}=" "$FRONTEND_ENV" 2>/dev/null; then
    sed -i '' "s|^${key}=.*|${key}=${val}|" "$FRONTEND_ENV"
  else
    echo "${key}=${val}" >> "$FRONTEND_ENV"
  fi
done <<EOF
VITE_API_URL=https://mygymcode.com
VITE_APP_URL=https://mygymcode.com
VITE_FIREBASE_API_KEY=$VITE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN=$VITE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID=$VITE_PROJECT_ID
VITE_FIREBASE_APP_ID=$VITE_APP_ID
EOF

echo ""
echo "→ Rebuild Docker (frontend + backend)..."
cd "$ROOT"
docker-compose -f docker-compose.prod.yml build frontend backend
docker-compose -f docker-compose.prod.yml up -d frontend backend

echo ""
echo "→ Verificando backend..."
docker exec gymapp-backend node -e "
const ok = !!(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY);
console.log('Firebase backend:', ok ? 'OK' : 'FALTANDO');
"

echo ""
echo "→ Testando .well-known..."
curl -sf "https://mygymcode.com/.well-known/assetlinks.json" | head -c 120 || true
echo ""
curl -sf "https://mygymcode.com/.well-known/apple-app-site-association" | head -c 120 || true
echo ""

echo ""
echo "✓ SSO Firebase configurado. Teste: https://mygymcode.com/login (aba aluno → Google)"
echo "  Alunos existentes: SSO + código uma vez (ver docs/STUDENT_MIGRATION_LIST.md)"
