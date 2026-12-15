import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocs,
  limit,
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
import { createNotification, toMillis } from './firestoreService';
import type {
  MedicalFile,
  MedicalFileCategory,
  NoteCategory,
  PersonalNote,
  SharedMedicalRecord,
  TeamInvitation,
  TeamInvitationStatus,
  TeamMember,
} from '../types/medinova';

export const ALLOWED_MEDICAL_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export const MAX_MEDICAL_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const FREE_PLAN_FILE_LIMIT = 5;

function userFilesCollection(userId: string) {
  return collection(db, 'users', userId, 'files');
}

function userFileDoc(userId: string, fileId: string) {
  return doc(db, 'users', userId, 'files', fileId);
}

function userFileQuotaDoc(userId: string) {
  return doc(db, 'users', userId, 'meta', 'fileQuota');
}

export function validateMedicalUploadFile(file: File): string | null {
  if (!ALLOWED_MEDICAL_MIME_TYPES.includes(file.type as (typeof ALLOWED_MEDICAL_MIME_TYPES)[number])) {
    return 'Only PDF, JPG, and PNG documents are supported.';
  }
  if (file.size <= 0) {
    return 'The selected file is empty.';
  }
  if (file.size > MAX_MEDICAL_FILE_BYTES) {
    return 'File size must be under 10 MB.';
  }
  return null;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// =====================================================================
// 1. MY FILES — users/{uid}/files + users/{uid}/meta/fileQuota + Storage
// =====================================================================

export async function getPatientFileCount(userId: string): Promise<number> {
  try {
    const snap = await getCountFromServer(userFilesCollection(userId));
    return snap.data().count;
  } catch {
    const docsSnap = await getDocs(userFilesCollection(userId));
    return docsSnap.size;
  }
}

export async function getPatientMedicalFiles(userId: string): Promise<MedicalFile[]> {
  try {
    const q = query(userFilesCollection(userId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MedicalFile, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/files`);
  }
}

async function releaseFileQuotaSlot(userId: string): Promise<void> {
  const quotaRef = userFileQuotaDoc(userId);
  try {
    await runTransaction(db, async (tx) => {
      const qSnap = await tx.get(quotaRef);
      if (!qSnap.exists()) return;
      const current = Number(qSnap.data().fileCount ?? 0);
      if (current > 0) {
        tx.update(quotaRef, {
          fileCount: Math.max(0, current - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch {
    // Cloud Function syncFileQuotaOnDelete / getFileQuota keeps quota authoritative
  }
}

export async function uploadPatientMedicalFile(params: {
  userId: string;
  title: string;
  category: MedicalFileCategory;
  notes?: string;
  file: File;
}): Promise<MedicalFile> {
  const validationErr = validateMedicalUploadFile(params.file);
  if (validationErr) throw new Error(validationErr);

  // Authoritative server check against users/{uid}/files before attempting transaction
  const serverFileCount = await getPatientFileCount(params.userId);
  if (serverFileCount >= FREE_PLAN_FILE_LIMIT) {
    throw new Error('File limit reached – Upgrade your MediNova AI plan to upload more than 5 files.');
  }

  // Atomically reserve 1 slot in users/{uid}/meta/fileQuota to prevent concurrent uploads exceeding 5
  const quotaRef = userFileQuotaDoc(params.userId);
  await runTransaction(db, async (tx) => {
    const qSnap = await tx.get(quotaRef);
    if (!qSnap.exists()) {
      if (serverFileCount >= FREE_PLAN_FILE_LIMIT) {
        throw new Error('File limit reached – Upgrade your MediNova AI plan to upload more than 5 files.');
      }
      tx.set(quotaRef, {
        fileCount: serverFileCount + 1,
        plan: 'free',
        limit: FREE_PLAN_FILE_LIMIT,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const currentQuota = Number(qSnap.data().fileCount ?? 0);
    if (currentQuota >= FREE_PLAN_FILE_LIMIT || serverFileCount >= FREE_PLAN_FILE_LIMIT) {
      throw new Error('File limit reached – Upgrade your MediNova AI plan to upload more than 5 files.');
    }

    tx.update(quotaRef, {
      fileCount: currentQuota + 1,
      updatedAt: serverTimestamp(),
    });
  });

  const safeName = `${Date.now()}_${params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storagePath = `medicalFiles/${params.userId}/${safeName}`;
  const storageRef = ref(storage, storagePath);
  let uploadedToStorage = false;

  try {
    await uploadBytes(storageRef, params.file, { contentType: params.file.type });
    uploadedToStorage = true;
    const downloadURL = await getDownloadURL(storageRef);

    const payload = {
      userId: params.userId,
      title: params.title.trim().slice(0, 160),
      category: params.category,
      fileName: params.file.name.slice(0, 200),
      fileType: params.file.type,
      fileSize: params.file.size,
      storagePath,
      downloadURL,
      notes: (params.notes ?? '').trim().slice(0, 800),
      sharedWithDoctorIds: [] as string[],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const docRef = await addDoc(userFilesCollection(params.userId), payload);
    const nowMs = Date.now();
    return {
      id: docRef.id,
      ...payload,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
  } catch (err) {
    // Roll back reserved quota slot and remove any orphaned Storage object
    if (uploadedToStorage) {
      try {
        await deleteObject(storageRef);
      } catch {
        // Ignore Storage cleanup error
      }
    }
    await releaseFileQuotaSlot(params.userId);
    handleFirestoreError(err, OperationType.CREATE, `users/${params.userId}/files`);
  }
}

export async function renamePatientMedicalFile(
  userId: string,
  fileId: string,
  newTitle: string,
  notes?: string,
): Promise<void> {
  const cleanTitle = newTitle.trim().slice(0, 160);
  if (!cleanTitle) throw new Error('File title cannot be empty.');
  try {
    const updates: Record<string, unknown> = {
      title: cleanTitle,
      updatedAt: serverTimestamp(),
    };
    if (notes !== undefined) {
      updates.notes = notes.trim().slice(0, 800);
    }
    await updateDoc(userFileDoc(userId, fileId), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}/files/${fileId}`);
  }
}

export async function deletePatientMedicalFile(file: MedicalFile): Promise<void> {
  try {
    // Delete any active share links for this file first
    const sharedQ = query(
      collection(db, 'sharedMedicalRecords'),
      where('userId', '==', file.userId),
      where('fileId', '==', file.id),
    );
    const sharedSnap = await getDocs(sharedQ).catch(() => null);
    if (sharedSnap) {
      await Promise.all(sharedSnap.docs.map((s) => deleteDoc(s.ref)));
    }

    // Atomically verify ownership, delete file doc, and decrement fileQuota
    const fileRef = userFileDoc(file.userId, file.id);
    const quotaRef = userFileQuotaDoc(file.userId);
    await runTransaction(db, async (tx) => {
      const fSnap = await tx.get(fileRef);
      if (!fSnap.exists()) {
        throw new Error('This file no longer exists.');
      }
      if (fSnap.data().userId !== file.userId) {
        throw new Error('You do not have permission to delete this file.');
      }
      const qSnap = await tx.get(quotaRef);
      tx.delete(fileRef);
      if (qSnap.exists()) {
        const current = Number(qSnap.data().fileCount ?? 0);
        if (current > 0) {
          tx.update(quotaRef, {
            fileCount: Math.max(0, current - 1),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });

    try {
      await deleteObject(ref(storage, file.storagePath));
    } catch {
      // Storage object may already be removed
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${file.userId}/files/${file.id}`);
  }
}

// =====================================================================
// 2. MY NOTES — personalNotes
// =====================================================================

export async function getPersonalNotes(userId: string): Promise<PersonalNote[]> {
  try {
    const q = query(collection(db, 'personalNotes'), where('userId', '==', userId), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PersonalNote, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'personalNotes');
  }
}

export async function createPersonalNote(params: {
  userId: string;
  title: string;
  description: string;
  category: NoteCategory;
  followUpDate?: string;
}): Promise<PersonalNote> {
  const payload = {
    userId: params.userId,
    title: params.title.trim().slice(0, 160) || 'Untitled Note',
    description: params.description.slice(0, 8000),
    category: params.category,
    followUpDate: (params.followUpDate ?? '').slice(0, 20),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    const docRef = await addDoc(collection(db, 'personalNotes'), payload);
    const nowMs = Date.now();
    return {
      id: docRef.id,
      ...payload,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'personalNotes');
  }
}

export async function updatePersonalNote(params: {
  id: string;
  title: string;
  description: string;
  category: NoteCategory;
  followUpDate?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'personalNotes', params.id), {
      title: params.title.trim().slice(0, 160) || 'Untitled Note',
      description: params.description.slice(0, 8000),
      category: params.category,
      followUpDate: (params.followUpDate ?? '').slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `personalNotes/${params.id}`);
  }
}

export async function deletePersonalNote(noteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'personalNotes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `personalNotes/${noteId}`);
  }
}

// =====================================================================
// 3. TEAM MEMBERS & INVITATIONS — teamMembers, teamInvitations
// =====================================================================

export async function getPatientTeamMembers(userId: string): Promise<TeamMember[]> {
  try {
    const q = query(collection(db, 'teamMembers'), where('userId', '==', userId), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<TeamMember, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'teamMembers');
  }
}

export async function getPatientTeamInvitations(userId: string): Promise<TeamInvitation[]> {
  try {
    const q = query(collection(db, 'teamInvitations'), where('userId', '==', userId), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<TeamInvitation, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'teamInvitations');
  }
}

export async function getDoctorTeamInvitations(
  doctorId: string,
  doctorEmail?: string,
): Promise<TeamInvitation[]> {
  try {
    const byIdQ = query(
      collection(db, 'teamInvitations'),
      where('doctorId', '==', doctorId),
      limit(60),
    );
    const snapById = await getDocs(byIdQ);
    const map = new Map<string, TeamInvitation>();
    snapById.docs.forEach((d) => {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<TeamInvitation, 'id'>) });
    });

    if (doctorEmail) {
      const byEmailQ = query(
        collection(db, 'teamInvitations'),
        where('doctorEmail', '==', doctorEmail.trim().toLowerCase()),
        limit(60),
      );
      const snapByEmail = await getDocs(byEmailQ).catch(() => null);
      snapByEmail?.docs.forEach((d) => {
        if (!map.has(d.id)) {
          map.set(d.id, { id: d.id, ...(d.data() as Omit<TeamInvitation, 'id'>) });
        }
      });
    }

    return Array.from(map.values()).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'teamInvitations');
  }
}

export async function sendTeamInvitation(params: {
  userId: string;
  patientName: string;
  doctorId: string;
  doctorEmail: string;
  doctorName: string;
  specialization: string;
  qualification?: string;
  contactPhone?: string;
  clinicLocation?: string;
  message?: string;
}): Promise<{ invitation: TeamInvitation; member: TeamMember }> {
  const title = `${params.doctorName.trim()} — ${params.specialization.trim()}`.slice(0, 160);
  const invPayload = {
    userId: params.userId,
    patientName: params.patientName.trim().slice(0, 120),
    doctorId: params.doctorId.trim(),
    doctorEmail: params.doctorEmail.trim().toLowerCase().slice(0, 200),
    doctorName: params.doctorName.trim().slice(0, 120),
    specialization: params.specialization.trim().slice(0, 100),
    qualification: (params.qualification ?? '').trim().slice(0, 160),
    contactPhone: (params.contactPhone ?? '').trim().slice(0, 40),
    clinicLocation: (params.clinicLocation ?? '').trim().slice(0, 200),
    title,
    message: (params.message ?? '').trim().slice(0, 600),
    status: 'pending' as TeamInvitationStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const invRef = await addDoc(collection(db, 'teamInvitations'), invPayload);
    const memberRef = doc(db, 'teamMembers', invRef.id);
    const memberPayload = {
      userId: params.userId,
      doctorId: params.doctorId.trim(),
      title,
      doctorName: invPayload.doctorName,
      specialization: invPayload.specialization,
      qualification: invPayload.qualification,
      contactEmail: invPayload.doctorEmail,
      contactPhone: invPayload.contactPhone,
      clinicLocation: invPayload.clinicLocation,
      status: 'pending' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(memberRef, memberPayload);

    if (params.doctorId.trim()) {
      await createNotification(
        params.doctorId.trim(),
        'Care Team Invitation',
        `${params.patientName} invited you to join their MediNova AI healthcare team.`,
        'appointment',
      );
    }

    const nowMs = Date.now();
    return {
      invitation: { id: invRef.id, ...invPayload, createdAt: nowMs, updatedAt: nowMs },
      member: { id: memberRef.id, ...memberPayload, createdAt: nowMs, updatedAt: nowMs },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'teamInvitations');
  }
}

export async function respondToTeamInvitation(
  inv: TeamInvitation,
  decision: 'accepted' | 'rejected',
  responderDoctorId?: string,
): Promise<void> {
  try {
    const resolvedDoctorId = responderDoctorId || inv.doctorId;
    await updateDoc(doc(db, 'teamInvitations', inv.id), {
      status: decision,
      doctorId: resolvedDoctorId,
      updatedAt: serverTimestamp(),
    });

    // Keep linked teamMembers record synchronized when the patient owns the update or doctor accepts
    try {
      await updateDoc(doc(db, 'teamMembers', inv.id), {
        status: decision === 'accepted' ? 'active' : 'rejected',
        doctorId: resolvedDoctorId,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal if doc already removed
    }

    if (inv.userId) {
      await createNotification(
        inv.userId,
        decision === 'accepted' ? 'Care Team Invitation Accepted' : 'Care Team Invitation Declined',
        `Dr. ${inv.doctorName} ${decision} your healthcare team invitation.`,
        'system',
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `teamInvitations/${inv.id}`);
  }
}

export async function removeTeamMember(member: TeamMember): Promise<void> {
  try {
    // Revoke any sharedMedicalRecords granted to this doctor
    if (member.doctorId) {
      const sharesQ = query(
        collection(db, 'sharedMedicalRecords'),
        where('userId', '==', member.userId),
        where('doctorId', '==', member.doctorId),
      );
      const sharesSnap = await getDocs(sharesQ).catch(() => null);
      if (sharesSnap) {
        await Promise.all(
          sharesSnap.docs.map(async (s) => {
            const shareData = s.data() as SharedMedicalRecord;
            await deleteDoc(s.ref);
            try {
              await updateDoc(userFileDoc(member.userId, shareData.fileId), {
                sharedWithDoctorIds: arrayRemove(member.doctorId),
                updatedAt: serverTimestamp(),
              });
            } catch {
              // File might already be removed
            }
          }),
        );
      }
    }

    await deleteDoc(doc(db, 'teamMembers', member.id));
    try {
      await deleteDoc(doc(db, 'teamInvitations', member.id));
    } catch {
      // Invitation might not exist
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `teamMembers/${member.id}`);
  }
}

// =====================================================================
// 4. SHARED MEDICAL RECORDS — sharedMedicalRecords
// =====================================================================

export function buildSharedRecordId(fileId: string, doctorId: string): string {
  return `${fileId}_${doctorId}`;
}

export async function getPatientSharedRecords(userId: string): Promise<SharedMedicalRecord[]> {
  try {
    const q = query(
      collection(db, 'sharedMedicalRecords'),
      where('userId', '==', userId),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SharedMedicalRecord, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sharedMedicalRecords');
  }
}

export async function getDoctorSharedMedicalFiles(doctorId: string): Promise<SharedMedicalRecord[]> {
  try {
    const q = query(
      collection(db, 'sharedMedicalRecords'),
      where('doctorId', '==', doctorId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SharedMedicalRecord, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sharedMedicalRecords');
  }
}

export async function shareMedicalFileWithDoctor(params: {
  file: MedicalFile;
  doctorId: string;
  doctorName: string;
  consentGranted: boolean;
}): Promise<SharedMedicalRecord> {
  if (!params.consentGranted) {
    throw new Error('Explicit patient consent is required before sharing medical documents.');
  }
  if (!params.doctorId.trim()) {
    throw new Error('This team member must be linked to a registered doctor account to receive files.');
  }

  const shareId = buildSharedRecordId(params.file.id, params.doctorId);
  const payload = {
    userId: params.file.userId,
    fileId: params.file.id,
    title: params.file.title,
    fileName: params.file.fileName,
    fileType: params.file.fileType,
    fileSize: params.file.fileSize,
    category: params.file.category,
    downloadURL: params.file.downloadURL,
    doctorId: params.doctorId,
    doctorName: params.doctorName,
    consentGranted: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'sharedMedicalRecords', shareId), payload);
    await updateDoc(userFileDoc(params.file.userId, params.file.id), {
      sharedWithDoctorIds: arrayUnion(params.doctorId),
      updatedAt: serverTimestamp(),
    });
    await createNotification(
      params.doctorId,
      'Medical Document Shared',
      `A patient granted you permission to review "${params.file.title}".`,
      'record',
    );
    const nowMs = Date.now();
    return {
      id: shareId,
      ...payload,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sharedMedicalRecords/${shareId}`);
  }
}

export async function revokeSharedMedicalFile(
  share: Pick<SharedMedicalRecord, 'id' | 'userId' | 'fileId' | 'doctorId'>,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sharedMedicalRecords', share.id));
    try {
      await updateDoc(userFileDoc(share.userId, share.fileId), {
        sharedWithDoctorIds: arrayRemove(share.doctorId),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Source file may already be deleted
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sharedMedicalRecords/${share.id}`);
  }
}
