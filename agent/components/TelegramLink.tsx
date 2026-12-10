import { tr } from '../../utils/i18n'
import { useCloudAlerts } from '../cloudAlerts'

/** One row: send alerts to Telegram so they arrive with the site closed. */
export function TelegramLink() {
  const { isEnabled, isLinked, isBusy, error, connect, disconnect } = useCloudAlerts()

  const status = isLinked
    ? tr('Алерты придут в Telegram, даже когда сайт закрыт.')
    : isBusy
    ? tr('Открой бота и нажми «Start». Жду подтверждения…')
    : tr('Сейчас алерты звенят, только пока сайт открыт.')

  return (
    <div className="mb-3 rounded-lg border border-white/[0.08] px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-white/80">{tr('Алерты в Telegram')}</span>
        {isLinked ? (
          <button type="button" onClick={() => void disconnect()} disabled={isBusy} className="text-[12px] text-white/35 hover:text-white/70 disabled:opacity-30">
            {tr('Отключить')}
          </button>
        ) : (
          <button type="button" onClick={() => void connect()} disabled={isBusy && isEnabled}
            className="text-[12px] font-medium text-[var(--tb-accent)] hover:brightness-125 disabled:opacity-40">
            {isBusy ? tr('Подключаю…') : tr('Подключить')}
          </button>
        )}
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-white/35">{status}</p>
      {error && <p className="mt-1 text-[12px] leading-relaxed text-[var(--tb-accent)]">{error}</p>}
    </div>
  )
}
