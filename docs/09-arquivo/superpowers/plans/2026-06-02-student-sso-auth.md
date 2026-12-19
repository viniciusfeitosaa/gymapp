# Student SSO Auth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace code-only student login with Firebase Google/Apple SSO, 5-digit binding code, activation states, and workout API guards.

**Architecture:** Firebase client obtains ID token; backend verifies with `firebase-admin`, issues Gym Code JWT with `activationStatus`. Students bind via `accessCode` on `/student/ativacao`. Workout routes require `ACTIVE`. Deep links deferred to Phase 2.

**Tech Stack:** Firebase Auth (web + Capacitor), firebase-admin, Prisma, Express JWT, React, Capacitor App plugin.

**Design spec:** `docs/superpowers/specs/2026-06-02-student-sso-auth-design.md`

---

## File map (Phase 1)

| File | Responsibility |
|------|----------------|
| `backend/prisma/schema.prisma` | `StudentActivationStatus`, student auth fields |
| `backend/src/utils/firebaseAuth.ts` | Verify Firebase ID tokens |
| `backend/src/controllers/auth.controller.ts` | `ssoStudent`, `bindStudent`; remove `loginStudent` |
| `backend/src/routes/auth.routes.ts` | New routes |
| `backend/src/middlewares/auth.middleware.ts` | `requireActiveStudent` |
| `backend/src/middlewares/studentActivation.middleware.ts` | Activation guard helper |
| `frontend/src/lib/firebaseAuth.ts` | Firebase client init + signIn helpers |
| `frontend/src/pages/LoginPage.tsx` | Google/Apple buttons for students |
| `frontend/src/pages/StudentActivationPage.tsx` | Code entry + profile completion |
| `frontend/src/pages/VincularPage.tsx` | Web landing for `personal_id` |
| `frontend/src/contexts/AuthContext.tsx` | `loginStudentSso`, `bindStudent`, activation state |
| `frontend/src/components/ProtectedRoute.tsx` | Redirect PENDING → ativação |
| `frontend/src/App.tsx` | Routes `/vincular`, `/student/ativacao` |

---

## Phase 1 — Backend schema & Firebase verify

### Task 1: Prisma migration

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: migration via `npx prisma migrate dev`

- [ ] Add enum `StudentActivationStatus { PENDING ACTIVE }`
- [ ] Add fields: `firebaseUid String? @unique`, `authProvider String?`, `activationStatus`, `linkedAt DateTime?`
- [ ] Default existing rows: migration SQL sets `activationStatus = 'PENDING'` where `firebaseUid IS NULL`
- [ ] Run `prisma migrate dev --name student_sso_activation`
- [ ] Run `prisma generate`

### Task 2: Firebase token verification utility

**Files:**
- Create: `backend/src/utils/firebaseAuth.ts`
- Modify: `backend/src/services/push.service.ts` (reuse app init if possible)

- [ ] Export `verifyFirebaseIdToken(idToken: string): Promise<{ uid, email?, provider }>`
- [ ] Use existing `firebase-admin` credentials from env
- [ ] Handle invalid/expired token errors with 401

### Task 3: SSO endpoint

**Files:**
- Modify: `backend/src/controllers/auth.controller.ts`
- Modify: `backend/src/routes/auth.routes.ts`
- Modify: `backend/src/utils/authToken.ts`

- [ ] Add `POST /auth/student/sso` body: `{ idToken: string }`
- [ ] Verify token → lookup `Student` by `firebaseUid`
- [ ] If found + `ACTIVE`: return full JWT + user payload (same shape as today)
- [ ] If found + `PENDING`: return JWT with `activationStatus: 'PENDING'` + minimal user
- [ ] If not found: create **no** Student row; return JWT `PENDING` with `firebaseUid` in token claims only (or session record) — **or** store pending identity in token: `{ firebaseUid, authProvider, pending: true }`
- [ ] Extend JWT payload type with optional `activationStatus`, `firebaseUid`

**Note:** For users with no Student row yet, JWT carries `firebaseUid` + `pending: true` until bind creates/links record.

### Task 4: Bind endpoint

**Files:**
- Modify: `backend/src/controllers/auth.controller.ts`

- [ ] Add `POST /auth/student/bind` body: `{ accessCode, personalId?: string }`
- [ ] Requires JWT with `firebaseUid` (from SSO)
- [ ] Find student by `accessCode` (uppercase)
- [ ] If `personalId` provided, verify `student.personalTrainerId === personalId`
- [ ] If another student already has this `firebaseUid` and is ACTIVE → 409
- [ ] Set `firebaseUid`, `authProvider`, `activationStatus = ACTIVE`, `linkedAt = now()`
- [ ] **Troca de personal:** if code belongs to different personal, allow overwrite with explicit flag `confirmTransfer: true` in body
- [ ] Return full JWT + user

### Task 5: Remove legacy login

**Files:**
- Modify: `backend/src/routes/auth.routes.ts`
- Modify: `backend/src/controllers/auth.controller.ts`

- [ ] Remove `POST /auth/student/login`
- [ ] Keep IP lockout logic for bind endpoint (reuse rate limit pattern)

### Task 6: Activation guards

**Files:**
- Modify: `backend/src/middlewares/auth.middleware.ts`
- Create: `backend/src/middlewares/studentActivation.middleware.ts`
- Modify: `backend/src/routes/workout.routes.ts`
- Modify: `backend/src/routes/student.routes.ts` (split active vs pending routes)

- [ ] `requireActiveStudent`: after `authenticateStudent`, load student; if not `ACTIVE` → 403 `{ code: 'ACTIVATION_REQUIRED' }`
- [ ] Apply to: `/workouts/*` (student), `/progress/my-progress`
- [ ] Allow PENDING on: `PATCH /students/me/profile`, `POST /auth/student/bind`

---

## Phase 1 — Frontend

### Task 7: Firebase client setup

**Files:**
- Create: `frontend/src/lib/firebaseAuth.ts`
- Modify: `frontend/package.json` (add `firebase` if not present)
- Modify: `frontend/.env.example` — `VITE_FIREBASE_*` keys

- [ ] Initialize Firebase app with web config
- [ ] `signInWithGoogle()`, `signInWithApple()` → return `idToken`
- [ ] Apple: document iOS native requirement for Phase 2

### Task 8: AuthContext SSO + bind

**Files:**
- Modify: `frontend/src/contexts/AuthContext.tsx`
- Modify: `frontend/src/types/index.ts`

- [ ] Add `activationStatus: 'PENDING' | 'ACTIVE' | null` to context
- [ ] `loginStudentWithSso(idToken)` → `POST /auth/student/sso`
- [ ] `bindStudent(accessCode, personalId?)` → `POST /auth/student/bind`
- [ ] Remove `loginStudent(accessCode)` code-only method
- [ ] Persist `activationStatus` in localStorage
- [ ] Push registration only when `ACTIVE`

### Task 9: Login page (student)

**Files:**
- Modify: `frontend/src/pages/LoginPage.tsx`
- Modify: `frontend/src/i18n/locales/pt-BR.json`, `en.json`

- [ ] Student tab: Google + Apple buttons only
- [ ] Remove access code form for login
- [ ] On SSO success: `ACTIVE` → dashboard; `PENDING` → `/student/ativacao`
- [ ] Read `personal_id` from `sessionStorage` (set by VincularPage / deep link handler)

### Task 10: Activation page

**Files:**
- Create: `frontend/src/pages/StudentActivationPage.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] Route `/student/ativacao` (requires auth, PENDING only)
- [ ] Show personal name if `personal_id` in session
- [ ] Input: 5-char access code
- [ ] Optional profile fields (name, phone) if student record allows patch after bind
- [ ] Submit → `bindStudent` → redirect dashboard
- [ ] Error states: invalid code, wrong personal, rate limit

### Task 11: Vincular landing (web)

**Files:**
- Create: `frontend/src/pages/VincularPage.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] Route `/vincular?personal_id=`
- [ ] Store `personal_id` in `sessionStorage`
- [ ] CTA: "Continuar" → `/login` with student type selected
- [ ] Native: attempt `mygymcode://` open if in browser on mobile (optional)

### Task 12: Protected routes

**Files:**
- Modify: `frontend/src/components/ProtectedRoute.tsx`
- Modify: `frontend/src/lib/authRedirect.ts`

- [ ] Student routes: if `PENDING` and path !== `/student/ativacao` → redirect ativação
- [ ] Login route: if `ACTIVE` student → dashboard

---

## Phase 2 — Deep links & personal share (separate PR)

### Task 13: Capacitor app URL handler

**Files:**
- Modify: `frontend/package.json` — `@capacitor/app`
- Create: `frontend/src/lib/deepLink.ts`
- Modify: `frontend/src/main.tsx` or `App.tsx`

- [ ] `App.addListener('appUrlOpen')` parse `personal_id`
- [ ] Persist to sessionStorage

### Task 14: Android App Links

**Files:**
- Modify: `frontend/android/app/src/main/AndroidManifest.xml`
- Create: `frontend/public/.well-known/assetlinks.json` (or serve from backend)

### Task 15: iOS Universal Links

**Files:**
- Modify: `frontend/ios/App/App/App.entitlements`
- Create: `apple-app-site-association` on `mygymcode.com`

### Task 16: Personal dashboard link

**Files:**
- Modify: `frontend/src/pages/PersonalDashboard.tsx`

- [ ] Replace share URL: `https://mygymcode.com/vincular?personal_id={personalId}`
- [ ] Keep separate WhatsApp message template for 5-digit code

---

## Phase 3 — Migration & cleanup

### Task 17: Data migration script

**Files:**
- Create: `backend/scripts/migrate-students-to-pending.ts`

- [ ] Set all students without `firebaseUid` to `PENDING`

### Task 18: Remove dead code

- [ ] Remove student code login from `LoginPage`, tests, docs
- [ ] Update `docs/PUSH_NOTIFICATIONS.md` with Firebase Auth env vars
- [ ] Update privacy policy mention if needed

---

## Testing checklist

- [ ] New student: SSO → bind with valid code → sees workouts
- [ ] Invalid code → error, no ghost student with workouts
- [ ] PENDING student → `GET /workouts/today` returns 403
- [ ] ACTIVE student new device → SSO only → dashboard
- [ ] Personal change: bind new code with confirm → `personalTrainerId` updated
- [ ] Personal pre-register: student binds to existing row by code
- [ ] JWT expired / invalid Firebase token → 401

---

## Environment variables

**Backend (existing + verify):**
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`

**Frontend (new):**
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`
