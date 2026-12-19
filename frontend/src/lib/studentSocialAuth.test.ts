import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./studentAuthConfig', () => ({
  STUDENT_SOCIAL_LOGIN_ENABLED: true,
  isStudentSocialLoginEnabled: () => true,
}));

import {
  STUDENT_SSO_PENDING_KEY,
  STUDENT_SSO_ERROR_KEY,
  clearStudentSocialRedirectPending,
  consumeStudentSocialAuthError,
  markStudentSocialRedirectPending,
  readStudentSocialRedirectPending,
  resolveWebSocialProvider,
  shouldAttemptStudentSocialRedirectRecovery,
  shouldOpenStudentLoginFromUrl,
  stashStudentSocialAuthError,
} from './studentSocialAuth';

describe('studentSocialAuth', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/login');
  });

  it('markStudentSocialRedirectPending grava provider e ajusta URL', () => {
    markStudentSocialRedirectPending('google');
    expect(localStorage.getItem(STUDENT_SSO_PENDING_KEY)).toBe('google');
    expect(window.location.pathname).toBe('/login');
    expect(window.location.search).toBe('?tipo=aluno');
  });

  it('readStudentSocialRedirectPending ignora valores inválidos', () => {
    localStorage.setItem(STUDENT_SSO_PENDING_KEY, 'facebook');
    expect(readStudentSocialRedirectPending()).toBeNull();
  });

  it('shouldAttemptStudentSocialRedirectRecovery reflete flag pendente', () => {
    expect(shouldAttemptStudentSocialRedirectRecovery()).toBe(false);
    markStudentSocialRedirectPending('apple');
    expect(shouldAttemptStudentSocialRedirectRecovery()).toBe(true);
    clearStudentSocialRedirectPending();
    expect(shouldAttemptStudentSocialRedirectRecovery()).toBe(false);
  });

  it('shouldOpenStudentLoginFromUrl detecta tipo aluno e flag pendente', () => {
    expect(shouldOpenStudentLoginFromUrl('?tipo=aluno')).toBe(true);
    expect(shouldOpenStudentLoginFromUrl('?tipo=student')).toBe(true);
    expect(shouldOpenStudentLoginFromUrl('?tipo=personal')).toBe(false);
    markStudentSocialRedirectPending('google');
    expect(shouldOpenStudentLoginFromUrl('')).toBe(true);
  });

  it('resolveWebSocialProvider mapeia Apple e Google', () => {
    expect(resolveWebSocialProvider('google.com')).toBe('google');
    expect(resolveWebSocialProvider('apple.com')).toBe('apple');
    expect(resolveWebSocialProvider(undefined)).toBe('google');
  });

  it('stash/consumeStudentSocialAuthError é one-shot', () => {
    stashStudentSocialAuthError('Falha OAuth');
    expect(sessionStorage.getItem(STUDENT_SSO_ERROR_KEY)).toBe('Falha OAuth');
    expect(consumeStudentSocialAuthError()).toBe('Falha OAuth');
    expect(consumeStudentSocialAuthError()).toBeNull();
  });
});
