import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { parseBlocks, RichText } from './RichText'

describe('parseBlocks', () => {
  it('groups consecutive bullets and numbered items into separate lists', () => {
    expect(parseBlocks('## План\n- вход 94к\n- стоп 92к\n1. ждать\n2. войти\nИтог.')).toEqual([
      { kind: 'heading', text: 'План' },
      { kind: 'list', ordered: false, items: ['вход 94к', 'стоп 92к'] },
      { kind: 'list', ordered: true, items: ['ждать', 'войти'] },
      { kind: 'para', text: 'Итог.' },
    ])
  })

  it('keeps wrapped lines in one paragraph and splits on blank lines', () => {
    expect(parseBlocks('a\nb\n\nc').map((b) => b.kind === 'para' && b.text)).toEqual(['a\nb', 'c'])
  })
})

describe('RichText', () => {
  it('renders bold as strong and never injects raw HTML', () => {
    render(<RichText text={'Уровень **95 000** держит <img src=x onerror=alert(1)>'} />)
    expect(screen.getByText('95 000').tagName).toBe('STRONG')
    expect(document.querySelector('img')).toBeNull()
  })
})
