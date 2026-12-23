import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const CLOCK_SKEW_SECONDS = 30;
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
  sub: string;
}

export interface AuthenticatedRequest extends Request {
  user?: VerifiedFirebaseToken;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;
let cachedProjectId: string | null = null;

export function getFirebaseProjectId(): string | null {
  if (cachedProjectId) return cachedProjectId;

  const envProjectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
  if (envProjectId && envProjectId.trim()) {
    cachedProjectId = envProjectId.trim();
    return cachedProjectId;
  }

  try {
    const configPath = path.resolve(import.meta.dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        cachedProjectId = parsed.projectId.trim();
        return cachedProjectId;
      }
    }
  } catch {
    // Fall through and return null
  }

  return null;
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return DEFAULT_CACHE_TTL_MS;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return DEFAULT_CACHE_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_CACHE_TTL_MS;
  return Math.min(seconds, 24 * 60 * 60) * 1000;
}

async function fetchGoogleCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Unable to fetch signing certificates (${response.status}).`);
    }
    const certs = (await response.json()) as Record<string, string>;
    certCache = {
      certs,
      expiresAt: now + parseMaxAgeMs(response.headers.get('cache-control')),
    };
    return certs;
  } finally {
    clearTimeout(timeoutId);
  }
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

export async function verifyFirebaseIdToken(
  token: string,
  projectId: string,
  certLoader: (forceRefresh?: boolean) => Promise<Record<string, string>> = fetchGoogleCerts,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): Promise<VerifiedFirebaseToken> {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
    throw new Error('Malformed token.');
  }

  const [headerSeg, payloadSeg, signatureSeg] = parts;
  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerSeg);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported token header.');
  }

  let certs = await certLoader(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await certLoader(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error('Unknown token signing key.');
  }

  const signingInput = `${headerSeg}.${payloadSeg}`;
  const sigNormalized = signatureSeg.replace(/-/g, '+').replace(/_/g, '/');
  const sigBuffer = Buffer.from(
    sigNormalized.padEnd(Math.ceil(sigNormalized.length / 4) * 4, '='),
    'base64'
  );

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signingInput);
  verifier.end();

  const isValidSignature = verifier.verify(cert, sigBuffer);
  if (!isValidSignature) {
    throw new Error('Invalid token signature.');
  }

  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadSeg);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const authTime = payload.auth_time !== undefined ? Number(payload.auth_time) : iat;
  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  const iss = typeof payload.iss === 'string' ? payload.iss : '';

  if (aud !== projectId) throw new Error('Invalid token audience.');
  if (iss !== expectedIssuer) throw new Error('Invalid token issuer.');
  if (!sub || sub.length > 128) throw new Error('Invalid token subject.');
  if (!Number.isFinite(exp) || exp + CLOCK_SKEW_SECONDS <= nowSeconds) {
    throw new Error('Token expired.');
  }
  if (!Number.isFinite(iat) || iat - CLOCK_SKEW_SECONDS > nowSeconds) {
    throw new Error('Invalid token issued-at time.');
  }
  if (!Number.isFinite(authTime) || authTime - CLOCK_SKEW_SECONDS > nowSeconds) {
    throw new Error('Invalid token auth time.');
  }

  return {
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    iss,
    aud,
    exp,
    iat,
    sub,
  };
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 && token.length <= 8192 ? token : null;
}

const rateBuckets = new Map<string, number[]>();

export function createUserRateLimiter(maxRequests: number, windowMs: number) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const key = req.user?.uid;
    if (!key) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many AI requests right now. Please wait a moment and try again.',
      });
      return;
    }

    recent.push(now);
    rateBuckets.set(key, recent);

    // Opportunistic cleanup so memory stays bounded
    if (rateBuckets.size > 500) {
      for (const [bucketKey, timestamps] of rateBuckets.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          rateBuckets.delete(bucketKey);
        }
      }
    }

    next();
  };
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to use AI planning features.' });
    return;
  }

  const projectId = getFirebaseProjectId();
  if (!projectId) {
    res.status(503).json({ error: 'Authentication verifier is not configured.' });
    return;
  }

  try {
    req.user = await verifyFirebaseIdToken(token, projectId);
    next();
  } catch {
    res.status(401).json({ error: 'Your session expired. Please sign in again.' });
  }
}
