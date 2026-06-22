export interface User {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  taxId?: string;
  maxStudentsAllowed?: number; // 2 = gratuito, 999 = Pro (para exibir cancelar assinatura)
  logoUrl?: string;
  brandPrimaryColor?: string | null;
  brandSecondaryColor?: string | null;
  address?: string;
  addressNumber?: string;
  complement?: string;
  province?: string;
  postalCode?: string;
  accessCode?: string;
  trainingDays?: string[];
  paymentDueDay?: number | null;
  isTrainingBlocked?: boolean;
  activationStatus?: StudentActivationStatus;
  personalTrainer?: {
    id: string;
    name: string;
    phone?: string;
    logoUrl?: string | null;
    brandPrimaryColor?: string | null;
    brandSecondaryColor?: string | null;
  };
}

export interface Student {
  id: string;
  name: string;
  accessCode: string;
  phone?: string;
  email?: string;
  birthDate?: string;
  weight?: number;
  height?: number;
  trainingDays: string[];
  paymentDueDay?: number | null;
  isTrainingBlocked?: boolean;
  workoutProgramStartDate?: string | null;
  workoutProgramEndDate?: string | null;
  workoutProgramAdjustmentPending?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Exercise {
  id: string;
  name: string;
  sets: number;
  reps: string;
  rest?: string;
  weight?: string;
  notes?: string;
  order: number;
  category?: 'STRENGTH' | 'STRETCHING' | 'AEROBIC';
}

export interface Workout {
  id: string;
  name: string;
  dayOfWeek: string;
  description?: string;
  isActive: boolean;
  exercises: Exercise[];
  sectionOrder?: ('STRENGTH' | 'STRETCHING' | 'AEROBIC')[];
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  content: string;
  read: boolean;
  fromPersonal: boolean;
  createdAt: string;
  student: {
    name: string;
  };
  personalTrainer: {
    name: string;
  };
}

export interface ProgressRecord {
  id: string;
  date: string;
  weight?: number;
  bodyFat?: number;
  muscleMass?: number;
  chest?: number;
  waist?: number;
  hip?: number;
  arm?: number;
  thigh?: number;
  calf?: number;
  notes?: string;
  photoUrl?: string;
}

export type UserType = 'personal' | 'student';

export type StudentActivationStatus = 'PENDING' | 'ACTIVE';
