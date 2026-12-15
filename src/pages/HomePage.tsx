import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Brain,
  Calendar,
  ChevronDown,
  FileText,
  HeartPulse,
  Lock,
  MapPin,
  MessageSquare,
  PhoneCall,
  Send,
  ShieldCheck,
  Stethoscope,
  Wind,
} from 'lucide-react';
import { HeroAnatomyScene3D, type OrganKey } from '../components/HeroAnatomyScene3D';
import {
  getPublishedArticles,
  getVerifiedDoctors,
  submitContactMessage,
} from '../services/firestoreService';
import type { AppView, DoctorProfile, HealthArticle, ThemeMode } from '../types/medinova';

interface HomePageProps {
  theme: ThemeMode;
  onNavigate: (view: AppView) => void;
  onSelectDoctorForBooking: (doctor: DoctorProfile) => void;
}

const ORGANS: Array<{ key: OrganKey; label: string; detail: string; icon: React.FC<{ className?: string }> }> = [
  { key: 'brain', label: 'Neurological Core', detail: 'AI triage supports headache, dizziness, and sleep guidance.', icon: Brain },
  { key: 'heart', label: 'Cardiovascular Rhythm', detail: 'Live heartbeat visualization with emergency chest-pain red-flag alerts.', icon: HeartPulse },
  { key: 'lungs', label: 'Respiratory System', detail: 'Track breathing symptoms and prepare structured notes for pulmonologists.', icon: Wind },
  { key: 'digestive', label: 'Metabolic & Digestive', detail: 'Explain lab panels, blood glucose markers, and nutrition tips clearly.', icon: Activity },
];

const SERVICES = [
  {
    title: 'Bilingual AI Health Assistant',
    description: 'Ask health questions in English or Hindi using text or voice, receive structured symptom summaries, and explore specialist recommendations.',
    icon: MessageSquare,
    view: 'assistant' as AppView,
  },
  {
    title: 'Medical Report Explainer',
    description: 'Upload PDF, JPG, or PNG lab reports to get clear plain-language explanations of visible values and thoughtful questions for your doctor.',
    icon: FileText,
    view: 'assistant' as AppView,
  },
  {
    title: 'Verified Doctor Booking',
    description: 'Search verified specialists by name or discipline, check real-time slot availability, and book without double-booking conflicts.',
    icon: Calendar,
    view: 'appointments' as AppView,
  },
  {
    title: 'Encrypted Record Vault',
    description: 'Store reports and prescriptions safely in Firebase Storage and control exactly which verified doctors can review each document.',
    icon: Lock,
    view: 'dashboard' as AppView,
  },
  {
    title: 'Daily Wellness Tools',
    description: 'Use the interactive BMI calculator, hydration ring tracker, and medicine reminders synced to your account.',
    icon: HeartPulse,
    view: 'wellness' as AppView,
  },
  {
    title: 'Nearby Hospital Finder',
    description: 'Locate hospitals and emergency clinics around your live GPS location or any searched city with instant directions.',
    icon: MapPin,
    view: 'wellness' as AppView,
  },
];

const FOUNDATIONAL_ARTICLES: HealthArticle[] = [
  {
    id: 'guide-hydration',
    title: 'Why Daily Hydration Shapes Focus, Energy, and Recovery',
    category: 'Preventive Care',
    summary: 'Practical ways to build consistent fluid habits matched to climate and activity level.',
    content:
      'Water regulates core body temperature, transports nutrients, and supports cardiovascular efficiency. Rather than waiting until you feel strongly thirsty, space smaller glasses across morning, midday, and post-activity routines. Monitor light-colored urine as a simple everyday hydration check, and discuss specific limits with a clinician if you have kidney or heart conditions.',
    readMinutes: 4,
    authorName: 'MediNova Editorial Team',
    published: true,
  },
  {
    id: 'guide-labs',
    title: 'Preparing Questions Before Reviewing Your Lab Report',
    category: 'Health Literacy',
    summary: 'Understanding reference ranges and how to make the most of your doctor consultation.',
    content:
      'Laboratory reference ranges reflect typical values across a healthy population, not a standalone diagnosis. Bring a short list of questions to your visit: which markers matter most for my symptoms, should any borderline result be repeated, and how do sleep, fasting, or medications affect this reading? MediNova AI can help summarize visible report terms beforehand.',
    readMinutes: 5,
    authorName: 'MediNova Editorial Team',
    published: true,
  },
  {
    id: 'guide-sleep',
    title: 'Sleep Hygiene Habits Backed by Circadian Science',
    category: 'Wellness',
    summary: 'Small evening adjustments that support restorative rest and morning alertness.',
    content:
      'Consistent wake times anchor your circadian clock better than occasional long weekend catch-up sleep. Aim to dim overhead screens an hour before bed, keep your bedroom cool and dark, and step into natural daylight within 30 minutes of waking. If loud snoring, gasping, or chronic insomnia persists, consult a physician or sleep specialist.',
    readMinutes: 4,
    authorName: 'MediNova Editorial Team',
    published: true,
  },
];

const FAQS = [
  {
    q: 'Does MediNova AI diagnose diseases or prescribe medicines?',
    a: 'No. MediNova AI provides educational health information, symptom organization for doctor visits, and plain-language report explanations. It never diagnoses medical conditions or prescribes treatments.',
  },
  {
    q: 'How are doctors verified on the platform?',
    a: 'Newly registered doctors begin in a pending status and cannot accept consultations until an authorized platform administrator reviews and approves their credentials.',
  },
  {
    q: 'How does MediNova prevent double-booking?',
    a: 'Every appointment booking uses an atomic Firestore transaction that locks the unique combination of doctor ID, date, and time slot simultaneously.',
  },
  {
    q: 'Is my medical data kept private?',
    a: 'Yes. Role-based Firestore and Storage security rules restrict medical records strictly to you, the verified doctors you explicitly choose to share a record with, and authorized administrators.',
  },
  {
    q: 'Can I use the AI assistant in Hindi?',
    a: 'Yes. Switch the language selector between English and Hindi (Devanagari) inside the AI Health Assistant for both text chat and voice input/output.',
  },
];

export const HomePage: React.FC<HomePageProps> = ({ theme, onNavigate, onSelectDoctorForBooking }) => {
  const [selectedOrgan, setSelectedOrgan] = useState<OrganKey>('heart');
  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [articles, setArticles] = useState<HealthArticle[]>(FOUNDATIONAL_ARTICLES);
  const [readingArticle, setReadingArticle] = useState<HealthArticle | null>(null);
  const [openFaq, setOpenFaq] = useState<number>(0);

  // Contact form state
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cSubject, setCSubject] = useState('');
  const [cMessage, setCMessage] = useState('');
  const [cStatus, setCStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [cError, setCError] = useState<string | null>(null);

  useEffect(() => {
    void getVerifiedDoctors().then((list) => setDoctors(list.slice(0, 6)));
    void getPublishedArticles().then((remote) => {
      if (remote.length > 0) setArticles([...remote, ...FOUNDATIONAL_ARTICLES].slice(0, 6));
    });
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCError(null);
    if (cName.trim().length < 2 || !cEmail.includes('@') || cMessage.trim().length < 10) {
      setCError('Please fill out your name, a valid email, and a message of at least 10 characters.');
      return;
    }
    setCStatus('sending');
    try {
      await submitContactMessage({
        name: cName.trim(),
        email: cEmail.trim(),
        subject: cSubject.trim() || 'General Inquiry',
        message: cMessage.trim(),
      });
      setCStatus('sent');
      setCName('');
      setCEmail('');
      setCSubject('');
      setCMessage('');
    } catch {
      setCStatus('error');
      setCError('Could not send your message right now. Please try again after Firebase Firestore rules are deployed.');
    }
  };

  return (
    <div className="w-full">
      {/* 1. Animated 3D Hero Section */}
      <section className="medi-hero-bg relative overflow-hidden border-b border-blue-900/6 dark:border-white/8">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-12 lg:px-8 lg:pb-20 lg:pt-14">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="space-y-6 lg:col-span-6"
          >
            <p className="text-xs font-semibold tracking-wider text-teal-700 dark:text-teal-300">
              Welcome to MediNova AI · Smarter Healthcare. Better Tomorrow.
            </p>

            <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-[3.75rem] [text-wrap:balance]">
              Your Health,{' '}
              <span className="bg-gradient-to-r from-blue-700 via-blue-600 to-teal-500 bg-clip-text text-transparent dark:from-sky-400 dark:to-teal-300">
                Our Intelligence.
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
              Explore interactive 3D anatomy, consult our bilingual English &amp; Hindi AI health
              assistant, explain lab reports safely, and book appointments with verified doctors—all
              in one unified healthcare workspace.
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('appointments')}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-700 to-teal-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-700/20 transition-all hover:from-blue-600 hover:to-teal-500 hover:shadow-xl active:scale-[0.98]"
              >
                <Calendar className="h-4 w-4" />
                Book Appointment
              </button>
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="inline-flex items-center gap-2 rounded-2xl border border-blue-200 bg-white/90 px-6 py-3.5 text-sm font-semibold text-blue-800 shadow-sm transition-all hover:border-teal-400 hover:text-teal-700 dark:border-sky-300/25 dark:bg-white/5 dark:text-sky-100 dark:hover:bg-white/10"
              >
                <MessageSquare className="h-4 w-4 text-teal-600 dark:text-teal-300" />
                AI Health Assistant
              </button>
            </div>

            {/* Clean animated ECG strip */}
            <div className="max-w-md pt-2">
              <svg viewBox="0 0 360 44" className="h-10 w-full overflow-visible" aria-hidden="true">
                <path
                  d="M0 24 L80 24 L95 16 L110 24 L135 24 L145 34 L158 4 L170 38 L182 24 L210 24 L225 14 L240 24 L360 24"
                  fill="none"
                  stroke="url(#heroEcgGrad)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="anim-medi-ecg"
                />
                <defs>
                  <linearGradient id="heroEcgGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.2" />
                    <stop offset="55%" stopColor="#0D9488" />
                    <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.3" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span>Role-based security</span>
                <span aria-hidden="true">·</span>
                <span>English &amp; Hindi AI</span>
                <span aria-hidden="true">·</span>
                <span>Verified specialists</span>
              </div>
            </div>
          </motion.div>

          {/* Right Column: Interactive 3D Human Anatomical Model */}
          <div className="lg:col-span-6">
            <HeroAnatomyScene3D theme={theme} selectedOrgan={selectedOrgan} />
          </div>
        </div>

        {/* Interactive Organ Selector Row (below 3D canvas — zero occlusion) */}
        <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ORGANS.map((organ) => {
              const Icon = organ.icon;
              const active = selectedOrgan === organ.key;
              return (
                <button
                  key={organ.key}
                  type="button"
                  onClick={() => setSelectedOrgan(organ.key)}
                  className={`rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? 'border-teal-500/50 bg-white shadow-md dark:border-teal-400/50 dark:bg-[#0d1c3c]'
                      : 'border-slate-200/70 bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 ${
                        active ? 'text-teal-600 dark:text-teal-300' : 'text-blue-600 dark:text-sky-400'
                      }`}
                    />
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {organ.label}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300/80">
                    {organ.detail}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Our Healthcare Services */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            Our Healthcare Services
          </h2>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-300/80">
            Designed around safety, clarity, and seamless coordination between patients, doctors, and administrators.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map((service) => {
            const Icon = service.icon;
            return (
              <motion.button
                key={service.title}
                type="button"
                whileHover={{ y: -3 }}
                onClick={() => onNavigate(service.view)}
                className="medi-card medi-card-tilt group flex flex-col justify-between rounded-3xl p-6 text-left"
              >
                <div>
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600/12 to-teal-500/15 text-blue-700 dark:from-blue-500/20 dark:to-teal-400/20 dark:text-teal-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display mt-5 text-lg font-semibold text-slate-900 dark:text-white">
                    {service.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300/80">
                    {service.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 transition-transform group-hover:translate-x-1 dark:text-teal-300">
                  Open tool <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* 3. Featured Verified Doctors (Live Firestore Data Only) */}
      <section className="border-y border-slate-200/70 bg-white/55 dark:border-white/10 dark:bg-[#071127]/60">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                Featured Verified Doctors
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/80">
                Only administrator-verified medical professionals appear for patient bookings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="shrink-0 text-sm font-semibold text-blue-700 hover:underline dark:text-teal-300"
            >
              Browse directory →
            </button>
          </div>

          {doctors.length === 0 ? (
            <div className="medi-card mt-8 flex flex-col items-center justify-between gap-6 rounded-3xl p-8 text-center sm:flex-row sm:text-left">
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-teal-500 text-white">
                  <Stethoscope className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Verified Doctor Directory Ready
                  </h3>
                  <p className="mt-1 max-w-xl text-sm text-slate-600 dark:text-slate-300/80">
                    No doctors have been verified in your Firebase database yet. Register a doctor account
                    and approve it from the Admin Panel to publish specialists live here.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="shrink-0 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:from-blue-600 hover:to-teal-500"
              >
                Register as Doctor
              </button>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {doctors.map((docItem) => (
                <article key={docItem.uid} className="medi-card medi-card-tilt flex flex-col justify-between rounded-3xl p-6">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                          {docItem.fullName}
                        </h3>
                        <p className="text-sm font-medium text-teal-700 dark:text-teal-300">
                          {docItem.specialization}
                        </p>
                      </div>
                      <ShieldCheck className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-300" aria-label="Verified doctor" />
                    </div>
                    <p className="mt-3 text-xs text-slate-600 dark:text-slate-300/80">
                      {docItem.qualification} · {docItem.experienceYears} yrs experience
                    </p>
                    {docItem.clinicLocation && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {docItem.clinicLocation}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectDoctorForBooking(docItem)}
                    className="mt-5 w-full rounded-xl bg-blue-700/10 py-2.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-700 hover:text-white dark:bg-teal-400/15 dark:text-teal-200 dark:hover:bg-teal-500 dark:hover:text-slate-950"
                  >
                    Book Consultation
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. How It Works & Why Choose MediNova */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-14 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              How It Works
            </h2>
            <ol className="mt-8 space-y-6">
              {[
                { step: '01', title: 'Create your Patient or Doctor profile', desc: 'Sign in with Google or Email/Password using Firebase Authentication.' },
                { step: '02', title: 'Ask MediNova AI or upload reports', desc: 'Organize symptoms in Hindi or English and explain PDF/image reports safely.' },
                { step: '03', title: 'Book a verified specialist', desc: 'Pick an open time slot protected by atomic double-booking locks.' },
                { step: '04', title: 'Share records & receive prescriptions', desc: 'Grant doctors access to selected reports and track follow-ups from your dashboard.' },
              ].map((item) => (
                <li key={item.step} className="flex gap-4">
                  <span className="font-mono flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-700 to-teal-600 text-xs font-semibold text-white">
                    {item.step}
                  </span>
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300/80">{item.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="lg:col-span-6">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Why Choose MediNova
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                { title: 'Non-Diagnostic Safety', desc: 'AI prompts strictly refuse diagnosis or prescribing and flag emergency symptoms immediately.' },
                { title: 'Server-Side AI Keys', desc: 'Gemini API calls execute through our Express backend so private keys never enter the browser.' },
                { title: 'Verified Providers Only', desc: 'Doctor credentials stay pending until reviewed inside the protected Admin Dashboard.' },
                { title: 'Patient-Controlled Sharing', desc: 'Your medical reports stay private until you toggle sharing with a specific verified doctor.' },
              ].map((item) => (
                <div key={item.title} className="medi-card rounded-2xl p-5">
                  <ShieldCheck className="h-5 w-5 text-teal-600 dark:text-teal-300" />
                  <h3 className="font-display mt-3 text-base font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300/80">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Health Articles & Tips */}
      <section className="border-t border-slate-200/70 bg-white/50 dark:border-white/10 dark:bg-[#071127]/50">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Health Articles &amp; Tips
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/80">
            Practical, evidence-informed guides to help you prepare for every care decision.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {articles.map((art) => (
              <article key={art.id} className="medi-card medi-card-tilt flex flex-col justify-between rounded-3xl p-6">
                <div>
                  <div className="text-xs font-medium text-teal-700 dark:text-teal-300">
                    {art.category} · {art.readMinutes} min read
                  </div>
                  <h3 className="font-display mt-2.5 text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                    {art.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300/80">
                    {art.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReadingArticle(art)}
                  className="mt-5 self-start text-xs font-semibold text-blue-700 hover:underline dark:text-sky-300"
                >
                  Read article →
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Emergency Assistance */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl bg-gradient-to-r from-blue-800 via-blue-700 to-teal-700 p-8 text-white shadow-xl sm:p-10">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-200">
                <PhoneCall className="h-4 w-4" />
                Emergency Assistance
              </div>
              <h2 className="font-display mt-2 text-2xl font-bold sm:text-3xl">
                Experiencing severe symptoms? Seek urgent care immediately.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-blue-100">
                For chest pain, difficulty breathing, sudden numbness, severe bleeding, or loss of
                consciousness, do not wait for an AI reply or online appointment. Contact local emergency
                services right away.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:col-span-5">
              <div className="rounded-2xl bg-white/12 p-4">
                <div className="text-xs text-blue-100">India / EU</div>
                <div className="font-mono mt-1 text-2xl font-bold tabular-nums">112</div>
              </div>
              <div className="rounded-2xl bg-white/12 p-4">
                <div className="text-xs text-blue-100">Ambulance</div>
                <div className="font-mono mt-1 text-2xl font-bold tabular-nums">108</div>
              </div>
              <div className="rounded-2xl bg-white/12 p-4">
                <div className="text-xs text-blue-100">US / Canada</div>
                <div className="font-mono mt-1 text-2xl font-bold tabular-nums">911</div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('wellness')}
                className="flex flex-col items-start justify-between rounded-2xl bg-white p-4 text-left text-blue-900 transition-transform hover:scale-[1.02]"
              >
                <MapPin className="h-4 w-4 text-teal-600" />
                <span className="text-xs font-semibold">Find Nearby Hospital →</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FAQ & Contact Us */}
      <section className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          {/* FAQ */}
          <div className="lg:col-span-6">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Frequently Asked Questions
            </h2>
            <div className="mt-6 space-y-3">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="medi-card overflow-hidden rounded-2xl">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-slate-900 dark:text-white"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-slate-100 px-5 pb-4 pt-3 text-sm leading-relaxed text-slate-600 dark:border-white/10 dark:text-slate-300/85">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Contact Us */}
          <div className="lg:col-span-6">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Contact Us
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/80">
              Questions about onboarding your clinic or platform support? Send a message directly to the admin inbox.
            </p>
            <form onSubmit={handleContactSubmit} className="medi-card mt-6 space-y-4 rounded-3xl p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Your name"
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <input
                  type="email"
                  required
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="Email address"
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
              </div>
              <input
                type="text"
                value={cSubject}
                onChange={(e) => setCSubject(e.target.value)}
                placeholder="Subject (e.g., Doctor verification)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
              <textarea
                required
                rows={4}
                value={cMessage}
                onChange={(e) => setCMessage(e.target.value)}
                placeholder="How can we help?"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
              {cError && <p className="text-xs text-rose-600 dark:text-rose-300">{cError}</p>}
              {cStatus === 'sent' && (
                <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
                  Message received. Thank you for reaching out to MediNova AI!
                </p>
              )}
              <button
                type="submit"
                disabled={cStatus === 'sending'}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:from-blue-600 hover:to-teal-500 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {cStatus === 'sending' ? 'Sending…' : 'Send Message'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Article Reader Modal */}
      {readingArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 medi-glass-blur"
          onClick={() => setReadingArticle(null)}
        >
          <div
            className="medi-card max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-xs font-medium text-teal-700 dark:text-teal-300">
              {readingArticle.category} · {readingArticle.readMinutes} min read · {readingArticle.authorName}
            </div>
            <h3 className="font-display mt-2 text-2xl font-bold text-slate-900 dark:text-white">
              {readingArticle.title}
            </h3>
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {readingArticle.content}
            </p>
            <button
              type="button"
              onClick={() => setReadingArticle(null)}
              className="mt-6 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
