import React from 'react';
import { motion } from 'motion/react';
import { LogIn, Mail, MailCheck, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MediNovaLogo } from '../components/MediNovaLogo';
import type { AppView } from '../types/medinova';

interface VerifyEmailPageProps {
  onVerifiedContinue: () => void;
  onNavigate: (view: AppView) => void;
  verifiedByLink?: boolean;
}

export const VerifyEmailPage: React.FC<VerifyEmailPageProps> = ({
  onVerifiedContinue,
  onNavigate,
  verifiedByLink = false,
}) => {
  const { firebaseUser, emailVerified, pendingVerificationEmail, clearPendingVerification } =
    useAuth();

  const targetEmail = pendingVerificationEmail || firebaseUser?.email || '';
  const showVerifiedSuccess = verifiedByLink || (Boolean(firebaseUser) && emailVerified);

  const handleGoToLogin = () => {
    clearPendingVerification();
    onNavigate('auth');
  };

  if (showVerifiedSuccess) {
    return (
      <div className="medi-hero-bg flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="medi-card w-full max-w-md rounded-3xl p-8 text-center"
        >
          <div className="flex justify-center">
            <MediNovaLogo size={38} />
          </div>

          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
            className="mx-auto mt-7 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500/15 to-teal-500/20 ring-1 ring-emerald-500/30"
          >
            <MailCheck className="h-12 w-12 text-emerald-600 dark:text-teal-300" />
          </motion.div>

          <h1 className="mt-6 font-display text-2xl font-bold text-slate-900 dark:text-white">
            Your email has been successfully verified!
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300/85">
            {firebaseUser?.email
              ? `${firebaseUser.email} is confirmed. You can now access your account.`
              : 'Your email is confirmed. Please log in to continue to your MediNova AI account.'}
          </p>

          <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4" />
            Verified via Firebase Authentication
          </div>

          <button
            type="button"
            onClick={firebaseUser ? onVerifiedContinue : handleGoToLogin}
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-700/20 transition-all hover:from-blue-600 hover:to-teal-500"
          >
            <LogIn className="h-4 w-4" />
            {firebaseUser ? 'Continue to Dashboard' : 'Login'}
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="medi-hero-bg flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="medi-card w-full max-w-md rounded-3xl p-8 text-center"
      >
        <div className="flex justify-center">
          <MediNovaLogo size={38} />
        </div>

        {/* Animated Email Envelope */}
        <div className="relative mx-auto mt-6 flex h-24 w-24 items-center justify-center">
          <motion.div
            aria-hidden="true"
            animate={{ scale: [1, 1.12, 1], opacity: [0.45, 0.18, 0.45] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 rounded-full bg-gradient-to-tr from-blue-600/25 to-teal-500/25"
          />
          <motion.div
            animate={{ y: [0, -5, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
            className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50 to-white shadow-lg shadow-blue-700/10 dark:border-teal-400/25 dark:from-[#0f234c] dark:to-[#0a1836]"
          >
            <Mail className="h-9 w-9 text-blue-700 dark:text-teal-300" />
          </motion.div>
        </div>

        <h1 className="mt-5 font-display text-2xl font-bold text-slate-900 dark:text-white">
          Verify Your Email
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          We have sent you a verification email to{' '}
          <span className="font-semibold text-blue-700 dark:text-teal-300 break-all">
            {targetEmail || 'your email address'}
          </span>
          . Please verify it and log in.
        </p>

        <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/75 p-4 text-left text-xs leading-relaxed text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300/85">
          <ol className="list-decimal space-y-1 pl-4">
            <li>Open the verification email sent to your inbox.</li>
            <li>Check your Spam or Promotions folder if it doesn&apos;t appear right away.</li>
            <li>Click the verification link, then return here and log in.</li>
          </ol>
        </div>

        <button
          type="button"
          onClick={handleGoToLogin}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-700/20 transition-all hover:from-blue-600 hover:to-teal-500"
        >
          <LogIn className="h-4 w-4" />
          Login
        </button>
      </motion.div>
    </div>
  );
};
