import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { api, isApiError } from '../services/api';
import { User, UserType, StudentActivationStatus } from '../types';
import { clearAuthStorage, parseStoredJson } from '../lib/storageJson';
import { initPushNotifications, unregisterPushDevice } from '../lib/pushNotifications';
import type { StudentAuthProvider } from '../lib/firebaseAuth';
import { deleteCurrentFirebaseUser, signOutFirebase } from '../lib/firebaseAuth';

interface AuthContextData {
  user: User | null;
  userType: UserType | null;
  activationStatus: StudentActivationStatus | null;
  loading: boolean;
  login: (email: string, password: string, type: UserType) => Promise<void>;
  loginStudentWithSso: (idToken: string, authProvider?: StudentAuthProvider) => Promise<StudentActivationStatus>;
  bindStudent: (
    accessCode: string,
    options?: { personalId?: string; confirmTransfer?: boolean; authProvider?: StudentAuthProvider }
  ) => Promise<void>;
  logout: () => void;
  abandonPendingActivation: () => Promise<void>;
  updateUser: (data: Partial<User>) => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextData>({} as AuthContextData);

function loginErrorMessage(err: unknown, fallback: string): string {
  if (isApiError(err)) {
    const data = err.response?.data;
    if (data && typeof data === 'object' && 'error' in data) {
      const msg = (data as { error?: string }).error;
      if (msg) return msg;
    }
    if (err.response?.status === 0) return err.message;
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function readActivationStatus(): StudentActivationStatus | null {
  const raw = localStorage.getItem('activationStatus');
  if (raw === 'PENDING' || raw === 'ACTIVE') return raw;
  return null;
}

function persistStudentSession(
  userData: User | null,
  token: string,
  activationStatus: StudentActivationStatus,
  authProvider?: StudentAuthProvider
) {
  localStorage.setItem('token', token);
  localStorage.setItem('userType', 'student');
  localStorage.setItem('activationStatus', activationStatus);
  if (userData) {
    localStorage.setItem('user', JSON.stringify(userData));
  } else {
    localStorage.removeItem('user');
  }
  if (authProvider) {
    localStorage.setItem('authProvider', authProvider);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userType, setUserType] = useState<UserType | null>(null);
  const [activationStatus, setActivationStatus] = useState<StudentActivationStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const storedUserType = localStorage.getItem('userType') as UserType | null;
    const parsedUser = parseStoredJson<User>(localStorage.getItem('user'));
    const storedActivation = readActivationStatus();

    if (token && storedUserType) {
      if (storedUserType === 'student') {
        setUserType('student');
        setActivationStatus(storedActivation ?? (parsedUser ? 'ACTIVE' : 'PENDING'));
        setUser(parsedUser);
      } else if (parsedUser) {
        setUser(parsedUser);
        setUserType(storedUserType);
        setActivationStatus(null);
      } else {
        clearAuthStorage();
      }
    } else if (token || localStorage.getItem('user')) {
      clearAuthStorage();
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (loading || userType !== 'student' || activationStatus !== 'ACTIVE' || !user) return;
    void initPushNotifications();
  }, [loading, user, userType, activationStatus]);

  const login = async (email: string, password: string, type: UserType) => {
    try {
      const response = await api.post(`/auth/${type}/login`, { email, password }, {
        validateStatus: (status) => status < 500,
      });
      if (response.status === 400 || response.status === 429) {
        throw new Error(response.data?.error || 'Erro ao fazer login');
      }
      if (response.status !== 200 || !response.data?.token) {
        throw new Error(response.data?.error || 'Erro ao fazer login');
      }
      const { user: userData, token } = response.data;
      if (!userData || !token) {
        throw new Error(response.data?.error || 'Erro ao fazer login');
      }
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(userData));
      localStorage.setItem('userType', type);
      localStorage.removeItem('activationStatus');
      localStorage.removeItem('authProvider');
      setUser(userData);
      setUserType(type);
      setActivationStatus(null);
    } catch (err) {
      throw new Error(loginErrorMessage(err, 'Erro ao fazer login'));
    }
  };

  const loginStudentWithSso = async (idToken: string, authProvider?: StudentAuthProvider) => {
    try {
      const response = await api.post(
        '/auth/student/sso',
        { idToken },
        { validateStatus: (status) => status < 500 }
      );
      if (response.status === 401 || response.status === 503) {
        throw new Error(response.data?.error || 'Não foi possível validar o login social.');
      }
      if (response.status !== 200 || !response.data?.token) {
        throw new Error(response.data?.error || 'Erro ao fazer login');
      }
      const status = (response.data.activationStatus ?? 'PENDING') as StudentActivationStatus;
      const provider = (response.data.authProvider ?? authProvider) as StudentAuthProvider | undefined;
      const userData = (response.data.user ?? null) as User | null;
      persistStudentSession(userData, response.data.token, status, provider);
      setUser(userData);
      setUserType('student');
      setActivationStatus(status);
      return status;
    } catch (err) {
      throw new Error(loginErrorMessage(err, 'Erro ao fazer login social'));
    }
  };

  const bindStudent = async (
    accessCode: string,
    options?: { personalId?: string; confirmTransfer?: boolean; authProvider?: StudentAuthProvider }
  ) => {
    try {
      const storedProvider = localStorage.getItem('authProvider') as StudentAuthProvider | null;
      const response = await api.post(
        '/auth/student/bind',
        {
          accessCode,
          personalId: options?.personalId,
          confirmTransfer: options?.confirmTransfer,
          authProvider: options?.authProvider ?? storedProvider ?? undefined,
        },
        { validateStatus: (status) => status < 500 }
      );
      if (response.status === 400 || response.status === 429) {
        throw new Error(response.data?.error || 'Código inválido');
      }
      if (response.status === 409) {
        const err = new Error(response.data?.error || 'Conflito ao vincular conta') as Error & {
          code?: string;
        };
        err.code = response.data?.code;
        throw err;
      }
      if (response.status !== 200 || !response.data?.token) {
        throw new Error(response.data?.error || 'Erro ao vincular conta');
      }
      const userData = response.data.user as User;
      persistStudentSession(userData, response.data.token, 'ACTIVE');
      setUser(userData);
      setUserType('student');
      setActivationStatus('ACTIVE');
    } catch (err) {
      if (err instanceof Error && 'code' in err) throw err;
      throw new Error(loginErrorMessage(err, 'Erro ao vincular conta'));
    }
  };

  const logout = useCallback(() => {
    void unregisterPushDevice();
    clearAuthStorage();
    setUser(null);
    setUserType(null);
    setActivationStatus(null);
  }, []);

  const abandonPendingActivation = useCallback(async () => {
    const storedProvider = localStorage.getItem('authProvider') as StudentAuthProvider | null;
    const storedStatus = localStorage.getItem('activationStatus');
    const storedUser = parseStoredJson<User>(localStorage.getItem('user'));
    const hasBoundStudent = Boolean(user?.id || storedUser?.id);
    const isSocialProvider = storedProvider === 'google' || storedProvider === 'apple';
    const shouldDeleteFirebase = storedStatus === 'PENDING' && !hasBoundStudent && !isSocialProvider;

    // Apaga conta Firebase ANTES de limpar sessão — deleteUser exige usuário autenticado
    try {
      if (shouldDeleteFirebase) {
        await deleteCurrentFirebaseUser();
      } else {
        await signOutFirebase();
      }
    } catch {
      try {
        await signOutFirebase();
      } catch {
        // best effort
      }
    }

    void unregisterPushDevice();
    clearAuthStorage();
    setUser(null);
    setUserType(null);
    setActivationStatus(null);
  }, [user]);

  const updateUser = (data: Partial<User>) => {
    if (!user) return;
    const next = { ...user, ...data };
    setUser(next);
    localStorage.setItem('user', JSON.stringify(next));
  };

  const isAuthenticated =
    userType === 'student'
      ? activationStatus != null && (activationStatus === 'PENDING' || !!user)
      : !!user && userType != null;

  return (
    <AuthContext.Provider
      value={{
        user,
        userType,
        activationStatus,
        loading,
        login,
        loginStudentWithSso,
        bindStudent,
        logout,
        abandonPendingActivation,
        updateUser,
        isAuthenticated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
