import { cryptoChain, fromBaseUnits, type CryptoChain } from '@kinexus/domain';

import { ChainFetchError, getJson, jsonRpc, postJson } from './http.js';

export type ChainAsset = {
  /** `native`, or a token id unique within the wallet (contract, mint, denom…). */
  assetKey: string;
  symbol: string;
  name: string | null;
  /** Decimal amount. Leave 0 with `rawUnits` set when decimals come from the price feed. */
  units: number;
  rawUnits?: string;
  /** DefiLlama id used for the USD price. */
  priceId: string | null;
  /** USD price supplied by the chain API itself (TON, NEAR). */
  usdPrice?: number | null;
  native?: boolean;
};

type Adapter = (address: string, chain: CryptoChain) => Promise<ChainAsset[]>;

const MAX_TOKENS = 60;

function native(chain: CryptoChain, units: number, assetKey = 'native', name?: string): ChainAsset {
  return {
    assetKey,
    symbol: chain.symbol,
    name: name ?? chain.label,
    units,
    priceId: `coingecko:${chain.coingeckoId}`,
    native: true,
  };
}

// ── UTXO ─────────────────────────────────────────────────────────────────────

type EsploraAddress = {
  chain_stats?: { funded_txo_sum?: number; spent_txo_sum?: number };
  mempool_stats?: { funded_txo_sum?: number; spent_txo_sum?: number };
};

function esplora(base: string): Adapter {
  return async (address, chain) => {
    const body = await getJson<EsploraAddress>(`${base}/address/${encodeURIComponent(address)}`);
    const c = body?.chain_stats ?? {};
    const m = body?.mempool_stats ?? {};
    const sats = (c.funded_txo_sum ?? 0) - (c.spent_txo_sum ?? 0) + (m.funded_txo_sum ?? 0) - (m.spent_txo_sum ?? 0);
    return [native(chain, fromBaseUnits(Math.max(0, sats), 8))];
  };
}

const dogecoin: Adapter = async (address, chain) => {
  const body = await getJson<{ final_balance?: number }>(
    `https://api.blockcypher.com/v1/doge/main/addrs/${encodeURIComponent(address)}/balance`,
  );
  return [native(chain, fromBaseUnits(body?.final_balance ?? 0, 8))];
};

const bitcoinCash: Adapter = async (address, chain) => {
  const cashaddr = address.startsWith('bitcoincash:') || !/^[qp]/.test(address) ? address : `bitcoincash:${address}`;
  const body = await getJson<{ confirmed?: number; unconfirmed?: number }>(
    `https://api.haskoin.com/bch/address/${encodeURIComponent(cashaddr)}/balance`,
  );
  return [native(chain, fromBaseUnits(Math.max(0, (body?.confirmed ?? 0) + (body?.unconfirmed ?? 0)), 8))];
};

// ── EVM ──────────────────────────────────────────────────────────────────────

const EVM: Record<string, { rpc: string; alchemy: string; llama: string }> = {
  ethereum: { rpc: 'https://ethereum-rpc.publicnode.com', alchemy: 'eth-mainnet', llama: 'ethereum' },
  base: { rpc: 'https://base-rpc.publicnode.com', alchemy: 'base-mainnet', llama: 'base' },
  arbitrum: { rpc: 'https://arbitrum-one-rpc.publicnode.com', alchemy: 'arb-mainnet', llama: 'arbitrum' },
  optimism: { rpc: 'https://optimism-rpc.publicnode.com', alchemy: 'opt-mainnet', llama: 'optimism' },
  polygon: { rpc: 'https://polygon-bor-rpc.publicnode.com', alchemy: 'polygon-mainnet', llama: 'polygon' },
  bsc: { rpc: 'https://bsc-rpc.publicnode.com', alchemy: 'bnb-mainnet', llama: 'bsc' },
  avalanche: { rpc: 'https://avalanche-c-chain-rpc.publicnode.com', alchemy: 'avax-mainnet', llama: 'avax' },
};

type AlchemyBalances = { tokenBalances?: { contractAddress: string; tokenBalance: string | null }[] };

const evm: Adapter = async (address, chain) => {
  const net = EVM[chain.id];
  if (!net) throw new ChainFetchError(`No EVM config for ${chain.id}`);
  const key = process.env.ALCHEMY_API_KEY?.trim();
  const rpc = key ? `https://${net.alchemy}.g.alchemy.com/v2/${key}` : net.rpc;

  let wei: string;
  try {
    wei = await jsonRpc<string>(rpc, 'eth_getBalance', [address, 'latest']);
  } catch (err) {
    if (!key) throw err;
    // Network not enabled on the Alchemy app — fall back to the public node for the native coin.
    wei = await jsonRpc<string>(net.rpc, 'eth_getBalance', [address, 'latest']);
    return [native(chain, fromBaseUnits(wei, 18))];
  }
  const assets: ChainAsset[] = [native(chain, fromBaseUnits(wei, 18))];
  if (!key) return assets;

  const balances = await jsonRpc<AlchemyBalances>(rpc, 'alchemy_getTokenBalances', [address, 'erc20']).catch(
    () => null,
  );
  const held = (balances?.tokenBalances ?? [])
    .filter((t) => t.tokenBalance && BigInt(t.tokenBalance) > 0n)
    .slice(0, 100);
  for (const token of held) {
    const contract = token.contractAddress.toLowerCase();
    // Symbol and decimals come from the price feed; unpriced (spam) tokens are dropped in sync.
    assets.push({
      assetKey: contract,
      symbol: `${contract.slice(0, 6)}…`,
      name: null,
      units: 0,
      rawUnits: BigInt(token.tokenBalance!).toString(),
      priceId: `${net.llama}:${contract}`,
    });
  }
  return assets;
};

// ── Solana ───────────────────────────────────────────────────────────────────

type SplAccounts = {
  value?: {
    account?: { data?: { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string; decimals?: number } } } } };
  }[];
};

const SPL_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PQnBqCXEpPxuEb'];

const solana: Adapter = async (address, chain) => {
  const rpc = process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
  const lamports = await jsonRpc<{ value?: number }>(rpc, 'getBalance', [address]);
  const assets: ChainAsset[] = [native(chain, fromBaseUnits(lamports?.value ?? 0, 9))];
  const byMint = new Map<string, { raw: bigint; decimals: number }>();
  for (const programId of SPL_PROGRAMS) {
    const res = await jsonRpc<SplAccounts>(rpc, 'getTokenAccountsByOwner', [
      address,
      { programId },
      { encoding: 'jsonParsed' },
    ]).catch(() => null);
    for (const item of res?.value ?? []) {
      const info = item.account?.data?.parsed?.info;
      const mint = info?.mint;
      const amount = info?.tokenAmount?.amount;
      if (!mint || !amount || amount === '0') continue;
      const prev = byMint.get(mint);
      byMint.set(mint, { raw: (prev?.raw ?? 0n) + BigInt(amount), decimals: info.tokenAmount?.decimals ?? 0 });
    }
  }
  for (const [mint, { raw, decimals }] of [...byMint].slice(0, MAX_TOKENS)) {
    if (decimals === 0) continue; // NFTs
    assets.push({
      assetKey: mint,
      symbol: `${mint.slice(0, 4)}…`,
      name: null,
      units: fromBaseUnits(raw, decimals),
      priceId: `solana:${mint}`,
    });
  }
  return assets;
};

// ── XRP ──────────────────────────────────────────────────────────────────────

const xrp: Adapter = async (address, chain) => {
  const body = await postJson<{
    result?: { account_data?: { Balance?: string }; error?: string };
  }>('https://xrplcluster.com/', {
    method: 'account_info',
    params: [{ account: address, ledger_index: 'validated' }],
  });
  if (body.result?.error === 'actNotFound') return [native(chain, 0)];
  if (body.result?.error) throw new ChainFetchError(body.result.error);
  return [native(chain, fromBaseUnits(body.result?.account_data?.Balance ?? '0', 6))];
};

// ── Cardano (Koios) ──────────────────────────────────────────────────────────

type KoiosAsset = { policy_id: string; asset_name: string | null; decimals?: number | null; quantity: string };

function hexToText(hex: string | null): string {
  if (!hex) return '';
  try {
    const text = Buffer.from(hex, 'hex').toString('utf8');
    return /^[\x20-\x7e]+$/.test(text) ? text : '';
  } catch {
    return '';
  }
}

const cardano: Adapter = async (address, chain) => {
  const koios = 'https://api.koios.rest/api/v1';
  const stake = address.startsWith('stake1');
  let lovelace = '0';
  let tokens: KoiosAsset[] = [];
  if (stake) {
    const info = await postJson<{ total_balance?: string }[]>(`${koios}/account_info`, { _stake_addresses: [address] });
    lovelace = info[0]?.total_balance ?? '0';
    tokens = await postJson<KoiosAsset[]>(`${koios}/account_assets`, { _stake_addresses: [address] }).catch(() => []);
  } else {
    const info = await postJson<{ balance?: string }[]>(`${koios}/address_info`, { _addresses: [address] });
    lovelace = info[0]?.balance ?? '0';
    const grouped = await postJson<KoiosAsset[]>(`${koios}/address_assets`, { _addresses: [address] }).catch(() => []);
    tokens = grouped;
  }
  const assets: ChainAsset[] = [native(chain, fromBaseUnits(lovelace, 6))];
  for (const token of tokens.slice(0, MAX_TOKENS)) {
    const unit = `${token.policy_id}${token.asset_name ?? ''}`;
    const label = hexToText(token.asset_name) || `${token.policy_id.slice(0, 6)}…`;
    assets.push({
      assetKey: unit,
      symbol: label.slice(0, 20),
      name: null,
      units: fromBaseUnits(token.quantity, token.decimals ?? 0),
      priceId: `cardano:${unit}`,
    });
  }
  return assets;
};

// ── Tron ─────────────────────────────────────────────────────────────────────

const tron: Adapter = async (address, chain) => {
  const body = await getJson<{ data?: { balance?: number; trc20?: Record<string, string>[] }[] }>(
    `https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}`,
  );
  const account = body?.data?.[0];
  const assets: ChainAsset[] = [native(chain, fromBaseUnits(account?.balance ?? 0, 6))];
  for (const entry of (account?.trc20 ?? []).slice(0, MAX_TOKENS)) {
    const [contract, raw] = Object.entries(entry)[0] ?? [];
    if (!contract || !raw || raw === '0') continue;
    // TronGrid omits decimals; the price feed supplies them.
    assets.push({ assetKey: contract, symbol: `${contract.slice(0, 4)}…`, name: null, units: 0, rawUnits: raw, priceId: `tron:${contract}` });
  }
  return assets;
};

// ── TON (tonapi) ─────────────────────────────────────────────────────────────

type TonJettons = {
  balances?: {
    balance: string;
    price?: { prices?: { USD?: number } };
    jetton?: { address?: string; name?: string; symbol?: string; decimals?: number; verification?: string };
  }[];
};

const ton: Adapter = async (address, chain) => {
  const base = 'https://tonapi.io/v2/accounts';
  const account = await getJson<{ balance?: number | string }>(`${base}/${encodeURIComponent(address)}`);
  const assets: ChainAsset[] = [native(chain, fromBaseUnits(account?.balance ?? 0, 9))];
  const jettons = await getJson<TonJettons>(`${base}/${encodeURIComponent(address)}/jettons?currencies=usd`).catch(
    () => null,
  );
  for (const item of (jettons?.balances ?? []).slice(0, MAX_TOKENS)) {
    const j = item.jetton;
    if (!j?.address || j.verification === 'blacklist') continue;
    assets.push({
      assetKey: j.address,
      symbol: (j.symbol || 'JETTON').slice(0, 20),
      name: j.name?.slice(0, 80) || null,
      units: fromBaseUnits(item.balance, j.decimals ?? 9),
      priceId: null,
      usdPrice: item.price?.prices?.USD ?? null,
    });
  }
  return assets;
};

// ── NEAR ─────────────────────────────────────────────────────────────────────

type NearInventory = {
  inventory?: {
    fts?: { contract: string; amount: string; ft_meta?: { name?: string; symbol?: string; decimals?: number; price?: string | number | null } }[];
  };
};

const near: Adapter = async (address, chain) => {
  let yocto = '0';
  try {
    const view = await jsonRpc<{ amount?: string; locked?: string }>('https://free.rpc.fastnear.com', 'query', {
      request_type: 'view_account',
      finality: 'final',
      account_id: address,
    });
    yocto = (BigInt(view?.amount ?? '0') + BigInt(view?.locked ?? '0')).toString();
  } catch (err) {
    if (!(err instanceof ChainFetchError) || !/does not exist|UNKNOWN_ACCOUNT/i.test(err.message)) throw err;
  }
  const assets: ChainAsset[] = [native(chain, fromBaseUnits(yocto, 24))];
  const inv = await getJson<NearInventory>(`https://api.nearblocks.io/v1/account/${encodeURIComponent(address)}/inventory`).catch(
    () => null,
  );
  for (const ft of (inv?.inventory?.fts ?? []).slice(0, MAX_TOKENS)) {
    const meta = ft.ft_meta ?? {};
    if (!meta.symbol || meta.decimals == null) continue;
    const price = meta.price == null ? null : Number(meta.price);
    assets.push({
      assetKey: ft.contract,
      symbol: meta.symbol.slice(0, 20),
      name: meta.name?.slice(0, 80) || null,
      units: fromBaseUnits(ft.amount, meta.decimals),
      priceId: null,
      usdPrice: price != null && Number.isFinite(price) ? price : null,
    });
  }
  return assets;
};

// ── Stellar ──────────────────────────────────────────────────────────────────

const stellar: Adapter = async (address, chain) => {
  const body = await getJson<{ balances?: { asset_type: string; balance: string }[] }>(
    `https://horizon.stellar.org/accounts/${encodeURIComponent(address)}`,
  );
  const xlm = body?.balances?.find((b) => b.asset_type === 'native')?.balance ?? '0';
  return [native(chain, Number(xlm) || 0)];
};

// ── Cosmos Hub ───────────────────────────────────────────────────────────────

const cosmos: Adapter = async (address, chain) => {
  const lcd = 'https://cosmos-rest.publicnode.com/cosmos';
  const bank = await getJson<{ balances?: { denom: string; amount: string }[] }>(
    `${lcd}/bank/v1beta1/balances/${encodeURIComponent(address)}`,
  );
  const liquid = bank?.balances?.find((b) => b.denom === 'uatom')?.amount ?? '0';
  const staking = await getJson<{ delegation_responses?: { balance?: { amount?: string } }[] }>(
    `${lcd}/staking/v1beta1/delegations/${encodeURIComponent(address)}`,
  ).catch(() => null);
  const staked = (staking?.delegation_responses ?? []).reduce((sum, d) => sum + BigInt(d.balance?.amount ?? '0'), 0n);
  const assets = [native(chain, fromBaseUnits(liquid, 6))];
  if (staked > 0n) assets.push(native(chain, fromBaseUnits(staked, 6), 'staked', 'Staked ATOM'));
  return assets;
};

// ── Aptos ────────────────────────────────────────────────────────────────────

const aptos: Adapter = async (address, chain) => {
  const base = `https://api.mainnet.aptoslabs.com/v1/accounts/${encodeURIComponent(address)}`;
  let octas: string | number | null = null;
  try {
    octas = await getJson<string | number>(`${base}/balance/0x1::aptos_coin::AptosCoin`);
  } catch {
    const store = await getJson<{ data?: { coin?: { value?: string } } }>(
      `${base}/resource/0x1::coin::CoinStore%3C0x1::aptos_coin::AptosCoin%3E`,
    );
    octas = store?.data?.coin?.value ?? '0';
  }
  return [native(chain, fromBaseUnits(String(octas ?? '0'), 8))];
};

// ── Sui ──────────────────────────────────────────────────────────────────────

const SUI_NATIVE = /^0x0*2::sui::SUI$/;

type SuiBalances = {
  data?: { address?: { balances?: { nodes?: { coinType?: { repr?: string }; totalBalance?: string }[] } } };
  errors?: { message?: string }[];
};
type SuiMeta = { data?: { coinMetadata?: { symbol?: string; name?: string; decimals?: number } | null } };

const sui: Adapter = async (address, chain) => {
  const gql = 'https://graphql.mainnet.sui.io/graphql';
  const body = await postJson<SuiBalances>(gql, {
    query: 'query($a: SuiAddress!) { address(address: $a) { balances(first: 50) { nodes { coinType { repr } totalBalance } } } }',
    variables: { a: address },
  });
  if (body.errors?.length) throw new ChainFetchError(body.errors[0]?.message || 'Sui GraphQL error');
  const assets: ChainAsset[] = [];
  let nativeRaw = '0';
  for (const node of body.data?.address?.balances?.nodes ?? []) {
    const coinType = node.coinType?.repr;
    const total = node.totalBalance ?? '0';
    if (!coinType) continue;
    if (SUI_NATIVE.test(coinType)) {
      nativeRaw = total;
      continue;
    }
    if (assets.length >= 20 || total === '0') continue;
    const meta = await postJson<SuiMeta>(gql, {
      query: 'query($t: String!) { coinMetadata(coinType: $t) { symbol name decimals } }',
      variables: { t: coinType },
    }).catch(() => null);
    const m = meta?.data?.coinMetadata;
    if (!m?.symbol || m.decimals == null) continue;
    assets.push({
      assetKey: coinType,
      symbol: m.symbol.slice(0, 20),
      name: m.name?.slice(0, 80) || null,
      units: fromBaseUnits(total, m.decimals),
      priceId: `sui:${coinType}`,
    });
  }
  return [native(chain, fromBaseUnits(nativeRaw, 9)), ...assets];
};

// ── Hedera, Algorand, Kaspa ──────────────────────────────────────────────────

const hedera: Adapter = async (address, chain) => {
  const body = await getJson<{ balances?: { balance?: number }[] }>(
    `https://mainnet-public.mirrornode.hedera.com/api/v1/balances?account.id=${encodeURIComponent(address)}`,
  );
  return [native(chain, fromBaseUnits(body?.balances?.[0]?.balance ?? 0, 8))];
};

const algorand: Adapter = async (address, chain) => {
  const body = await getJson<{ amount?: number }>(
    `https://mainnet-api.algonode.cloud/v2/accounts/${encodeURIComponent(address)}?exclude=all`,
  );
  return [native(chain, fromBaseUnits(body?.amount ?? 0, 6))];
};

const kaspa: Adapter = async (address, chain) => {
  const body = await getJson<{ balance?: number }>(`https://api.kaspa.org/addresses/${encodeURIComponent(address)}/balance`);
  return [native(chain, fromBaseUnits(body?.balance ?? 0, 8))];
};

// ── Hyperliquid (public info API: HyperCore spot, staking, perps; plus HyperEVM) ─

type HlSpotMeta = [
  { tokens: { name: string; index: number; fullName?: string | null }[]; universe: { tokens: [number, number]; index: number }[] },
  { markPx?: string; midPx?: string | null }[],
];

const HL_INFO = 'https://api.hyperliquid.xyz/info';
const HL_USDC = 0;

const hyperliquid: Adapter = async (address, chain) => {
  const info = <T>(body: Record<string, unknown>) => postJson<T>(HL_INFO, body);
  const [spot, meta, stake, perps] = await Promise.all([
    info<{ balances?: { coin: string; token: number; total: string }[] }>({ type: 'spotClearinghouseState', user: address }),
    info<HlSpotMeta>({ type: 'spotMetaAndAssetCtxs' }),
    info<{ delegated?: string; undelegated?: string; totalPendingWithdrawal?: string }>({ type: 'delegatorSummary', user: address }).catch(() => null),
    info<{ marginSummary?: { accountValue?: string } }>({ type: 'clearinghouseState', user: address }).catch(() => null),
  ]);
  const [m, ctxs] = meta;
  // USDC price of each spot token, from its <token>/USDC pair.
  const usd = new Map<number, number>([[HL_USDC, 1]]);
  for (const pair of m.universe) {
    if (pair.tokens[1] !== HL_USDC) continue;
    const px = Number(ctxs[pair.index]?.markPx ?? ctxs[pair.index]?.midPx);
    if (Number.isFinite(px) && px > 0) usd.set(pair.tokens[0], px);
  }
  const hypeToken = m.tokens.find((t) => t.name === 'HYPE')?.index;
  const hypeUsd = hypeToken == null ? null : (usd.get(hypeToken) ?? null);

  const assets: ChainAsset[] = [];
  for (const bal of (spot.balances ?? []).slice(0, MAX_TOKENS)) {
    const units = Number(bal.total);
    if (!(units > 0)) continue;
    const token = m.tokens.find((t) => t.index === bal.token);
    assets.push({
      assetKey: `spot:${bal.token}`,
      symbol: bal.coin.slice(0, 20),
      name: token?.fullName?.slice(0, 80) || null,
      units,
      priceId: null,
      usdPrice: usd.get(bal.token) ?? null,
      native: bal.token === hypeToken,
    });
  }
  const staked = ['delegated', 'undelegated', 'totalPendingWithdrawal'].reduce(
    (sum, key) => sum + (Number((stake as Record<string, string> | null)?.[key]) || 0),
    0,
  );
  if (staked > 0) {
    assets.push({ ...native(chain, staked, 'staked', 'Staked HYPE'), usdPrice: hypeUsd });
  }
  const perpsValue = Number(perps?.marginSummary?.accountValue) || 0;
  if (perpsValue > 0) {
    assets.push({ assetKey: 'perps', symbol: 'USDC', name: 'Perps account', units: perpsValue, priceId: null, usdPrice: 1, native: true });
  }
  const evmWei = await jsonRpc<string>('https://rpc.hyperliquid.xyz/evm', 'eth_getBalance', [address, 'latest']).catch(() => '0x0');
  const evmHype = fromBaseUnits(evmWei, 18);
  assets.push({ ...native(chain, evmHype, 'native', 'HYPE on HyperEVM'), usdPrice: hypeUsd });
  return assets;
};

const ADAPTERS: Record<string, Adapter> = {
  bitcoin: esplora('https://mempool.space/api'),
  litecoin: esplora('https://litecoinspace.org/api'),
  dogecoin,
  'bitcoin-cash': bitcoinCash,
  ethereum: evm,
  base: evm,
  arbitrum: evm,
  optimism: evm,
  polygon: evm,
  bsc: evm,
  avalanche: evm,
  solana,
  xrp,
  cardano,
  tron,
  ton,
  near,
  stellar,
  cosmos,
  aptos,
  sui,
  hedera,
  algorand,
  kaspa,
  hyperliquid,
};

export async function readChainAssets(chainId: string, address: string): Promise<ChainAsset[]> {
  const chain = cryptoChain(chainId);
  const adapter = ADAPTERS[chainId];
  if (!chain || !adapter) throw new ChainFetchError(`Unsupported chain ${chainId}`);
  return adapter(address, chain);
}
