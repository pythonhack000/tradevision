import { ACCENTS, applyAccent, readAccent } from '../portfolio/accent'
import { usePrivacy } from '../portfolio/privacy'
import { sfx } from '../portfolio/sound/sfx'
import { usePortfolio, type PrimaryCcy } from '../portfolio/store'
import { LANG, VOICE, chooseVoice, switchLang, tr, type Lang, type Voice } from '../utils/i18n'
import type { SitePlace, SiteSetting } from './commands'

/** The parts of the page only the app itself can move. */
export type SiteControls = {
  place: SitePlace
  go: (place: SitePlace) => void
  chartType: string
  setChartType: (value: string) => void
  shot: () => Promise<void>
}

/** Language and voice reload the page: wait for the reply to be read and saved first. */
const RELOAD_DELAY_MS = 2500

export const PLACE_LABEL: Record<SitePlace, string> = {
  CHART: tr('Открыт график'), CAPITAL: tr('Открыт капитал'), NEWS: tr('Открыты новости'), SETTINGS: tr('Открыты настройки'),
  JOURNAL: tr('Открыт журнал'), ALERTS: tr('Открыты алерты'), SEARCH: tr('Открыт поиск'), REPLAY: tr('Запущен реплей'), CHAT: tr('Открыт чат'),
}
export const SETTING_LABEL: Record<SiteSetting, string> = {
  LANG: tr('Язык'), VOICE: tr('Голос'), SOUND: tr('Звук'), PRIVACY: tr('Скрытые суммы'), ACCENT: tr('Цвет'), CHART: tr('Вид графика'), CCY: tr('Валюта'),
}

const onOff = (isOn: boolean) => (isOn ? 'ON' : 'OFF')

/** Changes one setting and returns what it was, so it can be put back. */
export function applySetting(key: SiteSetting, value: string, site: SiteControls | undefined): string {
  switch (key) {
    case 'LANG':
      setTimeout(() => switchLang(value.toLowerCase() as Lang), RELOAD_DELAY_MS)
      return LANG.toUpperCase()
    case 'VOICE':
      setTimeout(() => chooseVoice(value.toLowerCase() as Voice), RELOAD_DELAY_MS)
      return VOICE.toUpperCase()
    case 'SOUND': {
      const previous = onOff(!sfx.isMuted())
      sfx.setMuted(value === 'OFF')
      return previous
    }
    case 'PRIVACY': {
      const { isHidden, toggle } = usePrivacy.getState()
      if (isHidden !== (value === 'ON')) toggle()
      return onOff(isHidden)
    }
    case 'ACCENT': {
      const previous = readAccent()
      const next = ACCENTS.find((a) => a.id === value.toLowerCase())
      if (next) applyAccent(next.id)
      return previous.toUpperCase()
    }
    case 'CHART': {
      const previous = site?.chartType ?? 'CANDLES'
      site?.setChartType(value)
      return previous
    }
    case 'CCY': {
      const { primaryCcy, setPrimaryCcy } = usePortfolio.getState()
      setPrimaryCcy(value as PrimaryCcy)
      return primaryCcy
    }
  }
}
