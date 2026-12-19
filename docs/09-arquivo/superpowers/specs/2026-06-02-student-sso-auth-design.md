# Design: Autenticação e Vinculação do Aluno (SSO + Código)

**Data:** 2026-06-02  
**Status:** Aprovado  
**Produto:** My Gym Code (gymapp)

## Objetivo

Substituir o login exclusivo por código de 5 dígitos por um fluxo híbrido:

- **Identidade:** Google / Apple via Firebase Authentication
- **Vínculo:** código de 5 dígitos gerado pelo personal
- **Entrada:** deep link com `personal_id` (WhatsApp)
- **Segurança:** sem acesso a treinos sem vínculo confirmado (`ACTIVE`)

## Decisões de produto (aprovadas)

| Decisão | Escolha |
|---------|---------|
| Cadastro | Híbrido: personal pode pré-cadastrar **ou** aluno completa perfil após vínculo |
| Provedor SSO | Firebase Authentication (mesmo projeto FCM/push) |
| Login legado | Remover login só por código |
| Deep linking | App Links + Universal Links + scheme `mygymcode://` (sem Branch) |

## Estado atual (baseline)

- Aluno autentica com `POST /auth/student/login { accessCode }` → JWT próprio
- Personal cria aluno com `personalTrainerId` + `accessCode` obrigatórios
- Link WhatsApp: `https://mygymcode.com/login?code=XXX&tipo=aluno`
- Firebase usado apenas para FCM (push), não para auth
- Sem deep links nativos configurados no Capacitor

## Arquitetura alvo

### Modelo de dados

```prisma
enum StudentActivationStatus {
  PENDING   // SSO concluído; código ainda não validado
  ACTIVE    // vinculado; acesso completo
}

model Student {
  // campos existentes...
  firebaseUid      String?   @unique
  authProvider     String?   // "google" | "apple"
  activationStatus StudentActivationStatus @default(PENDING)
  linkedAt         DateTime?
}
```

**Regras:**

- Pré-cadastro pelo personal: `personalTrainerId` + `accessCode` definidos; `firebaseUid = null`; `PENDING`
- Após SSO + bind: `firebaseUid` preenchido; `ACTIVE`; `linkedAt` setado
- Troca de personal: novo `accessCode` válido de outro personal atualiza `personalTrainerId` (com confirmação na UI)
- Anti-ghost: rotas de treino exigem `activationStatus === ACTIVE` e `firebaseUid` não nulo

### Fluxo principal

```
Personal compartilha:
  1. Link: https://mygymcode.com/vincular?personal_id={uuid}
  2. Código 5 dígitos (mensagem separada)

Aluno abre app/web
  → appUrlOpen / query param guarda personal_id
  → Login: Google | Apple
  → Firebase idToken
  → POST /auth/student/sso
       ├─ UID já ACTIVE → JWT completo → dashboard
       └─ PENDING/novo → JWT escopo ativação → /student/ativacao
            → POST /auth/student/bind { accessCode }
            → ACTIVE → JWT completo → dashboard
```

### Troca de aparelho

Mesmo `firebaseUid` no SSO → backend encontra aluno `ACTIVE` → acesso direto (sem código).

### Backend

| Endpoint | Descrição |
|----------|-----------|
| `POST /auth/student/sso` | Verifica Firebase ID token; emite JWT (completo ou activation) |
| `POST /auth/student/bind` | Valida `accessCode`; associa UID; promove para `ACTIVE` |
| ~~`POST /auth/student/login`~~ | Removido |

| Middleware | Escopo |
|------------|--------|
| `authenticateStudent` | JWT válido, `userType: student` |
| `requireActiveStudent` | Treinos, logs, progresso, streak |
| `allowPendingStudent` | Bind, perfil parcial na ativação |

JWT payload estendido (opcional):

```ts
{ userId, userType: 'student', activationStatus: 'PENDING' | 'ACTIVE' }
```

### Frontend

| Rota | Função |
|------|--------|
| `/login` | Botões Google/Apple (aluno); remove formulário só-código |
| `/vincular` | Landing web: captura `personal_id`, redireciona para login/app |
| `/student/ativacao` | Código + confirmação personal + perfil (híbrido) |
| `/student/*` | `ProtectedRoute` exige `ACTIVE` |

**Deep link nativo:**

- Scheme: `mygymcode://vincular?personal_id={uuid}`
- Universal: `https://mygymcode.com/vincular?personal_id={uuid}`
- `@capacitor/app` → `appUrlOpen`
- Android: `assetlinks.json`; iOS: Associated Domains + `apple-app-site-association`

### Migração

1. Migration Prisma: novos campos; alunos existentes → `PENDING`, `firebaseUid = null`
2. Na próxima sessão: forçar SSO + bind único
3. Remover UI e rota de login legado

## Fases de entrega

| Fase | Entregável |
|------|------------|
| **1** | Schema + API SSO/bind + guards + telas web login/ativação |
| **2** | Deep links nativos + novo link no dashboard do personal |
| **3** | Migração produção + remoção legado + QA iOS/Android |

## Fora de escopo (v1)

- Branch.io / Firebase Dynamic Links (deprecado)
- Login por código sem SSO
- Múltiplos personals simultâneos por aluno

## Referências no código

- `backend/src/controllers/auth.controller.ts` — login atual
- `backend/prisma/schema.prisma` — modelo Student
- `frontend/src/pages/LoginPage.tsx` — UI login
- `frontend/src/contexts/AuthContext.tsx` — sessão
- `backend/src/services/push.service.ts` — Firebase Admin (reutilizar projeto)
