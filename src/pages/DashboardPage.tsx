import React, { useEffect, useState } from 'react';
import { Loader2, LogOut, ShieldCheck, Stethoscope, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppView, UserRole } from '../types/medinova';
import { AdminDashboard } from './AdminDashboard';
import { DoctorDashboard } from './DoctorDashboard';
import { PatientDashboard } from './PatientDashboard';
import { VerifyEmailPage } from './VerifyEmailPage';

interface DashboardPageProps {
  onNavigate: (view: AppView) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const {
    firebaseUser,
    profile,
    role,
    isAdmin,
    emailVerified,
    pendingVerificationEmail,
    authReady,
    recheckEmailVerification,
    logout,
  } = useAuth();
  const [adminViewMode, setAdminViewMode] = useState<UserRole>('admin');
  const [verifyingAccess, setVerifyingAccess] = useState(true);
  const [verifiedAccessGranted, setVerifiedAccessGranted] = useState(false);

  // Recheck actual Firebase Auth emailVerified status before granting protected dashboard access
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      setVerifiedAccessGranted(false);
      setVerifyingAccess(false);
      return;
    }

    let cancelled = false;
    setVerifyingAccess(true);
    void recheckEmailVerification()
      .then((isVerified) => {
        if (cancelled) return;
        setVerifiedAccessGranted(Boolean(isVerified));
      })
      .catch(() => {
        if (cancelled) return;
        setVerifiedAccessGranted(Boolean(firebaseUser.emailVerified));
      })
      .finally(() => {
        if (!cancelled) setVerifyingAccess(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser?.uid, recheckEmailVerification]);

  if (!authReady || (firebaseUser && verifyingAccess)) {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center gap-3 px-4 py-24 text-sm text-slate-600 dark:text-slate-300">
        <Loader2 className="h-5 w-5 animate-spin text-blue-600 dark:text-teal-300" />
        Verifying your session and email status...
      </div>
    );
  }

  // If unverified user was signed out and bounced here, show the verification screen
  if (!firebaseUser && pendingVerificationEmail) {
    return (
      <VerifyEmailPage
        onVerifiedContinue={() => onNavigate('auth')}
        onNavigate={onNavigate}
      />
    );
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <div className="medi-card p-8">
          <User className="mx-auto h-10 w-10 text-blue-700 dark:text-teal-300" />
          <h1 className="mt-4 font-display text-2xl font-bold text-slate-900 dark:text-white">
            Sign in to access your dashboard
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Access your appointments, private medical record vault, prescriptions, and personalized health tools securely.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auth')}
            className="mt-6 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md hover:from-blue-600 hover:to-teal-500"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  // Strictly block Patient, Doctor, and Admin dashboards until Firebase emailVerified is true
  if (!emailVerified || !verifiedAccessGranted || !firebaseUser.emailVerified) {
    return (
      <VerifyEmailPage
        onVerifiedContinue={() => setVerifiedAccessGranted(true)}
        onNavigate={onNavigate}
      />
    );
  }

  const effectiveRole: UserRole = isAdmin ? adminViewMode : role;

  const handleSignOut = async () => {
    await logout();
    onNavigate('home');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Top account bar */}
      <div className="mb-6 flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-3 sm:flex-row sm:items-center dark:border-white/10 dark:bg-[#08122b]/80">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            {effectiveRole === 'admin' ? (
              <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-teal-300" />
            ) : effectiveRole === 'doctor' ? (
              <Stethoscope className="h-4 w-4 text-blue-700 dark:text-teal-300" />
            ) : (
              <User className="h-4 w-4 text-blue-700 dark:text-teal-300" />
            )}
            {profile?.displayName || firebaseUser.displayName || firebaseUser.email}
          </span>
          <span className="text-slate-400">·</span>
          <span className="capitalize">{role} Account</span>
          {firebaseUser.email && (
            <>
              <span className="hidden text-slate-400 sm:inline">·</span>
              <span className="hidden text-slate-500 sm:inline dark:text-slate-400">
                {firebaseUser.email}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold dark:border-white/12 dark:bg-white/5">
              {(['admin', 'doctor', 'patient'] as UserRole[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAdminViewMode(mode)}
                  className={`rounded-lg px-2.5 py-1 capitalize transition ${
                    adminViewMode === mode
                      ? 'bg-white text-blue-700 shadow-sm dark:bg-teal-500/25 dark:text-teal-200'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:text-rose-600 dark:border-white/12 dark:bg-white/5 dark:text-slate-200 dark:hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {effectiveRole === 'admin' ? (
        <AdminDashboard />
      ) : effectiveRole === 'doctor' ? (
        <DoctorDashboard />
      ) : (
        <PatientDashboard onNavigate={onNavigate} />
      )}
    </div>
  );
};
