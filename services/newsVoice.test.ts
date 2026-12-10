import { describe, expect, it } from 'vitest'
import { parseRewrite, rewritePrompt } from './newsVoice'

const mood = { direction: 'down' as const, summary: 'Всё падает', coins: [{ symbol: 'BTC', direction: 'down' as const, why: 'отток из фондов' }] }

describe('news rewrite', () => {
  it('asks for the same keys', () => {
    expect(rewritePrompt(mood)).toContain('{"summary":"Всё падает","coins":{"BTC":"отток из фондов"}}')
  })

  it('puts the rewritten text on the same mood', () => {
    const out = parseRewrite('Sure:\n{"summary":"Everything falls","coins":{"BTC":"fund outflows"}}', mood)
    expect(out).toEqual({ direction: 'down', summary: 'Everything falls', coins: [{ symbol: 'BTC', direction: 'down', why: 'fund outflows' }] })
  })

  it('rejects an answer that is not the JSON', () => {
    expect(parseRewrite('I cannot do that', mood)).toBeNull()
  })
})
