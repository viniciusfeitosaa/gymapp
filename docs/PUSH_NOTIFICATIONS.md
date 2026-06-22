# Push Notifications — Gym Code

Guia de configuração para push nativo (iOS + Android) via **Firebase Cloud Messaging (FCM)** e `@capacitor/push-notifications`.

> **Login SSO do aluno** usa o **mesmo projeto Firebase**. Após configurar FCM, complete também o checklist em [`STUDENT_SSO_PRODUCTION.md`](./STUDENT_SSO_PRODUCTION.md) (Auth Google/Apple, `VITE_FIREBASE_*`, deep links).

## Pré-requisitos

- Bundle ID unificado: **`com.mygymcode.app`** (iOS e Android)
- Conta [Firebase Console](https://console.firebase.google.com/)
- Apple Developer: Push Notifications habilitado no App ID

## 1. Firebase Console

1. Crie um projeto Firebase (ou use um existente).
2. Adicione app **Android** com package `com.mygymcode.app`.
   - Baixe `google-services.json` → `frontend/android/app/google-services.json`
3. Adicione app **iOS** com bundle `com.mygymcode.app`.
   - Baixe `GoogleService-Info.plist` → `frontend/ios/App/App/GoogleService-Info.plist`
4. Em **Project settings → Cloud Messaging → Apple app configuration**, envie a **APNs Auth Key (.p8)**.
5. Em **Project settings → Service accounts**, gere uma chave JSON e copie para o backend:
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_CLIENT_EMAIL`
   - `FIREBASE_PRIVATE_KEY` (no `.env`, escape `\n` nas quebras de linha)

## 2. Backend (Mac Mini / produção)

Adicione ao `.env` na raiz do projeto (ou secrets do deploy):

```env
FIREBASE_PROJECT_ID=seu-projeto
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@seu-projeto.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

Após deploy, rode a migration:

```bash
docker compose -f docker-compose.prod.yml exec backend npx prisma migrate deploy
```

Sem Firebase configurado, o app continua funcionando: notificações in-app são criadas, push é ignorado.

## 3. Build mobile

```bash
cd frontend
npm install
npm run mobile:sync:android   # ou mobile:sync:ios
```

Arquivos Firebase **não** vão para o git. Copie-os no Mac Mini antes de cada build de release.

### Android

- `google-services.json` em `frontend/android/app/`
- Permissão `POST_NOTIFICATIONS` já configurada no manifest

### iOS

- `GoogleService-Info.plist` em `frontend/ios/App/App/`
- Capability **Push Notifications** no Xcode (entitlements `App.entitlements`)
- Testar em **dispositivo físico**

## 4. Fluxo MVP

1. Personal faz login no app nativo → token FCM registrado em `POST /api/devices/register`
2. Aluno completa treino → backend cria notificação in-app + envia push
3. Personal toca na notificação → abre Home do painel

## 5. Tipos de notificação (roadmap)

| Tipo | Status |
|------|--------|
| `WORKOUT_COMPLETED` | MVP |
| `NEW_MESSAGE` | Fase 2 |
| `WORKOUT_UPDATED` | Fase 2 |
| `WORKOUT_REMINDER` | Fase 3 (cron) |
