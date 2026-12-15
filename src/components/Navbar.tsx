import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppView, ThemeMode } from '../types/medinova';
import { MediNovaLogo } from './MediNovaLogo';

interface NavbarProps {
  activeView: AppView;
  theme: ThemeMode;
  onNavigate: (view: AppView) => void;
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ view: AppView; label: string }> = [
  { view: 'home', label: 'Home' },
  { view: 'assistant', label: 'AI Assistant' },
  { view: 'appointments', label: 'Appointments' },
  { view: 'wellness', label: 'Wellness' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeView,
  theme,
  onNavigate,
  onToggleTheme,
}) => {
  const { firebaseUser, role, emailVerified } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  const primaryView: AppView = !firebaseUser
    ? 'auth'
    : !emailVerified
      ? 'verify-email'
      : 'dashboard';

  const primaryLabel = !firebaseUser
    ? 'Sign In'
    : !emailVerified
      ? 'Verify Email'
      : role === 'admin'
        ? 'Admin Panel'
        : role === 'doctor'
          ? 'Doctor Portal'
          : 'Dashboard';

  return (
    <header className="sticky top-0 z-50 w-full border-b border-blue-900/8 bg-white/88 medi-glass-blur transition-colors dark:border-sky-300/12 dark:bg-[#050b1a]/88">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Brand Logo */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
        >
          <MediNovaLogo size={34} />
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleNav(item.view)}
                className={`relative shrink-0 whitespace-nowrap py-1 text-sm font-medium transition-colors ${
                  active
                    ? 'text-blue-700 dark:text-teal-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[21px] h-[2px] rounded-full bg-gradient-to-r from-blue-600 to-teal-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme switch + single primary action */}
        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-400/50 hover:text-blue-700 dark:border-white/12 dark:bg-white/5 dark:text-sky-200 dark:hover:text-white"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => handleNav(primaryView)}
            className="hidden shrink-0 whitespace-nowrap rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-blue-700/20 transition-all hover:from-blue-600 hover:to-teal-500 hover:shadow-lg sm:inline-flex"
          >
            {primaryLabel}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 md:hidden dark:border-white/12 dark:text-slate-200"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden dark:border-white/10 dark:bg-[#071128]">
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.view}
                type="button"
                onClick={() => handleNav(item.view)}
                className={`rounded-xl px-3 py-2.5 text-left text-sm font-medium ${
                  activeView === item.view
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-teal-300'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNav(primaryView)}
              className="mt-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-3 py-2.5 text-center text-sm font-semibold text-white"
            >
              {primaryLabel}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
