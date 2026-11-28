import { classifyClick } from './classify'

function el(html: string): Element {
  document.body.innerHTML = html
  const target = document.querySelector('[data-target]')
  if (!target) throw new Error('fixture needs data-target')
  return target
}

describe('classifyClick', () => {
  it('plays select for a plain button', () => {
    expect(classifyClick(el('<button data-target>Save drawing</button>'))).toBe('select')
  })
  it('reads an explicit data-sfx, including from an inner icon', () => {
    expect(classifyClick(el('<button data-sfx="move"><svg data-target></svg></button>'))).toBe('move')
  })
  it('stays silent when data-sfx is none', () => {
    expect(classifyClick(el('<button data-sfx="none" data-target>Сохранить</button>'))).toBeNull()
  })
  it('plays back for close and cancel controls in both languages', () => {
    expect(classifyClick(el('<button aria-label="Close" data-target></button>'))).toBe('back')
    expect(classifyClick(el('<button data-target>Отмена</button>'))).toBe('back')
    expect(classifyClick(el('<button title="Закрыть" data-target></button>'))).toBe('back')
  })
  it('plays move for options inside a tab list or radio group', () => {
    expect(classifyClick(el('<div role="tablist"><button data-target>1H</button></div>'))).toBe('move')
    expect(classifyClick(el('<div role="radiogroup"><button role="radio" data-target>Серебро</button></div>'))).toBe('move')
  })
  it('plays delete for remove, clear and trash controls', () => {
    expect(classifyClick(el('<button title="Clear all drawings" data-target></button>'))).toBe('delete')
    expect(classifyClick(el('<button data-target>Убрать</button>'))).toBe('delete')
  })
  it('plays toggle for checkboxes', () => {
    expect(classifyClick(el('<label><input type="checkbox" data-target /></label>'))).toBe('toggle')
  })
  it('ignores disabled controls and plain text', () => {
    expect(classifyClick(el('<button disabled data-target>Go</button>'))).toBeNull()
    expect(classifyClick(el('<p data-target>text</p>'))).toBeNull()
  })
})
