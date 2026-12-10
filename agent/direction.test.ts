import { describe, expect, it } from 'vitest'
import { directionProblem } from './direction'

const MARKET = 48_476

describe('directionProblem', () => {
  it.each([
    'Expect a pop up to $62,176 and then a dive toward the $73.8k supply zone. [DRAW:PATH:48476:60000:73000:up]',
    'Retest, get crushed, and then slide toward $73,796. [DRAW:PATH:48476:73000:up]',
    'Сценарий простой: от текущей цены падаем к уровню 51.585, потом к 62.262.',
    'Цена упадёт до 44 000. [DRAW:PATH:48476:55000:62000:цель]',
    'Отскок до 45 000 и всё.',
  ])('catches %s', (reply) => expect(directionProblem(reply, MARKET)).not.toBeNull())

  it.each([
    'It will likely dump toward the $47.3k block, then swing up to the $62.3k resistance. [DRAW:PATH:48476:47350:62340:bounce]',
    'A bearish continuation, falling to 46 000. [DRAW:PATH:48476:46500:44200:down]',
    'Цена растёт к 62 262, но если сломает 47 000, план мёртв. [DRAW:PATH:48476:62262:вверх]',
    'It fell from $87,000 last month and now chops sideways.',
    'По плану цена сначала поднимется до 49 487, а потом отскочит вниз к 40 833. [DRAW:PATH:48476:49487:40833:вниз]',
    'Сначала цена поднимется до 52 072, а потом сгинет к 40 833. [DRAW:PATH:48476:52072:40833:вниз]',
    'RSI dropped to 23, so sellers are tired.',
    'Риск не больше 2% депозита.',
  ])('accepts %s', (reply) => expect(directionProblem(reply, MARKET)).toBeNull())
})
