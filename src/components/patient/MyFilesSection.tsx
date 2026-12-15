import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Crown,
  Download,
  Eye,
  FileImage,
  FileText,
  FileUp,
  FolderOpen,
  HardDrive,
  Loader2,
  Lock,
  Pencil,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimestampDate } from '../../services/firestoreService';
import {
  FREE_PLAN_FILE_LIMIT,
  deletePatientMedicalFile,
  formatBytes,
  getPatientFileCount,
  isSafeHttpUrl,
  renamePatientMedicalFile,
  revokeSharedMedicalFile,
  shareMedicalFileWithDoctor,
  uploadPatientMedicalFile,
  validateMedicalUploadFile,
} from '../../services/patientWorkspaceService';
import { UpgradeModal } from './UpgradeModal';
import type {
  MedicalFile,
  MedicalFileCategory,
  SharedMedicalRecord,
  TeamMember,
} from '../../types/medinova';

interface MyFilesSectionProps {
  userId: string;
  files: MedicalFile[];
  teamMembers: TeamMember[];
  sharedRecords: SharedMedicalRecord[];
  loading: boolean;
  onFilesChange: React.Dispatch<React.SetStateAction<MedicalFile[]>>;
  onSharedRecordsChange: React.Dispatch<React.SetStateAction<SharedMedicalRecord[]>>;
}

const FILE_CATEGORIES: Array<{ value: MedicalFileCategory; label: string }> = [
  { value: 'medical-report', label: 'Medical Report' },
  { value: 'lab-report', label: 'Lab Report' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'xray', label: 'X-Ray' },
  { value: 'scan-report', label: 'Scan / MRI / CT' },
  { value: 'other', label: 'Other' },
];

function categoryLabel(cat: MedicalFileCategory): string {
  return FILE_CATEGORIES.find((c) => c.value === cat)?.label ?? 'Document';
}

export const MyFilesSection: React.FC<MyFilesSectionProps> = ({
  userId,
  files,
  teamMembers,
  sharedRecords,
  loading,
  onFilesChange,
  onSharedRecordsChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Upload form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MedicalFileCategory>('medical-report');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | MedicalFileCategory>('all');

  // Rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameNotes, setRenameNotes] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  // Delete confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Preview modal
  const [previewFile, setPreviewFile] = useState<MedicalFile | null>(null);

  // Share modal
  const [shareTarget, setShareTarget] = useState<MedicalFile | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [shareBusyDoctorId, setShareBusyDoctorId] = useState<string | null>(null);

  // Quota & Upgrade modal
  const [serverFileCount, setServerFileCount] = useState<number | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  // Notices
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshServerFileCount = async () => {
    try {
      const count = await getPatientFileCount(userId);
      setServerFileCount(count);
    } catch {
      // Fall back to loaded files length
    }
  };

  useEffect(() => {
    if (!userId) return;
    void refreshServerFileCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const fileCount = serverFileCount !== null ? Math.max(serverFileCount, files.length) : files.length;
  const clampedCount = Math.min(fileCount, FREE_PLAN_FILE_LIMIT);
  const usagePercent = Math.min(100, Math.round((clampedCount / FREE_PLAN_FILE_LIMIT) * 100));
  const isNearLimit = fileCount === FREE_PLAN_FILE_LIMIT - 1;
  const isLimitReached = fileCount >= FREE_PLAN_FILE_LIMIT;

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const activeDoctors = useMemo(
    () => teamMembers.filter((m) => m.status === 'active' && m.doctorId.trim().length > 0),
    [teamMembers],
  );

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((f) => {
      const catMatch = filterCategory === 'all' || f.category === filterCategory;
      const searchMatch =
        !q ||
        f.title.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        (f.notes ?? '').toLowerCase().includes(q) ||
        categoryLabel(f.category).toLowerCase().includes(q);
      return catMatch && searchMatch;
    });
  }, [files, searchQuery, filterCategory]);

  const handleFilePick = (file: File | null) => {
    setError(null);
    if (isLimitReached) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setError('File limit reached – Upgrade your MediNova AI plan to upload more than 5 files.');
      return;
    }
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const err = validateMedicalUploadFile(file);
    if (err) {
      setError(err);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isLimitReached) {
      setShowUpgradeModal(true);
      setError('File limit reached – Upgrade your MediNova AI plan to upload more than 5 files.');
      return;
    }
    if (!selectedFile) {
      setError('Please choose a PDF, JPG, or PNG document to upload.');
      return;
    }
    if (!title.trim()) {
      setError('Please provide a title for this document.');
      return;
    }
    setUploading(true);
    try {
      const created = await uploadPatientMedicalFile({
        userId,
        title: title.trim(),
        category,
        notes,
        file: selectedFile,
      });
      onFilesChange((prev) => [created, ...prev]);
      setServerFileCount((prev) => (prev !== null ? prev + 1 : files.length + 1));
      setTitle('');
      setNotes('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      flashNotice('Document uploaded securely to your personal vault.');
      void refreshServerFileCount();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload file right now.';
      setError(msg);
      if (msg.toLowerCase().includes('file limit reached')) {
        setServerFileCount(FREE_PLAN_FILE_LIMIT);
      }
      void refreshServerFileCount();
    } finally {
      setUploading(false);
    }
  };

  const startRename = (file: MedicalFile) => {
    setEditingId(file.id);
    setRenameTitle(file.title);
    setRenameNotes(file.notes ?? '');
    setError(null);
  };

  const handleSaveRename = async (fileId: string) => {
    if (!renameTitle.trim()) {
      setError('Title cannot be empty.');
      return;
    }
    setSavingRename(true);
    setError(null);
    try {
      await renamePatientMedicalFile(userId, fileId, renameTitle, renameNotes);
      onFilesChange((prev) =>
        prev.map((f) =>
          f.id === fileId
            ? { ...f, title: renameTitle.trim(), notes: renameNotes.trim(), updatedAt: Date.now() }
            : f,
        ),
      );
      setEditingId(null);
      flashNotice('File details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename document.');
    } finally {
      setSavingRename(false);
    }
  };

  const handleDelete = async (file: MedicalFile) => {
    setBusyId(file.id);
    setError(null);
    try {
      await deletePatientMedicalFile(file);
      onFilesChange((prev) => prev.filter((f) => f.id !== file.id));
      onSharedRecordsChange((prev) => prev.filter((s) => s.fileId !== file.id));
      setServerFileCount((prev) => Math.max(0, (prev !== null ? prev : files.length) - 1));
      setConfirmDeleteId(null);
      if (previewFile?.id === file.id) setPreviewFile(null);
      flashNotice('File and its active shares deleted.');
      void refreshServerFileCount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete document.');
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantShare = async (file: MedicalFile, member: TeamMember) => {
    if (!consentChecked) {
      setError('Please check the consent box confirming you authorize sharing this document.');
      return;
    }
    setShareBusyDoctorId(member.doctorId);
    setError(null);
    try {
      const shareDoc = await shareMedicalFileWithDoctor({
        file,
        doctorId: member.doctorId,
        doctorName: member.doctorName,
        consentGranted: true,
      });
      onSharedRecordsChange((prev) => {
        const rest = prev.filter((s) => s.id !== shareDoc.id);
        return [shareDoc, ...rest];
      });
      onFilesChange((prev) =>
        prev.map((f) =>
          f.id === file.id && !f.sharedWithDoctorIds.includes(member.doctorId)
            ? { ...f, sharedWithDoctorIds: [...f.sharedWithDoctorIds, member.doctorId] }
            : f,
        ),
      );
      flashNotice(`Shared "${file.title}" with Dr. ${member.doctorName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to share document.');
    } finally {
      setShareBusyDoctorId(null);
    }
  };

  const handleRevokeShare = async (file: MedicalFile, doctorId: string) => {
    const shareMatch = sharedRecords.find((s) => s.fileId === file.id && s.doctorId === doctorId);
    const shareId = shareMatch?.id ?? `${file.id}_${doctorId}`;
    setShareBusyDoctorId(doctorId);
    setError(null);
    try {
      await revokeSharedMedicalFile({ id: shareId, userId: file.userId, fileId: file.id, doctorId });
      onSharedRecordsChange((prev) => prev.filter((s) => s.id !== shareId));
      onFilesChange((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? { ...f, sharedWithDoctorIds: f.sharedWithDoctorIds.filter((id) => id !== doctorId) }
            : f,
        ),
      );
      flashNotice('Sharing permission revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke sharing permission.');
    } finally {
      setShareBusyDoctorId(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Header Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="medi-card p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Stored Documents</p>
          <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {files.length}
          </p>
        </div>
        <div className="medi-card p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Shared with Doctors</p>
          <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-blue-700 dark:text-teal-300">
            {sharedRecords.length}
          </p>
        </div>
        <div className="medi-card p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Storage Used</p>
          <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatBytes(files.reduce((sum, f) => sum + (Number(f.fileSize) || 0), 0))}
          </p>
        </div>
      </div>

      {/* Free Plan Usage Progress Card */}
      <div
        className={`medi-card p-5 transition-colors ${
          isLimitReached
            ? 'border-rose-300/80 bg-rose-50/40 dark:border-rose-400/35 dark:bg-rose-500/[0.06]'
            : isNearLimit
              ? 'border-amber-300/80 bg-amber-50/40 dark:border-amber-400/35 dark:bg-amber-500/[0.06]'
              : ''
        }`}
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isLimitReached
                  ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'
                  : isNearLimit
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-blue-50 text-blue-700 dark:bg-teal-500/15 dark:text-teal-300'
              }`}
            >
              {isLimitReached ? (
                <Lock className="h-5 w-5" />
              ) : isNearLimit ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <HardDrive className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Free Plan Storage
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    isLimitReached
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200'
                      : isNearLimit
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                        : 'bg-blue-50 text-blue-700 dark:bg-teal-500/15 dark:text-teal-200'
                  }`}
                >
                  {clampedCount} of {FREE_PLAN_FILE_LIMIT} files used
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {isLimitReached
                  ? 'File limit reached – Upgrade'
                  : isNearLimit
                    ? '1 file slot remaining on your Free Plan.'
                    : `${FREE_PLAN_FILE_LIMIT - clampedCount} file slots remaining on your Free Plan.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowUpgradeModal(true)}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              isLimitReached
                ? 'bg-gradient-to-r from-rose-600 to-blue-700 text-white shadow-sm hover:from-rose-500 hover:to-blue-600'
                : 'border border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300 hover:bg-blue-100 dark:border-teal-400/30 dark:bg-teal-500/10 dark:text-teal-200 dark:hover:bg-teal-500/20'
            }`}
          >
            <Crown className="h-3.5 w-3.5" />
            Upgrade
          </button>
        </div>

        {/* Animated Usage Progress Bar */}
        <div className="mt-4">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${usagePercent}%` }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className={`h-full rounded-full ${
                isLimitReached
                  ? 'bg-gradient-to-r from-rose-500 to-rose-600'
                  : isNearLimit
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                    : 'bg-gradient-to-r from-blue-600 to-teal-500'
              }`}
              role="progressbar"
              aria-valuenow={clampedCount}
              aria-valuemin={0}
              aria-valuemax={FREE_PLAN_FILE_LIMIT}
              aria-label="Free Plan file storage usage"
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>{clampedCount} of {FREE_PLAN_FILE_LIMIT} files used</span>
            <span className="tabular-nums">{usagePercent}%</span>
          </div>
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

      {/* Upload Form */}
      <form onSubmit={(e) => void handleUpload(e)} className="medi-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileUp className="h-5 w-5 text-blue-700 dark:text-teal-300" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Upload Medical Document
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload reports, prescriptions, lab results, X-rays, or scan reports (PDF, JPG, PNG · max 10 MB).
              </p>
            </div>
          </div>

          {isLimitReached && (
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <Lock className="h-3.5 w-3.5" />
              File limit reached – Upgrade
            </button>
          )}
        </div>

        <div className={`mt-4 grid gap-4 sm:grid-cols-2 ${isLimitReached ? 'opacity-60' : ''}`}>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Document Title *
            </label>
            <input
              type="text"
              required
              disabled={isLimitReached || uploading}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Chest X-Ray or Lipid Profile"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:cursor-not-allowed dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Category
            </label>
            <select
              disabled={isLimitReached || uploading}
              value={category}
              onChange={(e) => setCategory(e.target.value as MedicalFileCategory)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:cursor-not-allowed dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
            >
              {FILE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Select File (PDF, JPG, PNG) *
            </label>
            <input
              ref={fileInputRef}
              type="file"
              disabled={isLimitReached || uploading}
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700 disabled:cursor-not-allowed dark:border-white/12 dark:bg-[#0b1633] dark:text-slate-200 dark:file:bg-teal-500/20 dark:file:text-teal-200"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Notes (optional)
            </label>
            <input
              type="text"
              disabled={isLimitReached || uploading}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Diagnostic lab, doctor, or visit note"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:cursor-not-allowed dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" />
            {isLimitReached
              ? 'Delete an existing document or upgrade to unlock more storage.'
              : 'Private to your account unless you explicitly grant doctor access.'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {isLimitReached && (
              <button
                type="button"
                onClick={() => setShowUpgradeModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:from-blue-600 hover:to-teal-500"
              >
                <Crown className="h-3.5 w-3.5" />
                Upgrade
              </button>
            )}
            <button
              type="submit"
              disabled={uploading || isLimitReached}
              aria-disabled={uploading || isLimitReached}
              title={isLimitReached ? 'File limit reached – Upgrade' : 'Add medical file'}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:from-blue-600 hover:to-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLimitReached ? (
                <Lock className="h-3.5 w-3.5" />
              ) : uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileUp className="h-3.5 w-3.5" />
              )}
              {isLimitReached
                ? 'Add File Disabled'
                : uploading
                  ? 'Uploading...'
                  : 'Add File'}
            </button>
          </div>
        </div>
      </form>

      {/* Search & Category Filter */}
      <div className="medi-card p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            My Medical Files ({filteredFiles.length})
          </h2>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search files..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:w-52 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              />
            </div>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value as 'all' | MedicalFileCategory)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
            >
              <option value="all">All Categories</option>
              {FILE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            Loading your files...
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-200 p-10 text-center dark:border-white/12">
            <FolderOpen className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              {files.length === 0 ? 'No medical files uploaded yet.' : 'No files match your search or category filter.'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Upload your reports, prescriptions, lab tests, X-rays, or scans above.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {filteredFiles.map((file) => {
              const isImage = file.fileType.startsWith('image/');
              const isEditing = editingId === file.id;
              const sharedCount = file.sharedWithDoctorIds?.length ?? 0;

              return (
                <div
                  key={file.id}
                  className="rounded-2xl border border-slate-200/80 bg-white/70 p-4 transition hover:border-blue-300/70 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input
                          type="text"
                          value={renameTitle}
                          onChange={(e) => setRenameTitle(e.target.value)}
                          placeholder="Document title"
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/15 dark:bg-[#0b1633] dark:text-white"
                        />
                        <input
                          type="text"
                          value={renameNotes}
                          onChange={(e) => setRenameNotes(e.target.value)}
                          placeholder="Optional notes"
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/15 dark:bg-[#0b1633] dark:text-white"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={savingRename}
                          onClick={() => void handleSaveRename(file.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          {savingRename ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-white/12 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-teal-500/15 dark:text-teal-300">
                          {isImage ? <FileImage className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900 dark:text-white">
                            {file.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-blue-700 dark:text-teal-300">
                              {categoryLabel(file.category)}
                            </span>{' '}
                            · {file.fileName} · {formatBytes(file.fileSize)} · Uploaded {formatTimestampDate(file.createdAt)}
                          </p>
                          {file.notes && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{file.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewFile(file)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-400 dark:border-white/12 dark:text-slate-200"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </button>
                        {isSafeHttpUrl(file.downloadURL) && (
                          <a
                            href={file.downloadURL}
                            download={file.fileName}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-400 dark:border-white/12 dark:text-slate-200"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => startRename(file)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-400 dark:border-white/12 dark:text-slate-200"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShareTarget(file);
                            setConsentChecked(false);
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-teal-200"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Share ({sharedCount})
                        </button>
                        {confirmDeleteId === file.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={() => void handleDelete(file)}
                              className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                            >
                              {busyId === file.id ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-white/12"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label="Delete file"
                            onClick={() => setConfirmDeleteId(file.id)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-400/25 dark:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview Modal */}
      <AnimatePresence>
        {previewFile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
            onClick={() => setPreviewFile(null)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="medi-card flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white dark:bg-[#08122b]"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-white/10">
                <div className="min-w-0 pr-4">
                  <h3 className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                    {previewFile.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {categoryLabel(previewFile.category)} · {previewFile.fileName} · {formatBytes(previewFile.fileSize)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isSafeHttpUrl(previewFile.downloadURL) && (
                    <a
                      href={previewFile.downloadURL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Open / Download
                    </a>
                  )}
                  <button
                    type="button"
                    aria-label="Close preview"
                    onClick={() => setPreviewFile(null)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-white/12 dark:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-auto bg-slate-100 p-4 dark:bg-[#050b1a]">
                {!isSafeHttpUrl(previewFile.downloadURL) ? (
                  <p className="py-12 text-center text-sm text-rose-600">Preview URL is not available.</p>
                ) : previewFile.fileType.startsWith('image/') ? (
                  <img
                    src={previewFile.downloadURL}
                    alt={previewFile.title}
                    className="mx-auto max-h-[70vh] rounded-xl object-contain shadow-md"
                  />
                ) : previewFile.fileType === 'application/pdf' ? (
                  <iframe
                    src={previewFile.downloadURL}
                    title={previewFile.title}
                    className="h-[70vh] w-full rounded-xl border border-slate-200 bg-white dark:border-white/10"
                  />
                ) : (
                  <p className="py-12 text-center text-sm text-slate-600 dark:text-slate-300">
                    Preview is not supported for this file format. Use Download to open it.
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Share with Healthcare Team Modal */}
      <AnimatePresence>
        {shareTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
            onClick={() => setShareTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="medi-card w-full max-w-lg rounded-3xl bg-white p-6 dark:bg-[#08122b]"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Share Medical Document
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {shareTarget.title}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close share dialog"
                  onClick={() => setShareTarget(null)}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-white/12 dark:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/70 p-3 text-xs text-slate-700 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>
                  I explicitly consent to sharing this medical document with the doctor I select below. I understand I can revoke access at any time.
                </span>
              </label>

              <div className="mt-4 space-y-2.5">
                {activeDoctors.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-white/12 dark:text-slate-400">
                    No active doctors in your Healthcare Team yet. Add an authorized doctor in the Team Members tab to share files.
                  </p>
                ) : (
                  activeDoctors.map((member) => {
                    const isShared = sharedRecords.some(
                      (s) => s.fileId === shareTarget.id && s.doctorId === member.doctorId,
                    );
                    const busy = shareBusyDoctorId === member.doctorId;
                    return (
                      <div
                        key={member.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3 dark:border-white/10"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            Dr. {member.doctorName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {member.specialization}
                          </p>
                        </div>
                        {isShared ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRevokeShare(shareTarget, member.doctorId)}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 disabled:opacity-50 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-200"
                          >
                            {busy ? '...' : 'Revoke'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleGrantShare(shareTarget, member)}
                            className="rounded-lg bg-gradient-to-r from-blue-700 to-teal-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            {busy ? '...' : 'Grant Access'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Upgrade Modal (UI-only) */}
      <UpgradeModal
        isOpen={showUpgradeModal}
        currentUsage={clampedCount}
        onClose={() => setShowUpgradeModal(false)}
      />
    </motion.div>
  );
};
