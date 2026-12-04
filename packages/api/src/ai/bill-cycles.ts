import type { FinanceBudgetLineCadence } from '@kinexus/domain';

import { parseJsonObject } from '../recipe-draft.js';
import type { AiDraftResult } from './extract.js';
import { completeResolved, type ResolvedAiClient } from './resolve.js';

const CADENCES = new Set<FinanceBudgetLineCadence>(['monthly', 'bimonthly', 'quarterly', 'half_yearly', 'yearly']);

export type BillCycleQuestion = { key: string; name: string };
export type BillCycleAnswer = { key: string; cadence: FinanceBudgetLineCadence };

export function billCyclePrompt(bills: readonly BillCycleQuestion[], location: string): string {
  const list = bills
    .slice(0, 30)
    .map((bill) => `- key: ${JSON.stringify(bill.key)}; payee: ${JSON.stringify(bill.name)}`)
    .join('\n');
  return `A household in ${location} has these regular bills. For each, give how often that kind of bill is usually issued there (e.g. water, electricity, gas, council rates, insurance, vehicle registration, phone, internet).

Answer with the usual billing cycle for that payee or bill type in that place, not a payment plan.
cadence must be one of: monthly, bimonthly (every 2 months), quarterly, half_yearly, yearly.

Bills:
${list}

Return ONLY JSON: { "bills": [ { "key": string, "cadence": string } ] }`;
}

export function billCyclesFromAi(raw: Record<string, unknown>, keys: ReadonlySet<string>): BillCycleAnswer[] {
  const rows = Array.isArray(raw.bills) ? raw.bills : [];
  const out: BillCycleAnswer[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const rec = row as Record<string, unknown>;
    const key = String(rec.key ?? '').trim();
    const cadence = String(rec.cadence ?? '').trim() as FinanceBudgetLineCadence;
    if (keys.has(key) && CADENCES.has(cadence)) out.push({ key, cadence });
  }
  return out;
}

export async function suggestBillCyclesWithAi(
  resolved: ResolvedAiClient,
  bills: readonly BillCycleQuestion[],
  location: string,
): Promise<AiDraftResult<BillCycleAnswer[]>> {
  if (bills.length === 0) return { value: [], provider: resolved.provider, resultsMayVary: false };
  const out = await completeResolved(resolved, {
    json: true,
    maxTokens: 1024,
    system: 'You know typical household billing cycles by country and region. Respond with valid JSON only.',
    prompt: billCyclePrompt(bills, location),
  });
  return {
    value: billCyclesFromAi(parseJsonObject(out.text), new Set(bills.map((bill) => bill.key))),
    provider: out.provider,
    resultsMayVary: out.resultsMayVary,
  };
}
