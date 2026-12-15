import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  Search,
  Share2,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatTimestampDate } from '../../services/firestoreService';
import {
  removeTeamMember,
  respondToTeamInvitation,
  revokeSharedMedicalFile,
  sendTeamInvitation,
  shareMedicalFileWithDoctor,
} from '../../services/patientWorkspaceService';
import {
  SPECIALIZATIONS,
  type DoctorProfile,
  type MedicalFile,
  type SharedMedicalRecord,
  type TeamInvitation,
  type TeamMember,
} from '../../types/medinova';

interface TeamMembersSectionProps {
  userId: string;
  patientName: string;
  verifiedDoctors: DoctorProfile[];
  teamMembers: TeamMember[];
  invitations: TeamInvitation[];
  files: MedicalFile[];
  sharedRecords: SharedMedicalRecord[];
  loading: boolean;
  onTeamMembersChange: React.Dispatch<React.SetStateAction<TeamMember[]>>;
  onInvitationsChange: React.Dispatch<React.SetStateAction<TeamInvitation[]>>;
  onSharedRecordsChange: React.Dispatch<React.SetStateAction<SharedMedicalRecord[]>>;
  onFilesChange: React.Dispatch<React.SetStateAction<MedicalFile[]>>;
}

function statusBadge(status: TeamMember['status'] | TeamInvitation['status']): string {
  switch (status) {
    case 'active':
    case 'accepted':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25';
    case 'rejected':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25';
  }
}

export const TeamMembersSection: React.FC<TeamMembersSectionProps> = ({
  userId,
  patientName,
  verifiedDoctors,
  teamMembers,
  invitations,
  files,
  sharedRecords,
  loading,
  onTeamMembersChange,
  onInvitationsChange,
  onSharedRecordsChange,
  onFilesChange,
}) => {
  // Invite mode
  const [inviteMode, setInviteMode] = useState<'directory' | 'custom'>('directory');
  const [doctorSearch, setDoctorSearch] = useState('');
  const [selectedDoctorUid, setSelectedDoctorUid] = useState('');

  const [customName, setCustomName] = useState('');
  const [customEmail, setCustomEmail] = useState('');
  const [customSpec, setCustomSpec] = useState<string>(SPECIALIZATIONS[0]);
  const [customPhone, setCustomPhone] = useState('');
  const [customClinic, setCustomClinic] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);

  // Sharing modal / inline panel
  const [shareMember, setShareMember] = useState<TeamMember | null>(null);
  const [consentGranted, setConsentGranted] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);

  // Action busy states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const filteredDirectory = useMemo(() => {
    const q = doctorSearch.trim().toLowerCase();
    return verifiedDoctors.filter((d) => {
      if (!q) return true;
      return (
        d.fullName.toLowerCase().includes(q) ||
        d.specialization.toLowerCase().includes(q) ||
        (d.clinicLocation ?? '').toLowerCase().includes(q)
      );
    });
  }, [verifiedDoctors, doctorSearch]);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (inviteMode === 'directory') {
      const target = verifiedDoctors.find((d) => d.uid === selectedDoctorUid);
      if (!target) {
        setError('Please select a verified doctor to invite.');
        return;
      }
      if (teamMembers.some((m) => m.doctorId && m.doctorId === target.uid)) {
        setError(`Dr. ${target.fullName} is already on your healthcare team or has a pending invitation.`);
        return;
      }
      setSendingInvite(true);
      try {
        const res = await sendTeamInvitation({
          userId,
          patientName,
          doctorId: target.uid,
          doctorEmail: target.email ?? '',
          doctorName: target.fullName,
          specialization: target.specialization,
          qualification: target.qualification,
          clinicLocation: target.clinicLocation,
          message: inviteMessage,
        });
        onInvitationsChange((prev) => [res.invitation, ...prev]);
        onTeamMembersChange((prev) => [res.member, ...prev]);
        setSelectedDoctorUid('');
        setInviteMessage('');
        flashNotice(`Invitation sent to Dr. ${target.fullName}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to send invitation.');
      } finally {
        setSendingInvite(false);
      }
    } else {
      if (!customName.trim() || !customEmail.trim()) {
        setError('Doctor name and email address are required.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customEmail.trim())) {
        setError('Please enter a valid doctor email address.');
        return;
      }
      if (
        teamMembers.some(
          (m) => (m.contactEmail ?? '').toLowerCase() === customEmail.trim().toLowerCase(),
        )
      ) {
        setError('This doctor email already exists in your healthcare team list.');
        return;
      }
      setSendingInvite(true);
      try {
        const res = await sendTeamInvitation({
          userId,
          patientName,
          doctorId: '',
          doctorEmail: customEmail.trim(),
          doctorName: customName.trim(),
          specialization: customSpec,
          contactPhone: customPhone.trim(),
          clinicLocation: customClinic.trim(),
          message: inviteMessage,
        });
        onInvitationsChange((prev) => [res.invitation, ...prev]);
        onTeamMembersChange((prev) => [res.member, ...prev]);
        setCustomName('');
        setCustomEmail('');
        setCustomPhone('');
        setCustomClinic('');
        setInviteMessage('');
        flashNotice(`Invitation recorded for Dr. ${res.invitation.doctorName}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to send invitation.');
      } finally {
        setSendingInvite(false);
      }
    }
  };

  const handleRespondInvite = async (inv: TeamInvitation, decision: 'accepted' | 'rejected') => {
    setBusyId(inv.id);
    setError(null);
    try {
      await respondToTeamInvitation(inv, decision);
      onInvitationsChange((prev) =>
        prev.map((x) => (x.id === inv.id ? { ...x, status: decision, updatedAt: Date.now() } : x)),
      );
      onTeamMembersChange((prev) =>
        prev.map((m) =>
          m.id === inv.id
            ? { ...m, status: decision === 'accepted' ? 'active' : 'rejected', updatedAt: Date.now() }
            : m,
        ),
      );
      flashNotice(`Invitation marked as ${decision}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update invitation.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (member: TeamMember) => {
    setBusyId(member.id);
    setError(null);
    try {
      await removeTeamMember(member);
      onTeamMembersChange((prev) => prev.filter((m) => m.id !== member.id));
      onInvitationsChange((prev) => prev.filter((i) => i.id !== member.id));
      if (member.doctorId) {
        onSharedRecordsChange((prev) => prev.filter((s) => s.doctorId !== member.doctorId));
        onFilesChange((prev) =>
          prev.map((f) => ({
            ...f,
            sharedWithDoctorIds: f.sharedWithDoctorIds.filter((id) => id !== member.doctorId),
          })),
        );
      }
      setConfirmRemoveId(null);
      if (shareMember?.id === member.id) setShareMember(null);
      flashNotice(`Dr. ${member.doctorName} removed and any shared file access revoked.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove team member.');
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantFileShare = async (file: MedicalFile, member: TeamMember) => {
    if (!consentGranted) {
      setError('Please check the explicit consent box before granting access.');
      return;
    }
    setBusyFileId(file.id);
    setError(null);
    try {
      const share = await shareMedicalFileWithDoctor({
        file,
        doctorId: member.doctorId,
        doctorName: member.doctorName,
        consentGranted: true,
      });
      onSharedRecordsChange((prev) => [share, ...prev.filter((s) => s.id !== share.id)]);
      onFilesChange((prev) =>
        prev.map((f) =>
          f.id === file.id && !f.sharedWithDoctorIds.includes(member.doctorId)
            ? { ...f, sharedWithDoctorIds: [...f.sharedWithDoctorIds, member.doctorId] }
            : f,
        ),
      );
      flashNotice(`Shared "${file.title}" with Dr. ${member.doctorName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share file.');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleRevokeFileShare = async (file: MedicalFile, member: TeamMember) => {
    const shareMatch = sharedRecords.find(
      (s) => s.fileId === file.id && s.doctorId === member.doctorId,
    );
    const shareId = shareMatch?.id ?? `${file.id}_${member.doctorId}`;
    setBusyFileId(file.id);
    setError(null);
    try {
      await revokeSharedMedicalFile({
        id: shareId,
        userId: file.userId,
        fileId: file.id,
        doctorId: member.doctorId,
      });
      onSharedRecordsChange((prev) => prev.filter((s) => s.id !== shareId));
      onFilesChange((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? { ...f, sharedWithDoctorIds: f.sharedWithDoctorIds.filter((id) => id !== member.doctorId) }
            : f,
        ),
      );
      flashNotice(`Access to "${file.title}" revoked.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke access.');
    } finally {
      setBusyFileId(null);
    }
  };

  const pendingInvitations = useMemo(
    () => invitations.filter((i) => i.status === 'pending'),
    [invitations],
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* KPI Overview */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="medi-card p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Doctors</p>
          <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {teamMembers.filter((m) => m.status === 'active').length}
          </p>
        </div>
        <div className="medi-card p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Invitations</p>
          <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-amber-600 dark:text-amber-300">
            {pendingInvitations.length}
          </p>
        </div>
        <div className="medi-card p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active File Shares</p>
          <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-blue-700 dark:text-teal-300">
            {sharedRecords.length}
          </p>
        </div>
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

      {/* Invite / Add Doctor Form */}
      <form onSubmit={(e) => void handleSendInvite(e)} className="medi-card p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-blue-700 dark:text-teal-300" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Add Doctor to Healthcare Team
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Invite a verified MediNova doctor or add your trusted physician by contact details.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold dark:border-white/12 dark:bg-white/5">
            <button
              type="button"
              onClick={() => setInviteMode('directory')}
              className={`rounded-lg px-3 py-1.5 transition ${
                inviteMode === 'directory'
                  ? 'bg-white text-blue-700 shadow-sm dark:bg-blue-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Verified Directory
            </button>
            <button
              type="button"
              onClick={() => setInviteMode('custom')}
              className={`rounded-lg px-3 py-1.5 transition ${
                inviteMode === 'custom'
                  ? 'bg-white text-blue-700 shadow-sm dark:bg-blue-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Invite by Email
            </button>
          </div>
        </div>

        {inviteMode === 'directory' ? (
          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={doctorSearch}
                onChange={(e) => setDoctorSearch(e.target.value)}
                placeholder="Search verified doctors by name, specialty, or clinic..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              />
            </div>

            {filteredDirectory.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-white/12 dark:text-slate-400">
                No verified doctors found in the directory yet. Switch to &ldquo;Invite by Email&rdquo; to invite your own physician.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredDirectory.map((d) => {
                  const selected = selectedDoctorUid === d.uid;
                  return (
                    <button
                      key={d.uid}
                      type="button"
                      onClick={() => setSelectedDoctorUid(d.uid)}
                      className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-left transition ${
                        selected
                          ? 'border-blue-600 bg-blue-50/75 dark:border-teal-400 dark:bg-teal-500/12'
                          : 'border-slate-200/80 bg-white/70 hover:border-blue-300 dark:border-white/10 dark:bg-white/[0.03]'
                      }`}
                    >
                      <div>
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                          Dr. {d.fullName}
                          <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" />
                        </p>
                        <p className="text-xs text-blue-700 dark:text-teal-300">{d.specialization}</p>
                        {d.clinicLocation && (
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {d.clinicLocation}
                          </p>
                        )}
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-blue-700 dark:text-teal-300" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Doctor Name *
              </label>
              <input
                type="text"
                required={inviteMode === 'custom'}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Dr. Rohan Mehta"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Doctor Email *
              </label>
              <input
                type="email"
                required={inviteMode === 'custom'}
                value={customEmail}
                onChange={(e) => setCustomEmail(e.target.value)}
                placeholder="doctor@clinic.com"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Specialization
              </label>
              <select
                value={customSpec}
                onChange={(e) => setCustomSpec(e.target.value)}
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
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Phone Number (optional)
              </label>
              <input
                type="tel"
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Clinic / Hospital (optional)
              </label>
              <input
                type="text"
                value={customClinic}
                onChange={(e) => setCustomClinic(e.target.value)}
                placeholder="City Heart Care Hospital"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              />
            </div>
          </div>
        )}

        <div className="mt-4">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Invitation Note (optional)
          </label>
          <input
            type="text"
            value={inviteMessage}
            onChange={(e) => setInviteMessage(e.target.value)}
            placeholder="Brief note about ongoing care or consultation..."
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
          />
        </div>

        <button
          type="submit"
          disabled={sendingInvite}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:from-blue-600 hover:to-teal-500 disabled:opacity-60"
        >
          {sendingInvite ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
          Send Team Invitation
        </button>
      </form>

      {/* Active & Saved Team Members */}
      <div className="medi-card p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          My Healthcare Team ({teamMembers.length})
        </h2>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            Loading team members...
          </div>
        ) : teamMembers.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-200 p-8 text-center dark:border-white/12">
            <Users className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
              No doctors on your team yet.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Invite a doctor above to manage care coordination and share medical files with explicit consent.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {teamMembers.map((member) => {
              const memberShares = sharedRecords.filter(
                (s) => member.doctorId && s.doctorId === member.doctorId,
              );
              const canShare = member.status === 'active' && Boolean(member.doctorId);
              return (
                <div
                  key={member.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-teal-500/15 dark:text-teal-300">
                          <Stethoscope className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            Dr. {member.doctorName}
                          </p>
                          <p className="text-xs font-medium text-blue-700 dark:text-teal-300">
                            {member.specialization}
                          </p>
                          {member.qualification && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {member.qualification}
                            </p>
                          )}
                        </div>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadge(member.status)}`}
                      >
                        {member.status}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {member.contactEmail && (
                        <p className="flex items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          {member.contactEmail}
                        </p>
                      )}
                      {member.contactPhone && (
                        <p className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          {member.contactPhone}
                        </p>
                      )}
                      {member.clinicLocation && (
                        <p className="flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-slate-400" />
                          {member.clinicLocation}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
                    {canShare ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShareMember(member);
                          setConsentGranted(false);
                          setError(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-teal-200"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        Manage Shared Files ({memberShares.length})
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {member.doctorId
                          ? 'File sharing unlocks once active'
                          : 'Directory account required to share files'}
                      </span>
                    )}

                    {confirmRemoveId === member.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === member.id}
                          onClick={() => void handleRemoveMember(member)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-white/12"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label="Remove team member"
                        onClick={() => setConfirmRemoveId(member.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-400/25 dark:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Team Invitations Tracker */}
      <div className="medi-card p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Team Invitations ({invitations.length})
        </h2>
        {invitations.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            No invitations sent yet.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 p-4 sm:flex-row sm:items-center dark:border-white/10"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Dr. {inv.doctorName}
                    </p>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadge(inv.status)}`}
                    >
                      {inv.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {inv.specialization} · {inv.doctorEmail || 'Verified Doctor'} · Sent {formatTimestampDate(inv.createdAt)}
                  </p>
                  {inv.message && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      &ldquo;{inv.message}&rdquo;
                    </p>
                  )}
                </div>

                {inv.status === 'pending' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === inv.id}
                      onClick={() => void handleRespondInvite(inv, 'accepted')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={busyId === inv.id}
                      onClick={() => void handleRespondInvite(inv, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 disabled:opacity-50 dark:border-rose-400/25 dark:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Share / Revoke Files Drawer Modal */}
      {shareMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={() => setShareMember(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="medi-card w-full max-w-lg rounded-3xl bg-white p-6 dark:bg-[#08122b]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Share Files with Dr. {shareMember.doctorName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {shareMember.specialization} · Explicit permission controls
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShareMember(null)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-white/12 dark:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/70 p-3 text-xs text-slate-700 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-slate-200">
              <input
                type="checkbox"
                checked={consentGranted}
                onChange={(e) => setConsentGranted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>
                I explicitly authorize Dr. {shareMember.doctorName} to view the medical documents I select below.
              </span>
            </label>

            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
              {files.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-white/12 dark:text-slate-400">
                  Upload medical documents in My Files first to share them with this doctor.
                </p>
              ) : (
                files.map((file) => {
                  const isShared = sharedRecords.some(
                    (s) => s.fileId === file.id && s.doctorId === shareMember.doctorId,
                  );
                  const busy = busyFileId === file.id;
                  return (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3 dark:border-white/10"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                          {file.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {file.fileName}
                        </p>
                      </div>
                      {isShared ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRevokeFileShare(file, shareMember)}
                          className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 disabled:opacity-50 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-200"
                        >
                          {busy ? '...' : 'Revoke'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleGrantFileShare(file, shareMember)}
                          className="shrink-0 rounded-lg bg-gradient-to-r from-blue-700 to-teal-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          {busy ? '...' : 'Share'}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};
