import { tr } from '../../utils/i18n'
import type { Coin } from './types'
/**
 * Live balances of public wallet addresses, straight from public blockchain nodes.
 * No keys, no accounts: an address is public, and only its balance is read.
 */

export const CHAINS = ['btc', 'eth', 'sol', 'ton', 'tron'] as const
export type Chain = (typeof CHAINS)[number]

export const CHAIN_INFO: Record<Chain, { symbol: string; label: string }> = {
  btc: { symbol: 'BTC', label: 'Bitcoin' },
  eth: { symbol: 'ETH', label: 'Ethereum' },
  sol: { symbol: 'SOL', label: 'Solana' },
  ton: { symbol: 'TON', label: 'TON' },
  // On TRON people hold USDT, not TRX: the wallet tracks the USDT (TRC-20) balance.
  tron: { symbol: 'USDT', label: tr('USDT в сети TRON') },
}

/** Public block explorer page for an address, to check transfers by hand. */
export function explorerUrl(chain: Chain, address: string): string {
  const a = encodeURIComponent(address.trim())
  switch (chain) {
    case 'btc': return `https://mempool.space/address/${a}`
    case 'eth': return `https://etherscan.io/address/${a}`
    case 'sol': return `https://solscan.io/account/${a}`
    case 'ton': return `https://tonviewer.com/${a}`
    case 'tron': return `https://tronscan.org/#/address/${a}`
  }
}

/** Explorer page of one transaction, where the chain has a history reader. */
export function txUrl(chain: Chain, id: string): string | null {
  if (chain === 'tron') return `https://tronscan.org/#/transaction/${encodeURIComponent(id)}`
  if (chain === 'btc') return `https://mempool.space/tx/${encodeURIComponent(id)}`
  if (chain === 'ton') return `https://tonviewer.com/transaction/${encodeURIComponent(id)}`
  return null
}

const BTC_ADDRESS = /^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/
const ETH_ADDRESS = /^0x[a-fA-F0-9]{40}$/
const TON_ADDRESS = /^(EQ|UQ)[A-Za-z0-9_-]{46}$/
const SOL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/

/** Which chain an address belongs to, from its shape. Bitcoin and TRON go before Solana: all three share an alphabet. */
export function detectChain(raw: string): Chain | null {
  const address = raw.trim()
  if (ETH_ADDRESS.test(address)) return 'eth'
  if (TON_ADDRESS.test(address)) return 'ton'
  if (BTC_ADDRESS.test(address)) return 'btc'
  if (TRON_ADDRESS.test(address)) return 'tron'
  if (SOL_ADDRESS.test(address)) return 'sol'
  return null
}

const SATS_PER_BTC = 1e8
const WEI_PER_ETH = 1e18
const LAMPORTS_PER_SOL = 1e9
const NANOTONS_PER_TON = 1e9
const USDT_TRC20_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
const USDT_UNITS = 1e6

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, init)
  if (!res.ok) throw new Error(`Node answered ${res.status}`)
  return res.json()
}

function rpc(url: string, method: string, params: unknown[]): Promise<unknown> {
  return getJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
}

type BtcStats = { funded_txo_sum: number; spent_txo_sum: number }

const READERS: Record<Chain, (address: string) => Promise<number>> = {
  btc: async (address) => {
    const body = (await getJson(`https://blockstream.info/api/address/${address}`)) as { chain_stats?: BtcStats; mempool_stats?: BtcStats }
    if (!body.chain_stats) throw new Error('Malformed Bitcoin answer')
    const sats = [body.chain_stats, body.mempool_stats].reduce((sum, s) => sum + (s ? s.funded_txo_sum - s.spent_txo_sum : 0), 0)
    return sats / SATS_PER_BTC
  },
  eth: async (address) => {
    const body = (await rpc('https://ethereum-rpc.publicnode.com', 'eth_getBalance', [address, 'latest'])) as { result?: string }
    if (typeof body.result !== 'string') throw new Error('Malformed Ethereum answer')
    return Number(BigInt(body.result)) / WEI_PER_ETH
  },
  sol: async (address) => {
    const body = (await rpc('https://solana-rpc.publicnode.com', 'getBalance', [address])) as { result?: { value?: number } }
    if (typeof body.result?.value !== 'number') throw new Error('Malformed Solana answer')
    return body.result.value / LAMPORTS_PER_SOL
  },
  ton: async (address) => {
    const body = (await getJson(`https://toncenter.com/api/v2/getAddressBalance?address=${encodeURIComponent(address)}`)) as { ok?: boolean; result?: string }
    if (!body.ok || typeof body.result !== 'string') throw new Error('Malformed TON answer')
    return Number(body.result) / NANOTONS_PER_TON
  },
  tron: async (address) => {
    const body = (await getJson(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}`)) as {
      success?: boolean; data?: { trc20?: Record<string, string>[] }[]
    }
    if (!body.success || !Array.isArray(body.data)) throw new Error('Malformed TRON answer')
    // A never-used address has no account yet: that is a zero balance, not an error.
    const tokens = body.data[0]?.trc20 ?? []
    const usdt = tokens.find((t) => USDT_TRC20_CONTRACT in t)?.[USDT_TRC20_CONTRACT]
    return usdt ? Number(usdt) / USDT_UNITS : 0
  },
}

/** Native-coin balance of an address. Throws with a readable message when the node fails. */
export async function fetchWalletBalance(chain: Chain, address: string): Promise<number> {
  const balance = await READERS[chain](address.trim())
  if (!Number.isFinite(balance) || balance < 0) throw new Error('Node returned an impossible balance')
  return balance
}

const SUN_PER_TRX = 1e6
const USDT_TON_JETTON = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'
/** Only known contracts: anyone can send a fake "USDT" to a public address. */
const ETH_TOKENS = [
  { symbol: 'USDT', contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7' },
  { symbol: 'USDC', contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
] as const
const ERC20_BALANCE_OF = '0x70a08231'
const ABI_WORD = 64

const TOKEN_READERS: Partial<Record<Chain, (address: string) => Promise<Coin[]>>> = {
  tron: async (address) => {
    const body = (await getJson(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}`)) as { data?: { balance?: number }[] }
    return [{ symbol: 'TRX', qty: (body.data?.[0]?.balance ?? 0) / SUN_PER_TRX }]
  },
  ton: async (address) => {
    const res = await fetch(`https://tonapi.io/v2/accounts/${encodeURIComponent(address)}/jettons/${USDT_TON_JETTON}`)
    // 404 means this address never held the token.
    if (res.status === 404) return []
    if (!res.ok) throw new Error(`Node answered ${res.status}`)
    const body = (await res.json()) as { balance?: string }
    return [{ symbol: 'USDT', qty: Number(body.balance ?? 0) / USDT_UNITS }]
  },
  eth: (address) => Promise.all(ETH_TOKENS.map(async ({ symbol, contract }) => {
    const data = ERC20_BALANCE_OF + address.slice(2).toLowerCase().padStart(ABI_WORD, '0')
    const body = (await rpc('https://ethereum-rpc.publicnode.com', 'eth_call', [{ to: contract, data }, 'latest'])) as { result?: string }
    if (typeof body.result !== 'string') throw new Error('Malformed Ethereum answer')
    return { symbol, qty: Number(BigInt(body.result)) / USDT_UNITS }
  })),
}

/** The other coins on the same address; empty ones are left out. */
export async function fetchWalletTokens(chain: Chain, address: string): Promise<Coin[]> {
  const coins = await (TOKEN_READERS[chain]?.(address.trim()) ?? Promise.resolve([]))
  return coins.filter((c) => Number.isFinite(c.qty) && c.qty > 0)
}

/** One transfer touching the wallet; `amount` is signed: positive came in, negative went out. */
export type Transfer = { id: string; at: number; amount: number; counterparty: string | null }

const TRANSFERS_SHOWN = 15

type BtcTx = {
  txid: string
  status?: { block_time?: number }
  vin: { prevout?: { scriptpubkey_address?: string; value: number } }[]
  vout: { scriptpubkey_address?: string; value: number }[]
}

type TonTx = {
  transaction_id: { hash: string }
  utime: number
  in_msg?: { source?: string; value?: string }
  out_msgs?: { destination?: string; value?: string }[]
}

const TRANSFER_READERS: Partial<Record<Chain, (address: string) => Promise<Transfer[]>>> = {
  tron: async (address) => {
    const url = `https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}/transactions/trc20?limit=${TRANSFERS_SHOWN}&contract_address=${USDT_TRC20_CONTRACT}`
    const body = (await getJson(url)) as { data?: { transaction_id: string; block_timestamp: number; from: string; to: string; value: string }[] }
    if (!Array.isArray(body.data)) throw new Error('Malformed TRON answer')
    return body.data.map((t) => {
      const isIn = t.to === address
      return { id: t.transaction_id, at: t.block_timestamp, amount: (isIn ? 1 : -1) * (Number(t.value) / USDT_UNITS), counterparty: isIn ? t.from : t.to }
    })
  },
  ton: async (address) => {
    const url = `https://toncenter.com/api/v2/getTransactions?address=${encodeURIComponent(address)}&limit=${TRANSFERS_SHOWN}`
    const body = (await getJson(url)) as { ok?: boolean; result?: TonTx[] }
    if (!body.ok || !Array.isArray(body.result)) throw new Error('Malformed TON answer')
    return body.result
      .map((tx) => {
        const received = Number(tx.in_msg?.value ?? 0)
        const sent = (tx.out_msgs ?? []).reduce((sum, m) => sum + Number(m.value ?? 0), 0)
        const counterparty = sent > 0 ? tx.out_msgs?.[0]?.destination ?? null : tx.in_msg?.source || null
        return { id: tx.transaction_id.hash, at: tx.utime * 1000, amount: (received - sent) / NANOTONS_PER_TON, counterparty }
      })
      // Bounced or fee-only service messages carry no value; they are not transfers.
      .filter((t) => t.amount !== 0)
  },
  btc: async (address) => {
    const txs = (await getJson(`https://blockstream.info/api/address/${address}/txs`)) as BtcTx[]
    if (!Array.isArray(txs)) throw new Error('Malformed Bitcoin answer')
    return txs.slice(0, TRANSFERS_SHOWN).map((tx) => {
      const received = tx.vout.filter((o) => o.scriptpubkey_address === address).reduce((s, o) => s + o.value, 0)
      const spent = tx.vin.filter((i) => i.prevout?.scriptpubkey_address === address).reduce((s, i) => s + (i.prevout?.value ?? 0), 0)
      return { id: tx.txid, at: (tx.status?.block_time ?? Date.now() / 1000) * 1000, amount: (received - spent) / SATS_PER_BTC, counterparty: null }
    })
  },
}

/** Whether recent transfers can be listed for this chain; others link to the explorer instead. */
export function hasTransferHistory(chain: Chain): boolean {
  return chain in TRANSFER_READERS
}

/** Latest transfers of a wallet, newest first. */
export async function fetchTransfers(chain: Chain, address: string): Promise<Transfer[]> {
  const reader = TRANSFER_READERS[chain]
  if (!reader) return []
  const list = await reader(address.trim())
  return [...list].sort((a, b) => b.at - a.at)
}
