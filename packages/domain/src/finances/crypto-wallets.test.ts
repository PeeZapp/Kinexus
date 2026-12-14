import { describe, expect, it } from 'vitest';

import {
  EVM_CHAIN_IDS,
  detectCryptoChains,
  fromBaseUnits,
  walletBalancesTotal,
} from './crypto-wallets';

describe('detectCryptoChains', () => {
  it.each([
    ['bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'bitcoin'],
    ['ltc1qg82nh8w3zjgfnh3u7kzrj4p8gk6ve8zt0s0t5f', 'litecoin'],
    ['DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L', 'dogecoin'],
    ['bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a', 'bitcoin-cash'],
    ['rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh', 'xrp'],
    ['TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7', 'tron'],
    ['EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs', 'ton'],
    ['alice.near', 'near'],
    ['GAHK7EEG2WWHVKDNT4CEQFZGKF2LGDSW2IVM4S5DP42RBW3K6BTODB4A', 'stellar'],
    ['cosmos1hsk6jryyqjfhp5dhc55tc9jtckygx0eph6dd02', 'cosmos'],
    ['0.0.98', 'hedera'],
    ['VCMJKWOY5P5P7SKMZFFOCEROPJCZOTIJMNIYNUCKH7LRO45JMJP6UYBIJA', 'algorand'],
    ['kaspa:qqkqkzjvr7zwxxmjxjkmxxdwju9kjs6e9u82uh59z07vgaks6gg62v8707g73', 'kaspa'],
    ['7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV', 'solana'],
  ])('%s → %s', (address, chain) => {
    expect(detectCryptoChains(address)[0]).toBe(chain);
  });

  it('offers every EVM chain and Hyperliquid for 0x addresses', () => {
    expect(detectCryptoChains('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045')).toEqual([...EVM_CHAIN_IDS, 'hyperliquid']);
  });

  it('flags 32-byte hex as Sui or Aptos', () => {
    expect(detectCryptoChains(`0x${'a'.repeat(64)}`)).toEqual(['sui', 'aptos']);
  });

  it('finds Cardano payment and stake addresses', () => {
    expect(
      detectCryptoChains(
        'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x',
      ),
    ).toEqual(['cardano']);
    expect(detectCryptoChains('stake1uyehkck0lajq8gr28t9uxnuvgcqrc6070x3k9r8048z8y5gh6ffgw')).toEqual(['cardano']);
  });

  it('keeps legacy BTC addresses off Solana', () => {
    expect(detectCryptoChains('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toEqual(['bitcoin', 'bitcoin-cash']);
  });

  it('returns nothing for junk', () => {
    expect(detectCryptoChains('hello world')).toEqual([]);
    expect(detectCryptoChains('')).toEqual([]);
  });
});

describe('wallet values', () => {
  it('converts base units without float drift', () => {
    expect(fromBaseUnits('1500000000000000000', 18)).toBe(1.5);
    expect(fromBaseUnits('0x0', 18)).toBe(0);
    expect(fromBaseUnits(12345678n, 8)).toBe(0.12345678);
    expect(fromBaseUnits('42', 0)).toBe(42);
  });

  it('totals visible balances only', () => {
    const base = { id: 'a', walletId: 'w', assetKey: 'native', symbol: 'ETH', name: null, pricedAt: null };
    expect(
      walletBalancesTotal([
        { ...base, units: 2, lastPrice: 100, hidden: false },
        { ...base, id: 'b', units: 5, lastPrice: 10, hidden: true },
        { ...base, id: 'c', units: 3, lastPrice: null, hidden: false },
      ]),
    ).toBe(200);
  });
});
