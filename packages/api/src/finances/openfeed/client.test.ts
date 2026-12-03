import { constants, generateKeyPairSync, randomBytes, verify } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { appPublicJwks, decryptSecret, dpopProof, encryptSecret, pkceChallenge, signPs256Jwt } from './client.js';

const saved = { ...process.env };

beforeEach(() => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.OPENFEED_DPOP_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  process.env.OPENFEED_TOKEN_KEY = randomBytes(32).toString('base64');
});

afterEach(() => {
  process.env = { ...saved };
});

function decode(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('openfeed client crypto', () => {
  it('signs verifiable PS256 JWTs', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwt = signPs256Jwt({ alg: 'PS256' }, { sub: 'x' }, privateKey);
    const [h, p, s] = jwt.split('.');
    const ok = verify('sha256', Buffer.from(`${h}.${p}`), {
      key: publicKey,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: 32,
    }, Buffer.from(s!, 'base64url'));
    expect(ok).toBe(true);
  });

  it('builds DPoP proofs with public jwk, stripped htu and ath', () => {
    const proof = dpopProof({ htu: 'https://api.openfeed.au/v1/banking/accounts/ab=/transactions?limit=10', htm: 'GET', accessToken: 'tok' });
    const [h, p] = proof.split('.');
    const header = decode(h!);
    const payload = decode(p!);
    expect(header.typ).toBe('dpop+jwt');
    expect(header.alg).toBe('PS256');
    expect(Object.keys(header.jwk as object).sort()).toEqual(['e', 'kty', 'n']);
    expect(payload.htu).toBe('https://api.openfeed.au/v1/banking/accounts/ab=/transactions');
    expect(payload.ath).toBe(pkceChallenge('tok'));
  });

  it('publishes only the public app key in the JWKS', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    process.env.OPENFEED_APP_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const jwks = appPublicJwks();
    expect(jwks.keys).toHaveLength(1);
    const key = jwks.keys[0]!;
    expect(Object.keys(key).sort()).toEqual(['alg', 'e', 'kid', 'kty', 'n', 'use']);
    expect(key.alg).toBe('PS256');
    expect(key.use).toBe('sig');
  });

  it('round-trips encrypted tokens', () => {
    const sealed = encryptSecret('refresh-token-value');
    expect(sealed).not.toContain('refresh-token-value');
    expect(decryptSecret(sealed)).toBe('refresh-token-value');
  });
});
