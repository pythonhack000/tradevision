import { useMemo } from 'react'
import qrcode from 'qrcode-generator'

/** A QR code drawn as SVG squares; dark modules on white so any phone camera reads it. */
export function QrCode({ value, size = 176, label }: { value: string; size?: number; label: string }) {
  const cells = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(value)
    qr.make()
    const n = qr.getModuleCount()
    const dark: [number, number][] = []
    for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (qr.isDark(r, c)) dark.push([r, c])
    return { n, dark }
  }, [value])
  const margin = 2
  const total = cells.n + margin * 2
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${total} ${total}`} width={size} height={size} shapeRendering="crispEdges" className="rounded-lg bg-white">
      {cells.dark.map(([r, c]) => <rect key={`${r}-${c}`} x={c + margin} y={r + margin} width={1} height={1} fill="#0a0a0a" />)}
    </svg>
  )
}
