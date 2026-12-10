import { tr } from '../../utils/i18n'
import React, { useEffect, useRef } from 'react'
import type { Heat } from '../domain/heat'
import { sfx } from '../sound/sfx'

const STAR = 'M12 1.8 L14.9 8.6 L22.3 9.3 L16.7 14.2 L18.4 21.5 L12 17.6 L5.6 21.5 L7.3 14.2 L1.7 9.3 L9.1 8.6 Z'

/** Five-star risk meter, the way a game shows how much trouble you are in. */
export function HeatStars({ level }: { level: Heat }) {
  const previous = useRef(level)
  useEffect(() => {
    if (level > previous.current) sfx.play('heatUp')
    previous.current = level
  }, [level])

  return (
    <div className="flex flex-col items-end gap-1" title={tr('Жара: насколько рискованно стоит портфель')}>
      <div className="flex gap-1" aria-label={tr('Жара {0} из 5', level)} role="img">
        {Array.from({ length: 5 }, (_, i) => (
          <svg
            key={i}
            viewBox="0 0 24 24"
            width={22}
            height={22}
            className={i < level ? 'tb-star is-on' : 'tb-star'}
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <path d={STAR} strokeLinejoin="round" />
          </svg>
        ))}
      </div>
      <span className="text-[11px] text-[var(--text-secondary)]">{level === 0 ? tr('риск спокойный') : tr('жара {0} из 5', level)}</span>
    </div>
  )
}
