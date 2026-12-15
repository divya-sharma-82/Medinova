import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Clock,
  Crown,
  HardDrive,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { FREE_PLAN_FILE_LIMIT } from '../../services/patientWorkspaceService';

interface UpgradeModalProps {
  isOpen: boolean;
  currentUsage: number;
  onClose: () => void;
}

const FREE_FEATURES = [
  `Up to ${FREE_PLAN_FILE_LIMIT} medical documents stored securely`,
  '10 MB max per PDF, JPG, or PNG file',
  'Organize by category, rename & preview',
  'Explicit consent-based doctor sharing',
];

const PREMIUM_FEATURES = [
  'Expanded / unlimited medical document vault',
  'Higher per-file size limit for large MRI & CT scans',
  'Priority encrypted backup & multi-doctor sharing',
  'Advanced health archive search & version history',
];

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  isOpen,
  currentUsage,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="medinova-upgrade-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="medi-card relative w-full max-w-2xl overflow-hidden rounded-3xl border border-blue-200/70 bg-white shadow-2xl dark:border-teal-400/25 dark:bg-[#08122b]"
          >
            {/* Top accent bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-blue-700 via-cyan-500 to-teal-500" />

            <div className="p-6 sm:p-7">
              {/* Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-700 to-teal-500 text-white shadow-md shadow-blue-700/20">
                    <Crown className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id="medinova-upgrade-title"
                        className="font-display text-xl font-bold text-slate-900 dark:text-white"
                      >
                        MediNova AI Storage Plans
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/70 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300">
                        <Clock className="h-3 w-3" />
                        Coming Soon
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      Upgrade your MediNova AI plan to unlock more storage.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close upgrade modal"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-blue-300 hover:text-slate-800 dark:border-white/12 dark:text-slate-300 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Current usage summary strip */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 text-xs dark:border-white/10 dark:bg-white/[0.04]">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <HardDrive className="h-4 w-4 text-blue-700 dark:text-teal-300" />
                  Current Free Plan usage:{' '}
                  <strong className="tabular-nums text-slate-900 dark:text-white">
                    {Math.min(currentUsage, FREE_PLAN_FILE_LIMIT)} of {FREE_PLAN_FILE_LIMIT} files used
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" />
                  Existing files remain safe & accessible
                </span>
              </div>

              {/* Plan Comparison */}
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {/* Free Plan */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white/80 p-5 dark:border-white/12 dark:bg-white/[0.03]">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        Free Plan
                      </h3>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                        Current
                      </span>
                    </div>
                    <p className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white">
                      $0
                      <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        / month
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Essential personal medical vault.
                    </p>
                    <ul className="mt-4 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                      {FREE_FEATURES.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-teal-300" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    className="mt-5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    Continue on Free Plan
                  </button>
                </div>

                {/* Premium Plan */}
                <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-blue-500/45 bg-gradient-to-br from-blue-50 via-white to-teal-50/70 p-5 shadow-md shadow-blue-700/10 dark:border-teal-400/40 dark:from-blue-950/60 dark:via-[#0b1736] dark:to-teal-950/40">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-slate-900 dark:text-white">
                        <Sparkles className="h-4 w-4 text-blue-700 dark:text-teal-300" />
                        Premium Plan
                      </h3>
                      <span className="rounded-md border border-amber-300/80 bg-amber-100/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-200">
                        Coming Soon
                      </span>
                    </div>
                    <p className="mt-2 font-display text-2xl font-bold text-blue-800 dark:text-teal-200">
                      Coming Soon
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      Expanded storage & priority medical archiving.
                    </p>
                    <ul className="mt-4 space-y-2.5 text-xs text-slate-700 dark:text-slate-100">
                      {PREMIUM_FEATURES.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-300" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled
                    className="mt-5 inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700/75 to-teal-600/75 px-4 py-2 text-xs font-semibold text-white opacity-85"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Premium Subscriptions — Coming Soon
                  </button>
                </div>
              </div>

              <p className="mt-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
                No payment is charged. Delete unused documents anytime to free up a slot on your Free Plan.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
