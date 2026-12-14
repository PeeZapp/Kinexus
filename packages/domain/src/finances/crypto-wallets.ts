import { roundMoney } from '../stash/money';

export type CryptoChainFamily =
  | 'utxo'
  | 'evm'
  | 'solana'
  | 'xrp'
  | 'cardano'
  | 'tron'
  | 'ton'
  | 'near'
  | 'stellar'
  | 'cosmos'
  | 'aptos'
  | 'sui'
  | 'hedera'
  | 'algorand'
  | 'kaspa'
  | 'hyperliquid';

export type CryptoChain = {
  id: string;
  label: string;
  symbol: string;
  family: CryptoChainFamily;
  /** CoinGecko id for the native coin, priced through DefiLlama as `coingecko:<id>`. */
  coingeckoId: string;
};

export const CRYPTO_CHAINS = [
  { id: 'bitcoin', label: 'Bitcoin', symbol: 'BTC', family: 'utxo', coingeckoId: 'bitcoin' },
  { id: 'ethereum', label: 'Ethereum', symbol: 'ETH', family: 'evm', coingeckoId: 'ethereum' },
  { id: 'base', label: 'Base', symbol: 'ETH', family: 'evm', coingeckoId: 'ethereum' },
  { id: 'arbitrum', label: 'Arbitrum', symbol: 'ETH', family: 'evm', coingeckoId: 'ethereum' },
  { id: 'optimism', label: 'Optimism', symbol: 'ETH', family: 'evm', coingeckoId: 'ethereum' },
  { id: 'polygon', label: 'Polygon', symbol: 'POL', family: 'evm', coingeckoId: 'polygon-ecosystem-token' },
  { id: 'bsc', label: 'BNB Chain', symbol: 'BNB', family: 'evm', coingeckoId: 'binancecoin' },
  { id: 'avalanche', label: 'Avalanche', symbol: 'AVAX', family: 'evm', coingeckoId: 'avalanche-2' },
  { id: 'solana', label: 'Solana', symbol: 'SOL', family: 'solana', coingeckoId: 'solana' },
  { id: 'xrp', label: 'XRP Ledger', symbol: 'XRP', family: 'xrp', coingeckoId: 'ripple' },
  { id: 'cardano', label: 'Cardano', symbol: 'ADA', family: 'cardano', coingeckoId: 'cardano' },
  { id: 'dogecoin', label: 'Dogecoin', symbol: 'DOGE', family: 'utxo', coingeckoId: 'dogecoin' },
  { id: 'tron', label: 'Tron', symbol: 'TRX', family: 'tron', coingeckoId: 'tron' },
  { id: 'ton', label: 'TON', symbol: 'TON', family: 'ton', coingeckoId: 'the-open-network' },
  { id: 'litecoin', label: 'Litecoin', symbol: 'LTC', family: 'utxo', coingeckoId: 'litecoin' },
  { id: 'bitcoin-cash', label: 'Bitcoin Cash', symbol: 'BCH', family: 'utxo', coingeckoId: 'bitcoin-cash' },
  { id: 'near', label: 'NEAR', symbol: 'NEAR', family: 'near', coingeckoId: 'near' },
  { id: 'stellar', label: 'Stellar', symbol: 'XLM', family: 'stellar', coingeckoId: 'stellar' },
  { id: 'cosmos', label: 'Cosmos Hub', symbol: 'ATOM', family: 'cosmos', coingeckoId: 'cosmos' },
  { id: 'aptos', label: 'Aptos', symbol: 'APT', family: 'aptos', coingeckoId: 'aptos' },
  { id: 'sui', label: 'Sui', symbol: 'SUI', family: 'sui', coingeckoId: 'sui' },
  { id: 'hedera', label: 'Hedera', symbol: 'HBAR', family: 'hedera', coingeckoId: 'hedera-hashgraph' },
  { id: 'algorand', label: 'Algorand', symbol: 'ALGO', family: 'algorand', coingeckoId: 'algorand' },
  { id: 'kaspa', label: 'Kaspa', symbol: 'KAS', family: 'kaspa', coingeckoId: 'kaspa' },
  { id: 'hyperliquid', label: 'Hyperliquid', symbol: 'HYPE', family: 'hyperliquid', coingeckoId: 'hyperliquid' },
] as const satisfies readonly CryptoChain[];

export type CryptoChainId = (typeof CRYPTO_CHAINS)[number]['id'];

const CHAIN_BY_ID = new Map<string, CryptoChain>(CRYPTO_CHAINS.map((chain) => [chain.id, chain]));

export function cryptoChain(id: string | null | undefined): CryptoChain | null {
  return id ? (CHAIN_BY_ID.get(id) ?? null) : null;
}

export function isCryptoChainId(id: unknown): id is CryptoChainId {
  return typeof id === 'string' && CHAIN_BY_ID.has(id);
}

export const EVM_CHAIN_IDS: CryptoChainId[] = CRYPTO_CHAINS.filter((chain) => chain.family === 'evm').map(
  (chain) => chain.id,
);

const B58 = '1-9A-HJ-NP-Za-km-z';
const BECH32 = '02-9ac-hj-np-z';

/** Ordered: the first matching rule's chains come first in the result. */
const RULES: { test: RegExp; chains: CryptoChainId[] }[] = [
  { test: /^0x[0-9a-fA-F]{40}$/, chains: [...EVM_CHAIN_IDS, 'hyperliquid'] },
  { test: /^0x[0-9a-fA-F]{64}$/, chains: ['sui', 'aptos'] },
  { test: new RegExp(`^bc1[${BECH32}]{11,71}$`), chains: ['bitcoin'] },
  { test: new RegExp(`^[13][${B58}]{25,34}$`), chains: ['bitcoin', 'bitcoin-cash'] },
  { test: new RegExp(`^ltc1[${BECH32}]{11,71}$`), chains: ['litecoin'] },
  { test: new RegExp(`^[LM][${B58}]{26,33}$`), chains: ['litecoin'] },
  { test: new RegExp(`^D[${B58}]{25,34}$`), chains: ['dogecoin'] },
  { test: /^(bitcoincash:)?[qp][0-9a-z]{41}$/, chains: ['bitcoin-cash'] },
  { test: new RegExp(`^r[${B58}]{24,34}$`), chains: ['xrp'] },
  { test: /^(addr1|stake1)[0-9a-z]{50,120}$/, chains: ['cardano'] },
  { test: new RegExp(`^T[${B58}]{33}$`), chains: ['tron'] },
  { test: /^(EQ|UQ|Ef|Uf|kQ|0Q)[A-Za-z0-9_-]{46}$/, chains: ['ton'] },
  { test: /^-?[01]:[0-9a-fA-F]{64}$/, chains: ['ton'] },
  { test: /^([a-z0-9_-]+\.)*[a-z0-9_-]+\.(near|tg)$/, chains: ['near'] },
  { test: /^[0-9a-f]{64}$/, chains: ['near'] },
  { test: /^G[A-Z2-7]{55}$/, chains: ['stellar'] },
  { test: new RegExp(`^cosmos1[${BECH32}]{38,58}$`), chains: ['cosmos'] },
  { test: /^0\.0\.\d{1,12}$/, chains: ['hedera'] },
  { test: /^[A-Z2-7]{58}$/, chains: ['algorand'] },
  { test: /^kaspa:[a-z0-9]{61,63}$/, chains: ['kaspa'] },
];

const SOLANA = new RegExp(`^[${B58}]{32,44}$`);

export function normalizeWalletAddress(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/\s+/g, '');
}

/**
 * Chains an address could belong to, most likely first. Empty when nothing matches.
 * EVM addresses match every EVM chain and Hyperliquid; the user picks which ones to track.
 */
export function detectCryptoChains(raw: string | null | undefined): CryptoChainId[] {
  const address = normalizeWalletAddress(raw);
  if (!address) return [];
  const found: CryptoChainId[] = [];
  for (const rule of RULES) {
    if (!rule.test.test(address)) continue;
    for (const chain of rule.chains) if (!found.includes(chain)) found.push(chain);
  }
  // Solana keys are bare base58; short ones collide with BTC/DOGE/TRX legacy formats.
  if (SOLANA.test(address) && (found.length === 0 || address.length > 35)) found.push('solana');
  return found;
}

export function walletAddressMatchesChain(raw: string, chain: string): boolean {
  return (detectCryptoChains(raw) as string[]).includes(chain);
}

export function shortWalletAddress(address: string): string {
  return address.length <= 16 ? address : `${address.slice(0, 8)}…${address.slice(-6)}`;
}

export type FinanceCryptoWallet = {
  id: string;
  householdId: string;
  chain: string;
  address: string;
  label: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
};

export type FinanceCryptoWalletBalance = {
  id: string;
  walletId: string;
  assetKey: string;
  symbol: string;
  name: string | null;
  units: number;
  lastPrice: number | null;
  pricedAt: string | null;
  hidden: boolean;
};

export function walletBalanceValue(balance: Pick<FinanceCryptoWalletBalance, 'units' | 'lastPrice'>): number {
  return roundMoney(Math.max(0, balance.units) * Math.max(0, balance.lastPrice ?? 0));
}

export function walletBalancesTotal(balances: readonly FinanceCryptoWalletBalance[]): number {
  let total = 0;
  for (const balance of balances) {
    if (!balance.hidden) total += walletBalanceValue(balance);
  }
  return roundMoney(total);
}

/** Convert an integer amount in base units (wei, lamports, sats…) to a decimal number. */
export function fromBaseUnits(raw: string | number | bigint | null | undefined, decimals: number): number {
  if (raw == null || raw === '') return 0;
  let value: bigint;
  try {
    value = typeof raw === 'bigint' ? raw : BigInt(typeof raw === 'number' ? Math.trunc(raw) : raw.trim());
  } catch {
    return 0;
  }
  if (value <= 0n) return 0;
  const places = Math.max(0, Math.trunc(decimals));
  if (places === 0) return Number(value);
  const scale = 10n ** BigInt(places);
  const whole = value / scale;
  const frac = (value % scale).toString().padStart(places, '0').slice(0, 18);
  return Number(`${whole}.${frac}`);
}
