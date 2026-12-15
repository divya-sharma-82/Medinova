import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import {
  DEFAULT_DAYS,
  DEFAULT_TIME_SLOTS,
  type Appointment,
  type AppointmentStatus,
  type AppNotification,
  type ChatMessage,
  type ContactMessage,
  type DoctorProfile,
  type HealthArticle,
  type MedicalRecord,
  type MedicineReminder,
  type NotificationType,
  type PatientProfile,
  type Prescription,
  type PrescriptionMedication,
  type RecordCategory,
  type UserProfile,
  type UserRole,
  type VerificationStatus,
} from '../types/medinova';

export function buildSlotLockId(doctorId: string, date: string, timeSlot: string): string {
  const safeSlot = timeSlot.replace(/[^a-zA-Z0-9]/g, '');
  const safeDate = date.replace(/[^0-9-]/g, '');
  return `${doctorId}_${safeDate}_${safeSlot}`;
}

// ---------- Notifications ----------
export async function createNotification(
  userId: string,
  title: string,
  message: string,
  type: NotificationType,
): Promise<void> {
  try {
    await addDoc(collection(db, 'notifications'), {
      userId,
      title: title.slice(0, 140),
      message: message.slice(0, 600),
      type,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notification create skipped:', err);
  }
}

export async function getUserNotifications(userId: string): Promise<AppNotification[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Users / Profiles ----------
export async function upsertUserProfileOnSignup(params: {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  photoURL?: string;
  specialization?: string;
  qualification?: string;
  experienceYears?: number;
  licenseNumber?: string;
}): Promise<void> {
  const userRef = doc(db, 'users', params.uid);
  const existing = await getDoc(userRef);
  if (!existing.exists()) {
    await setDoc(userRef, {
      uid: params.uid,
      email: params.email,
      displayName: params.displayName.slice(0, 120),
      role: params.role,
      phone: '',
      photoURL: params.photoURL ?? '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (params.role === 'doctor') {
    const docRef = doc(db, 'doctors', params.uid);
    const existingDoc = await getDoc(docRef);
    if (!existingDoc.exists()) {
      await setDoc(docRef, {
        uid: params.uid,
        fullName: params.displayName.slice(0, 120),
        email: params.email,
        specialization: params.specialization || 'General Physician',
        qualification: params.qualification || 'MBBS',
        experienceYears: Number(params.experienceYears ?? 0),
        licenseNumber: params.licenseNumber || '',
        bio: '',
        consultationFee: 0,
        clinicLocation: '',
        verificationStatus: 'pending',
        availableDays: DEFAULT_DAYS,
        availableSlots: DEFAULT_TIME_SLOTS,
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    const patRef = doc(db, 'patients', params.uid);
    const existingPat = await getDoc(patRef);
    if (!existingPat.exists()) {
      await setDoc(patRef, {
        uid: params.uid,
        fullName: params.displayName.slice(0, 120),
        dateOfBirth: '',
        gender: '',
        bloodGroup: '',
        allergies: '',
        chronicConditions: '',
        emergencyContactName: '',
        emergencyContactPhone: '',
        updatedAt: serverTimestamp(),
      });
    }
  }
}

export async function getPatientProfile(uid: string): Promise<PatientProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'patients', uid));
    return snap.exists() ? (snap.data() as PatientProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `patients/${uid}`);
  }
}

export async function savePatientProfile(profile: PatientProfile): Promise<void> {
  try {
    await setDoc(
      doc(db, 'patients', profile.uid),
      { ...profile, updatedAt: serverTimestamp() },
      { merge: true },
    );
    await updateDoc(doc(db, 'users', profile.uid), {
      displayName: profile.fullName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `patients/${profile.uid}`);
  }
}

export async function getDoctorProfile(uid: string): Promise<DoctorProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'doctors', uid));
    return snap.exists() ? (snap.data() as DoctorProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `doctors/${uid}`);
  }
}

export async function saveDoctorProfile(profile: Omit<DoctorProfile, 'verificationStatus'>): Promise<void> {
  try {
    const refDoc = doc(db, 'doctors', profile.uid);
    const existing = await getDoc(refDoc);
    if (existing.exists()) {
      await updateDoc(refDoc, {
        fullName: profile.fullName.slice(0, 120),
        specialization: profile.specialization.slice(0, 100),
        qualification: profile.qualification.slice(0, 160),
        experienceYears: Number(profile.experienceYears) || 0,
        licenseNumber: (profile.licenseNumber ?? '').slice(0, 80),
        bio: (profile.bio ?? '').slice(0, 800),
        consultationFee: Number(profile.consultationFee) || 0,
        clinicLocation: (profile.clinicLocation ?? '').slice(0, 200),
        availableDays: profile.availableDays,
        availableSlots: profile.availableSlots,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ...profile,
        verificationStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
    }
    await updateDoc(doc(db, 'users', profile.uid), {
      displayName: profile.fullName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `doctors/${profile.uid}`);
  }
}

export async function getVerifiedDoctors(): Promise<DoctorProfile[]> {
  try {
    const q = query(
      collection(db, 'doctors'),
      where('verificationStatus', '==', 'verified'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<DoctorProfile, 'uid'>) }));
  } catch (err) {
    console.warn('Could not fetch verified doctors:', err);
    return [];
  }
}

export async function getAllDoctorsForAdmin(): Promise<DoctorProfile[]> {
  try {
    const q = query(collection(db, 'doctors'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<DoctorProfile, 'uid'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'doctors');
  }
}

export async function setDoctorVerificationStatus(
  doctorId: string,
  status: VerificationStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'doctors', doctorId), {
      verificationStatus: status,
      updatedAt: serverTimestamp(),
    });
    await createNotification(
      doctorId,
      status === 'verified' ? 'Doctor Account Verified' : 'Verification Status Updated',
      status === 'verified'
        ? 'Your credentials have been verified. You can now accept patient consultations on MediNova AI.'
        : 'Your doctor verification status was updated to rejected. Please contact support for details.',
      'verification',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `doctors/${doctorId}`);
  }
}

export async function getAllUsersForAdmin(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

// ---------- Appointments with Atomic Double-Booking Prevention ----------
export async function getBookedSlotsForDoctorDate(doctorId: string, date: string): Promise<string[]> {
  try {
    const q = query(
      collection(db, 'slotLocks'),
      where('doctorId', '==', doctorId),
      where('date', '==', date),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => String((d.data() as { timeSlot?: string }).timeSlot ?? '')).filter(Boolean);
  } catch {
    return [];
  }
}

export async function bookAppointmentTransaction(params: {
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  specialization: string;
  date: string;
  timeSlot: string;
  reason?: string;
  symptomSummary?: string;
}): Promise<string> {
  const slotLockId = buildSlotLockId(params.doctorId, params.date, params.timeSlot);
  const lockRef = doc(db, 'slotLocks', slotLockId);
  const apptRef = doc(collection(db, 'appointments'));

  try {
    await runTransaction(db, async (tx) => {
      const existingLock = await tx.get(lockRef);
      if (existingLock.exists()) {
        throw new Error('This time slot has just been booked by another patient. Please select a different slot.');
      }

      tx.set(lockRef, {
        doctorId: params.doctorId,
        patientId: params.patientId,
        appointmentId: apptRef.id,
        date: params.date,
        timeSlot: params.timeSlot,
        createdAt: serverTimestamp(),
      });

      tx.set(apptRef, {
        patientId: params.patientId,
        patientName: params.patientName.slice(0, 120),
        doctorId: params.doctorId,
        doctorName: params.doctorName.slice(0, 120),
        specialization: params.specialization.slice(0, 100),
        date: params.date,
        timeSlot: params.timeSlot,
        status: 'pending' as AppointmentStatus,
        reason: (params.reason ?? '').slice(0, 500),
        symptomSummary: (params.symptomSummary ?? '').slice(0, 1600),
        consultationNotes: '',
        slotLockId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await Promise.all([
      createNotification(
        params.doctorId,
        'New Appointment Request',
        `${params.patientName} requested a consultation on ${params.date} at ${params.timeSlot}.`,
        'appointment',
      ),
      createNotification(
        params.patientId,
        'Appointment Request Sent',
        `Your request with ${params.doctorName} for ${params.date} at ${params.timeSlot} is awaiting confirmation.`,
        'appointment',
      ),
    ]);

    return apptRef.id;
  } catch (err) {
    if (err instanceof Error && err.message.includes('just been booked')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, 'appointments');
  }
}

export async function cancelAppointmentTransaction(appt: Appointment): Promise<void> {
  const apptRef = doc(db, 'appointments', appt.id);
  const lockRef = doc(db, 'slotLocks', appt.slotLockId);
  try {
    await runTransaction(db, async (tx) => {
      tx.update(apptRef, {
        status: 'cancelled' as AppointmentStatus,
        updatedAt: serverTimestamp(),
      });
      tx.delete(lockRef);
    });
    await createNotification(
      appt.doctorId,
      'Appointment Cancelled',
      `${appt.patientName} cancelled the appointment scheduled on ${appt.date} at ${appt.timeSlot}.`,
      'appointment',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appt.id}`);
  }
}

export async function rescheduleAppointmentTransaction(
  appt: Appointment,
  newDate: string,
  newTimeSlot: string,
): Promise<void> {
  const newLockId = buildSlotLockId(appt.doctorId, newDate, newTimeSlot);
  const newLockRef = doc(db, 'slotLocks', newLockId);
  const oldLockRef = doc(db, 'slotLocks', appt.slotLockId);
  const apptRef = doc(db, 'appointments', appt.id);

  try {
    await runTransaction(db, async (tx) => {
      if (newLockId !== appt.slotLockId) {
        const existingNew = await tx.get(newLockRef);
        if (existingNew.exists()) {
          throw new Error('The selected new time slot is already booked. Please choose another time.');
        }
        tx.set(newLockRef, {
          doctorId: appt.doctorId,
          patientId: appt.patientId,
          appointmentId: appt.id,
          date: newDate,
          timeSlot: newTimeSlot,
          createdAt: serverTimestamp(),
        });
        tx.delete(oldLockRef);
      }

      tx.update(apptRef, {
        date: newDate,
        timeSlot: newTimeSlot,
        slotLockId: newLockId,
        status: 'pending' as AppointmentStatus,
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification(
      appt.doctorId,
      'Appointment Rescheduled',
      `${appt.patientName} requested to move their visit to ${newDate} at ${newTimeSlot}.`,
      'appointment',
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes('already booked')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appt.id}`);
  }
}

export async function updateAppointmentByDoctor(
  appt: Appointment,
  status: AppointmentStatus,
  consultationNotes?: string,
): Promise<void> {
  const apptRef = doc(db, 'appointments', appt.id);
  try {
    if (status === 'rejected') {
      const lockRef = doc(db, 'slotLocks', appt.slotLockId);
      await runTransaction(db, async (tx) => {
        tx.update(apptRef, {
          status,
          consultationNotes: (consultationNotes ?? appt.consultationNotes ?? '').slice(0, 2000),
          updatedAt: serverTimestamp(),
        });
        tx.delete(lockRef);
      });
    } else {
      await updateDoc(apptRef, {
        status,
        consultationNotes: (consultationNotes ?? appt.consultationNotes ?? '').slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
    }

    await createNotification(
      appt.patientId,
      `Appointment ${status.charAt(0).toUpperCase() + status.slice(1)}`,
      `Dr. ${appt.doctorName} marked your ${appt.date} (${appt.timeSlot}) appointment as ${status}.`,
      'appointment',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appt.id}`);
  }
}

export async function getPatientAppointments(patientId: string): Promise<Appointment[]> {
  try {
    const q = query(collection(db, 'appointments'), where('patientId', '==', patientId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Appointment, 'id'>) }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'appointments');
  }
}

export async function getDoctorAppointments(doctorId: string): Promise<Appointment[]> {
  try {
    const q = query(collection(db, 'appointments'), where('doctorId', '==', doctorId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Appointment, 'id'>) }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'appointments');
  }
}

export async function getAllAppointmentsForAdmin(): Promise<Appointment[]> {
  try {
    const q = query(collection(db, 'appointments'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Appointment, 'id'>) }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'appointments');
  }
}

// ---------- Medical Records & Firebase Storage ----------
export async function uploadMedicalRecord(params: {
  patientId: string;
  title: string;
  category: RecordCategory;
  notes?: string;
  file: File;
}): Promise<MedicalRecord> {
  const safeName = `${Date.now()}_${params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storagePath = `medicalRecords/${params.patientId}/${safeName}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, params.file, { contentType: params.file.type });
  const downloadURL = await getDownloadURL(storageRef);

  const payload = {
    patientId: params.patientId,
    title: params.title.slice(0, 160),
    category: params.category,
    fileName: params.file.name.slice(0, 200),
    fileType: params.file.type,
    fileSize: params.file.size,
    storagePath,
    downloadURL,
    sharedWithDoctorIds: [] as string[],
    notes: (params.notes ?? '').slice(0, 600),
    createdAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, 'medicalRecords'), payload);
    return { id: docRef.id, ...payload, createdAt: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'medicalRecords');
  }
}

export async function getPatientRecords(patientId: string): Promise<MedicalRecord[]> {
  try {
    const q = query(collection(db, 'medicalRecords'), where('patientId', '==', patientId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MedicalRecord, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'medicalRecords');
  }
}

export async function getRecordsSharedWithDoctor(doctorId: string): Promise<MedicalRecord[]> {
  try {
    const q = query(
      collection(db, 'medicalRecords'),
      where('sharedWithDoctorIds', 'array-contains', doctorId),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MedicalRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'medicalRecords');
  }
}

export async function toggleRecordShare(
  recordId: string,
  doctorId: string,
  share: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'medicalRecords', recordId), {
      sharedWithDoctorIds: share ? arrayUnion(doctorId) : arrayRemove(doctorId),
    });
    if (share) {
      await createNotification(
        doctorId,
        'Medical Record Shared',
        'A patient securely shared a medical report with you for consultation review.',
        'record',
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `medicalRecords/${recordId}`);
  }
}

export async function deleteMedicalRecord(record: MedicalRecord): Promise<void> {
  try {
    await deleteDoc(doc(db, 'medicalRecords', record.id));
    try {
      await deleteObject(ref(storage, record.storagePath));
    } catch {
      // Storage object might already be removed
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `medicalRecords/${record.id}`);
  }
}

// ---------- Prescriptions ----------
export async function createPrescription(params: {
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  appointmentId?: string;
  diagnosisNote?: string;
  medications: PrescriptionMedication[];
  instructions?: string;
}): Promise<string> {
  try {
    const refDoc = await addDoc(collection(db, 'prescriptions'), {
      ...params,
      createdAt: serverTimestamp(),
    });
    await createNotification(
      params.patientId,
      'New Prescription Added',
      `Dr. ${params.doctorName} issued a prescription with ${params.medications.length} item(s).`,
      'record',
    );
    return refDoc.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'prescriptions');
  }
}

export async function getPatientPrescriptions(patientId: string): Promise<Prescription[]> {
  try {
    const q = query(collection(db, 'prescriptions'), where('patientId', '==', patientId), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Prescription, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'prescriptions');
  }
}

export async function getDoctorPrescriptions(doctorId: string): Promise<Prescription[]> {
  try {
    const q = query(collection(db, 'prescriptions'), where('doctorId', '==', doctorId), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Prescription, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'prescriptions');
  }
}

// ---------- Health Articles ----------
export async function getPublishedArticles(): Promise<HealthArticle[]> {
  try {
    const q = query(collection(db, 'articles'), where('published', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HealthArticle, 'id'>) }));
  } catch {
    return [];
  }
}

export async function createArticle(article: Omit<HealthArticle, 'id' | 'createdAt'>): Promise<void> {
  try {
    await addDoc(collection(db, 'articles'), {
      ...article,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'articles');
  }
}

export async function deleteArticle(articleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'articles', articleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `articles/${articleId}`);
  }
}

// ---------- Contact Messages ----------
export async function submitContactMessage(data: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'contactMessages'), {
      name: data.name.slice(0, 120),
      email: data.email.slice(0, 200),
      subject: data.subject.slice(0, 140),
      message: data.message.slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'contactMessages');
  }
}

export async function getContactMessagesForAdmin(): Promise<ContactMessage[]> {
  try {
    const q = query(collection(db, 'contactMessages'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ContactMessage, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'contactMessages');
  }
}

// ---------- AI Chat History (Authenticated Users) ----------
export async function getUserChatHistory(uid: string): Promise<ChatMessage[]> {
  try {
    const q = query(
      collection(db, 'users', uid, 'chatHistory'),
      orderBy('timestamp', 'asc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
  } catch {
    return [];
  }
}

export async function saveChatMessage(uid: string, msg: ChatMessage): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'chatHistory', msg.id), msg);
  } catch {
    // Non-fatal if history write blocked
  }
}

export async function clearUserChatHistory(uid: string): Promise<void> {
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'chatHistory'));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch {
    // Ignore
  }
}

// ---------- Medicine Reminders (Firestore + localStorage sync) ----------
export async function getUserReminders(uid: string): Promise<MedicineReminder[]> {
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'reminders'));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MedicineReminder, 'id'>) }));
  } catch {
    return [];
  }
}

export async function saveUserReminder(uid: string, reminder: MedicineReminder): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'reminders', reminder.id), reminder);
  } catch {
    // Ignore
  }
}

export async function deleteUserReminder(uid: string, reminderId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'reminders', reminderId));
  } catch {
    // Ignore
  }
}

export function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function formatTimestampDate(ts: unknown): string {
  const ms = toMillis(ts);
  if (!ms) return 'Just now';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ms));
}
