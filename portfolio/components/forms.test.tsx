import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MetalForm } from './MetalForm'
import { ApartmentForm } from './ApartmentForm'

describe('MetalForm', () => {
  it('submits gold with karat purity', async () => {
    const onSubmit = vi.fn()
    render(<MetalForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Граммы'), '50')
    await userEvent.selectOptions(screen.getByLabelText('Проба'), '21K')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'metals', metal: 'XAU', grams: 50, purity: { karat: 21 } }))
  })

  it('submits silver with sterling 925 purity', async () => {
    const onSubmit = vi.fn()
    render(<MetalForm onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('radio', { name: 'Серебро' }))
    await userEvent.type(screen.getByLabelText('Граммы'), '1000')
    await userEvent.selectOptions(screen.getByLabelText('Проба'), '925')
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ metal: 'XAG', grams: 1000, purity: { fineness: 925 } }))
  })

  it('rejects grams <= 0 with a message', async () => {
    const onSubmit = vi.fn()
    render(<MetalForm onSubmit={onSubmit} />)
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
