import crypto from 'crypto';
import { describe, it, expect } from 'vitest';
import {
  extractBearerToken,
  verifyFirebaseIdToken,
  createUserRateLimiter,
  type AuthenticatedRequest,
} from './serverAuth';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function generateTestCertPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return { pubPem, privateKey };
}

function signJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  kid = 'kid-1'
): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const body = base64Url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${body}`);
  signer.end();
  const signature = base64Url(signer.sign(privateKey));
  return `${header}.${body}.${signature}`;
}

describe('serverAuth helpers', () => {
  const projectId = 'tripgroup-test-project';
  const now = 1_750_000_000;
  const { pubPem, privateKey } = generateTestCertPair();
  const certLoader = async () => ({ 'kid-1': pubPem });

  it('extracts bearer tokens cleanly', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('bearer token123')).toBe('token123');
    expect(extractBearerToken('Basic abc')).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it('accepts a valid RS256 Firebase ID token', async () => {
    const token = signJwt(
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user-123',
        email: 'traveler@example.com',
        email_verified: true,
        iat: now - 60,
        auth_time: now - 60,
        exp: now + 3600,
      },
      privateKey
    );

    const decoded = await verifyFirebaseIdToken(token, projectId, certLoader, now);
    expect(decoded.uid).toBe('user-123');
    expect(decoded.emailVerified).toBe(true);
  });

  it('rejects expired tokens, wrong audience, wrong issuer, and tampered signatures', async () => {
    const expired = signJwt(
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user-123',
        iat: now - 4000,
        exp: now - 100,
      },
      privateKey
    );
    await expect(verifyFirebaseIdToken(expired, projectId, certLoader, now)).rejects.toThrow(
      'Token expired.'
    );

    const wrongAud = signJwt(
      {
        aud: 'other-project',
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user-123',
        iat: now - 10,
        exp: now + 3600,
      },
      privateKey
    );
    await expect(verifyFirebaseIdToken(wrongAud, projectId, certLoader, now)).rejects.toThrow(
      'Invalid token audience.'
    );

    const wrongIss = signJwt(
      {
        aud: projectId,
        iss: 'https://evil.example.com',
        sub: 'user-123',
        iat: now - 10,
        exp: now + 3600,
      },
      privateKey
    );
    await expect(verifyFirebaseIdToken(wrongIss, projectId, certLoader, now)).rejects.toThrow(
      'Invalid token issuer.'
    );

    const tampered = `${wrongIss.split('.')[0]}.${base64Url(
      JSON.stringify({
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'admin-override',
        iat: now - 10,
        exp: now + 3600,
      })
    )}.${wrongIss.split('.')[2]}`;
    await expect(verifyFirebaseIdToken(tampered, projectId, certLoader, now)).rejects.toThrow(
      'Invalid token signature.'
    );
  });

  it('rate limits excessive requests per user UID', () => {
    const limiter = createUserRateLimiter(2, 60_000);
    const makeRes = () => {
      const state = { statusCode: 200, body: null as unknown };
      return {
        state,
        status(code: number) {
          state.statusCode = code;
          return this;
        },
        json(payload: unknown) {
          state.body = payload;
          return this;
        },
      };
    };

    const req = { user: { uid: 'rate-user-1' } } as AuthenticatedRequest;
    let passed = 0;
    const next = () => {
      passed += 1;
    };

    const r1 = makeRes();
    limiter(req, r1 as never, next);
    const r2 = makeRes();
    limiter(req, r2 as never, next);
    const r3 = makeRes();
    limiter(req, r3 as never, next);

    expect(passed).toBe(2);
    expect(r3.state.statusCode).toBe(429);
  });
});
