import type { Lang, Voice } from '../utils/i18n'

/** What a chalk label is about. */
export type BoardWord = 'resistance' | 'support' | 'top' | 'bottom' | 'up' | 'down' | 'loud'
type Words = Readonly<Record<BoardWord, readonly string[]>>

/** Lilith's handwriting. Written by hand: free models produce nonsense words in two-word labels. */
export const BOARD_WORDS: Readonly<Record<Lang, Readonly<Record<Voice, Words>>>> = {
  ru: {
    savage: {
      resistance: ['тут их ебашат вниз', 'потолок, блядь', 'выше хуй пустят', 'здесь быки обосрались'],
      support: ['тут держат, сука', 'ниже пиздец', 'дно, блядь, пока держит', 'последний рубеж, сука'],
      top: ['отсюда всех слили', 'тут быков выебали', 'на этом хае все обосрались'],
      bottom: ['тут медведям пизда', 'на этом дне всех вынесло', 'тут выкупили, сука'],
      up: ['погнали нахуй вверх', 'вверх, блядь, если удержат'],
      down: ['и в пизду вниз', 'вниз, сука, если не удержат'],
      loud: ['вот тут ебануло, с этого всё и началось', 'самая злая свеча, сука', 'тут кому-то ахуенно, а кому-то пиздец'],
    },
    clean: {
      resistance: ['сопротивление', 'потолок', 'здесь продают'],
      support: ['поддержка', 'пол', 'здесь покупают'],
      top: ['отсюда продавили', 'здесь развернули вниз'],
      bottom: ['тут выкупили', 'здесь развернули вверх'],
      up: ['вверх, если удержат'],
      down: ['вниз, если не удержат'],
      loud: ['отсюда всё началось', 'самая сильная свеча'],
    },
  },
  en: {
    savage: {
      resistance: ['bulls get fucked here', 'the goddamn ceiling', 'nobody gets past this shit'],
      support: ['holds like a bitch', 'below this you are fucked', 'last damn floor'],
      top: ['bulls got fucked here', 'everyone got dumped here'],
      bottom: ['bears got fucked here', 'stops got wiped here'],
      up: ['up we fucking go', 'up, if it damn well holds'],
      down: ['straight to hell', 'down, if this shit breaks'],
      loud: ['this is where shit hit the fan', 'the meanest damn candle here'],
    },
    clean: {
      resistance: ['resistance', 'the ceiling', 'sellers live here'],
      support: ['support', 'the floor', 'buyers live here'],
      top: ['sellers turned it here'],
      bottom: ['buyers turned it here'],
      up: ['up, if it holds'],
      down: ['down, if it breaks'],
      loud: ['it all started here', 'the strongest candle'],
    },
  },
}
