const UA = 'Kinexus/1.0 (wallet balances)';
const TIMEOUT_MS = 12_000;

export class ChainFetchError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { 'User-Agent': UA, Accept: 'application/json', ...(init.headers ?? {}) },
    });
  } catch (err) {
    const host = new URL(url).host;
    throw new ChainFetchError(controller.signal.aborted ? `${host} timed out` : `${host} unreachable`);
  } finally {
    clearTimeout(timer);
  }
}

/** GET JSON. Returns null on 404 (unknown / unfunded account). */
export async function getJson<T>(url: string, headers?: Record<string, string>): Promise<T | null> {
  const res = await request(url, { headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new ChainFetchError(`${new URL(url).host} returned ${res.status}`, res.status);
  return (await res.json()) as T;
}

export async function postJson<T>(url: string, body: unknown, headers?: Record<string, string>): Promise<T> {
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ChainFetchError(`${new URL(url).host} returned ${res.status}`, res.status);
  return (await res.json()) as T;
}

type RpcResponse<T> = { result?: T; error?: { code?: number; message?: string } };

export async function jsonRpc<T>(url: string, method: string, params: unknown): Promise<T> {
  const body = await postJson<RpcResponse<T>>(url, { jsonrpc: '2.0', id: 1, method, params });
  if (body.error) throw new ChainFetchError(body.error.message || `${method} failed`);
  return body.result as T;
}
