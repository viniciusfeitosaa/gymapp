# SSO do Aluno — Checklist de Produção

Guia para o dev que for colocar o login social (Google/Apple) e deep links em **produção** (`mygymcode.com` + apps nativos).

**Spec de produto:** `docs/superpowers/specs/2026-06-02-student-sso-auth-design.md`  
**Push (mesmo projeto Firebase):** `docs/PUSH_NOTIFICATIONS.md`

---

## Resumo do fluxo

1. Personal compartilha `https://mygymcode.com/vincular?personal_id={uuid}` + código de 5 dígitos (WhatsApp).
2. Aluno abre o link → faz login Google/Apple → se `PENDING`, informa o código em `/student/ativacao`.
3. Backend valida token Firebase, emite JWT Gym Code; treinos só com `activationStatus === ACTIVE`.

---

## O que já está no código (não precisa reimplementar)

| Área | Status | Arquivos principais |
|------|--------|---------------------|
| Backend SSO + bind | ✅ | `POST /auth/student/sso`, `POST /auth/student/bind` |
| Login legado por código | ✅ Removido | `auth.controller.ts`, `LoginPage.tsx` |
| Guards treino/perfil | ✅ | `requireActiveStudent` em workouts, progress, students |
| Migration Prisma | ✅ | `20260608000000_student_sso_activation` |
| Frontend SSO | ✅ | `firebaseAuth.ts`, `AuthContext`, `LoginPage` |
| Tela de ativação | ✅ | `/student/ativacao` |
| Landing de vínculo | ✅ | `/vincular?personal_id=` |
| Deep link Android (manifest) | ✅ | `AndroidManifest.xml` |
| Associated Domains iOS | ✅ | `App.entitlements` |
| Templates `.well-known` | ⚠️ Placeholder | `frontend/public/.well-known/` |
| Docker build com Firebase web | ✅ | `Dockerfile.production`, `docker-compose.prod.yml` |
| Nginx servindo `.well-known` | ✅ | `frontend/nginx.conf` |

---

## Checklist — o que falta em produção

Marque conforme for concluindo.

### 1. Firebase Console (projeto único para Auth + FCM)

- [ ] Confirmar ou criar projeto em [Firebase Console](https://console.firebase.google.com)
- [ ] Registrar app **Android** — package `com.mygymcode.app`
- [ ] Registrar app **iOS** — bundle `com.mygymcode.app`
- [ ] Registrar app **Web** — necessário para SSO no browser/Capacitor
- [ ] **Authentication → Sign-in method → Google** habilitado
- [ ] **Authentication → Sign-in method → Apple** habilitado (ver seção Apple abaixo)
- [ ] **Authentication → Settings → Authorized domains:** `mygymcode.com` (+ `localhost` para dev)
- [ ] **Cloud Messaging → Apple:** APNs key (.p8) configurada (push — ver `PUSH_NOTIFICATIONS.md`)

### 2. Arquivos nativos (não vão para o git)

Copiar no Mac Mini **antes** de cada build mobile:

- [ ] `google-services.json` → `frontend/android/app/google-services.json`
- [ ] `GoogleService-Info.plist` → `frontend/ios/App/App/GoogleService-Info.plist`

### 3. Variáveis de ambiente — produção (`.env` na raiz do repo)

Usado por `docker-compose.prod.yml`. **Nunca commitar valores reais.**

#### Frontend (build-time — exigem rebuild do container `frontend`)

| Variável | Origem |
|----------|--------|
| `VITE_FIREBASE_API_KEY` | Firebase → Project settings → Web app |
| `VITE_FIREBASE_AUTH_DOMAIN` | idem (ex: `projeto.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | idem |
| `VITE_FIREBASE_APP_ID` | idem (ex: `1:123:web:abc`) |

- [ ] Preenchidas no `.env` de produção
- [ ] Rebuild: `docker compose -f docker-compose.prod.yml up -d --build frontend`

#### Backend (runtime — exigem restart do container `backend`)

| Variável | Origem |
|----------|--------|
| `FIREBASE_PROJECT_ID` | Service account JSON → `project_id` |
| `FIREBASE_CLIENT_EMAIL` | Service account JSON → `client_email` |
| `FIREBASE_PRIVATE_KEY` | Service account JSON → `private_key` (com `\n` escapado, entre aspas) |

- [ ] Preenchidas no `.env` de produção
- [ ] Restart: `docker compose -f docker-compose.prod.yml up -d backend`

> **Nota:** Hoje o `backend/.env` local **não** tem `FIREBASE_*`. Em produção usam o `.env` da raiz via Docker.

### 4. Variáveis — desenvolvimento local

- [ ] `frontend/.env` com as 4 `VITE_FIREBASE_*` (além de `VITE_API_URL` / `VITE_APP_URL`)
- [ ] `backend/.env` com `FIREBASE_*` se testar SSO contra backend local

### 5. Deep links — Android App Links

- [ ] Obter **SHA-256** do certificado de release:
  - **Play Console** → Setup → App integrity → App signing → SHA-256, **ou**
  - `keytool -list -v -keystore gymcode-release.keystore -alias gymcode`
- [x] Substituir placeholder em `frontend/public/.well-known/assetlinks.json` (SHA-256 release: `3FBB3A92...0240`)
- [ ] Adicionar SHA-1/SHA-256 no Firebase → Project settings → app Android → fingerprints
- [ ] Deploy do frontend (build inclui `public/.well-known/`)
- [ ] Validar URL pública retorna **JSON** (não HTML da landing):
  ```
  https://mygymcode.com/.well-known/assetlinks.json
  ```
- [ ] Testar com [Digital Asset Links Tool](https://developers.google.com/digital-asset-links/tools/generator)

**Estado atual (jun/2026):** URL ainda não serve JSON correto / placeholder não substituído.

### 6. Deep links — iOS Universal Links

- [ ] Obter **Apple Team ID** (developer.apple.com → Membership)
- [x] Substituir em `frontend/public/.well-known/apple-app-site-association` → `Q2P77KWR49.com.mygymcode.app`
- [ ] Deploy do frontend
- [ ] Validar URL pública retorna **JSON** com `applinks`:
  ```
  https://mygymcode.com/.well-known/apple-app-site-association
  ```
- [ ] Testar link no Safari (dispositivo físico): `https://mygymcode.com/vincular?personal_id=...`

**Estado atual (jun/2026):** URL retorna HTML da landing — **não configurado em produção**.

### 7. Sign in with Apple (Firebase + Apple Developer)

Além de habilitar no Firebase:

- [ ] **Services ID** no Apple Developer (ex: `com.mygymcode.app.signin`)
- [ ] Domínios: `mygymcode.com`, `{projeto}.firebaseapp.com`
- [ ] Return URL: `https://{projeto}.firebaseapp.com/__/auth/handler`
- [ ] Key (.p8) com capability Sign in with Apple
- [ ] Team ID, Key ID e .p8 preenchidos no Firebase → Authentication → Apple

> Pode lançar primeiro só com **Google** e habilitar Apple depois; o botão Apple já existe na UI.

### 8. Migração de alunos existentes

Após deploy do backend com migration aplicada:

- [ ] Alunos sem `firebaseUid` ficam `PENDING` (migration já faz isso)
- [ ] (Opcional) Rodar script de segurança:
  ```bash
  cd backend && npx tsx scripts/migrate-students-to-pending.ts
  ```
- [ ] Comunicar alunos/personals: precisam **SSO + código** na primeira vez após o deploy

### 9. Build e deploy mobile (após Firebase nativo)

```bash
cd frontend
npm run mobile:sync:android   # ou mobile:sync:ios
```

- [ ] Android: AAB release assinado (`docs/google-play-setup.md`)
- [ ] iOS: archive + upload (`docs/ios-app-store-setup.md`)
- [ ] Testar deep link no device físico (não confiar só no simulador)

### 10. Testes de aceite em produção

| # | Cenário | Resultado esperado |
|---|---------|-------------------|
| 1 | Aluno novo: Google SSO → código válido | Dashboard + treinos |
| 2 | Código inválido na ativação | Erro; sem acesso a treinos |
| 3 | Aluno `PENDING` chama `GET /workouts/today` | 403 `ACTIVATION_REQUIRED` |
| 4 | Aluno `ACTIVE` mesmo Firebase em outro aparelho | SSO direto → dashboard |
| 5 | Link WhatsApp `/vincular?personal_id=` | Abre app ou web; `personal_id` em sessionStorage |
| 6 | Personal compartilha link + código | Mensagem com URL e código separados |
| 7 | Login social sem Firebase configurado | Mensagem clara (não 503 silencioso) |
| 8 | Push após login ACTIVE | Token registrado (regressão push) |

---

## Comandos úteis (Mac Mini / produção)

```bash
# Aplicar migrations (se ainda não rodou a de SSO)
docker compose -f docker-compose.prod.yml exec backend npx prisma migrate deploy

# Rebuild completo após alterar VITE_FIREBASE_* ou .well-known
docker compose -f docker-compose.prod.yml up -d --build frontend backend

# Verificar health
curl -s https://mygymcode.com/health
curl -s https://mygymcode.com/.well-known/assetlinks.json | head
curl -s https://mygymcode.com/.well-known/apple-app-site-association | head
```

---

## Mapa de arquivos sensíveis (não commitar)

| Arquivo | Onde fica |
|---------|-----------|
| `.env` (raiz) | Mac Mini — secrets Docker |
| `frontend/.env` | Dev local |
| `backend/.env` | Dev local |
| `google-services.json` | `frontend/android/app/` |
| `GoogleService-Info.plist` | `frontend/ios/App/App/` |
| `keystore.properties` + `*.keystore` | `frontend/android/` (fora do git) |
| Service account JSON Firebase | Baixar uma vez; copiar campos para `.env` |

---

## Ordem sugerida de execução

1. Firebase Console (apps + Auth Google + service account)
2. `.env` produção (`VITE_FIREBASE_*` + `FIREBASE_*`)
3. Rebuild Docker frontend + backend
4. Testar SSO web em `https://mygymcode.com/login` (aba aluno)
5. SHA-256 + `assetlinks.json` + deploy frontend
6. Team ID + `apple-app-site-association` + deploy frontend
7. Copiar `google-services.json` / plist → build mobile
8. Apple Sign-In (se for exigido na App Store no dia do submit)
9. Testes de aceite (tabela acima)
10. Comunicação aos personals/alunos sobre novo fluxo

---

## Referências cruzadas

| Documento | Conteúdo |
|-----------|----------|
| `docs/PUSH_NOTIFICATIONS.md` | FCM, APNs, mesmas credenciais Firebase backend |
| `docs/google-play-setup.md` | Keystore, AAB, SHA-256 |
| `docs/ios-app-store-setup.md` | Bundle ID, Team ID, capabilities |
| `docs/superpowers/specs/2026-06-02-student-sso-auth-design.md` | Decisões de produto e API |
| `docs/STUDENT_MIGRATION_LIST.md` | Alunos + códigos + links `/vincular` pós-deploy |
| `scripts/setup-firebase-sso.sh` | Automatiza `.env`, arquivos nativos e rebuild Docker |

---

**Estado atual (jun/2026):** `.well-known` publicados com SHA-256 release e Team ID `Q2P77KWR49`. Firebase secrets ainda pendentes — rode `./scripts/setup-firebase-sso.sh` após colocar arquivos em `secrets/`.
