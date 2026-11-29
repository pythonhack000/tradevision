import { describe, expect, it } from 'vitest'
import { stripEmoji } from './cleanText'

describe('stripEmoji', () => {
  it('turns keycap digits into plain numbers', () => {
    expect(stripEmoji('1️⃣ Уровень\n5️⃣ Стоп')).toBe('1. Уровень\n5. Стоп')
  })

  it('drops pictographs, flags and joiners but keeps text, prices and arrows', () => {
    expect(stripEmoji('🚀 Цель 87 300 → 90 000 🔥👍🏽 🇺🇸')).toBe('Цель 87 300 → 90 000 ')
  })

  it('leaves plain text untouched', () => {
    expect(stripEmoji('Шаг 1: стоп под 82 400 (−1,2%)')).toBe('Шаг 1: стоп под 82 400 (−1,2%)')
  })
})
