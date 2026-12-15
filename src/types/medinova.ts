export type UserRole = 'patient' | 'doctor' | 'admin';
export type AppView = 'home' | 'assistant' | 'appointments' | 'wellness' | 'dashboard' | 'auth' | 'verify-email';
export type ThemeMode = 'light' | 'dark';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'rejected';
export type RecordCategory = 'lab-report' | 'prescription' | 'imaging' | 'discharge-summary' | 'other';
export type NotificationType = 'appointment' | 'record' | 'verification' | 'system' | 'reminder';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  phone?: string;
  photoURL?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientProfile {
  uid: string;
  fullName: string;
  dateOfBirth?: string;
  gender?: string;
  bloodGroup?: string;
  allergies?: string;
  chronicConditions?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  updatedAt?: unknown;
}

export interface DoctorProfile {
  uid: string;
  fullName: string;
  email?: string;
  specialization: string;
  qualification: string;
  experienceYears: number;
  licenseNumber?: string;
  bio?: string;
  consultationFee?: number;
  clinicLocation?: string;
  verificationStatus: VerificationStatus;
  availableDays: string[];
  availableSlots: string[];
  updatedAt?: unknown;
}

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  specialization: string;
  date: string; // YYYY-MM-DD
  timeSlot: string;
  status: AppointmentStatus;
  reason?: string;
  symptomSummary?: string;
  consultationNotes?: string;
  slotLockId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicalRecord {
  id: string;
  patientId: string;
  title: string;
  category: RecordCategory;
  fileName: string;
  fileType: string;
  fileSize: number;
  storagePath: string;
  downloadURL: string;
  sharedWithDoctorIds: string[];
  notes?: string;
  createdAt?: unknown;
}

export interface PrescriptionMedication {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
}

export interface Prescription {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  appointmentId?: string;
  diagnosisNote?: string;
  medications: PrescriptionMedication[];
  instructions?: string;
  createdAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  createdAt?: unknown;
}

export interface HealthArticle {
  id: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  readMinutes: number;
  authorName: string;
  published: boolean;
  createdAt?: unknown;
}

export interface MedicineReminder {
  id: string;
  name: string;
  dosage: string;
  time: string;
  frequency: string;
  takenToday: boolean;
  createdAt?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: 'en' | 'hi';
  urgencyLevel?: 'routine' | 'moderate' | 'urgent' | 'emergency';
  specialtySuggestion?: string;
  structuredSummary?: string;
  disclaimer?: string;
  timestamp: number;
  reportName?: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt?: unknown;
}

export type MedicalFileCategory =
  | 'medical-report'
  | 'prescription'
  | 'lab-report'
  | 'xray'
  | 'scan-report'
  | 'other';

export interface MedicalFile {
  id: string;
  userId: string;
  title: string;
  category: MedicalFileCategory;
  fileName: string;
  fileType: string;
  fileSize: number;
  storagePath: string;
  downloadURL: string;
  notes?: string;
  sharedWithDoctorIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NoteCategory =
  | 'observation'
  | 'appointment-prep'
  | 'follow-up'
  | 'general';

export interface PersonalNote {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: NoteCategory;
  followUpDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TeamMemberStatus = 'active' | 'pending' | 'rejected';

export interface TeamMember {
  id: string;
  userId: string;
  doctorId: string;
  title: string;
  doctorName: string;
  specialization: string;
  qualification?: string;
  contactEmail?: string;
  contactPhone?: string;
  clinicLocation?: string;
  status: TeamMemberStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TeamInvitationStatus = 'pending' | 'accepted' | 'rejected';

export interface TeamInvitation {
  id: string;
  userId: string;
  patientName: string;
  doctorId: string;
  doctorEmail: string;
  doctorName: string;
  specialization: string;
  qualification?: string;
  contactPhone?: string;
  clinicLocation?: string;
  title: string;
  message?: string;
  status: TeamInvitationStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SharedMedicalRecord {
  id: string;
  userId: string;
  fileId: string;
  title: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  category: MedicalFileCategory;
  downloadURL: string;
  doctorId: string;
  doctorName: string;
  consentGranted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const SPECIALIZATIONS = [
  'General Physician',
  'Cardiologist',
  'Neurologist',
  'Dermatologist',
  'Pediatrician',
  'Orthopedic Specialist',
  'Pulmonologist',
  'Gastroenterologist',
  'Endocrinologist',
  'ENT Specialist',
  'Gynecologist',
  'Ophthalmologist',
  'Psychiatrist',
] as const;

export const DEFAULT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DEFAULT_TIME_SLOTS = [
  '09:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '02:00 PM',
  '03:30 PM',
  '05:00 PM',
  '06:30 PM',
];

export const BOOTSTRAP_ADMIN_EMAIL = 'divyasharma2811258@gmail.com';
