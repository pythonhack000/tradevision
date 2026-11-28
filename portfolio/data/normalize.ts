import { KINDS, METALS, type Asset, type Kind, type Metal } from './types'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/** Reads a stored record into the current Asset shape; migrates legacy `gold` records. Null if unreadable. */
export function normalizeAsset(raw: unknown): Asset | null {
  if (!isRecord(raw) || typeof raw.kind !== 'string') return null
  if (raw.kind === 'gold') return { ...raw, kind: 'metals', metal: 'XAU' } as unknown as Asset
  if (!(KINDS as readonly string[]).includes(raw.kind)) return null
  if (raw.kind === 'metals' && !(METALS as readonly string[]).includes(raw.metal as Metal)) return null
  return raw as unknown as Asset
}

export function isKind(v: unknown): v is Kind {
  return typeof v === 'string' && (KINDS as readonly string[]).includes(v)
}
