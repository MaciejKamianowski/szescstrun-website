import { describe, expect, it } from 'vitest'

import {
  buildVoucherEmailDetails,
  buildVoucherInquirySubject,
  listVoucherFacts,
  publicVoucherWhere,
  validateOptionalInteger,
  validateOptionalPrice,
  validateSortOrder,
} from '../../src/lib/vouchers'

describe('walidacja vouchera', () => {
  it('przyjmuje pustą cenę i odrzuca wartość ujemną oraz zbyt precyzyjną', () => {
    expect(validateOptionalPrice(null)).toBe(true)
    expect(validateOptionalPrice('')).toBe(true)
    expect(validateOptionalPrice(400)).toBe(true)
    expect(validateOptionalPrice(199.5)).toBe(true)
    expect(validateOptionalPrice(-1)).toMatch(/ujemna/)
    expect(validateOptionalPrice(10.999)).toMatch(/dwa miejsca/)
  })

  it('wymaga całkowitej liczby lekcji i czasu w dozwolonym zakresie', () => {
    expect(validateOptionalInteger(4, 'Liczba lekcji', 1, 500)).toBe(true)
    expect(validateOptionalInteger(4.5, 'Liczba lekcji', 1, 500)).toMatch(/całkowitą/)
    expect(validateOptionalInteger(0, 'Liczba lekcji', 1, 500)).toMatch(/1–500/)
    expect(validateOptionalInteger(45, 'Czas lekcji', 1, 480)).toBe(true)
    expect(validateSortOrder(0)).toBe(true)
    expect(validateSortOrder(20_000)).toMatch(/10000/)
  })
})

describe('prezentacja vouchera', () => {
  it('ukrywa puste pola i zostawia polskie znaki w temacie', () => {
    expect(
      listVoucherFacts({
        price: 400,
        lessonCount: null,
        lessonDurationMinutes: undefined,
      }),
    ).toEqual([{ label: 'Cena', value: expect.stringMatching(/400/) }])

    expect(listVoucherFacts({ lessonCount: 4, lessonDurationMinutes: 45 })).toEqual([
      { label: 'Liczba lekcji', value: '4 lekcje' },
      { label: 'Czas lekcji', value: '45 min' },
    ])

    const subject = buildVoucherInquirySubject('4 lekcje gry na gitarze')
    expect(subject).toBe('Zapytanie o voucher prezentowy – 4 lekcje gry na gitarze')
    expect(subject).toMatch(/gitarze/)
    expect(buildVoucherInquirySubject('Sześć\nStrun')).not.toMatch(/[\r\n]/)
    expect(buildVoucherInquirySubject('Lekcje\r\nBcc: atak@example.com')).not.toMatch(/[\r\n]/)
  })

  it('buduje publiczne zapytanie tylko dla opublikowanych i aktywnych', () => {
    expect(publicVoucherWhere({ showOnHomepage: { equals: true } })).toEqual({
      and: [
        { _status: { equals: 'published' } },
        { isActive: { equals: true } },
        { showOnHomepage: { equals: true } },
      ],
    })
  })

  it('w treści maila używa danych vouchera, nie dowolnego tematu', () => {
    const details = buildVoucherEmailDetails({
      title: '4 lekcje gry na gitarze',
      slug: '4-lekcje-gry-na-gitarze',
      price: 400,
      lessonCount: 4,
    })

    expect(details).toContain('4 lekcje gry na gitarze')
    expect(details).toContain('4-lekcje-gry-na-gitarze')
    expect(details).toContain('4 lekcje')
    expect(details).not.toContain('inny temat')
  })
})
