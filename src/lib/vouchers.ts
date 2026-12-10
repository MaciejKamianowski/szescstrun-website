import type { Where } from 'payload'

export const VOUCHER_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const DEFAULT_VOUCHER_BUTTON = 'Zapytaj o voucher'
export const VOUCHER_SUBJECT_MAX = 150

export type VoucherFact = {
  label: string
  value: string
}

export type VoucherInquirySource = {
  title: string
  slug: string
  price?: number | null
  lessonCount?: number | null
  lessonDurationMinutes?: number | null
  validityDescription?: string | null
}

function empty(value: unknown): boolean {
  return value == null || value === ''
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && value.trim()) return Number(value)
  return null
}

export function validateOptionalPrice(value: unknown): true | string {
  if (empty(value)) return true
  const number = asNumber(value)
  if (number == null || !Number.isFinite(number)) return 'Podaj prawidłową cenę w złotych.'
  if (number < 0) return 'Cena nie może być ujemna.'
  if (number > 100_000) return 'Cena jest zbyt wysoka. Maksymalnie 100 000 zł.'
  const rounded = Math.round(number * 100) / 100
  if (Math.abs(number - rounded) > 0.000_001) return 'Cena może mieć najwyżej dwa miejsca po przecinku.'
  return true
}

export function validateOptionalInteger(
  value: unknown,
  label: string,
  min: number,
  max: number,
): true | string {
  if (empty(value)) return true
  const number = asNumber(value)
  if (number == null || !Number.isFinite(number) || !Number.isInteger(number)) {
    return `${label} musi być liczbą całkowitą.`
  }
  if (number < min || number > max) {
    return `${label} musi mieścić się w zakresie ${min}–${max}.`
  }
  return true
}

export function validateSortOrder(value: unknown): true | string {
  if (empty(value)) return true
  const number = asNumber(value)
  if (number == null || !Number.isFinite(number)) return 'Kolejność musi być liczbą.'
  if (number < -10_000 || number > 10_000) {
    return 'Kolejność musi mieścić się w zakresie od -10000 do 10000.'
  }
  return true
}

export function formatVoucherPrice(price: number): string {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price)
}

function lessonsLabel(count: number): string {
  const abs = Math.abs(count)
  const mod10 = abs % 10
  const mod100 = abs % 100
  if (abs === 1) return '1 lekcja'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} lekcje`
  return `${count} lekcji`
}

export function listVoucherFacts(voucher: {
  price?: number | null
  lessonCount?: number | null
  lessonDurationMinutes?: number | null
}): VoucherFact[] {
  const facts: VoucherFact[] = []
  if (typeof voucher.price === 'number' && Number.isFinite(voucher.price)) {
    facts.push({ label: 'Cena', value: formatVoucherPrice(voucher.price) })
  }
  if (typeof voucher.lessonCount === 'number' && Number.isInteger(voucher.lessonCount) && voucher.lessonCount > 0) {
    facts.push({ label: 'Liczba lekcji', value: lessonsLabel(voucher.lessonCount) })
  }
  if (
    typeof voucher.lessonDurationMinutes === 'number' &&
    Number.isInteger(voucher.lessonDurationMinutes) &&
    voucher.lessonDurationMinutes > 0
  ) {
    facts.push({ label: 'Czas lekcji', value: `${voucher.lessonDurationMinutes} min` })
  }
  return facts
}

export function optionalText(value?: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

export function voucherButtonLabel(value?: string | null): string {
  return optionalText(value) || DEFAULT_VOUCHER_BUTTON
}

export function publicVoucherWhere(extra?: Where): Where {
  const and: Where[] = [{ _status: { equals: 'published' } }, { isActive: { equals: true } }]
  if (extra) and.push(extra)
  return { and }
}

export function buildVoucherInquirySubject(title: string): string {
  const clean = title.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
  const subject = `Zapytanie o voucher prezentowy – ${clean}`
  if (subject.length <= VOUCHER_SUBJECT_MAX) return subject
  return `${subject.slice(0, VOUCHER_SUBJECT_MAX - 1).trimEnd()}…`
}

export function buildVoucherEmailDetails(voucher: VoucherInquirySource): string {
  const lines = [
    'Zapytanie dotyczy vouchera prezentowego.',
    `Nazwa: ${voucher.title.replace(/[\r\n]+/g, ' ').trim()}`,
    `Identyfikator: ${voucher.slug}`,
  ]
  for (const fact of listVoucherFacts(voucher)) {
    lines.push(`${fact.label}: ${fact.value}`)
  }
  const validity = optionalText(voucher.validityDescription)
  if (validity) lines.push(`Ważność: ${validity.replace(/[\r\n]+/g, ' ')}`)
  return lines.join('\n')
}
