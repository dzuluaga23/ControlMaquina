import { describe, expect, it } from 'vitest'
import {
  buildInvoicePdfBlob,
  defaultInvoiceNumber,
  invoiceFileName,
  invoiceTotals,
  pickInvoiceWorks,
} from './invoice'
import type { InvoiceIssuer, Work } from './types'

const work = (over: Partial<Work>): Work => ({
  id: 'w-base',
  date: '2026-12-18',
  client: 'Obra Batallón',
  odometerStart: 110.1,
  odometerEnd: 118.7,
  hours: 8.6,
  rate: 130000,
  amount: 1118000,
  status: 'pending',
  createdAt: 1000,
  updatedAt: 1000,
  ...over,
})

const issuer: InvoiceIssuer = {
  name: 'Juan Pérez',
  idNumber: '1.023.456.789',
  phone: '300 123 4567',
  paymentInfo: 'Nequi 300 123 4567\nBancolombia Ahorros 123-456789-01',
}

const input = (works: Work[]) => ({
  machineName: 'Retro 320',
  clientName: 'Obra Batallón',
  clientDoc: '900.123.456-7',
  invoiceNumber: 'CC-20261225',
  date: '2026-12-25',
  observations: 'Pago contra entrega.',
  issuer,
  works,
})

describe('cuenta de cobro', () => {
  it('sugiere número y nombre de archivo', () => {
    expect(defaultInvoiceNumber(new Date(2026, 11, 25))).toBe('CC-20261225')
    expect(invoiceFileName('Obra Batallón', '2026-12-25')).toBe(
      'Cuenta-de-cobro-obra-batallon-2026-12-25.pdf',
    )
    expect(invoiceFileName('  ', '2026-12-25')).toBe('Cuenta-de-cobro-cliente-2026-12-25.pdf')
  })

  it('suma horas y valores de los trabajos seleccionados', () => {
    const works = [
      work({ id: 'w1' }),
      work({ id: 'w2', date: '2026-12-21', odometerStart: 118.7, odometerEnd: 130.9, hours: 12.2, amount: 1586000 }),
    ]
    expect(invoiceTotals(works)).toEqual({ count: 2, hours: 20.8, amount: 2704000 })
  })

  it('elige por defecto los trabajos pendientes; si todos están pagados, todos', () => {
    const pending = work({ id: 'w1', status: 'pending' })
    const paid = work({ id: 'w2', status: 'paid' })
    expect(pickInvoiceWorks([pending, paid]).map((item) => item.id)).toEqual(['w1'])
    expect(pickInvoiceWorks([paid]).map((item) => item.id)).toEqual(['w2'])
    expect(pickInvoiceWorks([pending, paid, work({ id: 'w3' })]).map((item) => item.id)).toEqual([
      'w1',
      'w3',
    ])
  })

  it('genera un PDF válido con los trabajos seleccionados', async () => {
    const works = [
      work({ id: 'w1', note: 'Ajustado' }),
      work({ id: 'w2', date: '2026-12-21', odometerStart: 118.7, odometerEnd: 130.9, hours: 12.2, amount: 1586000 }),
      work({ id: 'w3', date: '2026-12-23', client: 'Ingeniero Mauricio', status: 'paid', amount: 1000000 }),
    ]
    const blob = await buildInvoicePdfBlob(input(works))
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(2000)
    const head = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer())
    expect(head).toBe('%PDF-')
  })

  it('rechaza una cuenta sin trabajos, sin número o con fecha inválida', async () => {
    await expect(buildInvoicePdfBlob(input([]))).rejects.toThrow(/al menos un trabajo/)
    await expect(
      buildInvoicePdfBlob({ ...input([work({})]), invoiceNumber: '  ' }),
    ).rejects.toThrow(/número/)
    await expect(buildInvoicePdfBlob({ ...input([work({})]), date: '2026-02-31' })).rejects.toThrow(
      /fecha válida/,
    )
  })

  it('tolera nombres y notas con caracteres especiales', async () => {
    const works = [
      work({
        id: 'w1',
        client: 'Obra “El Jardín” 🚜 — Ramón',
        note: 'Trabajo en zona rural “lote 3” 🚧 — incluye traslado',
      }),
    ]
    const blob = await buildInvoicePdfBlob({
      ...input(works),
      clientName: 'Obra “El Jardín” 🚜 — Ramón',
    })
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(2000)
  })
})
