import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectChain, explorerUrl, fetchTransfers, fetchWalletBalance, fetchWalletTokens, hasTransferHistory } from './walletService'

describe('detectChain', () => {
  it('recognises each supported address shape', () => {
    expect(detectChain('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toBe('btc')
    expect(detectChain('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe('btc')
    expect(detectChain(' 0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe ')).toBe('eth')
    expect(detectChain('EQDtFpEwcFAEcRe5mLVh2N6C0x-_hJEM7W61_JLnSF74p4q2')).toBe('ton')
    expect(detectChain('7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV')).toBe('sol')
    expect(detectChain('TNXoiAJ3dct8Fjg4M9fkLFh9S2v9TXc32G')).toBe('tron')
  })

  it('rejects anything else', () => {
    expect(detectChain('hello')).toBeNull()
    expect(detectChain('0x123')).toBeNull()
  })
})

describe('fetchWalletTokens', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (body: unknown, status = 200) => vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body })

  it('reads TRX next to the USDT', async () => {
    vi.stubGlobal('fetch', answer({ data: [{ balance: 5_000_000 }] }))
    expect(await fetchWalletTokens('tron', 'T')).toEqual([{ symbol: 'TRX', qty: 5 }])
  })
  it('reads USDT on TON, and nothing when the address never held it', async () => {
    vi.stubGlobal('fetch', answer({ balance: '2500000' }))
    expect(await fetchWalletTokens('ton', 'UQ')).toEqual([{ symbol: 'USDT', qty: 2.5 }])
    vi.stubGlobal('fetch', answer({}, 404))
    expect(await fetchWalletTokens('ton', 'UQ')).toEqual([])
  })
  it('asks both dollar tokens on Ethereum and drops empty ones', async () => {
    vi.stubGlobal('fetch', answer({ result: '0x0' }))
    expect(await fetchWalletTokens('eth', '0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe')).toEqual([])
  })
})

describe('fetchWalletBalance', () => {
  afterEach(() => vi.unstubAllGlobals())

  const answer = (body: unknown, ok = true) => vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => body })

  it('sums confirmed and pending Bitcoin outputs', async () => {
    vi.stubGlobal('fetch', answer({ chain_stats: { funded_txo_sum: 150_000_000, spent_txo_sum: 50_000_000 }, mempool_stats: { funded_txo_sum: 10_000_000, spent_txo_sum: 0 } }))
    expect(await fetchWalletBalance('btc', 'bc1q')).toBeCloseTo(1.1)
  })

  it('reads an Ethereum balance in wei', async () => {
    vi.stubGlobal('fetch', answer({ result: '0x1bc16d674ec80000' }))
    expect(await fetchWalletBalance('eth', '0xabc')).toBeCloseTo(2)
  })

  it('reads Solana lamports and TON nanotons', async () => {
    vi.stubGlobal('fetch', answer({ result: { value: 2_500_000_000 } }))
    expect(await fetchWalletBalance('sol', 'x')).toBe(2.5)
    vi.stubGlobal('fetch', answer({ ok: true, result: '7000000000' }))
    expect(await fetchWalletBalance('ton', 'x')).toBe(7)
  })

  it('reads USDT on TRON and treats an unused address as zero', async () => {
    vi.stubGlobal('fetch', answer({ success: true, data: [{ trc20: [{ TXother: '5' }, { TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: '5481130546' }] }] }))
    expect(await fetchWalletBalance('tron', 'T')).toBeCloseTo(5481.130546)
    vi.stubGlobal('fetch', answer({ success: true, data: [] }))
    expect(await fetchWalletBalance('tron', 'T')).toBe(0)
  })

  it('throws when the node fails', async () => {
    vi.stubGlobal('fetch', answer({}, false))
    await expect(fetchWalletBalance('btc', 'x')).rejects.toThrow('Node answered 500')
  })
})

describe('explorerUrl', () => {
  it('links each chain to its public explorer', () => {
    expect(explorerUrl('tron', 'TNX')).toBe('https://tronscan.org/#/address/TNX')
    expect(explorerUrl('btc', ' bc1q ')).toBe('https://mempool.space/address/bc1q')
  })
})

describe('fetchTransfers', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (body: unknown) => vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body })

  it('signs USDT transfers on TRON by direction, newest first', async () => {
    vi.stubGlobal('fetch', answer({ data: [
      { transaction_id: 'a', block_timestamp: 1000, from: 'TX', to: 'ME', value: '18500000' },
      { transaction_id: 'b', block_timestamp: 2000, from: 'ME', to: 'TY', value: '5000000' },
    ] }))
    expect(await fetchTransfers('tron', 'ME')).toEqual([
      { id: 'b', at: 2000, amount: -5, counterparty: 'TY' },
      { id: 'a', at: 1000, amount: 18.5, counterparty: 'TX' },
    ])
  })

  it('nets Bitcoin inputs and outputs for the address', async () => {
    vi.stubGlobal('fetch', answer([{ txid: 't', status: { block_time: 10 },
      vin: [{ prevout: { scriptpubkey_address: 'ME', value: 100_000_000 } }],
      vout: [{ scriptpubkey_address: 'OTHER', value: 30_000_000 }, { scriptpubkey_address: 'ME', value: 69_000_000 }] }]))
    expect(await fetchTransfers('btc', 'ME')).toEqual([{ id: 't', at: 10_000, amount: -0.31, counterparty: null }])
  })

  it('nets TON in and out messages and drops value-less service messages', async () => {
    vi.stubGlobal('fetch', answer({ ok: true, result: [
      { transaction_id: { hash: 'h1' }, utime: 5, in_msg: { source: 'EQA', value: '2000000000' }, out_msgs: [] },
      { transaction_id: { hash: 'h2' }, utime: 6, in_msg: { source: '', value: '0' }, out_msgs: [{ destination: 'EQB', value: '500000000' }] },
      { transaction_id: { hash: 'h3' }, utime: 7, in_msg: { source: '', value: '0' }, out_msgs: [] },
    ] }))
    expect(await fetchTransfers('ton', 'ME')).toEqual([
      { id: 'h2', at: 6000, amount: -0.5, counterparty: 'EQB' },
      { id: 'h1', at: 5000, amount: 2, counterparty: 'EQA' },
    ])
  })

  it('knows which chains have a history reader', () => {
    expect(hasTransferHistory('tron')).toBe(true)
    expect(hasTransferHistory('ton')).toBe(true)
    expect(hasTransferHistory('sol')).toBe(false)
  })
})
