import { Capacitor } from '@capacitor/core';
import type { StudentAuthProvider } from './firebaseAuth';
import { isStudentSocialLoginEnabled } from './studentAuthConfig';

export const STUDENT_SSO_PENDING_KEY = 'gymcode.studentSso.pending';
export const STUDENT_SSO_ERROR_KEY = 'gymcode.studentSso.error';

export type StudentSocialAuthResult = {
  idToken: string;
  provider: Exclude<StudentAuthProvider, 'password'>;
};

function readPendingRaw(): string | null {
  return localStorage.getItem(STUDENT_SSO_PENDING_KEY) ?? sessionStorage.getItem(STUDENT_SSO_PENDING_KEY);
}

function writePendingRaw(provider: string): void {
  localStorage.setItem(STUDENT_SSO_PENDING_KEY, provider);
  sessionStorage.setItem(STUDENT_SSO_PENDING_KEY, provider);
}

function removePendingRaw(): void {
  localStorage.removeItem(STUDENT_SSO_PENDING_KEY);
  sessionStorage.removeItem(STUDENT_SSO_PENDING_KEY);
}

export function markStudentSocialRedirectPending(
  provider: Exclude<StudentAuthProvider, 'password'>
): void {
  writePendingRaw(provider);
  if (Capacitor.isNativePlatform()) return;
  const url = new URL(window.location.href);
  url.pathname = '/login';
  url.searchParams.set('tipo', 'aluno');
  window.history.replaceState({}, '', `${url.pathname}?${url.searchParams.toString()}`);
}

export function clearStudentSocialRedirectPending(): void {
  removePendingRaw();
}

export function readStudentSocialRedirectPending(): Exclude<StudentAuthProvider, 'password'> | null {
  const raw = readPendingRaw();
  if (raw === 'google' || raw === 'apple') return raw;
  return null;
}

export function shouldAttemptStudentSocialRedirectRecovery(): boolean {
  if (!isStudentSocialLoginEnabled()) return false;
  return readStudentSocialRedirectPending() != null;
}

export function hasGymAppSessionToken(): boolean {
  return Boolean(localStorage.getItem('token'));
}

export function stashStudentSocialAuthError(message: string): void {
  sessionStorage.setItem(STUDENT_SSO_ERROR_KEY, message);
}

export function consumeStudentSocialAuthError(): string | null {
  const message = sessionStorage.getItem(STUDENT_SSO_ERROR_KEY);
  if (message) sessionStorage.removeItem(STUDENT_SSO_ERROR_KEY);
  return message;
}

export function resolveWebSocialProvider(
  providerId?: string | null
): Exclude<StudentAuthProvider, 'password'> {
  if (providerId?.includes('apple')) return 'apple';
  return 'google';
}

export function shouldOpenStudentLoginFromUrl(search: string): boolean {
  const params = new URLSearchParams(search);
  const tipo = params.get('tipo');
  return tipo === 'aluno' || tipo === 'student' || shouldAttemptStudentSocialRedirectRecovery();
}
