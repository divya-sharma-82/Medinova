import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  FileUp,
  FolderOpen,
  Loader2,
  NotebookPen,
  Pill,
  RefreshCw,
  Share2,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  cancelAppointmentTransaction,
  deleteMedicalRecord,
  formatTimestampDate,
  getBookedSlotsForDoctorDate,
  getPatientAppointments,
  getPatientPrescriptions,
  getPatientProfile,
  getPatientRecords,
  getUserNotifications,
  getUserReminders,
  getVerifiedDoctors,
  markNotificationRead,
  rescheduleAppointmentTransaction,
  savePatientProfile,
  toggleRecordShare,
  uploadMedicalRecord,
} from '../services/firestoreService';
import {
  DEFAULT_TIME_SLOTS,
  type AppNotification,
  type Appointment,
  type AppView,
  type DoctorProfile,
  type MedicalFile,
  type MedicalRecord,
  type PatientProfile,
  type PersonalNote,
  type Prescription,
  type RecordCategory,
  type SharedMedicalRecord,
  type TeamInvitation,
  type TeamMember,
} from '../types/medinova';
import {
  getPatientMedicalFiles,
  getPatientSharedRecords,
  getPatientTeamInvitations,
  getPatientTeamMembers,
  getPersonalNotes,
} from '../services/patientWorkspaceService';
import { MyFilesSection } from '../components/patient/MyFilesSection';
import { MyNotesSection } from '../components/patient/MyNotesSection';
import { TeamMembersSection } from '../components/patient/TeamMembersSection';

type PatientTab =
  | 'overview'
  | 'appointments'
  | 'files'
  | 'notes'
  | 'team'
  | 'records'
  | 'prescriptions'
  | 'notifications'
  | 'profile';

interface PatientDashboardProps {
  onNavigate: (view: AppView) => void;
}

const RECORD_CATEGORIES: Array<{ value: RecordCategory; label: string }> = [
  { value: 'lab-report', label: 'Lab Report' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'imaging', label: 'Imaging / Scan' },
  { value: 'discharge-summary', label: 'Discharge Summary' },
  { value: 'other', label: 'Other Document' },
];

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusClasses(status: Appointment['status']): string {
  switch (status) {
    case 'confirmed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25';
    case 'completed':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/25';
    case 'cancelled':
    case 'rejected':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25';
  }
}

export const PatientDashboard: React.FC<PatientDashboardProps> = ({ onNavigate }) => {
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const uid = firebaseUser?.uid ?? '';

  const [tab, setTab] = useState<PatientTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [verifiedDoctors, setVerifiedDoctors] = useState<DoctorProfile[]>([]);
  const [reminderCount, setReminderCount] = useState(0);

  // New Patient Dashboard workspace states
  const [medicalFiles, setMedicalFiles] = useState<MedicalFile[]>([]);
  const [personalNotes, setPersonalNotes] = useState<PersonalNote[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamInvitations, setTeamInvitations] = useState<TeamInvitation[]>([]);
  const [sharedFiles, setSharedFiles] = useState<SharedMedicalRecord[]>([]);

  // Profile form state
  const [patientForm, setPatientForm] = useState<PatientProfile>({
    uid,
    fullName: profile?.displayName ?? '',
    dateOfBirth: '',
    gender: '',
    bloodGroup: '',
    allergies: '',
    chronicConditions: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Reschedule state
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(getTodayIso());
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [busyApptId, setBusyApptId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  // Upload record state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [recordTitle, setRecordTitle] = useState('');
  const [recordCategory, setRecordCategory] = useState<RecordCategory>('lab-report');
  const [recordNotes, setRecordNotes] = useState('');
  const [recordFile, setRecordFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [shareRecordId, setShareRecordId] = useState<string | null>(null);
  const [confirmDeleteRecordId, setConfirmDeleteRecordId] = useState<string | null>(null);
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    setError(null);
    try {
      const [appts, recs, rxs, notifs, docs, patProf, reminders] = await Promise.all([
        getPatientAppointments(uid),
        getPatientRecords(uid),
        getPatientPrescriptions(uid),
        getUserNotifications(uid),
        getVerifiedDoctors(),
        getPatientProfile(uid),
        getUserReminders(uid),
      ]);
      setAppointments(appts);
      setRecords(recs);
      setPrescriptions(rxs);
      setNotifications(notifs);
      setVerifiedDoctors(docs);
      setReminderCount(reminders.length);
      if (patProf) {
        setPatientForm({ ...patProf, uid });
      } else {
        setPatientForm((prev) => ({
          ...prev,
          uid,
          fullName: prev.fullName || profile?.displayName || firebaseUser?.displayName || '',
        }));
      }

      // Load My Files, My Notes, and Team Members collections without blocking legacy tabs
      const [filesRes, notesRes, membersRes, invitesRes, sharesRes] = await Promise.allSettled([
        getPatientMedicalFiles(uid),
        getPersonalNotes(uid),
        getPatientTeamMembers(uid),
        getPatientTeamInvitations(uid),
        getPatientSharedRecords(uid),
      ]);
      if (filesRes.status === 'fulfilled') setMedicalFiles(filesRes.value);
      if (notesRes.status === 'fulfilled') setPersonalNotes(notesRes.value);
      if (membersRes.status === 'fulfilled') setTeamMembers(membersRes.value);
      if (invitesRes.status === 'fulfilled') setTeamInvitations(invitesRes.value);
      if (sharesRes.status === 'fulfilled') setSharedFiles(sharesRes.value);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your dashboard records right now.');
    } finally {
      setLoading(false);
    }
  }, [uid, profile?.displayName, firebaseUser?.displayName]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate) return;
    void getBookedSlotsForDoctorDate(rescheduleTarget.doctorId, rescheduleDate).then((slots) => {
      setBookedSlots(slots);
      setRescheduleSlot('');
    });
  }, [rescheduleTarget, rescheduleDate]);

  const upcomingAppointments = useMemo(() => {
    const today = getTodayIso();
    return appointments.filter(
      (a) => (a.status === 'pending' || a.status === 'confirmed') && a.date >= today,
    );
  }, [appointments]);

  const pastAppointments = useMemo(() => {
    const today = getTodayIso();
    return appointments.filter(
      (a) =>
        a.status === 'completed' ||
        a.status === 'cancelled' ||
        a.status === 'rejected' ||
        a.date < today,
    );
  }, [appointments]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleCancelAppointment = async (appt: Appointment) => {
    setBusyApptId(appt.id);
    setError(null);
    try {
      await cancelAppointmentTransaction(appt);
      setAppointments((prev) =>
        prev.map((item) => (item.id === appt.id ? { ...item, status: 'cancelled' } : item)),
      );
      setConfirmCancelId(null);
      flashNotice('Appointment cancelled and time slot released.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel appointment.');
    } finally {
      setBusyApptId(null);
    }
  };

  const handleRescheduleSubmit = async () => {
    if (!rescheduleTarget || !rescheduleDate || !rescheduleSlot) return;
    setBusyApptId(rescheduleTarget.id);
    setError(null);
    try {
      await rescheduleAppointmentTransaction(rescheduleTarget, rescheduleDate, rescheduleSlot);
      setAppointments((prev) =>
        prev.map((item) =>
          item.id === rescheduleTarget.id
            ? { ...item, date: rescheduleDate, timeSlot: rescheduleSlot, status: 'pending' }
            : item,
        ),
      );
      setRescheduleTarget(null);
      setRescheduleSlot('');
      flashNotice('Appointment reschedule request sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reschedule appointment.');
    } finally {
      setBusyApptId(null);
    }
  };

  const handleRecordUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordFile || !recordTitle.trim()) {
      setError('Please enter a record title and select a PDF, JPG, or PNG file.');
      return;
    }
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(recordFile.type)) {
      setError('Only PDF, JPG, and PNG files are supported.');
      return;
    }
    if (recordFile.size > 10 * 1024 * 1024) {
      setError('File size must be under 10 MB.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const created = await uploadMedicalRecord({
        patientId: uid,
        title: recordTitle.trim(),
        category: recordCategory,
        notes: recordNotes.trim(),
        file: recordFile,
      });
      setRecords((prev) => [created, ...prev]);
      setRecordTitle('');
      setRecordNotes('');
      setRecordFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      flashNotice('Medical record uploaded securely.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload medical record.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteRecord = async (record: MedicalRecord) => {
    setBusyRecordId(record.id);
    setError(null);
    try {
      await deleteMedicalRecord(record);
      setRecords((prev) => prev.filter((r) => r.id !== record.id));
      setConfirmDeleteRecordId(null);
      flashNotice('Medical record removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete record.');
    } finally {
      setBusyRecordId(null);
    }
  };

  const handleToggleShare = async (record: MedicalRecord, doctorId: string) => {
    const isShared = record.sharedWithDoctorIds.includes(doctorId);
    setBusyRecordId(record.id);
    setError(null);
    try {
      await toggleRecordShare(record.id, doctorId, !isShared);
      setRecords((prev) =>
        prev.map((r) =>
          r.id === record.id
            ? {
                ...r,
                sharedWithDoctorIds: !isShared
                  ? [...r.sharedWithDoctorIds, doctorId]
                  : r.sharedWithDoctorIds.filter((id) => id !== doctorId),
              }
            : r,
        ),
      );
      flashNotice(!isShared ? 'Record shared with selected doctor.' : 'Doctor access revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update sharing permissions.');
    } finally {
      setBusyRecordId(null);
    }
  };

  const handleMarkRead = async (notifId: string) => {
    try {
      await markNotificationRead(notifId);
      setNotifications((prev) => prev.map((n) => (n.id === notifId ? { ...n, read: true } : n)));
    } catch {
      // Non-blocking
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientForm.fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    setSavingProfile(true);
    setError(null);
    try {
      await savePatientProfile({ ...patientForm, uid, fullName: patientForm.fullName.trim() });
      await refreshProfile();
      flashNotice('Patient profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const TABS: Array<{ key: PatientTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }> = [
    { key: 'overview', label: 'Overview', icon: ClipboardList },
    { key: 'appointments', label: 'Appointments', icon: Calendar, badge: upcomingAppointments.length || undefined },
    { key: 'files', label: 'My Files', icon: FolderOpen, badge: medicalFiles.length || undefined },
    { key: 'notes', label: 'My Notes', icon: NotebookPen, badge: personalNotes.length || undefined },
    { key: 'team', label: 'Team Members', icon: Users, badge: teamMembers.length || undefined },
    { key: 'records', label: 'Medical Records', icon: FileText },
    { key: 'prescriptions', label: 'Prescriptions', icon: Pill },
    { key: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount || undefined },
    { key: 'profile', label: 'Profile', icon: User },
  ];

  const doctorRescheduleSlots = useMemo(() => {
    const docMatch = verifiedDoctors.find((d) => d.uid === rescheduleTarget?.doctorId);
    return docMatch?.availableSlots?.length ? docMatch.availableSlots : DEFAULT_TIME_SLOTS;
  }, [verifiedDoctors, rescheduleTarget]);

  return (
    <div className="space-y-6">
      {/* Header Welcome */}
      <div className="medi-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-teal-300">
            Patient Portal
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
            Welcome back, {patientForm.fullName || profile?.displayName || 'Patient'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300/80">
            Manage upcoming visits, medical records, prescriptions, and your personal health profile.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-400/50 dark:border-white/12 dark:bg-white/5 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('appointments')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-blue-600 hover:to-teal-500"
          >
            <Calendar className="h-3.5 w-3.5" />
            Book Appointment
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200/80 pb-3 dark:border-white/10">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-blue-700 text-white shadow-sm dark:bg-teal-500/20 dark:text-teal-200 dark:border dark:border-teal-400/30'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
              {item.badge !== undefined && (
                <span className="rounded-md bg-white/20 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Alerts */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="medi-card flex items-center justify-center gap-3 p-12 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600 dark:text-teal-300" />
          Loading your health dashboard...
        </div>
      ) : (
        <>
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Upcoming Visits', value: upcomingAppointments.length, note: 'Scheduled or pending' },
                  { label: 'Medical Records', value: records.length, note: 'Stored in vault' },
                  { label: 'Prescriptions', value: prescriptions.length, note: 'Issued by doctors' },
                  { label: 'Medicine Reminders', value: reminderCount, note: 'Synced in Wellness' },
                ].map((stat) => (
                  <div key={stat.label} className="medi-card p-5">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
                    <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {stat.value}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{stat.note}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setTab('files')}
                  className="medi-card flex items-center justify-between p-5 text-left transition hover:border-blue-400/60"
                >
                  <div>
                    <p className="text-xs font-semibold text-blue-700 dark:text-teal-300">My Files</p>
                    <p className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {medicalFiles.length} document{medicalFiles.length === 1 ? '' : 's'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Upload, preview &amp; share reports</p>
                  </div>
                  <FolderOpen className="h-7 w-7 text-blue-600/80 dark:text-teal-300/80" />
                </button>
                <button
                  type="button"
                  onClick={() => setTab('notes')}
                  className="medi-card flex items-center justify-between p-5 text-left transition hover:border-blue-400/60"
                >
                  <div>
                    <p className="text-xs font-semibold text-blue-700 dark:text-teal-300">My Notes</p>
                    <p className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {personalNotes.length} note{personalNotes.length === 1 ? '' : 's'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Auto-saved private observations</p>
                  </div>
                  <NotebookPen className="h-7 w-7 text-blue-600/80 dark:text-teal-300/80" />
                </button>
                <button
                  type="button"
                  onClick={() => setTab('team')}
                  className="medi-card flex items-center justify-between p-5 text-left transition hover:border-blue-400/60"
                >
                  <div>
                    <p className="text-xs font-semibold text-blue-700 dark:text-teal-300">Team Members</p>
                    <p className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {teamMembers.length} doctor{teamMembers.length === 1 ? '' : 's'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Manage care team &amp; invitations</p>
                  </div>
                  <Users className="h-7 w-7 text-blue-600/80 dark:text-teal-300/80" />
                </button>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="medi-card p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Next Upcoming Visits
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('appointments')}
                      className="text-xs font-semibold text-blue-700 hover:underline dark:text-teal-300"
                    >
                      View all
                    </button>
                  </div>
                  {upcomingAppointments.length === 0 ? (
                    <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-white/12">
                      <p className="text-sm text-slate-600 dark:text-slate-300">No upcoming appointments yet.</p>
                      <button
                        type="button"
                        onClick={() => onNavigate('appointments')}
                        className="mt-3 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-600"
                      >
                        Find a Verified Doctor
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 divide-y divide-slate-200/70 dark:divide-white/10">
                      {upcomingAppointments.slice(0, 3).map((appt) => (
                        <div key={appt.id} className="flex items-center justify-between py-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              Dr. {appt.doctorName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {appt.specialization} · {appt.date} at {appt.timeSlot}
                            </p>
                          </div>
                          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusClasses(appt.status)}`}>
                            {appt.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="medi-card p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Medical History Snapshot
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('profile')}
                      className="text-xs font-semibold text-blue-700 hover:underline dark:text-teal-300"
                    >
                      Edit profile
                    </button>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Blood Group</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {patientForm.bloodGroup || 'Not added'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Gender</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {patientForm.gender || 'Not added'}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Known Allergies</dt>
                      <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                        {patientForm.allergies || 'None recorded'}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Chronic Conditions</dt>
                      <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                        {patientForm.chronicConditions || 'None recorded'}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('assistant')}
                      className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:border-teal-400/30 dark:bg-teal-500/10 dark:text-teal-200"
                    >
                      Open AI Health Assistant
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('wellness')}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-white/12 dark:bg-white/5 dark:text-slate-200"
                    >
                      Open Wellness Tools
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* APPOINTMENTS */}
          {tab === 'appointments' && (
            <div className="space-y-6">
              {rescheduleTarget && (
                <div className="medi-card border-blue-300/60 p-6 dark:border-teal-400/35">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Reschedule with Dr. {rescheduleTarget.doctorName}
                  </h3>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        New Date
                      </label>
                      <input
                        type="date"
                        min={getTodayIso()}
                        value={rescheduleDate}
                        onChange={(e) => setRescheduleDate(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Select Available Time Slot
                      </label>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {doctorRescheduleSlots.map((slot) => {
                          const occupied = bookedSlots.includes(slot);
                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={occupied}
                              onClick={() => setRescheduleSlot(slot)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                                occupied
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-white/8 dark:bg-white/5 dark:text-slate-500'
                                  : rescheduleSlot === slot
                                    ? 'border-blue-600 bg-blue-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-white/12 dark:bg-white/5 dark:text-slate-200'
                              }`}
                            >
                              {slot}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 flex gap-2.5">
                    <button
                      type="button"
                      disabled={!rescheduleSlot || busyApptId === rescheduleTarget.id}
                      onClick={() => void handleRescheduleSubmit()}
                      className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Confirm New Slot
                    </button>
                    <button
                      type="button"
                      onClick={() => setRescheduleTarget(null)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-white/12 dark:text-slate-200"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Upcoming Appointments ({upcomingAppointments.length})
                </h2>
                {upcomingAppointments.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                    No upcoming appointments scheduled.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {upcomingAppointments.map((appt) => (
                      <div
                        key={appt.id}
                        className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/80 p-4 sm:flex-row sm:items-center dark:border-white/10"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              Dr. {appt.doctorName}
                            </p>
                            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusClasses(appt.status)}`}>
                              {appt.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {appt.specialization} · {appt.date} at {appt.timeSlot}
                          </p>
                          {appt.reason && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Reason: {appt.reason}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleTarget(appt);
                              setRescheduleDate(appt.date >= getTodayIso() ? appt.date : getTodayIso());
                            }}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-400 dark:border-white/12 dark:text-slate-200"
                          >
                            Reschedule
                          </button>
                          {confirmCancelId === appt.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyApptId === appt.id}
                                onClick={() => void handleCancelAppointment(appt)}
                                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                              >
                                Confirm Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 dark:border-white/12 dark:text-slate-300"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(appt.id)}
                              className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-400/25 dark:text-rose-300 dark:hover:bg-rose-500/10"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Appointment History ({pastAppointments.length})
                </h2>
                {pastAppointments.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                    Past consultations will appear here.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {pastAppointments.map((appt) => (
                      <div
                        key={appt.id}
                        className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              Dr. {appt.doctorName} · {appt.specialization}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {appt.date} at {appt.timeSlot}
                            </p>
                          </div>
                          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusClasses(appt.status)}`}>
                            {appt.status}
                          </span>
                        </div>
                        {appt.consultationNotes && (
                          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-white/5 dark:text-slate-200">
                            <span className="font-semibold">Doctor Notes: </span>
                            {appt.consultationNotes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MEDICAL RECORDS */}
          {tab === 'records' && (
            <div className="space-y-6">
              <form onSubmit={(e) => void handleRecordUpload(e)} className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Upload Medical Report
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Accepted formats: PDF, JPG, PNG (max 10 MB). Stored privately in your Firebase vault.
                </p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Report Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={recordTitle}
                      onChange={(e) => setRecordTitle(e.target.value)}
                      placeholder="e.g. Complete Blood Count (CBC)"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Category
                    </label>
                    <select
                      value={recordCategory}
                      onChange={(e) => setRecordCategory(e.target.value as RecordCategory)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    >
                      {RECORD_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      File (PDF / JPG / PNG) *
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => setRecordFile(e.target.files?.[0] ?? null)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 dark:border-white/12 dark:bg-[#0b1633] dark:text-slate-200 dark:file:bg-teal-500/20 dark:file:text-teal-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Notes (optional)
                    </label>
                    <input
                      type="text"
                      value={recordNotes}
                      onChange={(e) => setRecordNotes(e.target.value)}
                      placeholder="Clinic or test context"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={uploading}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-60"
                >
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
                  {uploading ? 'Uploading...' : 'Upload Record'}
                </button>
              </form>

              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Your Uploaded Records ({records.length})
                </h2>
                {records.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                    No medical reports uploaded yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {records.map((rec) => (
                      <div key={rec.id} className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{rec.title}</p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {rec.category} · {rec.fileName} ({formatFileSize(rec.fileSize)}) ·{' '}
                              {formatTimestampDate(rec.createdAt)}
                            </p>
                            {rec.notes && (
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{rec.notes}</p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {isSafeHttpUrl(rec.downloadURL) && (
                              <a
                                href={rec.downloadURL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-400 dark:border-white/12 dark:text-slate-200"
                              >
                                <Download className="h-3.5 w-3.5" />
                                View
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setShareRecordId((curr) => (curr === rec.id ? null : rec.id))}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-teal-200"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                              Share ({rec.sharedWithDoctorIds.length})
                            </button>
                            {confirmDeleteRecordId === rec.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyRecordId === rec.id}
                                  onClick={() => void handleDeleteRecord(rec)}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRecordId(null)}
                                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-white/12"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                aria-label="Delete record"
                                onClick={() => setConfirmDeleteRecordId(rec.id)}
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-400/25 dark:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {shareRecordId === rec.id && (
                          <div className="mt-3 rounded-xl border border-slate-200/70 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
                            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                              Toggle doctor access for this report:
                            </p>
                            {verifiedDoctors.length === 0 ? (
                              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                                No verified doctors are available yet.
                              </p>
                            ) : (
                              <div className="mt-2 flex flex-wrap gap-2">
                                {verifiedDoctors.map((docItem) => {
                                  const shared = rec.sharedWithDoctorIds.includes(docItem.uid);
                                  return (
                                    <button
                                      key={docItem.uid}
                                      type="button"
                                      disabled={busyRecordId === rec.id}
                                      onClick={() => void handleToggleShare(rec, docItem.uid)}
                                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                                        shared
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200'
                                          : 'border-slate-200 bg-white text-slate-700 dark:border-white/12 dark:bg-white/5 dark:text-slate-300'
                                      }`}
                                    >
                                      {shared ? 'Shared · ' : '+ '}Dr. {docItem.fullName} ({docItem.specialization})
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PRESCRIPTIONS */}
          {tab === 'prescriptions' && (
            <div className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Prescriptions ({prescriptions.length})
              </h2>
              {prescriptions.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                  No prescriptions have been issued yet.
                </p>
              ) : (
                <div className="mt-4 space-y-4">
                  {prescriptions.map((rx) => (
                    <div key={rx.id} className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Issued by Dr. {rx.doctorName}
                        </p>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {formatTimestampDate(rx.createdAt)}
                        </span>
                      </div>
                      {rx.diagnosisNote && (
                        <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
                          <span className="font-semibold">Clinical Note:</span> {rx.diagnosisNote}
                        </p>
                      )}
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                            <tr>
                              <th className="py-2 pr-3 font-medium">Medication</th>
                              <th className="py-2 pr-3 font-medium">Dosage</th>
                              <th className="py-2 pr-3 font-medium">Frequency</th>
                              <th className="py-2 font-medium">Duration</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                            {rx.medications.map((med, i) => (
                              <tr key={`${rx.id}-${i}`} className="text-slate-800 dark:text-slate-200">
                                <td className="py-2 pr-3 font-medium">{med.name}</td>
                                <td className="py-2 pr-3">{med.dosage}</td>
                                <td className="py-2 pr-3">{med.frequency}</td>
                                <td className="py-2">{med.duration}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {rx.instructions && (
                        <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">
                          <span className="font-semibold">Instructions:</span> {rx.instructions}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* NOTIFICATIONS */}
          {tab === 'notifications' && (
            <div className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Notifications ({notifications.length})
              </h2>
              {notifications.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">You are all caught up.</p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`flex items-start justify-between gap-4 rounded-xl border p-4 ${
                        n.read
                          ? 'border-slate-200/70 bg-white dark:border-white/10 dark:bg-transparent'
                          : 'border-blue-200 bg-blue-50/70 dark:border-teal-400/30 dark:bg-teal-500/10'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                        <p className="mt-1 text-[11px] text-slate-400">{formatTimestampDate(n.createdAt)}</p>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(n.id)}
                          className="shrink-0 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:border-white/15 dark:bg-white/10 dark:text-teal-200"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE */}
          {tab === 'profile' && (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Patient Profile &amp; Medical Details
              </h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={patientForm.fullName}
                    onChange={(e) => setPatientForm((p) => ({ ...p, fullName: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Date of Birth</label>
                  <input
                    type="date"
                    value={patientForm.dateOfBirth ?? ''}
                    onChange={(e) => setPatientForm((p) => ({ ...p, dateOfBirth: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Gender</label>
                  <select
                    value={patientForm.gender ?? ''}
                    onChange={(e) => setPatientForm((p) => ({ ...p, gender: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  >
                    <option value="">Select</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Non-binary">Non-binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Blood Group</label>
                  <select
                    value={patientForm.bloodGroup ?? ''}
                    onChange={(e) => setPatientForm((p) => ({ ...p, bloodGroup: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  >
                    <option value="">Select</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Known Allergies</label>
                  <textarea
                    rows={2}
                    value={patientForm.allergies ?? ''}
                    onChange={(e) => setPatientForm((p) => ({ ...p, allergies: e.target.value }))}
                    placeholder="Medications, food, environmental allergies..."
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Chronic Conditions</label>
                  <textarea
                    rows={2}
                    value={patientForm.chronicConditions ?? ''}
                    onChange={(e) => setPatientForm((p) => ({ ...p, chronicConditions: e.target.value }))}
                    placeholder="e.g. Hypertension, asthma, diabetes..."
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Emergency Contact Name</label>
                  <input
                    type="text"
                    value={patientForm.emergencyContactName ?? ''}
                    onChange={(e) => setPatientForm((p) => ({ ...p, emergencyContactName: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Emergency Contact Phone</label>
                  <input
                    type="tel"
                    value={patientForm.emergencyContactPhone ?? ''}
                    onChange={(e) => setPatientForm((p) => ({ ...p, emergencyContactPhone: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Profile
              </button>
            </form>
          )}

          {/* MY FILES */}
          {tab === 'files' && (
            <MyFilesSection
              userId={uid}
              files={medicalFiles}
              teamMembers={teamMembers}
              sharedRecords={sharedFiles}
              loading={loading}
              onFilesChange={setMedicalFiles}
              onSharedRecordsChange={setSharedFiles}
            />
          )}

          {/* MY NOTES */}
          {tab === 'notes' && (
            <MyNotesSection
              userId={uid}
              notes={personalNotes}
              loading={loading}
              onNotesChange={setPersonalNotes}
            />
          )}

          {/* TEAM MEMBERS */}
          {tab === 'team' && (
            <TeamMembersSection
              userId={uid}
              patientName={patientForm.fullName || profile?.displayName || firebaseUser?.displayName || 'Patient'}
              verifiedDoctors={verifiedDoctors}
              teamMembers={teamMembers}
              invitations={teamInvitations}
              files={medicalFiles}
              sharedRecords={sharedFiles}
              loading={loading}
              onTeamMembersChange={setTeamMembers}
              onInvitationsChange={setTeamInvitations}
              onSharedRecordsChange={setSharedFiles}
              onFilesChange={setMedicalFiles}
            />
          )}
        </>
      )}
    </div>
  );
};
