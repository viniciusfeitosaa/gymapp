import type { UserType, StudentActivationStatus } from '../types';

export function dashboardPathForUserType(
  userType: UserType,
  activationStatus?: StudentActivationStatus | null
): string {
  if (userType === 'personal') return '/personal/home';
  if (activationStatus === 'PENDING') return '/student/ativacao';
  return '/student/dashboard';
}
