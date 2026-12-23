import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { createUserRateLimiter, requireFirebaseAuth } from './serverAuth.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MODEL_NAME = 'gemini-helium';
const aiRateLimit = createUserRateLimiter(20, 60 * 1000);

let aiClient: GoogleGenAI | null = null;

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('AI service is not configured. Check Settings > Secrets.');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return aiClient;
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[<>{}|[\]\\^`]/g, '')
    .replace(/\b(system|user|assistant):/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function parsePositiveInt(value: unknown, min: number, max: number): number | null {
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
}

function parsePositiveNumber(value: unknown, min: number, max: number): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function isRetryableError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('timeout') ||
    msg.includes('network') ||
    msg.includes('temporarily')
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries && isRetryableError(error)) {
        const delayMs = 400 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function mapAIError(error: unknown): { status: number; message: string } {
  if (error instanceof Error) {
    const customStatus = (error as Error & { status?: number }).status;
    if (customStatus) {
      return { status: customStatus, message: error.message };
    }
    const msg = error.message;
    if (
      msg.includes('API_KEY_INVALID') ||
      msg.includes('PERMISSION_DENIED') ||
      msg.includes('403')
    ) {
      return {
        status: 403,
        message: 'Gemini API key issue. Please check Settings > Secrets.',
      };
    }
    if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
      return {
        status: 429,
        message: 'AI request quota reached. Please try again shortly.',
      };
    }
    if (msg.includes('NOT_FOUND') || msg.includes('404')) {
      return {
        status: 502,
        message: 'The configured AI model is unavailable right now.',
      };
    }
  }
  return { status: 502, message: 'Unable to generate AI suggestions right now.' };
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

app.post(
  '/api/ai/recommendations',
  requireFirebaseAuth,
  aiRateLimit,
  async (req: Request, res: Response) => {
    const groupSize = parsePositiveInt(req.body?.groupSize, 1, 50);
    const budgetPerPerson = parsePositiveNumber(req.body?.budgetPerPerson, 50, 100000);
    const preferences = sanitizeText(req.body?.preferences, 300) || 'warm coastal getaway';

    if (groupSize === null || budgetPerPerson === null) {
      res.status(400).json({
        error: 'Please provide a valid group size (1-50) and budget per person ($50-$100,000).',
      });
      return;
    }

    try {
      const ai = getAIClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction:
            'You are an experienced group travel planner. Return practical, realistic destination ideas tailored to the group size, budget, and preferences. Keep descriptions concise (1-2 sentences) and activities specific (3-4 short items).',
          input: `Suggest 3 group holiday destinations for ${groupSize} travelers with a target budget of $${Math.round(budgetPerPerson)} per person. Preferences: ${preferences}.`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  destination: { type: 'string' },
                  description: { type: 'string' },
                  estimatedCost: { type: 'number' },
                  activities: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                },
                required: ['destination', 'description', 'estimatedCost', 'activities'],
              },
            },
          },
        })
      );

      const raw = interaction.output_text?.trim() || '[]';
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        res.status(502).json({ error: 'Received an unexpected AI response format. Please retry.' });
        return;
      }
      const recommendations = Array.isArray(parsed)
        ? parsed.slice(0, 5).map((item) => ({
            destination: sanitizeText(item?.destination, 120) || 'Destination',
            description: sanitizeText(item?.description, 320),
            estimatedCost: Math.max(0, Math.round(Number(item?.estimatedCost) || budgetPerPerson)),
            activities: Array.isArray(item?.activities)
              ? item.activities
                  .slice(0, 6)
                  .map((a: unknown) => sanitizeText(a, 60))
                  .filter(Boolean)
              : [],
          }))
        : [];

      res.json({ recommendations });
    } catch (error) {
      console.error('AI recommendations error:', error);
      const mapped = mapAIError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/ai/itinerary',
  requireFirebaseAuth,
  aiRateLimit,
  async (req: Request, res: Response) => {
    const destination = sanitizeText(req.body?.destination, 200);
    const days = parsePositiveInt(req.body?.days, 1, 7) ?? 3;
    const groupSize = parsePositiveInt(req.body?.groupSize, 1, 50) ?? 4;
    const budgetPerPerson = parsePositiveNumber(req.body?.budgetPerPerson, 0, 100000) ?? 500;
    const style = sanitizeText(req.body?.style, 200) || 'balanced sightseeing, food, and downtime';
    const startDay = parsePositiveInt(req.body?.startDay, 1, 30) ?? 1;

    if (!destination) {
      res.status(400).json({ error: 'A destination is required to generate an itinerary.' });
      return;
    }

    try {
      const ai = getAIClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction:
            'You are an expert group travel itinerary designer. Create realistic, paced daily plans with practical times (24-hour HH:mm), real neighborhood or venue locations, categories strictly from activity, food, transport, or lodging, concise notes, and estimated per-person USD costs.',
          input: `Build a ${days}-day itinerary for ${destination} starting at dayNumber ${startDay} (covering days ${startDay} to ${startDay + days - 1}). Group size: ${groupSize} travelers. Budget per person for the whole trip: $${Math.round(budgetPerPerson)}. Travel style: ${style}. Provide 3 items per day.`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  dayNumber: { type: 'integer' },
                  time: { type: 'string' },
                  title: { type: 'string' },
                  location: { type: 'string' },
                  category: {
                    type: 'string',
                    enum: ['activity', 'food', 'transport', 'lodging'],
                  },
                  notes: { type: 'string' },
                  costEstimate: { type: 'number' },
                },
                required: ['dayNumber', 'time', 'title', 'location', 'category', 'notes'],
              },
            },
          },
        })
      );

      const raw = interaction.output_text?.trim() || '[]';
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        res.status(502).json({ error: 'Received an unexpected AI response format. Please retry.' });
        return;
      }
      const validCategories = new Set(['activity', 'food', 'transport', 'lodging']);
      const items = Array.isArray(parsed)
        ? parsed.slice(0, 28).map((item) => {
            const dayNum = parsePositiveInt(item?.dayNumber, 1, 30) ?? startDay;
            const cat =
              typeof item?.category === 'string' ? item.category.toLowerCase() : 'activity';
            return {
              dayNumber: dayNum,
              time: sanitizeText(item?.time, 20) || '10:00',
              title: sanitizeText(item?.title, 120) || 'Planned stop',
              location: sanitizeText(item?.location, 160),
              category: validCategories.has(cat) ? cat : 'activity',
              notes: sanitizeText(item?.notes, 400),
              costEstimate: Math.max(0, Math.round(Number(item?.costEstimate) || 0)),
            };
          })
        : [];

      res.json({ items });
    } catch (error) {
      console.error('AI itinerary error:', error);
      const mapped = mapAIError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  }
);

app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(import.meta.dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Tripgroup server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
