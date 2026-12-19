# Segredos locais (não versionados)

Esta pasta **não deve** receber commits de chaves reais. Está no `.gitignore`.

Coloque aqui (apenas no Mac mini / máquina de deploy):

| Arquivo | Uso |
|---------|-----|
| `google-play-service-account.json` | Validação de compras Google Play (`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`) |
| `AuthKey_XXXXX.p8` | Chave App Store Server API (`APPLE_PRIVATE_KEY_PATH`) |
| `firebase-service-account.json` | Opcional — se preferir arquivo em vez de vars `FIREBASE_*` |

Nunca copie estes arquivos para o GitHub, PRs ou chats.
