import React from 'react'
import { render } from '@testing-library/react'
import { vi, describe, it, expect, afterEach, beforeEach } from 'vitest'

// A permissive stand-in for lightweight-charts and canvas: every property is callable and returns itself.
const { deepMock } = vi.hoisted(() => ({
  deepMock: (): unknown => {
    const fn = function () {}
    const proxy: unknown = new Proxy(fn, {
      get: (_target, prop) => {
        if (prop === 'then') return undefined
        if (prop === Symbol.toPrimitive) return () => 0
        return proxy
      },
      set: () => true,
      apply: () => proxy,
    })
    return proxy
  },
}))

vi.mock('lightweight-charts', () => ({
  createChart: () => deepMock(),
  ColorType: { Solid: 'solid' },
  CrosshairMode: { Normal: 0 },
  CandlestickSeries: {},
  AreaSeries: {},
  LineSeries: {},
  HistogramSeries: {},
}))

import Chart from '../components/Chart'

describe('Chart render loop', () => {
  afterEach(() => vi.restoreAllMocks())

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => deepMock() as never)
  })

  it('does not re-render forever when no positions are passed', () => {
    const errors: string[] = []
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(String(args[0]))
    })

    render(
      <Chart
        data={[]}
        symbol="BTCUSD"
        activeTool="cursor"
        onAddDrawing={() => {}}
        onUpdateDrawing={() => {}}
        onDeleteDrawing={() => {}}
        drawings={[]}
        chartType="Candlestick"
        timeLeft="00:00"
        indicators={[]}
      />,
    )

    expect(errors.filter((e) => e.includes('Maximum update depth'))).toEqual([])
  })
})
