import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createArticle,
  createNotification,
  deleteArticle,
  formatTimestampDate,
  getAllAppointmentsForAdmin,
  getAllDoctorsForAdmin,
  getAllUsersForAdmin,
  getContactMessagesForAdmin,
  getPublishedArticles,
  setDoctorVerificationStatus,
} from '../services/firestoreService';
import type {
  Appointment,
  ContactMessage,
  DoctorProfile,
  HealthArticle,
  NotificationType,
  UserProfile,
} from '../types/medinova';

type AdminTab = 'verification' | 'users' | 'appointments' | 'articles' | 'messages' | 'notify';

export const AdminDashboard: React.FC = () => {
  const { isAdmin, profile } = useAuth();
  const [tab, setTab] = useState<AdminTab>('verification');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [articles, setArticles] = useState<HealthArticle[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [busyDoctorId, setBusyDoctorId] = useState<string | null>(null);

  // Article form
  const [articleTitle, setArticleTitle] = useState('');
  const [articleCategory, setArticleCategory] = useState('Preventive Care');
  const [articleReadMins, setArticleReadMins] = useState(4);
  const [articleSummary, setArticleSummary] = useState('');
  const [articleContent, setArticleContent] = useState('');
  const [publishingArticle, setPublishingArticle] = useState(false);

  // Notification form
  const [notifUserId, setNotifUserId] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifType, setNotifType] = useState<NotificationType>('system');
  const [sendingNotif, setSendingNotif] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [u, d, a, art, msg] = await Promise.all([
        getAllUsersForAdmin(),
        getAllDoctorsForAdmin(),
        getAllAppointmentsForAdmin(),
        getPublishedArticles(),
        getContactMessagesForAdmin(),
      ]);
      setUsers(u);
      setDoctors(d);
      setAppointments(a);
      setArticles(art);
      setMessages(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin data. Check Firestore rules.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const kpis = useMemo(() => {
    const verifiedCount = doctors.filter((d) => d.verificationStatus === 'verified').length;
    const pendingCount = doctors.filter((d) => d.verificationStatus === 'pending').length;
    return [
      { label: 'Total Users', value: users.length },
      { label: 'Total Doctors', value: doctors.length },
      { label: 'Verified Doctors', value: verifiedCount },
      { label: 'Pending Reviews', value: pendingCount },
      { label: 'Appointments', value: appointments.length },
    ];
  }, [users, doctors, appointments]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  if (!isAdmin) {
    return (
      <div className="medi-card p-8 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
        <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
          Administrator Access Required
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Your account does not have administrator privileges for this section.
        </p>
      </div>
    );
  }

  const handleVerifyDoctor = async (doctorId: string, status: 'verified' | 'rejected') => {
    setBusyDoctorId(doctorId);
    setError(null);
    try {
      await setDoctorVerificationStatus(doctorId, status);
      setDoctors((prev) =>
        prev.map((d) => (d.uid === doctorId ? { ...d, verificationStatus: status } : d)),
      );
      flashNotice(`Doctor status updated to ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update doctor status.');
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handlePublishArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!articleTitle.trim() || !articleSummary.trim() || !articleContent.trim()) return;
    setPublishingArticle(true);
    setError(null);
    try {
      await createArticle({
        title: articleTitle.trim(),
        category: articleCategory.trim(),
        summary: articleSummary.trim(),
        content: articleContent.trim(),
        readMinutes: Math.max(1, Number(articleReadMins) || 4),
        authorName: profile?.displayName || 'MediNova Editorial',
        published: true,
      });
      const updated = await getPublishedArticles();
      setArticles(updated);
      setArticleTitle('');
      setArticleSummary('');
      setArticleContent('');
      flashNotice('Health article published to homepage.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish article.');
    } finally {
      setPublishingArticle(false);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    setError(null);
    try {
      await deleteArticle(id);
      setArticles((prev) => prev.filter((a) => a.id !== id));
      flashNotice('Article deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete article.');
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifUserId.trim() || !notifTitle.trim() || !notifMessage.trim()) return;
    setSendingNotif(true);
    setError(null);
    try {
      await createNotification(notifUserId.trim(), notifTitle.trim(), notifMessage.trim(), notifType);
      setNotifTitle('');
      setNotifMessage('');
      flashNotice('Notification sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send notification.');
    } finally {
      setSendingNotif(false);
    }
  };

  const TABS: Array<{ key: AdminTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { key: 'verification', label: 'Doctor Verification', icon: ShieldCheck },
    { key: 'users', label: 'Users', icon: Users },
    { key: 'appointments', label: 'Appointments', icon: Calendar },
    { key: 'articles', label: 'Health Articles', icon: BookOpen },
    { key: 'messages', label: 'Contact Inbox', icon: Mail },
    { key: 'notify', label: 'Send Notification', icon: Bell },
  ];

  return (
    <div className="space-y-6">
      <div className="medi-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-teal-300">
            Admin Panel
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
            Platform Operations &amp; Verification
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300/80">
            Review doctor credentials, monitor live appointments, publish articles, and manage support inquiries.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-white/12 dark:bg-white/5 dark:text-slate-200"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((item) => (
          <div key={item.label} className="medi-card p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              {item.value}
            </p>
          </div>
        ))}
      </div>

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
          Loading platform records...
        </div>
      ) : (
        <>
          {tab === 'verification' && (
            <div className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Doctor Credential Queue ({doctors.length})
              </h2>
              {doctors.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No doctors registered yet.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {doctors.map((docItem) => (
                    <div
                      key={docItem.uid}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/80 p-4 sm:flex-row sm:items-center dark:border-white/10"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Dr. {docItem.fullName} · {docItem.specialization}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {docItem.qualification || 'Qualification not provided'} · {docItem.experienceYears} yrs · License: {docItem.licenseNumber || 'N/A'}
                        </p>
                        <p className="mt-1 text-xs capitalize text-slate-600 dark:text-slate-300">
                          Status: <span className="font-semibold">{docItem.verificationStatus}</span>
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyDoctorId === docItem.uid || docItem.verificationStatus === 'verified'}
                          onClick={() => void handleVerifyDoctor(docItem.uid, 'verified')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-45"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyDoctorId === docItem.uid || docItem.verificationStatus === 'rejected'}
                          onClick={() => void handleVerifyDoctor(docItem.uid, 'rejected')}
                          className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 disabled:opacity-45 dark:border-rose-400/25 dark:text-rose-300"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'users' && (
            <div className="medi-card overflow-x-auto p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Registered Users ({users.length})
              </h2>
              <table className="mt-4 w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Email</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 font-medium">UID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {users.map((u) => (
                    <tr key={u.uid} className="text-slate-800 dark:text-slate-200">
                      <td className="py-2.5 pr-4 font-medium">{u.displayName}</td>
                      <td className="py-2.5 pr-4">{u.email}</td>
                      <td className="py-2.5 pr-4 capitalize">{u.role}</td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-500">{u.uid}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'appointments' && (
            <div className="medi-card overflow-x-auto p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                All Appointments ({appointments.length})
              </h2>
              <table className="mt-4 w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Date</th>
                    <th className="py-2 pr-4 font-medium">Patient</th>
                    <th className="py-2 pr-4 font-medium">Doctor</th>
                    <th className="py-2 pr-4 font-medium">Specialty</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {appointments.map((a) => (
                    <tr key={a.id} className="text-slate-800 dark:text-slate-200">
                      <td className="py-2.5 pr-4 tabular-nums">
                        {a.date} · {a.timeSlot}
                      </td>
                      <td className="py-2.5 pr-4">{a.patientName}</td>
                      <td className="py-2.5 pr-4">Dr. {a.doctorName}</td>
                      <td className="py-2.5 pr-4">{a.specialization}</td>
                      <td className="py-2.5 capitalize font-semibold">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'articles' && (
            <div className="space-y-6">
              <form onSubmit={(e) => void handlePublishArticle(e)} className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Publish Health Article
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Title *</label>
                    <input
                      type="text"
                      required
                      value={articleTitle}
                      onChange={(e) => setArticleTitle(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Category</label>
                    <input
                      type="text"
                      value={articleCategory}
                      onChange={(e) => setArticleCategory(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Read Time (minutes)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={articleReadMins}
                      onChange={(e) => setArticleReadMins(Number(e.target.value) || 4)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Summary *</label>
                    <textarea
                      rows={2}
                      required
                      value={articleSummary}
                      onChange={(e) => setArticleSummary(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Full Content *</label>
                    <textarea
                      rows={4}
                      required
                      value={articleContent}
                      onChange={(e) => setArticleContent(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={publishingArticle}
                  className="mt-4 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {publishingArticle ? 'Publishing...' : 'Publish Article'}
                </button>
              </form>

              <div className="medi-card p-6">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Published Articles ({articles.length})
                </h2>
                <div className="mt-4 space-y-3">
                  {articles.map((art) => (
                    <div
                      key={art.id}
                      className="flex items-start justify-between gap-4 rounded-xl border border-slate-200/80 p-4 dark:border-white/10"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{art.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {art.category} · {art.readMinutes} min read
                        </p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{art.summary}</p>
                      </div>
                      <button
                        type="button"
                        aria-label="Delete article"
                        onClick={() => void handleDeleteArticle(art.id)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 dark:border-rose-400/25 dark:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'messages' && (
            <div className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Contact Messages ({messages.length})
              </h2>
              {messages.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No messages received yet.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {messages.map((m) => (
                    <div key={m.id} className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 dark:text-white">{m.subject}</p>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {formatTimestampDate(m.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-blue-700 dark:text-teal-300">
                        {m.name} ({m.email})
                      </p>
                      <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{m.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'notify' && (
            <form onSubmit={(e) => void handleSendNotification(e)} className="medi-card p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Send Direct Notification
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Recipient User
                  </label>
                  <select
                    required
                    value={notifUserId}
                    onChange={(e) => setNotifUserId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  >
                    <option value="">Select user...</option>
                    {users.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.role}) — {u.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Type</label>
                  <select
                    value={notifType}
                    onChange={(e) => setNotifType(e.target.value as NotificationType)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  >
                    <option value="system">System</option>
                    <option value="appointment">Appointment</option>
                    <option value="verification">Verification</option>
                    <option value="record">Record</option>
                    <option value="reminder">Reminder</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Title *</label>
                  <input
                    type="text"
                    required
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Message *</label>
                  <textarea
                    rows={3}
                    required
                    value={notifMessage}
                    onChange={(e) => setNotifMessage(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={sendingNotif}
                className="mt-4 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {sendingNotif ? 'Sending...' : 'Send Notification'}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
};
