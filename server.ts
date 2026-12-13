import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const MAX_BATCH_ITEMS = 80;
const MAX_TEXT_LENGTH = 600;
const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 120;

const TARGET_LANGUAGE_NAMES: Record<'hi' | 'gu', string> = {
  hi: 'Hindi (Devanagari script, हिन्दी)',
  gu: 'Gujarati (Gujarati script, ગુજરાતી)',
};

// In-memory server cache & simple sliding-window rate limiter
const serverTranslationCache = new Map<string, string>();
const MAX_SERVER_CACHE_ENTRIES = 6000;
const ipRequestTimestamps = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = ipRequestTimestamps.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    ipRequestTimestamps.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipRequestTimestamps.set(ip, recent);
  return false;
}

function sanitizeInputText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

function setServerCache(key: string, value: string): void {
  if (serverTranslationCache.size >= MAX_SERVER_CACHE_ENTRIES) {
    const firstKey = serverTranslationCache.keys().next().value;
    if (firstKey) serverTranslationCache.delete(firstKey);
  }
  serverTranslationCache.set(key, value);
}

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

let fastModelCooldownUntil = 0;

function isTransientUpstreamError(err: unknown): boolean {
  const status = typeof err === 'object' && err !== null && 'status' in err
    ? Number((err as { status?: unknown }).status)
    : 0;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(err instanceof Error ? err.message : err);
  return /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|temporarily/i.test(msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiTranslate(
  ai: GoogleGenAI,
  model: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen',
  langLabel: string,
  missingTexts: string[]
): Promise<string[]> {
  const thinkingLevel =
    model === 'gemini-3.5-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

  const response = await ai.models.generateContent({
    model,
    contents: JSON.stringify({ texts: missingTexts }),
    config: {
      thinkingConfig: { thinkingLevel },
      systemInstruction:
        `You are a complete, precise translator for an Indian electrical & home-appliance service ERP (RO Filters, Gas Geysers, Soda Machines, Tea Machines, Domestic Flour Mills). ` +
        `Translate EVERY string in the input "texts" array completely into natural, everyday ${langLabel}. ` +
        `Rules:\n` +
        `1. Translate ALL UI labels, headings, placeholders, buttons, payment terms, complaint descriptions, work done notes, product/part names, and addresses (street, area, city like "Katargam, Surat") into ${langLabel}.\n` +
        `2. ALWAYS transliterate personal names, technician names, and company/shop names into ${langLabel} script (e.g. "Jitubhai jain" -> "जीतूभाई जैन" / "જીતુભાઈ જૈન", "Maheshbhai Shah · Shreeji Textile Mills" -> "महेशभाई शाह · श्रीजी टेक्सटाइल मिल्स" / "મહેશભાઈ શાહ · શ્રીજી ટેક્સટાઇલ મિલ્સ", "Rohan Patel" -> "रोहन पटेल" / "રોહન પટેલ"). Never leave personal or business names in English Latin script.\n` +
        `3. Keep numbers, phone numbers, ticket IDs (CMP-103), SKUs, email addresses, and rupee symbols intact.\n` +
        `4. Return a JSON object with a "translations" array of the EXACT same length and order as the input "texts" array.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          translations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['translations'],
      },
    },
  });

  const rawJson = (response.text || '').trim();
  const parsed = JSON.parse(rawJson) as { translations?: unknown };
  if (!Array.isArray(parsed.translations) || parsed.translations.length !== missingTexts.length) {
    throw new Error('UNEXPECTED_TRANSLATION_FORMAT');
  }
  return parsed.translations.map((item, idx) =>
    typeof item === 'string' && item.trim() ? item.trim() : missingTexts[idx]
  );
}

async function handleTranslate(req: Request, res: Response): Promise<void> {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(clientIp)) {
    res.status(429).json({ error: 'Too many translation requests. Please try again shortly.' });
    return;
  }

  const body = req.body as { targetLang?: unknown; texts?: unknown } | undefined;
  const targetLang = body?.targetLang;
  if (targetLang !== 'hi' && targetLang !== 'gu') {
    res.status(400).json({ error: 'Invalid targetLang. Supported values are "hi" and "gu".' });
    return;
  }

  if (!Array.isArray(body?.texts) || body.texts.length === 0 || body.texts.length > MAX_BATCH_ITEMS) {
    res.status(400).json({
      error: `texts must be a non-empty array with at most ${MAX_BATCH_ITEMS} entries.`,
    });
    return;
  }

  const normalizedInputs = body.texts.map(sanitizeInputText);
  const results: string[] = new Array(normalizedInputs.length);
  const missingIndices: number[] = [];
  const missingTexts: string[] = [];

  for (let i = 0; i < normalizedInputs.length; i += 1) {
    const text = normalizedInputs[i];
    if (!text) {
      results[i] = '';
      continue;
    }
    const cacheKey = `${targetLang}:${text}`;
    const cached = serverTranslationCache.get(cacheKey);
    if (cached !== undefined) {
      results[i] = cached;
    } else {
      missingIndices.push(i);
      missingTexts.push(text);
    }
  }

  if (missingTexts.length === 0) {
    res.json({ translations: results });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Translation service API key is not configured on the server.',
    });
    return;
  }

  const langLabel = TARGET_LANGUAGE_NAMES[targetLang];
  const modelsToTry: Array<'gemini-3.5-flash-lite' | 'gemini-4-hydrogen'> =
    Date.now() < fastModelCooldownUntil
      ? ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
      : ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

  let lastError: unknown = null;
  for (const model of modelsToTry) {
    const maxAttempts = 2;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const translatedList = await callGeminiTranslate(ai, model, langLabel, missingTexts);
        for (let j = 0; j < missingIndices.length; j += 1) {
          const idx = missingIndices[j];
          const original = missingTexts[j];
          const translated = translatedList[j] || original;
          results[idx] = translated;
          setServerCache(`${targetLang}:${original}`, translated);
        }
        res.json({ translations: results });
        return;
      } catch (err) {
        lastError = err;
        const transient = isTransientUpstreamError(err);
        if (model === 'gemini-3.5-flash-lite' && transient && attempt + 1 >= maxAttempts) {
          fastModelCooldownUntil = Date.now() + 60_000;
        }
        if (transient && attempt + 1 < maxAttempts) {
          await sleep(400 * (attempt + 1));
          continue;
        }
        break;
      }
    }
  }

  console.error('[api/translate] Gemini translation error:', lastError);
  const statusCode = isTransientUpstreamError(lastError) ? 503 : 502;
  res.status(statusCode).json({ error: 'Unable to translate text right now.' });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  app.post('/api/translate', (req, res) => {
    void handleTranslate(req, res);
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
