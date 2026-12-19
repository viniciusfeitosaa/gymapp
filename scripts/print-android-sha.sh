#!/usr/bin/env bash
# Imprime SHA-1/SHA-256 do keystore de upload e valida google-services.json.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KEYSTORE_PROPS="$ROOT/frontend/android/keystore.properties"
GOOGLE_SERVICES="$ROOT/frontend/android/app/google-services.json"

echo "→ Gym Code — fingerprints Android para Firebase"
echo ""

if [[ -f "$KEYSTORE_PROPS" ]]; then
  storeFile=$(grep '^storeFile=' "$KEYSTORE_PROPS" | cut -d= -f2-)
  keyAlias=$(grep '^keyAlias=' "$KEYSTORE_PROPS" | cut -d= -f2-)
  storePassword=$(grep '^storePassword=' "$KEYSTORE_PROPS" | cut -d= -f2-)

  if [[ -f "$storeFile" ]]; then
    echo "Keystore de upload ($storeFile):"
    keytool -list -v -keystore "$storeFile" -alias "$keyAlias" -storepass "$storePassword" 2>/dev/null | \
      grep -E "SHA1:|SHA256:" || true
    echo ""
  else
    echo "⚠ Keystore não encontrado: $storeFile"
    echo ""
  fi
else
  echo "⚠ $KEYSTORE_PROPS não existe"
  echo ""
fi

echo "IMPORTANTE — app em produção na Play Store:"
echo "  O APK/AAB na loja é assinado pela Google (App signing key), NÃO pelo keystore de upload."
echo "  Copie também SHA-1 e SHA-256 em:"
echo "  Play Console → Configuração → Integridade do app → Certificado da chave de assinatura do app"
echo ""

if [[ -f "$GOOGLE_SERVICES" ]]; then
  if python3 - "$GOOGLE_SERVICES" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
clients = data.get("client", [])
android_oauth = []
for c in clients:
    for oc in c.get("oauth_client", []):
        if oc.get("client_type") == 1:
            android_oauth.append(oc)
if android_oauth:
    print("✓ google-services.json tem cliente OAuth Android (client_type 1):")
    for oc in android_oauth:
        info = oc.get("android_info", {})
        print(f"  - certificate_hash: {info.get('certificate_hash', '?')}")
else:
    print("❌ google-services.json SEM cliente OAuth Android.")
    print("   Isso causa erro 10 no Google e 'package certificate hash' na Apple.")
    print("   Adicione SHA-1/SHA-256 no Firebase e baixe o arquivo novamente.")
PY
  then
    :
  fi
else
  echo "❌ google-services.json não encontrado em frontend/android/app/"
fi

echo ""
echo "Firebase Console → Project settings → Your apps → Android (com.mygymcode.app):"
echo "  1. Add fingerprint → cole SHA-1 e SHA-256 (upload + Play App signing)"
echo "  2. Baixe o novo google-services.json → frontend/android/app/"
echo "  3. Gere novo AAB e publique na Play Store"
