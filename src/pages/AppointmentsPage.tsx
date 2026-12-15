import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Loader2, Search, ShieldCheck, Stethoscope } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  bookAppointmentTransaction,
  getBookedSlotsForDoctorDate,
  getVerifiedDoctors,
} from '../services/firestoreService';
import {
  DEFAULT_TIME_SLOTS,
  SPECIALIZATIONS,
  type AppView,
  type DoctorProfile,
} from '../types/medinova';

interface AppointmentsPageProps {
  initialDoctor?: DoctorProfile | null;
  initialSummary?: string;
  initialSpecialty?: string;
  onNavigate: (view: AppView) => void;
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export const AppointmentsPage: React.FC<AppointmentsPageProps> = ({
  initialDoctor,
  initialSummary = '',
  initialSpecialty = 'All',
  onNavigate,
}) => {
  const { firebaseUser, profile, emailVerified } = useAuth();
  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState(
    SPECIALIZATIONS.includes(initialSpecialty as (typeof SPECIALIZATIONS)[number])
      ? initialSpecialty
      : 'All',
  );

  const [selectedDoctor, setSelectedDoctor] = useState<DoctorProfile | null>(initialDoctor ?? null);
  const [date, setDate] = useState(getTodayIso());
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [timeSlot, setTimeSlot] = useState('');
  const [reason, setReason] = useState('');
  const [symptomSummary, setSymptomSummary] = useState(initialSummary);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);

  useEffect(() => {
    void getVerifiedDoctors().then((list) => {
      setDoctors(list);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!selectedDoctor || !date) {
      setBookedSlots([]);
      return;
    }
    void getBookedSlotsForDoctorDate(selectedDoctor.uid, date).then((slots) => {
      setBookedSlots(slots);
      if (slots.includes(timeSlot)) setTimeSlot('');
    });
  }, [selectedDoctor, date, timeSlot]);

  const filteredDoctors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return doctors.filter((doc) => {
      const matchSpec = specialty === 'All' || doc.specialization === specialty;
      const matchSearch =
        !q ||
        doc.fullName.toLowerCase().includes(q) ||
        doc.specialization.toLowerCase().includes(q) ||
        (doc.clinicLocation ?? '').toLowerCase().includes(q);
      return matchSpec && matchSearch;
    });
  }, [doctors, search, specialty]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!firebaseUser) {
      onNavigate('auth');
      return;
    }
    if (!emailVerified || !firebaseUser.emailVerified) {
      onNavigate('verify-email');
      return;
    }
    if (!selectedDoctor || !date || !timeSlot) {
      setError('Please select a verified doctor, date, and available time slot.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await bookAppointmentTransaction({
        patientId: firebaseUser.uid,
        patientName: profile?.displayName || firebaseUser.displayName || 'Patient',
        doctorId: selectedDoctor.uid,
        doctorName: selectedDoctor.fullName,
        specialization: selectedDoctor.specialization,
        date,
        timeSlot,
        reason,
        symptomSummary,
      });
      setConfirmedId(id);
      setBookedSlots((prev) => [...prev, timeSlot]);
      setTimeSlot('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const slots = selectedDoctor?.availableSlots?.length
    ? selectedDoctor.availableSlots
    : DEFAULT_TIME_SLOTS;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
          Book Appointment
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/80">
          Search verified doctors, view open time slots, and confirm with atomic double-booking protection.
        </p>
      </div>

      {/* Filters */}
      <div className="mb-8 grid gap-3 sm:grid-cols-12">
        <div className="medi-card flex h-12 items-center gap-2.5 rounded-2xl px-4 sm:col-span-8">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search verified doctors by name, specialty, or clinic…"
            className="w-full bg-transparent text-sm text-slate-900 focus:outline-none dark:text-white"
          />
        </div>
        <select
          value={specialty}
          onChange={(e) => setSpecialty(e.target.value)}
          className="medi-card h-12 rounded-2xl px-4 text-sm text-slate-800 focus:outline-none dark:text-white sm:col-span-4"
        >
          <option value="All">All Specializations</option>
          {SPECIALIZATIONS.map((s) => (
            <option key={s} value={s} className="text-slate-900">
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Doctor Directory */}
        <div className="space-y-4 lg:col-span-7">
          {loading ? (
            <div className="medi-card flex h-44 items-center justify-center rounded-3xl">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="medi-card rounded-3xl p-8 text-center">
              <Stethoscope className="mx-auto h-10 w-10 text-teal-600 dark:text-teal-300" />
              <h2 className="font-display mt-3 text-lg font-semibold text-slate-900 dark:text-white">
                No verified doctors match your filter
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300/80">
                Only admin-verified specialists appear here. Doctors can register and request verification from the Admin Panel.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="mt-4 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-2.5 text-xs font-semibold text-white"
              >
                Register as Doctor
              </button>
            </div>
          ) : (
            filteredDoctors.map((doc) => {
              const selected = selectedDoctor?.uid === doc.uid;
              return (
                <button
                  key={doc.uid}
                  type="button"
                  onClick={() => {
                    setSelectedDoctor(doc);
                    setConfirmedId(null);
                    setError(null);
                  }}
                  className={`medi-card w-full rounded-3xl p-5 text-left transition-all ${
                    selected ? 'border-teal-500 ring-2 ring-teal-500/20' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                          {doc.fullName}
                        </h3>
                        <ShieldCheck className="h-4 w-4 text-teal-600 dark:text-teal-300" />
                      </div>
                      <p className="text-sm font-medium text-blue-700 dark:text-teal-300">
                        {doc.specialization}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300/80">
                        {doc.qualification} · {doc.experienceYears} years experience
                      </p>
                    </div>
                    {typeof doc.consultationFee === 'number' && doc.consultationFee > 0 && (
                      <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                        ₹{doc.consultationFee}
                      </div>
                    )}
                  </div>
                  {doc.bio && (
                    <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300/75">
                      {doc.bio}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Booking Panel */}
        <aside className="lg:col-span-5">
          <div className="medi-card sticky top-24 rounded-3xl p-6">
            {confirmedId ? (
              <div className="space-y-4 py-4 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-teal-600 dark:text-teal-300" />
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  Appointment Requested!
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300/80">
                  Reference <span className="font-mono">{confirmedId.slice(0, 8)}</span>. Your slot has
                  been locked against double booking and sent to {selectedDoctor?.fullName}.
                </p>
                <div className="flex justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className="rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 py-2.5 text-xs font-semibold text-white"
                  >
                    View Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmedId(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
                  >
                    Book Another
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleBook} className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {selectedDoctor ? `Book ${selectedDoctor.fullName}` : 'Select a Doctor'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {selectedDoctor
                      ? selectedDoctor.specialization
                      : 'Choose any verified doctor on the left to pick a date & time.'}
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Calendar className="h-3.5 w-3.5 text-blue-600" />
                    Consultation Date
                  </label>
                  <input
                    type="date"
                    min={getTodayIso()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    disabled={!selectedDoctor}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-teal-600" />
                    Available Time Slots
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {slots.map((slot) => {
                      const isTaken = bookedSlots.includes(slot);
                      const active = timeSlot === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={!selectedDoctor || isTaken}
                          onClick={() => setTimeSlot(slot)}
                          className={`rounded-xl border px-3 py-2 font-mono text-xs tabular-nums transition-all ${
                            isTaken
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-white/5 dark:bg-white/5'
                              : active
                                ? 'border-teal-600 bg-gradient-to-r from-blue-700 to-teal-600 text-white shadow-sm'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
                          }`}
                        >
                          {slot} {isTaken ? '(Booked)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Reason for Visit
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g., Follow-up checkup, persistent fatigue"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Symptom Summary (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={symptomSummary}
                    onChange={(e) => setSymptomSummary(e.target.value)}
                    placeholder="Paste or attach your AI Health Assistant symptom summary…"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                </div>

                {error && (
                  <p className="rounded-xl bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-200">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || !selectedDoctor}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-md hover:from-blue-600 hover:to-teal-500 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {firebaseUser
                    ? emailVerified
                      ? 'Confirm Appointment'
                      : 'Verify Email to Book'
                    : 'Sign In to Book'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
