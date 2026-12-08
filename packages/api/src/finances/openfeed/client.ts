/**
 * OpenFeed (CDR) client: FAPI 2.0 — private_key_jwt (PS256), PAR, PKCE S256, DPoP-bound tokens.
 * Docs: https://openfeed.au/llms-full.txt  Spec: https://openfeed.au/openapi.yaml
 * All key material stays server-side; tokens are stored AES-256-GCM encrypted.
 */
import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  randomUUID,
  sign,
  type JsonWebKey,
  type KeyObject,
} from 'node:crypto';

const CLIENT_ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';
export const OPENFEED_SCOPES = 'openid offline_access openfeed-au:data:banking:read';

export class OpenFeedError extends Error {
  constructor(
    readonly code:
      | 'not_configured'
      | 'token_expired'
      | 'credit_exhausted'
      | 'grant_revoked'
      | 'enforcement_failure'
      | 'balance_unavailable'
      | 'rate_limited'
      | 'oauth_error'
      | 'http_error',
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'OpenFeedError';
  }
}

// ---------- config ----------

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function pem(name: string): string | undefined {
  // Allow PEMs stored in env with literal "\n".
  return env(name)?.replace(/\\n/g, '\n');
}

export function openFeedConfigured(): boolean {
  return Boolean(
    env('OPENFEED_CLIENT_ID') &&
      env('OPENFEED_APP_ID') &&
      pem('OPENFEED_APP_PRIVATE_KEY') &&
      pem('OPENFEED_DPOP_PRIVATE_KEY') &&
      env('OPENFEED_TOKEN_KEY'),
  );
}

export function openFeedIssuer(): string {
  return (env('OPENFEED_ISSUER') ?? 'https://auth.openfeed.au').replace(/\/$/, '');
}

export function openFeedApiBase(): string {
  return (env('OPENFEED_API_BASE') ?? 'https://api.openfeed.au').replace(/\/$/, '');
}

export function openFeedClientId(): string {
  const value = env('OPENFEED_CLIENT_ID');
  if (!value) throw new OpenFeedError('not_configured', 'OPENFEED_CLIENT_ID is not set');
  return value;
}

export function openFeedAppId(): string {
  const value = env('OPENFEED_APP_ID');
  if (!value) throw new OpenFeedError('not_configured', 'OPENFEED_APP_ID is not set');
  return value;
}

let appKey: KeyObject | null = null;
let dpopKey: KeyObject | null = null;
let dpopJwk: JsonWebKey | null = null;

function appPrivateKey(): KeyObject {
  if (appKey) return appKey;
  const raw = pem('OPENFEED_APP_PRIVATE_KEY');
  if (!raw) throw new OpenFeedError('not_configured', 'OPENFEED_APP_PRIVATE_KEY is not set');
  appKey = createPrivateKey(raw);
  return appKey;
}

function dpopPrivateKey(): { key: KeyObject; jwk: JsonWebKey } {
  if (dpopKey && dpopJwk) return { key: dpopKey, jwk: dpopJwk };
  const raw = pem('OPENFEED_DPOP_PRIVATE_KEY');
  if (!raw) throw new OpenFeedError('not_configured', 'OPENFEED_DPOP_PRIVATE_KEY is not set');
  dpopKey = createPrivateKey(raw);
  const pub = createPublicKey(dpopKey).export({ format: 'jwk' }) as JsonWebKey;
  dpopJwk = { kty: pub.kty, n: pub.n, e: pub.e };
  return { key: dpopKey, jwk: dpopJwk };
}

// ---------- token encryption ----------

function tokenKey(): Buffer {
  const raw = env('OPENFEED_TOKEN_KEY');
  if (!raw) throw new OpenFeedError('not_configured', 'OPENFEED_TOKEN_KEY is not set');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new OpenFeedError('not_configured', 'OPENFEED_TOKEN_KEY must be 32 bytes, base64');
  return key;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${body.toString('base64url')}`;
}

export function decryptSecret(sealed: string): string {
  const [version, iv, tag, body] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('Unreadable stored token');
  const decipher = createDecipheriv('aes-256-gcm', tokenKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}

// ---------- JWT (PS256) ----------

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signPs256Jwt(header: Record<string, unknown>, payload: Record<string, unknown>, key: KeyObject): string {
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = sign('sha256', Buffer.from(signingInput), {
    key,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: 32,
  });
  return `${signingInput}.${b64url(signature)}`;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** RFC 7638 thumbprint — stable key id for the app signing key. */
function jwkThumbprint(jwk: JsonWebKey): string {
  const canonical = JSON.stringify({ e: jwk.e, kty: jwk.kty, n: jwk.n });
  return createHash('sha256').update(canonical).digest('base64url');
}

/** Public JWKS for the app signing key (served at /budget/bank-feed/jwks.json). Never the DPoP key. */
export function appPublicJwks(): { keys: Array<Record<string, string>> } {
  const pub = createPublicKey(appPrivateKey()).export({ format: 'jwk' }) as JsonWebKey;
  return {
    keys: [
      {
        kty: String(pub.kty),
        n: String(pub.n),
        e: String(pub.e),
        kid: jwkThumbprint(pub),
        alg: 'PS256',
        use: 'sig',
      },
    ],
  };
}

function appKeyId(): string {
  return appPublicJwks().keys[0]!.kid!;
}

/** Fresh client assertion every call — never cache (jti is the replay id). */
export function clientAssertion(issuer: string): string {
  const clientId = openFeedClientId();
  const iat = nowSeconds();
  return signPs256Jwt(
    { alg: 'PS256', typ: 'JWT', kid: appKeyId() },
    { iss: clientId, sub: clientId, aud: issuer, jti: randomUUID(), iat, exp: iat + 60 },
    appPrivateKey(),
  );
}

export function dpopProof(opts: { htu: string; htm: string; accessToken?: string; nonce?: string }): string {
  const { key, jwk } = dpopPrivateKey();
  const htu = opts.htu.split('?')[0]!.split('#')[0]!;
  const payload: Record<string, unknown> = { htu, htm: opts.htm, jti: randomUUID(), iat: nowSeconds() };
  if (opts.accessToken) {
    payload.ath = createHash('sha256').update(opts.accessToken).digest('base64url');
  }
  if (opts.nonce) payload.nonce = opts.nonce;
  return signPs256Jwt({ alg: 'PS256', typ: 'dpop+jwt', jwk }, payload, key);
}

// ---------- PKCE / random ----------

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

// ---------- discovery ----------

type Discovery = {
  issuer: string;
  pushed_authorization_request_endpoint: string;
  authorization_endpoint: string;
  token_endpoint: string;
};

let discoveryCache: { value: Discovery; at: number } | null = null;

export async function discovery(): Promise<Discovery> {
  if (discoveryCache && Date.now() - discoveryCache.at < 60 * 60 * 1000) return discoveryCache.value;
  const res = await fetch(`${openFeedIssuer()}/.well-known/openid-configuration`);
  if (!res.ok) throw new OpenFeedError('http_error', `OpenFeed discovery failed (${res.status})`, res.status);
  const value = (await res.json()) as Discovery;
  if (!value.token_endpoint || !value.pushed_authorization_request_endpoint || !value.authorization_endpoint) {
    throw new OpenFeedError('http_error', 'OpenFeed discovery document is incomplete');
  }
  discoveryCache = { value, at: Date.now() };
  return value;
}

// ---------- OAuth ----------

/** Push the authorization request; returns the URL to send the user to. */
export async function pushAuthorizationRequest(input: {
  redirectUri: string;
  state: string;
  nonce: string;
  codeVerifier: string;
  grantId?: string | null;
}): Promise<string> {
  const disco = await discovery();
  const body = new URLSearchParams({
    client_assertion_type: CLIENT_ASSERTION_TYPE,
    client_assertion: clientAssertion(disco.issuer),
    response_type: 'code',
    client_id: openFeedClientId(),
    redirect_uri: input.redirectUri,
    scope: OPENFEED_SCOPES,
    resource: openFeedApiBase(),
    code_challenge: pkceChallenge(input.codeVerifier),
    code_challenge_method: 'S256',
    nonce: input.nonce,
    state: input.state,
  });
  if (input.grantId) {
    body.set('grant_management_action', 'replace');
    body.set('grant_id', input.grantId);
  } else {
    body.set('grant_management_action', 'create');
  }
  const res = await fetch(disco.pushed_authorization_request_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as { request_uri?: string; error?: string; error_description?: string };
  if (!res.ok || !json.request_uri) {
    throw new OpenFeedError('oauth_error', json.error_description || json.error || `PAR failed (${res.status})`, res.status);
  }
  const url = new URL(disco.authorization_endpoint);
  url.searchParams.set('client_id', openFeedClientId());
  url.searchParams.set('request_uri', json.request_uri);
  return url.toString();
}

export type OpenFeedTokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string;
  grantId: string | null;
};

const nonceByEndpoint = new Map<string, string>();

async function tokenRequest(params: Record<string, string>): Promise<OpenFeedTokens> {
  const disco = await discovery();
  const send = (nonce?: string) =>
    fetch(disco.token_endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        DPoP: dpopProof({ htu: disco.token_endpoint, htm: 'POST', nonce }),
      },
      body: new URLSearchParams({
        client_assertion_type: CLIENT_ASSERTION_TYPE,
        client_assertion: clientAssertion(disco.issuer),
        resource: openFeedApiBase(),
        ...params,
      }),
    });
  let res = await send(nonceByEndpoint.get(disco.token_endpoint));
  if (res.status === 400 && res.headers.get('DPoP-Nonce')) {
    const nonce = res.headers.get('DPoP-Nonce')!;
    nonceByEndpoint.set(disco.token_endpoint, nonce);
    res = await send(nonce);
  }
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    authorization_details?: Array<{ grant_id?: string }>;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    const detail = json.error_description || json.error || `Token request failed (${res.status})`;
    if (res.status === 400 || res.status === 401) {
      // invalid_client = this server's signing key isn't the registered one (e.g. localhost):
      // a setup problem here, not the household's bank login, so never flag the feed for reauth.
      if (json.error === 'invalid_client') throw new OpenFeedError('oauth_error', detail, res.status);
      if (json.error === 'invalid_grant' || res.status === 401) throw new OpenFeedError('token_expired', detail, res.status);
    }
    throw new OpenFeedError('oauth_error', detail, res.status);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresAt: new Date(Date.now() + (json.expires_in ?? 3600) * 1000).toISOString(),
    grantId: json.authorization_details?.[0]?.grant_id ?? null,
  };
}

export function exchangeCode(input: { code: string; codeVerifier: string; redirectUri: string }): Promise<OpenFeedTokens> {
  return tokenRequest({
    grant_type: 'authorization_code',
    code: input.code,
    code_verifier: input.codeVerifier,
    redirect_uri: input.redirectUri,
  });
}

export function refreshTokens(refreshToken: string): Promise<OpenFeedTokens> {
  return tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
}

export function consentUrl(redirectUri: string): string {
  const url = new URL('https://app.openfeed.au/grants/disclosure');
  url.searchParams.set('appId', openFeedAppId());
  url.searchParams.set('redirectUri', redirectUri);
  return url.toString();
}

// ---------- Sharing API ----------

type Envelope<T> = { version?: string; data: T; links?: { next?: string } };

async function sharingGet<T>(pathOrUrl: string, accessToken: string): Promise<Envelope<T> | null> {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${openFeedApiBase()}${pathOrUrl}`;
  const htu = url.split('?')[0]!.split('#')[0]!;
  const send = (nonce?: string) =>
    fetch(url, {
      headers: {
        Authorization: `DPoP ${accessToken}`,
        DPoP: dpopProof({ htu, htm: 'GET', accessToken, nonce }),
        Accept: 'application/json',
      },
    });
  let res = await send();
  if (res.status === 400 || res.status === 401) {
    const nonce = res.headers.get('DPoP-Nonce');
    if (nonce) res = await send(nonce);
  }
  if (res.status === 403 && (await res.clone().text()).trim() === '') {
    // Empty-body 403 = transient enforcement failure; retry once.
    res = await send();
  }
  if (res.ok) return (await res.json()) as Envelope<T>;
  const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
  switch (res.status) {
    case 401:
      throw new OpenFeedError('token_expired', body?.message ?? 'Access token expired', 401);
    case 402:
      throw new OpenFeedError('credit_exhausted', body?.message ?? 'OpenFeed credits exhausted', 402);
    case 403:
      if (body?.code === 'disclosure_grant_required') {
        throw new OpenFeedError('grant_revoked', body.message ?? 'Bank sharing was stopped', 403);
      }
      if (body?.code === 'balance_unavailable') {
        throw new OpenFeedError('balance_unavailable', body.message ?? 'Balance temporarily unavailable', 403);
      }
      throw new OpenFeedError('enforcement_failure', body?.message ?? 'OpenFeed rejected the request', 403);
    case 404:
      return null;
    case 429:
      throw new OpenFeedError('rate_limited', 'OpenFeed rate limit — try again shortly', 429);
    default:
      throw new OpenFeedError('http_error', body?.message ?? `OpenFeed request failed (${res.status})`, res.status);
  }
}

export async function fetchAllPages<T>(path: string, accessToken: string, maxPages = 50): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = path;
  for (let page = 0; next && page < maxPages; page += 1) {
    const env: Envelope<T[] | T> | null = await sharingGet<T[] | T>(next, accessToken);
    if (!env) break;
    if (Array.isArray(env.data)) out.push(...env.data);
    else if (env.data) out.push(env.data);
    next = env.links?.next ?? null;
  }
  return out;
}

export type OpenFeedAccount = {
  accountId: string;
  displayName: string;
  providerName?: string;
  maskedNumber?: string;
  productCategory?: string;
  status?: string;
};

export function listAccounts(accessToken: string): Promise<OpenFeedAccount[]> {
  return fetchAllPages<OpenFeedAccount>('/v1/banking/accounts?limit=1000', accessToken);
}

export type OpenFeedBalance = {
  currentBalance: number | null;
  availableBalance: number | null;
  currency: string | null;
};

function parseBalanceAmount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  if (value && typeof value === 'object' && 'amount' in value) {
    return parseBalanceAmount((value as { amount?: unknown }).amount);
  }
  return null;
}

/** Live balance (~15 min cache). Returns null when the holder is temporarily unreachable. */
export async function getAccountBalance(accessToken: string, accountId: string): Promise<OpenFeedBalance | null> {
  const safeId = encodeURIComponent(accountId).replace(/%3D/gi, '=');
  try {
    const env = await sharingGet<{
      currentBalance?: unknown;
      availableBalance?: unknown;
      currency?: string | null;
    }>(`/v1/banking/accounts/${safeId}/balance`, accessToken);
    if (!env?.data) return null;
    return {
      currentBalance: parseBalanceAmount(env.data.currentBalance),
      availableBalance: parseBalanceAmount(env.data.availableBalance),
      currency: env.data.currency ?? null,
    };
  } catch (err) {
    if (err instanceof OpenFeedError && err.code === 'balance_unavailable') return null;
    throw err;
  }
}

export function listTransactions<T>(
  accessToken: string,
  accountId: string,
  oldestDate: string,
  newestDate?: string,
): Promise<T[]> {
  // Account ids may contain '=' — keep them raw (encoding breaks the DPoP htu match).
  const safeId = encodeURIComponent(accountId).replace(/%3D/gi, '=');
  const newest = newestDate ? `&newestDate=${newestDate}` : '';
  const path = `/v1/banking/accounts/${safeId}/transactions?oldestDate=${oldestDate}${newest}&limit=1000`;
  return fetchAllPages<T>(path, accessToken);
}
