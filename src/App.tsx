/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { useAuth } from './context/AuthContext';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { AssistantPage } from './pages/AssistantPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { WellnessPage } from './pages/WellnessPage';
import type { AppView, DoctorProfile, ThemeMode } from './types/medinova';

const THEME_STORAGE_KEY = 'medinova_theme';

export default function App() {
  const { firebaseUser, emailVerified, authReady, verifyEmailWithOobCode } = useAuth();
  const [activeView, setActiveView] = useState<AppView>('home');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [actionVerifiedBanner, setActionVerifiedBanner] = useState(false);

  // Handoff state between HomePage / AssistantPage -> AppointmentsPage
  const [bookingDoctor, setBookingDoctor] = useState<DoctorProfile | null>(null);
  const [bookingSummary, setBookingSummary] = useState('');
  const [bookingSpecialty, setBookingSpecialty] = useState('All');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage unavailable
    }
  }, [theme]);

  // Handle Firebase email verification links routed back to this app (?mode=verifyEmail&oobCode=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (mode === 'verifyEmail' && oobCode) {
      void verifyEmailWithOobCode(oobCode)
        .then(() => {
          setActionVerifiedBanner(true);
          setActiveView('verify-email');
        })
        .catch(() => {
          setActiveView('verify-email');
        })
        .finally(() => {
          const cleanUrl = `${window.location.origin}${window.location.pathname}`;
          window.history.replaceState({}, document.title, cleanUrl);
        });
    }
  }, [verifyEmailWithOobCode]);

  // Redirect signed-in unverified users away from protected dashboard routes
  useEffect(() => {
    if (!authReady) return;
    if (activeView === 'dashboard' && firebaseUser && !emailVerified) {
      setActiveView('verify-email');
    }
  }, [activeView, authReady, firebaseUser, emailVerified]);

  const navigate = (view: AppView) => {
    if (view === 'dashboard' && firebaseUser && !emailVerified) {
      setActiveView('verify-email');
    } else {
      setActiveView(view);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleTheme = () => {
    setTheme((curr) => (curr === 'dark' ? 'light' : 'dark'));
  };

  const handleSelectDoctorForBooking = (doctor: DoctorProfile) => {
    setBookingDoctor(doctor);
    setBookingSpecialty(doctor.specialization || 'All');
    navigate('appointments');
  };

  const handleBookWithSummary = (summary: string, specialty?: string) => {
    setBookingDoctor(null);
    setBookingSummary(summary);
    setBookingSpecialty(specialty || 'All');
    navigate('appointments');
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col bg-[#f4f8ff] text-slate-900 transition-colors dark:bg-[#050b1a] dark:text-slate-100">
        <Navbar
          activeView={activeView}
          theme={theme}
          onNavigate={navigate}
          onToggleTheme={handleToggleTheme}
        />

        <main className="flex-1">
          {activeView === 'home' && (
            <HomePage
              theme={theme}
              onNavigate={navigate}
              onSelectDoctorForBooking={handleSelectDoctorForBooking}
            />
          )}
          {activeView === 'assistant' && (
            <AssistantPage onBookWithSummary={handleBookWithSummary} />
          )}
          {activeView === 'appointments' && (
            <AppointmentsPage
              initialDoctor={bookingDoctor}
              initialSummary={bookingSummary}
              initialSpecialty={bookingSpecialty}
              onNavigate={navigate}
            />
          )}
          {activeView === 'wellness' && <WellnessPage />}
          {activeView === 'dashboard' && <DashboardPage onNavigate={navigate} />}
          {activeView === 'verify-email' && (
            <VerifyEmailPage
              verifiedByLink={actionVerifiedBanner}
              onVerifiedContinue={() => {
                setActionVerifiedBanner(false);
                navigate(firebaseUser && emailVerified ? 'dashboard' : 'auth');
              }}
              onNavigate={navigate}
            />
          )}
          {activeView === 'auth' && (
            <AuthPage
              onSuccess={() => navigate('dashboard')}
              onRequireVerification={() => navigate('verify-email')}
            />
          )}
        </main>

        {actionVerifiedBanner && activeView === 'verify-email' && (
          <div className="sr-only" role="status">
            Your email has been successfully verified!
          </div>
        )}

        <Footer onNavigate={navigate} />
      </div>
    </MotionConfig>
  );
}
