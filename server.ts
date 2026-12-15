import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ALLOWED_REPORT_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_BASE64_LENGTH = 11_000_000; // ~8 MB raw binary
const MAX_MESSAGE_LENGTH = 2500;
const MAX_HISTORY_ITEMS = 14;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getSafeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

const app = express();
app.use(express.json({ limit: '14mb' }));

// Health check (never leaks secrets)
app.get('/api/health', (_req: Request, res: Response) => {
  const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  res.json({
    ok: true,
    service: 'medinova-ai-server',
    aiConfigured: hasKey,
  });
});

// Bilingual AI Healthcare Assistant (Gemini API - Server Side)
app.post('/api/ai/chat', async (req: Request, res: Response) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'The AI Health Assistant is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets and try again.',
      });
      return;
    }

    const message = getSafeString(req.body?.message, MAX_MESSAGE_LENGTH);
    if (!message) {
      res.status(400).json({ error: 'Please enter a health question or symptom description.' });
      return;
    }

    const language: 'en' | 'hi' = req.body?.language === 'hi' ? 'hi' : 'en';
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-MAX_HISTORY_ITEMS) : [];

    const historyLines = rawHistory
      .filter(
        (m: unknown): m is { role: string; text: string } =>
          typeof m === 'object' &&
          m !== null &&
          typeof (m as { text?: unknown }).text === 'string' &&
          ((m as { role?: unknown }).role === 'user' || (m as { role?: unknown }).role === 'assistant'),
      )
      .map((m: { role: string; text: string }) => `${m.role === 'user' ? 'User' : 'MediNova AI'}: ${m.text.slice(0, 1200)}`)
      .join('\n');

    const systemInstruction = `You are MediNova AI, a calm, empathetic, evidence-based healthcare information assistant.

CRITICAL SAFETY RULES:
1. NEVER diagnose a disease or claim certainty about a medical condition.
2. NEVER prescribe medicines, dosages, or tell users to stop prescribed medications.
3. ALWAYS encourage consulting a qualified doctor for medical evaluation and treatment.
4. IMMEDIATELY flag emergency warning signs (chest pain, trouble breathing, sudden weakness/numbness, severe bleeding, suicidal thoughts, loss of consciousness, high persistent fever with stiff neck, severe allergic reaction) by setting urgencyLevel to "emergency" and advising immediate emergency care (112 / 108 / 911).
5. Respond in ${language === 'hi' ? 'clear, natural Hindi (Devanagari script) with simple everyday medical terms' : 'clear, compassionate plain English'}.
6. Keep responses well-structured, concise (around 120-260 words), supportive, and easy for patients to read.
7. Include a short structured symptom summary suitable to share with a doctor whenever the user mentions symptoms. If no symptoms are mentioned, leave structuredSummary empty string.
8. Suggest the most relevant medical specialty (e.g., General Physician, Cardiologist, Dermatologist, Neurologist, Pediatrician, Orthopedic Specialist, Pulmonologist, Gastroenterologist, Endocrinologist, ENT Specialist, Gynecologist, Ophthalmologist, Psychiatrist).`;

    const prompt = historyLines
      ? `Previous conversation:\n${historyLines}\n\nLatest user message:\n${message}`
      : message;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Helpful, empathetic non-diagnostic health guidance in the requested language.',
            },
            urgencyLevel: {
              type: Type.STRING,
              description: 'One of: routine, moderate, urgent, emergency.',
            },
            specialtySuggestion: {
              type: Type.STRING,
              description: 'Recommended medical specialty to consult (e.g., General Physician, Cardiologist).',
            },
            structuredSummary: {
              type: Type.STRING,
              description:
                'Brief bullet-style summary of reported symptoms, duration, and key context to share with a doctor. Empty string if no symptoms described.',
            },
            disclaimer: {
              type: Type.STRING,
              description: 'One-sentence reminder that this information is not a medical diagnosis or prescription.',
            },
          },
          required: ['reply', 'urgencyLevel', 'specialtySuggestion', 'structuredSummary', 'disclaimer'],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Received an empty response from the AI service. Please try again.' });
      return;
    }

    let parsed: {
      reply?: string;
      urgencyLevel?: string;
      specialtySuggestion?: string;
      structuredSummary?: string;
      disclaimer?: string;
    };

    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = {
        reply: rawText,
        urgencyLevel: 'routine',
        specialtySuggestion: 'General Physician',
        structuredSummary: '',
        disclaimer:
          language === 'hi'
            ? 'यह जानकारी केवल सामान्य स्वास्थ्य मार्गदर्शन के लिए है और चिकित्सकीय निदान या नुस्खे का विकल्प नहीं है।'
            : 'This information is for general educational guidance only and is not a medical diagnosis or prescription.',
      };
    }

    const allowedUrgencies = new Set(['routine', 'moderate', 'urgent', 'emergency']);
    const safeUrgency =
      typeof parsed.urgencyLevel === 'string' && allowedUrgencies.has(parsed.urgencyLevel.toLowerCase())
        ? parsed.urgencyLevel.toLowerCase()
        : 'routine';

    res.json({
      reply: getSafeString(parsed.reply, 6000) || rawText,
      urgencyLevel: safeUrgency,
      specialtySuggestion: getSafeString(parsed.specialtySuggestion, 120) || 'General Physician',
      structuredSummary: getSafeString(parsed.structuredSummary, 1600),
      disclaimer:
        getSafeString(parsed.disclaimer, 400) ||
        (language === 'hi'
          ? 'यह जानकारी केवल सामान्य स्वास्थ्य मार्गदर्शन है, निदान या दवा का नुस्खा नहीं। कृपया योग्य डॉक्टर से परामर्श लें।'
          : 'This information is for general health education only and does not replace consultation with a qualified doctor.'),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error communicating with AI service.';
    console.error('AI Chat Error:', message);
    const status = message.includes('429') || message.toLowerCase().includes('quota') ? 429 : 500;
    res.status(status).json({
      error:
        status === 429
          ? 'AI request quota reached temporarily. Please wait a moment and try again.'
          : 'Unable to process your question right now. Please try again shortly.',
    });
  }
});

// Medical Report Explainer (PDF, JPG, PNG via Gemini multimodal)
app.post('/api/ai/analyze-report', async (req: Request, res: Response) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'The AI Report Explainer is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets and try again.',
      });
      return;
    }

    const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
    const fileName = getSafeString(req.body?.fileName, 180) || 'medical-report';
    const language: 'en' | 'hi' = req.body?.language === 'hi' ? 'hi' : 'en';

    if (!fileBase64 || !mimeType) {
      res.status(400).json({ error: 'Please select a valid PDF, JPG, or PNG medical report.' });
      return;
    }
    if (!ALLOWED_REPORT_MIMES.has(mimeType)) {
      res.status(400).json({ error: 'Unsupported file type. Please upload a PDF, JPG, or PNG file.' });
      return;
    }
    if (fileBase64.length > MAX_BASE64_LENGTH) {
      res.status(413).json({ error: 'File is too large. Maximum supported size is 8 MB.' });
      return;
    }

    const prompt =
      language === 'hi'
        ? `इस मेडिकल रिपोर्ट (${fileName}) को सरल और आसान हिंदी (देवनागरी) में समझाइए। कोई निदान (diagnosis) या दवा (prescription) न बताएं। मुख्य मापदंडों (key values) को सरल भाषा में बताएं, ध्यान देने योग्य बातें बताएं, डॉक्टर से पूछने के लिए 3-4 अच्छे प्रश्न सुझाएं, और उपयुक्त विशेषज्ञ (specialty) बताएं।`
        : `Explain this medical report (${fileName}) in clear, simple patient-friendly English. Do NOT diagnose conditions or prescribe treatments. Summarize what the document appears to be, highlight key markers/values mentioned (with simple explanations of what those tests measure), note any values explicitly flagged on the report as high/low, suggest 3-4 thoughtful questions to ask a doctor, and suggest a relevant specialty.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: fileBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        systemInstruction:
          'You are MediNova AI, a supportive medical report reading assistant. Never diagnose diseases, never prescribe medicines, never fabricate numbers not visible in the document. If the document is illegible or not a medical report, kindly state that clearly.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: 'Simple plain-language overview of the report.' },
            keyFindings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Key visible test parameters or observations explained simply.',
            },
            questionsForDoctor: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Helpful follow-up questions the patient can ask their doctor.',
            },
            specialtySuggestion: {
              type: Type.STRING,
              description: 'Suggested specialist to review this report.',
            },
            disclaimer: { type: Type.STRING, description: 'Clear non-diagnostic medical disclaimer.' },
          },
          required: ['summary', 'keyFindings', 'questionsForDoctor', 'specialtySuggestion', 'disclaimer'],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Unable to read this document right now. Please try a clearer image or PDF.' });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      summary?: string;
      keyFindings?: string[];
      questionsForDoctor?: string[];
      specialtySuggestion?: string;
      disclaimer?: string;
    };

    res.json({
      summary: getSafeString(parsed.summary, 4000),
      keyFindings: Array.isArray(parsed.keyFindings)
        ? parsed.keyFindings.slice(0, 12).map((s) => getSafeString(s, 400)).filter(Boolean)
        : [],
      questionsForDoctor: Array.isArray(parsed.questionsForDoctor)
        ? parsed.questionsForDoctor.slice(0, 8).map((s) => getSafeString(s, 300)).filter(Boolean)
        : [],
      specialtySuggestion: getSafeString(parsed.specialtySuggestion, 120) || 'General Physician',
      disclaimer:
        getSafeString(parsed.disclaimer, 400) ||
        'This summary explains general lab terms only. Please review all official results with your qualified physician.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to analyze the uploaded report.';
    console.error('Report Analysis Error:', message);
    res.status(500).json({
      error: 'Could not analyze this report. Please ensure the file is a clear PDF, JPG, or PNG and try again.',
    });
  }
});

// Mount Vite in dev or serve built SPA in prod
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediNova AI server running at http://localhost:${PORT}`);
  });
}

void startServer();
