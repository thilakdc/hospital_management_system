import type { Timestamp } from 'firebase/firestore';

export type UserRoleType = 'patient' | 'doctor' | 'admin';

export type GenderType = 'Female' | 'Male' | 'Other';
export type DoctorAvailability = 'Available' | 'Busy' | 'Unavailable';
export type QueueStatusType = 'Waiting' | 'In Consultation' | 'Completed' | 'Cancelled';
export type QueuePriorityType = 'Normal' | 'Emergency';
export type EmergencySeverity = 'Critical' | 'High' | 'Moderate';
export type EmergencyStatusType = 'Active' | 'In Treatment' | 'Stabilized' | 'Resolved';

export interface UserRoleDoc {
  uid: string;
  role: UserRoleType;
  fullName: string;
  createdAt?: Timestamp | null;
}

export interface PatientProfile {
  patientId: string;
  uid: string;
  fullName: string;
  age: number;
  gender: GenderType;
  email: string;
  phone: string;
  medicalCondition: string;
  assignedDoctorId?: string;
  assignedDoctorName?: string;
  queueNumber?: string;
  appointmentDate?: string;
  registrationTimestamp?: Timestamp | null;
}

export interface DoctorProfile {
  doctorId: string;
  fullName: string;
  department: string;
  specialization: string;
  treatableConditions: string;
  availabilityStatus: DoctorAvailability;
  currentPatientCount: number;
  maxCapacity: number;
  updatedAt?: Timestamp | null;
}

export interface DoctorAccountPii {
  doctorId: string;
  email: string;
  createdAt?: Timestamp | null;
}

export interface QueueEntry {
  queueId: string;
  patientId: string;
  patientUid: string;
  patientName: string;
  age: number;
  medicalCondition: string;
  assignedDoctorId: string;
  assignedDoctorName: string;
  department: string;
  queueNumber: string;
  queueSeq: number;
  queueStatus: QueueStatusType;
  priority: QueuePriorityType;
  timestamp?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface QueuePublicSlot {
  queueId: string;
  patientUid: string;
  assignedDoctorId: string;
  assignedDoctorName: string;
  department: string;
  queueNumber: string;
  queueSeq: number;
  queueStatus: QueueStatusType;
  priority: QueuePriorityType;
  timestamp?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EmergencyCase {
  emergencyId: string;
  patientName: string;
  emergencyDescription: string;
  severityLevel: EmergencySeverity;
  assignedDoctorId: string;
  assignedDoctorName: string;
  assignedDepartment: string;
  emergencyStatus: EmergencyStatusType;
  registrationTime?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EmergencyFeedItem {
  emergencyId: string;
  severityLevel: EmergencySeverity;
  assignedDepartment: string;
  emergencyStatus: EmergencyStatusType;
  registrationTime?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

// Blueprint-synchronized regex & maxLength helpers
export const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length >= 2 && VALID_ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now().toString(36)}`;
}

export function clampText(value: string, maxLen: number, fallback = ''): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function clampInt(value: number, min: number, max: number): number {
  const n = Math.round(Number.isFinite(value) ? value : min);
  return Math.max(min, Math.min(max, n));
}
