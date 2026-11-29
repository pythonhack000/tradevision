import type { Asset, Kind } from '../data/types'
import { MetalForm } from './MetalForm'
import { ApartmentForm } from './ApartmentForm'
import { CryptoForm, ManualForm } from './SimpleForms'

type Props = { kind: Kind; initial?: Asset; onSubmit: (a: Asset) => void; onCancel?: () => void }

/** The right form for an asset kind; `initial` turns it into an edit form. */
export function AssetForm({ kind, initial, onSubmit, onCancel }: Props) {
  const common = { onSubmit, onCancel }
  if (kind === 'metals') return <MetalForm {...common} initial={initial?.kind === 'metals' ? initial : undefined} />
  if (kind === 'realEstate') return <ApartmentForm {...common} initial={initial?.kind === 'realEstate' ? initial : undefined} />
  if (kind === 'crypto') return <CryptoForm {...common} initial={initial?.kind === 'crypto' ? initial : undefined} />
  const manual = initial && initial.kind !== 'metals' && initial.kind !== 'realEstate' && initial.kind !== 'crypto' ? initial : undefined
  return <ManualForm {...common} kind={kind} initial={manual} />
}
