import { Capacitor } from '@capacitor/core';
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  initializeAuth,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithEmailAndPassword,
  confirmPasswordReset,
  signInWithRedirect,
  getRedirectResult,
  onAuthStateChanged,
  signOut,
  deleteUser,
  indexedDBLocalPersistence,
  browserPopupRedirectResolver,
  type Auth,
  type User,
} from 'firebase/auth';
import { isCapacitorApp } from './capacitorApp';
import {
  tryResolveAndroidPendingAuth,
  waitForAndroidOAuthCompletion,
} from './nativeAndroidSocialAuth';
import {
  clearStudentSocialRedirectPending,
  hasGymAppSessionToken,
  markStudentSocialRedirectPending,
  readStudentSocialRedirectPending,
  resolveWebSocialProvider,
  type StudentSocialAuthResult,
} from './studentSocialAuth';

export type StudentAuthProvider = 'google' | 'apple' | 'password';

/** @deprecated Use StudentAuthProvider */
export type SocialAuthProvider = StudentAuthProvider;

function getFirebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  return { apiKey, authDomain, projectId, appId };
}

export function isFirebaseAuthConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

function getFirebaseApp(): FirebaseApp {
  const config = getFirebaseConfig();
  if (!config) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }
  if (getApps().length > 0) {
    return getApps()[0]!;
  }
  return initializeApp(config);
}

let authInstance: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;
  const app = getFirebaseApp();
  try {
    authInstance = initializeAuth(app, {
      persistence: indexedDBLocalPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    authInstance = getAuth(app);
  }
  return authInstance;
}

/** Expõe auth Firebase para recuperação pós-redirect OAuth. */
export function getFirebaseAuthInstance(): Auth {
  return getFirebaseAuth();
}

function isUserCancelled(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes('cancel') ||
    message.includes('canceled') ||
    message.includes('cancelled') ||
    message.includes('user denied') ||
    message.includes('popup closed')
  );
}

function getAuthErrorMessage(error: unknown): string {
  const parsed = parsePluginAuthError(error);
  if (parsed.message) return parsed.message;
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function getAuthErrorCode(error: unknown): string {
  const parsed = parsePluginAuthError(error);
  if (parsed.code) return parsed.code;
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    if (typeof code === 'number') return String(code);
  }
  return '';
}

/** Erros do plugin Capacitor Firebase Auth (code sem prefixo auth/). */
function parsePluginAuthError(error: unknown): { code: string; message: string } {
  const empty = { code: '', message: '' };

  if (typeof error === 'string') {
    try {
      return parsePluginAuthError(JSON.parse(error) as unknown);
    } catch {
      return { code: '', message: error };
    }
  }

  if (!error || typeof error !== 'object') return empty;

  const obj = error as Record<string, unknown>;
  const code = typeof obj.code === 'string' ? obj.code : '';
  const message =
    (typeof obj.message === 'string' ? obj.message : '') ||
    (typeof obj.errorMessage === 'string' ? obj.errorMessage : '') ||
    (error instanceof Error ? error.message : '');

  return { code, message };
}

function isOperationNotAllowed(code: string, normalized: string): boolean {
  return (
    code === 'auth/operation-not-allowed' ||
    code === 'operation-not-allowed' ||
    normalized.includes('operation-not-allowed')
  );
}

function wrapSocialAuthError(error: unknown, provider: Exclude<StudentAuthProvider, 'password'>): Error {
  if (isUserCancelled(error)) {
    return new Error(provider === 'google' ? 'Login com Google cancelado.' : 'Login com Apple cancelado.');
  }

  const message = getAuthErrorMessage(error);
  const code = getAuthErrorCode(error);
  const normalized = `${code} ${message}`.toLowerCase();

  if (
    normalized.includes('certificate hash') ||
    normalized.includes('package certificate')
  ) {
    return new Error(
      'Login Apple no Android não está configurado. Cadastre os certificados SHA-1 e SHA-256 no Firebase (incluindo o certificado de assinatura da Play Store), baixe o novo google-services.json e publique um novo build.'
    );
  }

  if (
    code === '10' ||
    normalized.includes('developer_error') ||
    normalized.includes('apiexception: 10') ||
    /\b10:\s/.test(normalized)
  ) {
    return new Error(
      'Login com Google não configurado para este app Android. Cadastre SHA-1 e SHA-256 no Firebase (upload + Play App signing), baixe o novo google-services.json e publique um novo build.'
    );
  }

  if (code === 'auth/popup-blocked' || normalized.includes('popup-blocked')) {
    return new Error(
      'O navegador bloqueou a janela de login. Tente novamente — o app vai redirecionar para o Google ou Apple — ou use e-mail e senha.'
    );
  }

  if (isOperationNotAllowed(code, normalized) && provider === 'apple') {
    return new Error(
      'Login com Apple não está habilitado no Firebase (projeto rare-karma-348701). Vá em Authentication → Sign-in method → Apple → Ativar → preencha Services ID, Team ID, Key ID e chave .p8 → Salvar.'
    );
  }

  if (
    provider === 'apple' &&
    (code === 'auth/invalid-oauth-client-id' ||
      normalized.includes('invalid oauth client') ||
      normalized.includes('invalid client id'))
  ) {
    return new Error(
      'Apple Sign-In não configurado. No Firebase → Apple, cadastre Team ID, Key ID e Services ID (com domínio mygymcode.com).'
    );
  }

  if (
    provider === 'apple' &&
    (normalized.includes('identity provider configuration is not found') ||
      normalized.includes('identity_provider_config'))
  ) {
    return new Error(
      'Login com Apple não está habilitado no Firebase. Abra console.firebase.google.com → projeto rare-karma-348701 → Authentication → Sign-in method → Apple → Ativar e salvar (Team ID, Key ID, chave .p8 e Services ID).'
    );
  }

  if (code === 'auth/unauthorized-domain') {
    return new Error(
      'Domínio não autorizado no Firebase. Adicione mygymcode.com em Authentication → Settings → Authorized domains.'
    );
  }

  if (message.includes('NATIVE_OAUTH_TIMEOUT')) {
    return new Error(
      provider === 'apple'
        ? 'Login com Apple demorou demais. Feche o app, abra de novo e tente outra vez — ou use e-mail e senha.'
        : 'Login social demorou demais. Tente novamente ou use e-mail e senha.'
    );
  }

  if (code && message) {
    return new Error(`${message} (${code})`);
  }

  if (error instanceof Error && error.message) return error;
  return new Error('Não foi possível concluir o login social.');
}

function attachAuthErrorCode(error: Error, code: string): Error {
  (error as Error & { code?: string }).code = code;
  return error;
}

function wrapEmailAuthError(error: unknown): Error {
  const code = getAuthErrorCode(error);

  switch (code) {
    case 'auth/invalid-email':
      return new Error('E-mail inválido.');
    case 'auth/user-disabled':
      return new Error('Esta conta foi desativada.');
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return new Error('E-mail ou senha incorretos.');
    case 'auth/email-already-in-use':
      return attachAuthErrorCode(new Error('Este e-mail já está cadastrado. Faça login.'), code);
    case 'auth/weak-password':
      return new Error('A senha deve ter pelo menos 6 caracteres.');
    case 'auth/too-many-requests':
      return new Error('Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return new Error('Link expirado ou inválido. Solicite um novo e-mail em Esqueci minha senha.');
    case 'auth/operation-not-allowed':
      return new Error(
        'Login por e-mail e senha não está habilitado no Firebase. Ative "E-mail/Senha" em Authentication → Sign-in method no console do Firebase.'
      );
    default:
      break;
  }

  if (error instanceof Error && error.message) return error;
  const wrapped = new Error('Não foi possível concluir a autenticação.');
  if (code) (wrapped as Error & { code?: string }).code = code;
  return wrapped;
}

async function getNativeIdToken() {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const tokenResult = await FirebaseAuthentication.getIdToken({ forceRefresh: true });
  if (!tokenResult.token) {
    throw new Error('Não foi possível obter o token de autenticação.');
  }
  return tokenResult.token;
}

async function signInNative(provider: Exclude<StudentAuthProvider, 'password'>): Promise<{
  idToken: string;
  provider: StudentAuthProvider;
}> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  markStudentSocialRedirectPending(provider);
  const isAndroid = Capacitor.getPlatform() === 'android';

  try {
    if (provider === 'google') {
      if (isAndroid) {
        const existing = await tryResolveAndroidPendingAuth();
        if (existing?.provider === 'google') {
          clearStudentSocialRedirectPending();
          return { idToken: existing.idToken, provider };
        }
      }

      const signInPromise = FirebaseAuthentication.signInWithGoogle().then(async () => {
        const idToken = await getNativeIdToken();
        return { idToken, provider: 'google' as const };
      });

      const result = isAndroid
        ? await Promise.race([signInPromise, waitForAndroidOAuthCompletion('google')])
        : await signInPromise;

      clearStudentSocialRedirectPending();
      return result;
    }

    if (isAndroid) {
      const existing = await tryResolveAndroidPendingAuth();
      if (existing?.provider === 'apple') {
        clearStudentSocialRedirectPending();
        return { idToken: existing.idToken, provider: 'apple' };
      }

      const signInPromise = FirebaseAuthentication.signInWithApple().then(async () => {
        const idToken = await getNativeIdToken();
        return { idToken, provider: 'apple' as const };
      });

      const result = await Promise.race([signInPromise, waitForAndroidOAuthCompletion('apple')]);
      clearStudentSocialRedirectPending();
      return result;
    }

    await FirebaseAuthentication.signInWithApple();
    const idToken = await getNativeIdToken();
    clearStudentSocialRedirectPending();
    return { idToken, provider };
  } catch (error) {
    if (isAndroid) {
      const fallback = await tryResolveAndroidPendingAuth();
      if (fallback && fallback.provider === provider) {
        clearStudentSocialRedirectPending();
        return { idToken: fallback.idToken, provider };
      }
    }
    clearStudentSocialRedirectPending();
    throw wrapSocialAuthError(error, provider);
  }
}

function buildWebOAuthProvider(provider: Exclude<StudentAuthProvider, 'password'>) {
  if (provider === 'google') {
    return new GoogleAuthProvider();
  }
  const apple = new OAuthProvider('apple.com');
  apple.addScope('email');
  apple.addScope('name');
  apple.setCustomParameters({ locale: 'pt_BR' });
  return apple;
}

let redirectConsumption: Promise<StudentSocialAuthResult | null> | null = null;

function waitForFirebaseUser(auth: Auth, timeoutMs = 10000): Promise<User | null> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (user: User | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(user);
    };

    const timer = setTimeout(() => finish(auth.currentUser), timeoutMs);
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) finish(user);
    });
  });
}

async function performStudentSocialRedirectSignIn(): Promise<StudentSocialAuthResult | null> {
  if (hasGymAppSessionToken()) return null;

  const pendingProvider = readStudentSocialRedirectPending();
  const auth = getFirebaseAuth();

  try {
    await auth.authStateReady();
    const result = await getRedirectResult(auth);

    if (result?.user) {
      clearStudentSocialRedirectPending();
      const idToken = await result.user.getIdToken();
      return { idToken, provider: resolveWebSocialProvider(result.providerId) };
    }

    const shouldWaitForUser = Boolean(pendingProvider);
    const user =
      auth.currentUser ?? (shouldWaitForUser ? await waitForFirebaseUser(auth) : null);

    if (user) {
      clearStudentSocialRedirectPending();
      const idToken = await user.getIdToken();
      const provider =
        pendingProvider ?? resolveWebSocialProvider(user.providerData[0]?.providerId);
      return { idToken, provider };
    }

    return null;
  } catch (error) {
    throw wrapSocialAuthError(error, pendingProvider ?? 'google');
  }
}

async function signInWeb(provider: Exclude<StudentAuthProvider, 'password'>): Promise<{
  idToken: string;
  provider: StudentAuthProvider;
}> {
  const auth = getFirebaseAuth();
  const oauth = buildWebOAuthProvider(provider);

  /*
   * Web: sempre redirect (Google e Apple).
   * Popup falha em Safari, mobile, extensões e após handlers async do React
   * (auth/popup-blocked) — perde o "user gesture" do clique.
   */
  markStudentSocialRedirectPending(provider);
  await signInWithRedirect(auth, oauth);
  return new Promise(() => {
    /* redirect — resultado em completeStudentSocialRedirectSignIn */
  });
}

/** Conclui login social na web após retorno do redirect do Firebase (singleton por page load). */
export async function completeStudentSocialRedirectSignIn(): Promise<StudentSocialAuthResult | null> {
  if (isCapacitorApp() && Capacitor.isNativePlatform()) {
    return null;
  }
  if (!redirectConsumption) {
    redirectConsumption = performStudentSocialRedirectSignIn();
  }
  return redirectConsumption;
}

async function signInSocialAndGetIdToken(
  provider: Exclude<StudentAuthProvider, 'password'>
): Promise<{
  idToken: string;
  provider: StudentAuthProvider;
}> {
  if (isCapacitorApp() && Capacitor.isNativePlatform()) {
    return signInNative(provider);
  }
  return signInWeb(provider);
}

async function signInEmailNative(email: string, password: string): Promise<string> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  await FirebaseAuthentication.signInWithEmailAndPassword({ email, password });
  return getNativeIdToken();
}

async function registerEmailNative(email: string, password: string): Promise<string> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  await FirebaseAuthentication.createUserWithEmailAndPassword({ email, password });
  return getNativeIdToken();
}

export function signInWithGoogle() {
  return signInSocialAndGetIdToken('google');
}

export function signInWithApple() {
  return signInSocialAndGetIdToken('apple');
}

export async function signInWithEmailPassword(email: string, password: string): Promise<{
  idToken: string;
  provider: StudentAuthProvider;
}> {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    if (isCapacitorApp() && Capacitor.isNativePlatform()) {
      const idToken = await signInEmailNative(normalizedEmail, password);
      return { idToken, provider: 'password' };
    }
    const auth = getFirebaseAuth();
    const result = await signInWithEmailAndPassword(auth, normalizedEmail, password);
    const idToken = await result.user.getIdToken();
    return { idToken, provider: 'password' };
  } catch (error) {
    throw wrapEmailAuthError(error);
  }
}

export async function registerStudentWithEmailPassword(email: string, password: string): Promise<{
  idToken: string;
  provider: StudentAuthProvider;
}> {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    if (isCapacitorApp() && Capacitor.isNativePlatform()) {
      const idToken = await registerEmailNative(normalizedEmail, password);
      return { idToken, provider: 'password' };
    }
    const auth = getFirebaseAuth();
    const result = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
    const idToken = await result.user.getIdToken();
    return { idToken, provider: 'password' };
  } catch (error) {
    throw wrapEmailAuthError(error);
  }
}

export async function sendStudentPasswordResetEmail(email: string): Promise<void> {
  const { api } = await import('../services/api');
  await api.post('/auth/student/forgot-password', { email: email.trim().toLowerCase() });
}

export async function confirmStudentPasswordReset(oobCode: string, password: string): Promise<void> {
  try {
    if (isCapacitorApp() && Capacitor.isNativePlatform()) {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      await FirebaseAuthentication.confirmPasswordReset({ oobCode, newPassword: password });
      return;
    }
    const auth = getFirebaseAuth();
    await confirmPasswordReset(auth, oobCode, password);
  } catch (error) {
    throw wrapEmailAuthError(error);
  }
}

export async function signOutFirebase(): Promise<void> {
  if (isCapacitorApp() && Capacitor.isNativePlatform()) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.signOut();
    return;
  }
  await signOut(getFirebaseAuth());
}

export async function deleteCurrentFirebaseUser(): Promise<void> {
  if (isCapacitorApp() && Capacitor.isNativePlatform()) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.deleteUser();
    return;
  }
  const auth = getFirebaseAuth();
  if (auth.currentUser) {
    await deleteUser(auth.currentUser);
  }
}
