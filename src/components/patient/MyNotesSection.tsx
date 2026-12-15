import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Loader2,
  NotebookPen,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { formatTimestampDate, toMillis } from '../../services/firestoreService';
import {
  createPersonalNote,
  deletePersonalNote,
  updatePersonalNote,
} from '../../services/patientWorkspaceService';
import type { NoteCategory, PersonalNote } from '../../types/medinova';

interface MyNotesSectionProps {
  userId: string;
  notes: PersonalNote[];
  loading: boolean;
  onNotesChange: React.Dispatch<React.SetStateAction<PersonalNote[]>>;
}

type SortOption = 'updated-desc' | 'updated-asc' | 'created-desc' | 'followup-asc';

const NOTE_CATEGORIES: Array<{ value: NoteCategory; label: string }> = [
  { value: 'observation', label: 'Health Observation' },
  { value: 'appointment-prep', label: 'Appointment Prep' },
  { value: 'follow-up', label: 'Follow-up Reminder' },
  { value: 'general', label: 'General Note' },
];

function categoryLabel(cat: NoteCategory): string {
  return NOTE_CATEGORIES.find((c) => c.value === cat)?.label ?? 'Note';
}

export const MyNotesSection: React.FC<MyNotesSectionProps> = ({
  userId,
  notes,
  loading,
  onNotesChange,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | NoteCategory>('all');
  const [sortBy, setSortBy] = useState<SortOption>('updated-desc');

  // Editor state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftCategory, setDraftCategory] = useState<NoteCategory>('observation');
  const [draftFollowUp, setDraftFollowUp] = useState('');

  const [creating, setCreating] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const autosaveTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId],
  );

  // Auto-select first note when notes load
  useEffect(() => {
    if (!selectedId && notes.length > 0) {
      const first = notes[0];
      setSelectedId(first.id);
      setDraftTitle(first.title);
      setDraftDescription(first.description);
      setDraftCategory(first.category);
      setDraftFollowUp(first.followUpDate ?? '');
      dirtyRef.current = false;
      setSaveState('idle');
    }
  }, [notes, selectedId]);

  // Clear timer on unmount
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = notes.filter((n) => {
      const catMatch = filterCategory === 'all' || n.category === filterCategory;
      const qMatch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.description.toLowerCase().includes(q) ||
        categoryLabel(n.category).toLowerCase().includes(q);
      return catMatch && qMatch;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'updated-asc':
          return toMillis(a.updatedAt) - toMillis(b.updatedAt);
        case 'created-desc':
          return toMillis(b.createdAt) - toMillis(a.createdAt);
        case 'followup-asc': {
          const af = a.followUpDate || '9999-12-31';
          const bf = b.followUpDate || '9999-12-31';
          return af.localeCompare(bf);
        }
        default:
          return toMillis(b.updatedAt) - toMillis(a.updatedAt);
      }
    });
  }, [notes, searchQuery, filterCategory, sortBy]);

  const scheduleAutosave = (
    noteId: string,
    title: string,
    description: string,
    category: NoteCategory,
    followUpDate: string,
  ) => {
    dirtyRef.current = true;
    setSaveState('saving');
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);

    autosaveTimerRef.current = window.setTimeout(() => {
      void updatePersonalNote({
        id: noteId,
        title,
        description,
        category,
        followUpDate,
      })
        .then(() => {
          const nowMs = Date.now();
          onNotesChange((prev) =>
            prev.map((n) =>
              n.id === noteId
                ? { ...n, title: title.trim() || 'Untitled Note', description, category, followUpDate, updatedAt: nowMs }
                : n,
            ),
          );
          dirtyRef.current = false;
          setSaveState('saved');
        })
        .catch((err) => {
          setSaveState('error');
          setError(err instanceof Error ? err.message : 'Auto-save failed.');
        });
    }, 700);
  };

  const handleSelectNote = (note: PersonalNote) => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setSelectedId(note.id);
    setDraftTitle(note.title);
    setDraftDescription(note.description);
    setDraftCategory(note.category);
    setDraftFollowUp(note.followUpDate ?? '');
    dirtyRef.current = false;
    setSaveState('idle');
    setError(null);
  };

  const handleCreateNote = async () => {
    setCreating(true);
    setError(null);
    try {
      const created = await createPersonalNote({
        userId,
        title: 'New Health Note',
        description: '',
        category: filterCategory === 'all' ? 'observation' : filterCategory,
        followUpDate: '',
      });
      onNotesChange((prev) => [created, ...prev]);
      handleSelectNote(created);
      setSaveState('saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create note.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    setError(null);
    try {
      await deletePersonalNote(noteId);
      const remaining = notes.filter((n) => n.id !== noteId);
      onNotesChange(remaining);
      setConfirmDeleteId(null);
      if (selectedId === noteId) {
        if (remaining.length > 0) {
          handleSelectNote(remaining[0]);
        } else {
          setSelectedId(null);
          setDraftTitle('');
          setDraftDescription('');
          setDraftFollowUp('');
          setSaveState('idle');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete note.');
    }
  };

  const updateField = <K extends 'title' | 'description' | 'category' | 'followUp'>(
    field: K,
    value: string,
  ) => {
    const nextTitle = field === 'title' ? value : draftTitle;
    const nextDesc = field === 'description' ? value : draftDescription;
    const nextCat = (field === 'category' ? value : draftCategory) as NoteCategory;
    const nextFollowUp = field === 'followUp' ? value : draftFollowUp;

    setDraftTitle(nextTitle);
    setDraftDescription(nextDesc);
    setDraftCategory(nextCat);
    setDraftFollowUp(nextFollowUp);

    if (selectedNote) {
      scheduleAutosave(selectedNote.id, nextTitle, nextDesc, nextCat, nextFollowUp);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-5"
    >
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Note List, Search, Sort */}
        <div className="medi-card flex flex-col p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                My Notes ({filteredNotes.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Private health observations &amp; prep notes
              </p>
            </div>
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreateNote()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:from-blue-600 hover:to-teal-500 disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              New Note
            </button>
          </div>

          <div className="mt-4 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value as 'all' | NoteCategory)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              >
                <option value="all">All Types</option>
                {NOTE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
              >
                <option value="updated-desc">Recently Updated</option>
                <option value="updated-asc">Oldest Updated</option>
                <option value="created-desc">Newest Created</option>
                <option value="followup-asc">Follow-up Date</option>
              </select>
            </div>
          </div>

          <div className="medi-scroll mt-4 max-h-[460px] space-y-2 overflow-y-auto pr-1">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                Loading notes...
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center dark:border-white/12">
                <NotebookPen className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {notes.length === 0 ? 'No notes yet. Create your first personal health note!' : 'No matching notes found.'}
                </p>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const active = note.id === selectedId;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => handleSelectNote(note)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'border-blue-500 bg-blue-50/75 shadow-sm dark:border-teal-400/50 dark:bg-teal-500/12'
                        : 'border-slate-200/80 bg-white/60 hover:border-blue-300/60 dark:border-white/10 dark:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {note.title || 'Untitled Note'}
                      </p>
                      <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                        {categoryLabel(note.category)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300/80">
                      {note.description || 'No description yet...'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>Updated {formatTimestampDate(note.updatedAt)}</span>
                      {note.followUpDate && (
                        <span className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-teal-300">
                          <Calendar className="h-3 w-3" />
                          {note.followUpDate}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right column: Auto-saving Note Editor */}
        <div className="medi-card p-6 lg:col-span-7">
          {!selectedNote ? (
            <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
              <NotebookPen className="h-10 w-10 text-blue-600/60 dark:text-teal-300/60" />
              <h3 className="mt-3 font-display text-lg font-semibold text-slate-900 dark:text-white">
                Select or create a health note
              </h3>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Keep track of daily symptoms, questions for your next appointment, and follow-up reminders. Changes save automatically to your private Firestore collection.
              </p>
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreateNote()}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-4 py-2.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Note
              </button>
            </div>
          ) : (
            <div className="flex h-full flex-col space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-white/10">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  {saveState === 'saving' ? (
                    <span className="inline-flex items-center gap-1 text-blue-700 dark:text-teal-300">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving changes...
                    </span>
                  ) : saveState === 'saved' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      All changes saved
                    </span>
                  ) : saveState === 'error' ? (
                    <span className="text-rose-600">Save failed</span>
                  ) : (
                    <span>Last updated {formatTimestampDate(selectedNote.updatedAt)}</span>
                  )}
                </div>

                {confirmDeleteId === selectedNote.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleDeleteNote(selectedNote.id)}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-white/12"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedNote.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-400/25 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Note
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Note Title
                </label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => updateField('title', e.target.value)}
                  placeholder="Enter a clear title..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-display text-base font-semibold text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Note Type
                  </label>
                  <select
                    value={draftCategory}
                    onChange={(e) => updateField('category', e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  >
                    {NOTE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Follow-up Reminder Date (optional)
                  </label>
                  <input
                    type="date"
                    value={draftFollowUp}
                    onChange={(e) => updateField('followUp', e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                  />
                </div>
              </div>

              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Observations, Questions &amp; Details
                </label>
                <textarea
                  rows={11}
                  value={draftDescription}
                  onChange={(e) => updateField('description', e.target.value)}
                  placeholder="Write symptoms, blood pressure readings, questions to ask your doctor, or medication follow-ups..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/12 dark:bg-[#0b1633] dark:text-white"
                />
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Created {formatTimestampDate(selectedNote.createdAt)} · Strictly private to your verified account.
              </p>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};
