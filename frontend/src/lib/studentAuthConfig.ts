/** Login social do aluno (Google/Apple). Desligado — apenas e-mail e senha. */
export const STUDENT_SOCIAL_LOGIN_ENABLED = false;

export function isStudentSocialLoginEnabled(): boolean {
  return STUDENT_SOCIAL_LOGIN_ENABLED;
}
