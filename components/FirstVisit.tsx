import { useState } from 'react';
import { LANG, chooseVoice, hasChosenVoice, switchLang, tr, type Voice } from '../utils/i18n';
import { Logo } from './Logo';
import { LANG_OPTIONS, Segmented } from './Segmented';

/** Asked once, before anything else: Lilith swears by default, and people get to know that first. */
export function FirstVisit() {
  const [isOpen, setIsOpen] = useState(() => !hasChosenVoice());
  if (!isOpen) return null;

  const pick = (voice: Voice) => {
    chooseVoice(voice);
    setIsOpen(false);
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="first-visit-title" className="fixed inset-0 z-[200] overflow-y-auto bg-[var(--bg-primary)]">
      <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center px-6 py-10">
        <div className="mb-12 flex items-center justify-between gap-6">
          <Logo />
          <div className="w-48"><Segmented label="Language" value={LANG} options={LANG_OPTIONS} onChange={switchLang} /></div>
        </div>
        <h1 id="first-visit-title" className="font-['Caveat'] text-[44px] font-bold leading-none text-[var(--chalk)] sm:text-[56px]">
          {tr('Предупреждаю: я матерюсь')}
        </h1>
        <p className="mt-5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
          {tr('Я Лилит, учу читать график и ору за плохие сделки. Мат будет в чате и прямо на доске. Если тебе нет 18 или ты на работе, бери тихий режим.')}
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button type="button" autoFocus onClick={() => pick('savage')} className="h-12 shrink-0 rounded-lg sm:flex-1 bg-[var(--tb-accent)] px-5 text-[15px] font-semibold text-black">
            {tr('Похуй, давай с матом')}
          </button>
          <button type="button" onClick={() => pick('clean')} className="h-12 shrink-0 rounded-lg sm:flex-1 bg-white/[0.08] px-5 text-[15px] font-medium text-white hover:bg-white/[0.12]">
            {tr('Без мата, пожалуйста')}
          </button>
        </div>
        <p className="mt-6 text-[13px] text-[var(--text-secondary)]">{tr('Поменять можно в настройках. Это обучение, не финансовый совет.')}</p>
      </div>
    </div>
  );
}
