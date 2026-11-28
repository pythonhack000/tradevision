import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GoldForm } from './GoldForm'
import { ApartmentForm } from './ApartmentForm'

describe('GoldForm', () => {
  it('submits grams and karat purity', async () => {
    const onSubmit = vi.fn()
    render(<GoldForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Граммы'), '50')
    await userEvent.selectOptions(screen.getByLabelText('Проба'), '21K')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'gold', grams: 50, purity: { karat: 21 } }))
  })

  it('rejects grams <= 0 with a message', async () => {
    const onSubmit = vi.fn()
    render(<GoldForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Граммы'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('больше нуля')
  })
})

describe('ApartmentForm', () => {
  it('accepts a TJS value and an optional mortgage', async () => {
    const onSubmit = vi.fn()
    render(<ApartmentForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Название'), 'Душанбе, Сомони')
    await userEvent.type(screen.getByLabelText('Стоимость'), '900000')
    await userEvent.type(screen.getByLabelText('Остаток ипотеки'), '200000')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'realEstate', ccy: 'TJS', value: 900000, mortgage: 200000 }),
    )
  })
})
