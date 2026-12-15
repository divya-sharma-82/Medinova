import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Copy,
  FileUp,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HoloAssistant3D, type AssistantVisualState } from '../components/HoloAssistant3D';
import { useAuth } from '../context/AuthContext';
import {
  clearUserChatHistory,
  getUserChatHistory,
  saveChatMessage,
} from '../services/firestoreService';
import type { ChatMessage } from '../types/medinova';

interface AssistantPageProps {
  onBookWithSummary: (summary: string, specialty?: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const SUGGESTIONS_EN = [
  'I have had a mild headache and fatigue for 2 days. What should I ask a doctor?',
  'Which specialist should I consult for recurring acid reflux?',
  'What lifestyle habits help support healthy blood pressure?',
];

const SUGGESTIONS_HI = [
  'मुझे 2 दिन से हल्का सिरदर्द और थकान है। मुझे डॉक्टर से क्या पूछना चाहिए?',
  'बार-बार एसिडिटी होने पर किस विशेषज्ञ से मिलना चाहिए?',
  'ब्लड प्रेशर को स्वस्थ रखने के लिए कौन सी अच्छी आदतें मदद करती हैं?',
];

export const AssistantPage: React.FC<AssistantPageProps> = ({ onBookWithSummary }) => {
  const { firebaseUser, emailVerified } = useAuth();
  const [language, setLanguage] = useState<'en' | 'hi'>('en');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [analyzingFile, setAnalyzingFile] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (firebaseUser && emailVerified) {
      void getUserChatHistory(firebaseUser.uid).then((hist) => {
        if (hist.length > 0) setMessages(hist);
      });
    }
  }, [firebaseUser, emailVerified]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, analyzingFile]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const visualState: AssistantVisualState = listening
    ? 'listening'
    : loading || analyzingFile
      ? 'processing'
      : speakingId
        ? 'speaking'
        : 'idle';

  const appendMessage = (msg: ChatMessage) => {
    setMessages((prev) => [...prev, msg]);
    if (firebaseUser && emailVerified) {
      void saveChatMessage(firebaseUser.uid, msg);
    }
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || loading) return;
    setError(null);
    setInput('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
      language,
      timestamp: Date.now(),
    };
    appendMessage(userMsg);
    setLoading(true);

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          language,
          history: messages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await response.json()) as {
        reply?: string;
        urgencyLevel?: 'routine' | 'moderate' | 'urgent' | 'emergency';
        specialtySuggestion?: string;
        structuredSummary?: string;
        disclaimer?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Unable to reach MediNova AI right now.');
      }

      const aiMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: data.reply ?? '',
        language,
        urgencyLevel: data.urgencyLevel ?? 'routine',
        specialtySuggestion: data.specialtySuggestion,
        structuredSummary: data.structuredSummary,
        disclaimer: data.disclaimer,
        timestamp: Date.now(),
      };
      appendMessage(aiMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input is not supported in this browser. Please type your message instead.');
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = language === 'hi' ? 'hi-IN' : 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      recognition.onerror = () => {
        setListening(false);
        setError('Could not capture voice input. Please check microphone permissions.');
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      setListening(true);
      setError(null);
      recognition.start();
    } catch {
      setListening(false);
      setError('Microphone access failed. Please type your question.');
    }
  };

  const handleSpeak = (msg: ChatMessage) => {
    if (!('speechSynthesis' in window)) {
      setError('Text-to-speech is not supported in this browser.');
      return;
    }
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(msg.text);
    utter.lang = msg.language === 'hi' ? 'hi-IN' : 'en-US';
    utter.rate = 0.98;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utter);
  };

  const handleReportUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.type)) {
      setError('Please upload a PDF, JPG, or PNG medical report.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('File exceeds the 8 MB limit. Please choose a smaller report.');
      return;
    }

    setError(null);
    setAnalyzingFile(true);
    appendMessage({
      id: `u_file_${Date.now()}`,
      role: 'user',
      text:
        language === 'hi'
          ? `कृपया इस रिपोर्ट को सरल हिंदी में समझाएं: ${file.name}`
          : `Please explain this medical report in simple language: ${file.name}`,
      language,
      reportName: file.name,
      timestamp: Date.now(),
    });

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result ?? '');
          resolve(res.split(',')[1] ?? '');
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const response = await fetch('/api/ai/analyze-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64: base64,
          mimeType: file.type,
          fileName: file.name,
          language,
        }),
      });
      const data = (await response.json()) as {
        summary?: string;
        keyFindings?: string[];
        questionsForDoctor?: string[];
        specialtySuggestion?: string;
        disclaimer?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Could not explain this report right now.');
      }

      const formattedParts = [
        data.summary ?? '',
        data.keyFindings && data.keyFindings.length > 0
          ? `\n\n${language === 'hi' ? 'मुख्य बिंदु:' : 'Key findings explained:'}\n${data.keyFindings.map((f) => `• ${f}`).join('\n')}`
          : '',
        data.questionsForDoctor && data.questionsForDoctor.length > 0
          ? `\n\n${language === 'hi' ? 'डॉक्टर से पूछने योग्य प्रश्न:' : 'Questions for your doctor:'}\n${data.questionsForDoctor.map((q) => `• ${q}`).join('\n')}`
          : '',
      ].join('');

      appendMessage({
        id: `a_file_${Date.now()}`,
        role: 'assistant',
        text: formattedParts.trim(),
        language,
        urgencyLevel: 'routine',
        specialtySuggestion: data.specialtySuggestion,
        structuredSummary: data.summary,
        disclaimer: data.disclaimer,
        timestamp: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze report.');
    } finally {
      setAnalyzingFile(false);
    }
  };

  const handleClearHistory = async () => {
    setMessages([]);
    if (firebaseUser && emailVerified) {
      await clearUserChatHistory(firebaseUser.uid);
    }
  };

  const handleCopySummary = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const prompts = language === 'hi' ? SUGGESTIONS_HI : SUGGESTIONS_EN;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Holographic 3D AI Orb & Controls */}
        <aside className="space-y-5 lg:col-span-4">
          <div className="medi-card rounded-3xl p-6 text-center">
            <HoloAssistant3D state={visualState} />
            <h1 className="font-display mt-3 text-2xl font-semibold text-slate-900 dark:text-white">
              MediNova AI Assistant
            </h1>
            <p className="mt-1 text-xs font-medium text-teal-700 dark:text-teal-300">
              {visualState === 'listening'
                ? 'Listening to your voice…'
                : visualState === 'processing'
                  ? 'Analyzing securely with Gemini…'
                  : visualState === 'speaking'
                    ? 'Speaking response…'
                    : 'Ready · English & Hindi'}
            </p>

            {/* Language Switcher */}
            <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`rounded-xl py-2 text-xs font-semibold transition-all ${
                  language === 'en'
                    ? 'bg-gradient-to-r from-blue-700 to-teal-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('hi')}
                className={`rounded-xl py-2 text-xs font-semibold transition-all ${
                  language === 'hi'
                    ? 'bg-gradient-to-r from-blue-700 to-teal-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                हिंदी (Hindi)
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={handleReportUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={analyzingFile}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-teal-500/35 bg-teal-50/70 px-4 py-2.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 disabled:opacity-60 dark:bg-teal-500/15 dark:text-teal-200 dark:hover:bg-teal-500/25"
            >
              {analyzingFile ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {analyzingFile ? 'Reading report…' : 'Upload Report (PDF / JPG / PNG)'}
            </button>
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-amber-50/75 p-4 text-xs leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Medical Safety Notice
            </div>
            <p className="mt-1.5">
              MediNova AI does not diagnose diseases or prescribe medicines. For emergencies (chest
              pain, breathing difficulty, sudden weakness), call <strong>112 / 108 / 911</strong> immediately.
            </p>
          </div>
        </aside>

        {/* Right: Chat Workspace */}
        <section className="medi-card flex min-h-[620px] flex-col rounded-3xl overflow-hidden lg:col-span-8">
          <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-3.5 dark:border-white/10">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {language === 'hi' ? 'स्वास्थ्य संवाद' : 'Health Consultation Assistant'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {firebaseUser
                  ? emailVerified
                    ? 'Chat history synced to your account'
                    : 'Verify your email to sync chat history'
                  : 'Sign in to save chat history'}
              </p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>

          {/* Messages */}
          <div className="medi-scroll flex-1 space-y-4 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {language === 'hi'
                    ? 'नमस्ते! आज मैं आपकी कैसे सहायता कर सकता हूँ?'
                    : 'How can I help organize your health question today?'}
                </h3>
                <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  Describe symptoms, upload a lab report, or ask general wellness questions.
                </p>
                <div className="mt-6 flex w-full max-w-lg flex-col gap-2">
                  {prompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void handleSend(p)}
                      className="rounded-xl border border-slate-200 bg-white/80 px-4 py-2.5 text-left text-xs text-slate-700 transition-colors hover:border-teal-400 hover:bg-teal-50/40 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-teal-400/50"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-r from-blue-700 to-teal-600 text-white'
                        : 'border border-slate-200/80 bg-slate-50/90 text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-100'
                    }`}
                  >
                    {msg.urgencyLevel === 'emergency' && (
                      <div className="mb-3 flex items-start gap-2 rounded-xl bg-rose-600 p-3 text-xs font-medium text-white">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Urgent Warning: Please seek immediate emergency medical care or call 112 / 108 / 911 right away.
                        </span>
                      </div>
                    )}

                    <p className="whitespace-pre-line">{msg.text}</p>

                    {msg.role === 'assistant' && msg.specialtySuggestion && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-white/10">
                        <span className="text-xs font-medium text-teal-700 dark:text-teal-300">
                          Suggested specialty: <strong>{msg.specialtySuggestion}</strong>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSpeak(msg)}
                            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 hover:border-blue-400 dark:bg-white/10 dark:text-slate-100 dark:border-white/15"
                          >
                            {speakingId === msg.id ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                            {speakingId === msg.id ? 'Stop' : 'Listen'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onBookWithSummary(
                                msg.structuredSummary || msg.text.slice(0, 800),
                                msg.specialtySuggestion,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-600"
                          >
                            <Calendar className="h-3 w-3" />
                            Book Specialist
                          </button>
                        </div>
                      </div>
                    )}

                    {msg.structuredSummary && (
                      <div className="mt-3 rounded-xl border border-blue-200/70 bg-blue-50/70 p-3 text-xs text-slate-700 dark:border-sky-400/20 dark:bg-blue-500/10 dark:text-sky-100">
                        <div className="mb-1 flex items-center justify-between gap-2 font-semibold text-blue-900 dark:text-sky-200">
                          <span>Structured Summary for Your Doctor</span>
                          <button
                            type="button"
                            onClick={() => handleCopySummary(msg.id, msg.structuredSummary ?? '')}
                            className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                          >
                            <Copy className="h-3 w-3" />
                            {copiedId === msg.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <p className="whitespace-pre-line">{msg.structuredSummary}</p>
                      </div>
                    )}

                    {msg.disclaimer && (
                      <p className="mt-2.5 text-[11px] italic text-slate-500 dark:text-slate-400">
                        {msg.disclaimer}
                      </p>
                    )}
                  </div>
                </div>
              ))
            )}

            {(loading || analyzingFile) && (
              <div className="flex items-center gap-2 text-xs text-teal-700 dark:text-teal-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{analyzingFile ? 'Analyzing uploaded document…' : 'Thinking…'}</span>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {error && (
            <div className="mx-5 mb-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-center gap-2 border-t border-slate-200/70 p-4 dark:border-white/10"
          >
            <button
              type="button"
              onClick={handleToggleVoice}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-all ${
                listening
                  ? 'border-teal-500 bg-teal-500 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:text-teal-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                language === 'hi'
                  ? 'अपने लक्षण या स्वास्थ्य प्रश्न लिखें…'
                  : 'Describe your symptoms or ask a health question…'
              }
              className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-teal-600 px-5 text-sm font-semibold text-white shadow-md hover:from-blue-600 hover:to-teal-500 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
