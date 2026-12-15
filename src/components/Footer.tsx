import React from 'react';
import type { AppView } from '../types/medinova';
import { MediNovaLogo } from './MediNovaLogo';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  return (
    <footer className="border-t border-slate-200/80 bg-white/70 dark:border-white/10 dark:bg-[#040916]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <MediNovaLogo size={34} />
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300/80">
              Smarter Healthcare. Better Tomorrow. Combining interactive 3D anatomy, bilingual AI health
              guidance, verified doctor appointments, and secure medical record storage.
            </p>
            <p className="mt-4 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Medical Disclaimer: MediNova AI provides educational health information only and never
              diagnoses diseases or prescribes medications. Always consult a qualified physician for
              medical advice or call emergency services (112 / 108 / 911) in an emergency.
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Platform
            </h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-600 dark:text-slate-300/80">
              <li>
                <button type="button" onClick={() => onNavigate('home')} className="hover:text-blue-700 dark:hover:text-teal-300">
                  Home
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('assistant')} className="hover:text-blue-700 dark:hover:text-teal-300">
                  AI Health Assistant
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('appointments')} className="hover:text-blue-700 dark:hover:text-teal-300">
                  Book Appointment
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('wellness')} className="hover:text-blue-700 dark:hover:text-teal-300">
                  Wellness &amp; Tools
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Emergency Help
            </h3>
            <ul className="mt-3 space-y-2 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300/80">
              <li>National Emergency: 112</li>
              <li>Ambulance (India): 108</li>
              <li>Emergency (US/CA): 911</li>
              <li>Mental Health Crisis: 988</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-slate-200/70 pt-6 text-xs text-slate-500 sm:flex-row dark:border-white/10 dark:text-slate-400">
          <span>© {new Date().getFullYear()} MediNova AI. Your Health, Our Intelligence.</span>
          <span>Powered by Firebase &amp; Gemini API</span>
        </div>
      </div>
    </footer>
  );
};
