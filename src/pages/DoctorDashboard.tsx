import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Pill,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createPrescription,
  formatTimestampDate,
  getDoctorAppointments,
  getDoctorPrescriptions,
  getDoctorProfile,
  getRecordsSharedWithDoctor,
  getUserNotifications,
  markNotificationRead,
  saveDoctorProfile,
  updateAppointmentByDoctor,
} from '../services/firestoreService';
import {
  DEFAULT_DAYS,
  DEFAULT_TIME_SLOTS,
  SPECIALIZATIONS,
  type AppNotification,
  type Appointment,
  type DoctorProfile,
  type MedicalRecord,
  type Prescription,
  type PrescriptionMedication,
  type SharedMedicalRecord,
  type TeamInvitation,
} from '../types/medinova';
import {
  formatBytes,
  getDoctorSharedMedicalFiles,
  getDoctorTeamInvitations,
  respondToTeamInvitation,
} from '../services/patientWorkspaceService';

type DoctorTab = 'appointments' | 'records' | 'prescriptions' | 'notifications' | 'profile';

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const DoctorDashboard: React.FC = () => {
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const uid = firebaseUser?.uid ?? '';

  const [tab, setTab] = useState<DoctorTab>('appointments');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [doctorProfile, setDoctorProfile] = useState<DoctorProfile>({
    uid,
    fullName: profile?.displayName ?? '',
    email: profile?.email ?? '',
    specialization: SPECIALIZATIONS[0],
    qualification: '',
    experienceYears: 0,
    licenseNumber: '',
    bio: '',
    consultationFee: 0,
    clinicLocation: '',
    verificationStatus: 'pending',
    availableDays: DEFAULT_DAYS,
    availableSlots: DEFAULT_TIME_SLOTS,
  });

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [sharedRecords, setSharedRecords] = useState<MedicalRecord[]>([]);
  const [sharedFiles, setSharedFiles] = useState<SharedMedicalRecord[]>([]);
  const [teamInvitations, setTeamInvitations] = useState<TeamInvitation[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [busyApptId, setBusyApptId] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Prescription form
  const [rxApptId, setRxApptId] = useState('');
  const [rxDiagnosisNote, setRxDiagnosisNote] = useState('');
  const [rxInstructions, setRxInstructions] = useState('');
  const [rxMeds, setRxMeds] = useState<PrescriptionMedication[]>([
    { name: '', dosage: '', frequency: '', duration: '' },
  ]);
  const [creatingRx, setCreatingRx] = useState(false);

  const loadAll = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    setError(null);
    try {
      const [docProf, appts, recs, rxs, notifs] = await Promise.all([
        getDoctorProfile(uid),
        getDoctorAppointments(uid),
        getRecordsSharedWithDoctor(uid),
        getDoctorPrescriptions(uid),
        getUserNotifications(uid),
      ]);
      if (docProf) {
        setDoctorProfile({ ...docProf, uid });
      }
      setAppointments(appts);
      setSharedRecords(recs);
      setPrescriptions(rxs);
      setNotifications(notifs);
      const initialNotes: Record<string, string> = {};
      appts.forEach((a) => {
        initialNotes[a.id] = a.consultationNotes ?? '';
      });
      setNotesDrafts(initialNotes);

      const [invRes, fileRes] = await Promise.allSettled([
        getDoctorTeamInvitations(uid, profile?.email || docProf?.email),
        getDoctorSharedMedicalFiles(uid),
      ]);
      if (invRes.status === 'fulfilled') setTeamInvitations(invRes.value);
      if (fileRes.status === 'fulfilled') setSharedFiles(fileRes.value);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load doctor dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const isVerified = doctorProfile.verificationStatus === 'verified';
  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const groupedByDate = useMemo(() => {
    const groups: Record<string, Appointment[]> = {};
    appointments.forEach((a) => {
      if (!groups[a.date]) groups[a.date] = [];
      groups[a.date].push(a);
    });
    return Object.entries(groups).sort(([a], [b]) => b.localeCompare(a));
  }, [appointments]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleStatusUpdate = async (appt: Appointment, status: Appointment['status']) => {
    if (!isVerified && (status === 'confirmed' || status === 'completed')) {
      setError('Only verified doctors can confirm or complete patient appointments.');
      return;
    }
    setBusyApptId(appt.id);
    setError(null);
    try {
      const notes = notesDrafts[appt.id] ?? appt.consultationNotes ?? '';
      await updateAppointmentByDoctor(appt, status, notes);
      setAppointments((prev) =>
        prev.map((a) => (a.id === appt.id ? { ...a, status, consultationNotes: notes } : a)),
      );
      flashNotice(`Appointment marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update appointment.');
    } finally {
      setBusyApptId(null);
    }
  };

  const handleSaveNotes = async (appt: Appointment) => {
    setBusyApptId(appt.id);
    setError(null);
    try {
      const notes = notesDrafts[appt.id] ?? '';
      await updateAppointmentByDoctor(appt, appt.status, notes);
      setAppointments((prev) =>
        prev.map((a) => (a.id === appt.id ? { ...a, consultationNotes: notes } : a)),
      );
      flashNotice('Consultation notes saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save notes.');
    } finally {
      setBusyApptId(null);
    }
  };

  const handleCreatePrescription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerified) {
      setError('Your account must be verified by an administrator before issuing prescriptions.');
      return;
    }
    const targetAppt = appointments.find((a) => a.id === rxApptId);
    if (!targetAppt) {
      setError('Please select a patient appointment first.');
      return;
    }
    const validMeds = rxMeds.filter((m) => m.name.trim() && m.dosage.trim());
    if (validMeds.length === 0) {
      setError('Add at least one medication with name and dosage.');
      return;
    }
    setCreatingRx(true);
    setError(null);
    try {
      await createPrescription({
        patientId: targetAppt.patientId,
        patientName: targetAppt.patientName,
        doctorId: uid,
        doctorName: doctorProfile.fullName || profile?.displayName || 'Doctor',
        appointmentId: targetAppt.id,
        diagnosisNote: rxDiagnosisNote.trim(),
        medications: validMeds,
        instructions: rxInstructions.trim(),
      });
      const updated = await getDoctorPrescriptions(uid);
      setPrescriptions(updated);
      setRxApptId('');
      setRxDiagnosisNote('');
      setRxInstructions('');
      setRxMeds([{ name: '', dosage: '', frequency: '', duration: '' }]);
      flashNotice('Prescription issued and patient notified.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue prescription.');
    } finally {
      setCreatingRx(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorProfile.fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    setSavingProfile(true);
    setError(null);
    try {
      const { verificationStatus: _ignore, ...rest } = doctorProfile;
      await saveDoctorProfile({ ...rest, uid, fullName: doctorProfile.fullName.trim() });
      await refreshProfile();
      flashNotice('Doctor profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save doctor profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleArrayValue = (arr: string[], value: string): string[] =>
    arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];

  const TABS: Array<{ key: DoctorTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }> = [
    { key: 'appointments', label: 'Appointments', icon: Calendar, badge: appointments.filter((a) => a.status === 'pending').length || undefined },
    { key: 'records', label: 'Shared Records', icon: FileText, badge: sharedRecords.length || undefined },
    { key: 'prescriptions', label: 'Prescriptions', icon: Pill },
    { key: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount || undefined },
    { key: 'profile', label: 'Profile & Slots', icon: UserCheck },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="medi-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-teal-300">
            Doctor Portal
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
            Dr. {doctorProfile.fullName || profile?.displayName || 'Clinician'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300/80">
            {doctorProfile.specialization} · {doctorProfile.qualification || 'Update qualifications in profile'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-400/50 dark:border-white/12 dark:bg-white/5 dark:text-slate-200"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Verification Banner */}
      {isVerified ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Your medical credentials are verified. You appear in public booking search and can confirm consultations.</span>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              Verification status: {doctorProfile.verificationStatus.toUpperCase()}
            </p>
            <p className="mt-0.5 text-xs">
              {doctorProfile.verificationStatus === 'rejected'
                ? 'Your verification request was declined. Please review your license number and contact platform support.'
                : 'An administrator must verify your credentials before you can appear in search, confirm appointments, or issue prescriptions.'}
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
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
          Loading doctor portal...
        </div>
      ) : (
        <>
          {/* APPOINTMENTS */}
          {tab === 'appointments' && (
            <div className="space-y-6">
              {groupedByDate.length === 0 ? (
                <div className="medi-card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No appointment requests yet.
                </div>
              ) : (
                groupedByDate.map(([dateKey, items]) => (
                  <div key={dateKey} className="medi-card p-6">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {dateKey} ({items.length})
                    </h2>
                    <div className="mt-4 space-y-4">
                      {items.map((appt) => (
                        <div key={appt.id} className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {appt.patientName} · {appt.timeSlot}
                              </p>
                              <p className="text-xs capitalize text-slate-500 dark:text-slate-400">
                                Status: <span className="font-semibold">{appt.status}</span>
                              </p>
                              {appt.reason && (
                                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                  Reason: {appt.reason}
                                </p>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {appt.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={!isVerified || busyApptId === appt.id}
                                    onClick={() => void handleStatusUpdate(appt, 'confirmed')}
                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                  >
                                    Accept
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyApptId === appt.id}
                                    onClick={() => void handleStatusUpdate(appt, 'rejected')}
                                    className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:border-rose-400/25 dark:text-rose-300"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {appt.status === 'confirmed' && (
                                <button
                                  type="button"
                                  disabled={!isVerified || busyApptId === appt.id}
                                  onClick={() => void handleStatusUpdate(appt, 'completed')}
                                  className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  Mark Completed
                                </button>
                              )}
                            </div>
                          </div>

                          {appt.symptomSummary && (
                            <div className="mt-3 rounded-lg border border-blue-200/70 bg-blue-50/70 p-3 text-xs text-slate-700 dark:border-teal-400/20 dark:bg-teal-500/10 dark:text-slate-200">
                              <span className="font-semibold">Patient AI Symptom Summary: </span>
                              <p className="mt-1 whitespace-pre-line">{appt.symptomSummary}</p>
                            </div>
                          )}

                          <div className="mt-3">
                            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                              Consultation Notes
                            </label>
                            <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                              <textarea
                                rows={2}
                                value={notesDrafts[appt.id] ?? ''}
                                onChange={(e) =>
                                  setNotesDrafts((prev) => ({ ...prev, [appt.id]: e.target.value }))
                                }
                                placeholder="Clinical observations and follow-up guidance..."
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                              />
                              <button
                                type="button"
                                disabled={busyApptId === appt.id}
                                onClick={() => void handleSaveNotes(appt)}
                                className="shrink-0 self-end rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-white/12 dark:text-slate-200"
                              >
                                Save Note
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* SHARED RECORDS & CARE TEAM INVITATIONS */}
          {tab === 'records' && (
            <div className="space-y-6">
              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Care Team Invitations ({teamInvitations.length})
                </h2>
                {teamInvitations.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                    No patient team invitations yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {teamInvitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 p-4 sm:flex-row sm:items-center dark:border-white/10"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {inv.patientName} invited you
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Status: <span className="capitalize font-semibold">{inv.status}</span> · {formatTimestampDate(inv.createdAt)}
                          </p>
                          {inv.message && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                              &ldquo;{inv.message}&rdquo;
                            </p>
                          )}
                        </div>
                        {inv.status === 'pending' && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                void respondToTeamInvitation(inv, 'accepted', uid)
                                  .then(() => {
                                    setTeamInvitations((prev) =>
                                      prev.map((x) => (x.id === inv.id ? { ...x, status: 'accepted', doctorId: uid } : x)),
                                    );
                                    flashNotice('Care team invitation accepted.');
                                  })
                                  .catch((err) =>
                                    setError(err instanceof Error ? err.message : 'Unable to accept invitation.'),
                                  );
                              }}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void respondToTeamInvitation(inv, 'rejected', uid)
                                  .then(() => {
                                    setTeamInvitations((prev) =>
                                      prev.map((x) => (x.id === inv.id ? { ...x, status: 'rejected', doctorId: uid } : x)),
                                    );
                                    flashNotice('Care team invitation rejected.');
                                  })
                                  .catch((err) =>
                                    setError(err instanceof Error ? err.message : 'Unable to reject invitation.'),
                                  );
                              }}
                              className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:border-rose-400/25 dark:text-rose-300"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Shared Medical Files ({sharedFiles.length})
                </h2>
                {sharedFiles.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                    No files have been shared from patients&apos; My Files vaults yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {sharedFiles.map((file) => (
                      <div
                        key={file.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 p-4 sm:flex-row sm:items-center dark:border-white/10"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{file.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {file.category} · {file.fileName} ({formatBytes(file.fileSize)}) · Shared {formatTimestampDate(file.createdAt)}
                          </p>
                        </div>
                        {isSafeHttpUrl(file.downloadURL) && (
                          <a
                            href={file.downloadURL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-teal-200"
                          >
                            <Download className="h-3.5 w-3.5" />
                            View File
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Patient Records Shared With You ({sharedRecords.length})
                </h2>
                {sharedRecords.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                    No patients have shared medical reports with your account yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {sharedRecords.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 p-4 sm:flex-row sm:items-center dark:border-white/10"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{rec.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {rec.category} · {rec.fileName} · {formatTimestampDate(rec.createdAt)}
                          </p>
                          {rec.notes && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{rec.notes}</p>
                          )}
                        </div>
                        {isSafeHttpUrl(rec.downloadURL) && (
                          <a
                            href={rec.downloadURL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-teal-200"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Open Report
                          </a>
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
            <div className="space-y-6">
              <form onSubmit={(e) => void handleCreatePrescription(e)} className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Issue Prescription
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Select Appointment / Patient *
                    </label>
                    <select
                      required
                      value={rxApptId}
                      onChange={(e) => setRxApptId(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    >
                      <option value="">Choose an appointment...</option>
                      {appointments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.patientName} — {a.date} {a.timeSlot} ({a.status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Clinical / Diagnosis Note
                    </label>
                    <input
                      type="text"
                      value={rxDiagnosisNote}
                      onChange={(e) => setRxDiagnosisNote(e.target.value)}
                      placeholder="Brief assessment note"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                </div>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Medications</span>
                    <button
                      type="button"
                      onClick={() =>
                        setRxMeds((prev) => [...prev, { name: '', dosage: '', frequency: '', duration: '' }])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-teal-300"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add row
                    </button>
                  </div>
                  {rxMeds.map((med, idx) => (
                    <div key={idx} className="grid gap-2 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto]">
                      <input
                        type="text"
                        placeholder="Medicine name"
                        value={med.name}
                        onChange={(e) =>
                          setRxMeds((prev) =>
                            prev.map((m, i) => (i === idx ? { ...m, name: e.target.value } : m)),
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                      />
                      <input
                        type="text"
                        placeholder="Dosage (e.g. 500mg)"
                        value={med.dosage}
                        onChange={(e) =>
                          setRxMeds((prev) =>
                            prev.map((m, i) => (i === idx ? { ...m, dosage: e.target.value } : m)),
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                      />
                      <input
                        type="text"
                        placeholder="Frequency (e.g. 2x daily)"
                        value={med.frequency}
                        onChange={(e) =>
                          setRxMeds((prev) =>
                            prev.map((m, i) => (i === idx ? { ...m, frequency: e.target.value } : m)),
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                      />
                      <input
                        type="text"
                        placeholder="Duration (e.g. 5 days)"
                        value={med.duration}
                        onChange={(e) =>
                          setRxMeds((prev) =>
                            prev.map((m, i) => (i === idx ? { ...m, duration: e.target.value } : m)),
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                      />
                      {rxMeds.length > 1 && (
                        <button
                          type="button"
                          aria-label="Remove medication row"
                          onClick={() => setRxMeds((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-xl border border-rose-200 px-2.5 py-2 text-rose-600 dark:border-rose-400/25 dark:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Follow-up Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={rxInstructions}
                    onChange={(e) => setRxInstructions(e.target.value)}
                    placeholder="Rest, hydration, dietary precautions, or when to return..."
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!isVerified || creatingRx}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {creatingRx && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Issue Prescription
                </button>
              </form>

              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Issued Prescriptions ({prescriptions.length})
                </h2>
                {prescriptions.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                    No prescriptions issued yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {prescriptions.map((rx) => (
                      <div key={rx.id} className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">{rx.patientName}</p>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {formatTimestampDate(rx.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {rx.medications.map((m) => `${m.name} (${m.dosage})`).join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* NOTIFICATIONS */}
          {tab === 'notifications' && (
            <div className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Notifications ({notifications.length})
              </h2>
              {notifications.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No notifications.</p>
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
                          onClick={() => {
                            void markNotificationRead(n.id);
                            setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                          }}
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

          {/* PROFILE & SLOTS */}
          {tab === 'profile' && (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Doctor Profile &amp; Availability
              </h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={doctorProfile.fullName}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, fullName: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Specialization</label>
                  <select
                    value={doctorProfile.specialization}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, specialization: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  >
                    {SPECIALIZATIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Qualification</label>
                  <input
                    type="text"
                    value={doctorProfile.qualification}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, qualification: e.target.value }))}
                    placeholder="e.g. MBBS, MD (Cardiology)"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Experience (Years)</label>
                  <input
                    type="number"
                    min={0}
                    max={70}
                    value={doctorProfile.experienceYears}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, experienceYears: Number(e.target.value) || 0 }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Medical License Number</label>
                  <input
                    type="text"
                    value={doctorProfile.licenseNumber ?? ''}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, licenseNumber: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Consultation Fee</label>
                  <input
                    type="number"
                    min={0}
                    value={doctorProfile.consultationFee ?? 0}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, consultationFee: Number(e.target.value) || 0 }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Clinic / Hospital Location</label>
                  <input
                    type="text"
                    value={doctorProfile.clinicLocation ?? ''}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, clinicLocation: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Bio</label>
                  <textarea
                    rows={3}
                    value={doctorProfile.bio ?? ''}
                    onChange={(e) => setDoctorProfile((d) => ({ ...d, bio: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
              </div>

              <div className="mt-5">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">Available Days</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DEFAULT_DAYS.map((day) => {
                    const active = doctorProfile.availableDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          setDoctorProfile((d) => ({
                            ...d,
                            availableDays: toggleArrayValue(d.availableDays, day),
                          }))
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 text-slate-700 dark:border-white/12 dark:text-slate-300'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">Time Slots</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DEFAULT_TIME_SLOTS.map((slot) => {
                    const active = doctorProfile.availableSlots.includes(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() =>
                          setDoctorProfile((d) => ({
                            ...d,
                            availableSlots: toggleArrayValue(d.availableSlots, slot),
                          }))
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          active
                            ? 'border-teal-600 bg-teal-600 text-white'
                            : 'border-slate-200 text-slate-700 dark:border-white/12 dark:text-slate-300'
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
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
        </>
      )}
    </div>
  );
};
