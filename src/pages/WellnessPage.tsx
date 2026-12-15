import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Droplets,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  deleteUserReminder,
  getUserReminders,
  saveUserReminder,
} from '../services/firestoreService';
import type { MedicineReminder } from '../types/medinova';

interface HospitalResult {
  id: number;
  name: string;
  lat: number;
  lon: number;
  distanceKm: number;
  address?: string;
  phone?: string;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const WellnessPage: React.FC = () => {
  const { firebaseUser, emailVerified } = useAuth();

  // --- BMI Calculator ---
  const [heightCm, setHeightCm] = useState('170');
  const [weightKg, setWeightKg] = useState('65');
  const hNum = Number(heightCm);
  const wNum = Number(weightKg);
  const bmi = hNum > 40 && wNum > 10 ? wNum / ((hNum / 100) * (hNum / 100)) : 0;
  const bmiInfo = (() => {
    if (bmi === 0) return { label: 'Enter values', color: 'text-slate-500', pct: 0 };
    if (bmi < 18.5) return { label: 'Underweight', color: 'text-sky-600 dark:text-sky-400', pct: 18 };
    if (bmi < 25) return { label: 'Healthy range', color: 'text-teal-600 dark:text-teal-400', pct: 46 };
    if (bmi < 30) return { label: 'Overweight', color: 'text-amber-600 dark:text-amber-400', pct: 74 };
    return { label: 'Obese range', color: 'text-rose-600 dark:text-rose-400', pct: 94 };
  })();

  // --- Water Intake Tracker ---
  const todayKey = `medinova_water_${new Date().toISOString().slice(0, 10)}`;
  const [waterGoal, setWaterGoal] = useState<number>(2500);
  const [waterMl, setWaterMl] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(todayKey) || '0') || 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(todayKey, String(waterMl));
    } catch {
      // Ignore
    }
  }, [todayKey, waterMl]);

  const waterPct = Math.min(100, Math.round((waterMl / Math.max(250, waterGoal)) * 100));

  // --- Medicine Reminders ---
  const [reminders, setReminders] = useState<MedicineReminder[]>(() => {
    try {
      const raw = localStorage.getItem('medinova_reminders');
      return raw ? (JSON.parse(raw) as MedicineReminder[]) : [];
    } catch {
      return [];
    }
  });
  const [remName, setRemName] = useState('');
  const [remDose, setRemDose] = useState('');
  const [remTime, setRemTime] = useState('08:00');

  useEffect(() => {
    if (firebaseUser && emailVerified) {
      void getUserReminders(firebaseUser.uid).then((list) => {
        if (list.length > 0) setReminders(list);
      });
    }
  }, [firebaseUser, emailVerified]);

  useEffect(() => {
    try {
      localStorage.setItem('medinova_reminders', JSON.stringify(reminders));
    } catch {
      // Ignore
    }
  }, [reminders]);

  const addReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remName.trim()) return;
    const item: MedicineReminder = {
      id: `rem_${Date.now()}`,
      name: remName.trim(),
      dosage: remDose.trim() || '1 dose',
      time: remTime,
      frequency: 'Daily',
      takenToday: false,
      createdAt: Date.now(),
    };
    setReminders((prev) => [item, ...prev]);
    if (firebaseUser && emailVerified) void saveUserReminder(firebaseUser.uid, item);
    setRemName('');
    setRemDose('');
  };

  const toggleReminder = (rem: MedicineReminder) => {
    const updated = { ...rem, takenToday: !rem.takenToday };
    setReminders((prev) => prev.map((r) => (r.id === rem.id ? updated : r)));
    if (firebaseUser && emailVerified) void saveUserReminder(firebaseUser.uid, updated);
  };

  const removeReminder = (id: string) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
    if (firebaseUser && emailVerified) void deleteUserReminder(firebaseUser.uid, id);
  };

  // --- Nearby Hospital Finder (Live OpenStreetMap Overpass API) ---
  const [cityQuery, setCityQuery] = useState('');
  const [hospitals, setHospitals] = useState<HospitalResult[]>([]);
  const [hospLoading, setHospLoading] = useState(false);
  const [hospError, setHospError] = useState<string | null>(null);
  const [hospCenterLabel, setHospCenterLabel] = useState<string | null>(null);

  const fetchHospitalsAround = async (lat: number, lon: number, label: string) => {
    setHospLoading(true);
    setHospError(null);
    setHospCenterLabel(label);
    try {
      const overpassQuery = `[out:json][timeout:15];(node["amenity"="hospital"](around:8000,${lat},${lon});way["amenity"="hospital"](around:8000,${lat},${lon}););out center 15;`;
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(overpassQuery)}`,
      });
      if (!res.ok) throw new Error('Hospital directory temporarily unavailable.');
      const data = (await res.json()) as {
        elements?: Array<{
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      const results: HospitalResult[] = [];
      for (const el of data.elements ?? []) {
        const rLat = el.lat ?? el.center?.lat;
        const rLon = el.lon ?? el.center?.lon;
        const name = el.tags?.name;
        if (!rLat || !rLon || !name) continue;
        results.push({
          id: el.id,
          name,
          lat: rLat,
          lon: rLon,
          distanceKm: haversineKm(lat, lon, rLat, rLon),
          address: el.tags?.['addr:street'] || el.tags?.['addr:city'],
          phone: el.tags?.phone || el.tags?.['contact:phone'],
        });
      }
      results.sort((a, b) => a.distanceKm - b.distanceKm);
      const topResults = results.slice(0, 10);

      setHospitals(topResults);
      if (topResults.length === 0) {
        setHospError('No hospitals found within 8 km of that location.');
      }
    } catch {
      setHospError('Could not query nearby hospitals right now. Please try again in a moment.');
    } finally {
      setHospLoading(false);
    }
  };

  const handleUseGpsHospitals = () => {
    if (!('geolocation' in navigator)) {
      setHospError('Geolocation is not supported in this browser. Search a city instead.');
      return;
    }
    setHospLoading(true);
    setHospError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void fetchHospitalsAround(pos.coords.latitude, pos.coords.longitude, 'Your GPS location');
      },
      () => {
        setHospLoading(false);
        setHospError('Location permission denied. Please enter a city name to search.');
      },
      { timeout: 10000 },
    );
  };

  const handleCityHospitalSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = cityQuery.trim();
    if (!q) return;
    setHospLoading(true);
    setHospError(null);
    try {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&format=json`,
      );
      const geoData = (await geoRes.json()) as {
        results?: Array<{ latitude: number; longitude: number; name: string; country?: string }>;
      };
      const match = geoData.results?.[0];
      if (!match) {
        setHospLoading(false);
        setHospError(`No city found for "${q}".`);
        return;
      }
      await fetchHospitalsAround(
        match.latitude,
        match.longitude,
        `${match.name}${match.country ? `, ${match.country}` : ''}`,
      );
    } catch {
      setHospLoading(false);
      setHospError('Could not locate that city.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
          Wellness Tools &amp; Hospital Finder
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300/80">
          Practical everyday trackers and live nearby hospital lookup.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* 1. BMI Calculator */}
        <section className="medi-card rounded-3xl p-6">
          <div className="flex items-center gap-2 text-blue-700 dark:text-teal-300">
            <Scale className="h-5 w-5" />
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              BMI Calculator
            </h2>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-600 dark:text-slate-300">Height (cm)</label>
              <input
                type="number"
                min={80}
                max={250}
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600 dark:text-slate-300">Weight (kg)</label>
              <input
                type="number"
                min={20}
                max={300}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>
          </div>

          <div className="mt-6 text-center">
            <div className="font-display text-5xl font-bold tabular-nums text-slate-900 dark:text-white">
              {bmi > 0 ? bmi.toFixed(1) : '--'}
            </div>
            <div className={`mt-1 text-sm font-semibold ${bmiInfo.color}`}>{bmiInfo.label}</div>
          </div>

          <div className="relative mt-5 h-2.5 w-full rounded-full bg-gradient-to-r from-sky-400 via-teal-400 via-amber-400 to-rose-500">
            <span
              className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow dark:border-slate-900 dark:bg-white transition-all duration-300"
              style={{ left: `${bmiInfo.pct}%` }}
            />
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            BMI is a general screening indicator and does not measure body fat directly. Consult a clinician for personalized guidance.
          </p>
        </section>

        {/* 2. Water Intake Tracker */}
        <section className="medi-card rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-blue-700 dark:text-teal-300">
              <Droplets className="h-5 w-5" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Water Intake
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setWaterMl(0)}
              aria-label="Reset today's water intake"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="my-5 flex justify-center">
            <div className="relative flex h-36 w-36 items-center justify-center">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  className="text-slate-200 dark:text-white/10"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  stroke="url(#waterRingGrad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray="314.16"
                  strokeDashoffset={314.16 * (1 - waterPct / 100)}
                  style={{ transition: 'stroke-dashoffset 400ms ease' }}
                />
                <defs>
                  <linearGradient id="waterRingGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#1D4ED8" />
                    <stop offset="100%" stopColor="#14B8A6" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute text-center">
                <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {waterPct}%
                </div>
                <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {waterMl} / {waterGoal} ml
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[250, 350, 500].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setWaterMl((prev) => prev + amt)}
                className="rounded-xl bg-blue-600/10 py-2 font-mono text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-600 hover:text-white dark:bg-teal-400/15 dark:text-teal-200 dark:hover:bg-teal-500 dark:hover:text-slate-950"
              >
                +{amt} ml
              </button>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Daily goal</span>
            <input
              type="number"
              step={250}
              min={500}
              max={6000}
              value={waterGoal}
              onChange={(e) => setWaterGoal(Number(e.target.value) || 2500)}
              className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs dark:border-white/15 dark:bg-white/5 dark:text-white"
            />
          </div>
        </section>

        {/* 3. Medicine Reminder */}
        <section className="medi-card flex flex-col rounded-3xl p-6">
          <div className="flex items-center gap-2 text-blue-700 dark:text-teal-300">
            <Bell className="h-5 w-5" />
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Medicine Reminders
            </h2>
          </div>

          <form onSubmit={addReminder} className="mt-4 space-y-2">
            <input
              type="text"
              value={remName}
              onChange={(e) => setRemName(e.target.value)}
              placeholder="Medicine or supplement name"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={remDose}
                onChange={(e) => setRemDose(e.target.value)}
                placeholder="Dose (e.g., 1 tab)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
              <input
                type="time"
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Reminder
            </button>
          </form>

          <ul className="medi-scroll mt-4 max-h-48 flex-1 space-y-2 overflow-y-auto">
            {reminders.length === 0 ? (
              <li className="py-4 text-center text-xs text-slate-400">
                No reminders added yet.
              </li>
            ) : (
              reminders.map((rem) => (
                <li
                  key={rem.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 px-3 py-2 dark:border-white/10"
                >
                  <button
                    type="button"
                    onClick={() => toggleReminder(rem)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        rem.takenToday
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-300 dark:border-white/25'
                      }`}
                    >
                      {rem.takenToday && <Check className="h-3 w-3" />}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`truncate text-xs font-semibold ${
                          rem.takenToday ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {rem.name}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {rem.dosage} · {rem.time}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeReminder(rem.id)}
                    aria-label="Delete reminder"
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>

      {/* 4. Nearby Hospital Finder */}
      <section className="medi-card mt-8 rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-blue-700 dark:text-teal-300">
              <MapPin className="h-5 w-5" />
              <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                Nearby Hospital Finder
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300/80">
              Live OpenStreetMap hospital lookup within 8 km of your GPS location or searched city.
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseGpsHospitals}
            disabled={hospLoading}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2.5 text-xs font-semibold text-white"
          >
            {hospLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            Use Live GPS
          </button>
        </div>

        <form onSubmit={handleCityHospitalSearch} className="mt-5 flex gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-white/15 dark:bg-white/5">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="Or search a city (e.g., Delhi, Mumbai, London)…"
              className="w-full bg-transparent text-sm text-slate-900 focus:outline-none dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={hospLoading}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
          >
            Find
          </button>
        </form>

        {hospError && (
          <p className="mt-4 rounded-xl bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-200">
            {hospError}
          </p>
        )}

        {hospCenterLabel && hospitals.length > 0 && (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Showing {hospitals.length} hospitals near <strong>{hospCenterLabel}</strong>
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {hospitals.map((h) => (
            <div
              key={h.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {h.name}
                </div>
                <div className="mt-0.5 font-mono text-xs tabular-nums text-teal-700 dark:text-teal-300">
                  {h.distanceKm.toFixed(1)} km away {h.address ? `· ${h.address}` : ''}
                </div>
                {h.phone && (
                  <div className="font-mono mt-0.5 text-[11px] text-slate-500">{h.phone}</div>
                )}
              </div>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lon}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-sky-400/25 dark:bg-blue-500/15 dark:text-sky-200"
              >
                Directions
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
