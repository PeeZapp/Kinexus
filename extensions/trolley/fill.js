const STORAGE_KEY = 'kinexus-trolley-lines';
const RESULT_KEY = 'kinexus-trolley-result';
const COLES_KEY = 'eae83861d1cd4de6bb9cd8a2cd6f041e';

function decodeLines(value) {
  try {
    const pad = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4));
    const rows = JSON.parse(atob(value.replace(/-/g, '+').replace(/_/g, '/') + pad));
    if (!Array.isArray(rows)) return [];
    return rows
      .map((row) => ({ productId: String(row[0] ?? ''), packs: Number(row[1]) }))
      .filter((row) => row.productId && row.packs > 0);
  } catch {
    return [];
  }
}

function capture() {
  const raw = location.hash.startsWith('#') ? location.hash.slice(1) : '';
  const params = new URLSearchParams(raw);
  const lines = decodeLines(params.get('kinexus_lines') ?? '');
  if (!lines.length) return;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ lines }));
  history.replaceState(null, '', location.pathname + location.search);
}

function overlay(title, lines) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;width:320px;max-height:50vh;overflow:auto;background:#171F2A;color:#EEF3F8;border:1px solid #253140;border-radius:12px;padding:14px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35)';
  const heading = document.createElement('div');
  heading.textContent = title;
  heading.style.cssText = 'font-weight:800;margin-bottom:8px';
  box.appendChild(heading);
  for (const line of lines) {
    const row = document.createElement('div');
    row.textContent = line;
    row.style.cssText = 'color:#8D9AAB;margin-top:4px';
    box.appendChild(row);
  }
  document.documentElement.appendChild(box);
}

class AuthError extends Error {}

async function post(path, headers, body) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (response.status === 401 || response.status === 403) throw new AuthError(String(response.status));
  if (!response.ok) throw new Error(String(response.status));
}

function shop() {
  const host = location.hostname;
  if (host.endsWith('woolworths.com.au')) {
    return {
      name: 'Woolworths',
      cart: '/shop/cart',
      add: (lines) =>
        post('/api/v3/ui/trolley/update', {}, {
          items: lines.map((line) => ({ stockcode: Number(line.productId), quantity: line.packs, source: 'Kinexus' })),
        }),
    };
  }
  if (host.endsWith('coles.com.au')) {
    return {
      name: 'Coles',
      cart: '/checkout',
      add: (lines) =>
        post('/api/bff/trolley/items', { 'ocp-apim-subscription-key': COLES_KEY }, {
          items: lines.map((line) => ({ productId: String(line.productId), quantity: line.packs })),
        }),
    };
  }
  return null;
}

/** Adds all lines at once; if the shop rejects the batch, adds one by one so one bad product does not sink the rest. */
async function run(job) {
  const lines = Array.isArray(job.lines) ? job.lines : [];
  if (lines.length === 0) throw new Error('Open Fill trolley again from Kinexus.');
  const target = shop();
  if (!target) throw new Error('Open this link on Coles or Woolworths.');
  try {
    await target.add(lines);
    return { shop: target, added: lines.length, failed: [] };
  } catch (err) {
    if (err instanceof AuthError) throw new AuthError(`Sign in to ${target.name}, then refresh this page.`);
    const batchStatus = err instanceof Error ? err.message : '?';
    const failed = [];
    let added = 0;
    for (const line of lines) {
      try {
        await target.add([line]);
        added += 1;
      } catch (one) {
        if (one instanceof AuthError) throw new AuthError(`Sign in to ${target.name}, then refresh this page.`);
        failed.push({ productId: line.productId, status: one instanceof Error ? one.message : '?' });
      }
    }
    if (added === 0) throw new Error(`${target.name} did not take the trolley update (error ${batchStatus}).`);
    return { shop: target, added, failed };
  }
}

function showSavedResult() {
  const raw = sessionStorage.getItem(RESULT_KEY);
  if (!raw) return;
  sessionStorage.removeItem(RESULT_KEY);
  try {
    const result = JSON.parse(raw);
    const show = () => overlay(result.title, result.lines);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show);
    else show();
  } catch {
    // Ignore a bad note.
  }
}

capture();
showSavedResult();
const saved = sessionStorage.getItem(STORAGE_KEY);
if (saved) {
  sessionStorage.removeItem(STORAGE_KEY);
  const start = () => {
    run(JSON.parse(saved))
      .then((result) => {
        const notes = result.failed.length
          ? [`${result.failed.length} could not be added:`, ...result.failed.map((row) => `Product ${row.productId} (error ${row.status})`)]
          : ['Checkout stays on this site.'];
        // Reload the cart so the shop shows what was just added.
        sessionStorage.setItem(RESULT_KEY, JSON.stringify({ title: `Added ${result.added} to your trolley`, lines: notes }));
        location.replace(result.shop.cart);
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Could not add those products.';
        // Only retry on refresh when nothing was added, e.g. after signing in.
        if (err instanceof AuthError) sessionStorage.setItem(STORAGE_KEY, saved);
        overlay('Trolley not filled', [message]);
      });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
