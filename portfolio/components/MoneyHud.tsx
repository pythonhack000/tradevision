import React, { useEffect, useRef, useState } from 'react'

const HUD_DIGITS = 8
const COUNT_MS = 900

/** `prefix` is the currency mark: "$" by default, "SM" for somoni. */
export function hudMoney(amount: number, prefix = '$'): string {
  const whole = Math.round(Math.abs(amount))
  const digits = String(whole).padStart(HUD_DIGITS, '0')
  return `${amount < 0 ? '-' : ''}${prefix}${digits}`
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** Game-HUD money counter: ticks from the previous value to the new one, like cash counting up. */
export function MoneyHud({ amount, className = '', prefix = '$' }: { amount: number; className?: string; prefix?: string }) {
  const [shown, setShown] = useState(amount)
  const from = useRef(amount)

  useEffect(() => {
    if (prefersReducedMotion() || from.current === amount) {
      from.current = amount
      setShown(amount)
      return
    }
    const start = performance.now()
    const startValue = from.current
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS)
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(startValue + (amount - startValue) * eased)
      if (t < 1) frame = requestAnimationFrame(tick)
      else from.current = amount
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      from.current = amount
    }
  }, [amount])

  return (
    <span className={`tb-hud-money ${amount < 0 ? 'is-negative' : ''} ${className}`} aria-label={hudMoney(amount, prefix)} role="text">
      {hudMoney(shown, prefix)}
    </span>
  )
}
