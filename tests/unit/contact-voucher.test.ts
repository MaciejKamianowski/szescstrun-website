import { beforeEach, describe, expect, it, vi } from 'vitest'

const { sendMock, lookupMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  lookupMock: vi.fn(),
}))

vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(() => ({
    emails: { send: sendMock },
  })),
}))

vi.mock('../../src/lib/voucher-inquiry', () => ({
  lookupPublicVoucher: lookupMock,
  buildVoucherInquirySubject: (title: string) => `Zapytanie o voucher prezentowy – ${title}`,
  buildVoucherEmailDetails: (voucher: { title: string; slug: string }) =>
    `Voucher: ${voucher.title}\nIdentyfikator: ${voucher.slug}`,
}))

import { POST } from '../../src/app/(frontend)/api/contact/route'
import { __resetMemoryRateLimitForTests } from '../../src/lib/rate-limit'

const body = {
  name: 'Anna',
  email: 'anna@example.com',
  phone: '600700800',
  subject: 'Zmieniony temat od klienta',
  message: 'Chcę kupić ten voucher jako prezent.',
  privacyAccepted: true,
  website: '',
}

describe('formularz zapytania o voucher', () => {
  beforeEach(() => {
    sendMock.mockReset()
    lookupMock.mockReset()
    __resetMemoryRateLimitForTests()
    process.env.RESEND_API_KEY = 're_test_key'
    process.env.CONTACT_EMAIL_TO = 'jacek@example.com'
    process.env.EMAIL_FROM = 'Sześć Strun <formularz@mail.szescstrun.pl>'
    delete process.env.TURNSTILE_SECRET_KEY
  })

  it('podmienia temat na nazwę vouchera z bazy i odrzuca nieznany identyfikator', async () => {
    lookupMock.mockResolvedValue({
      title: '4 lekcje gry na gitarze',
      slug: '4-lekcje',
      price: 400,
      lessonCount: 4,
    })
    sendMock.mockResolvedValue({ data: { id: 'email_1' }, error: null })

    const response = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.8' },
        body: JSON.stringify({ ...body, voucherSlug: '4-lekcje' }),
      }),
    )

    expect(response.status).toBe(200)
    expect(lookupMock).toHaveBeenCalledWith('4-lekcje')
    expect(sendMock.mock.calls[0][0].subject).toBe(
      '[Sześć Strun] Zapytanie o voucher prezentowy – 4 lekcje gry na gitarze',
    )
    expect(sendMock.mock.calls[0][0].subject).not.toContain('Zmieniony temat')
    expect(sendMock.mock.calls[0][0].text).toContain('Identyfikator: 4-lekcje')

    lookupMock.mockResolvedValue(null)
    const rejected = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.9' },
        body: JSON.stringify({ ...body, voucherSlug: 'szkic-ukryty' }),
      }),
    )
    expect(rejected.status).toBe(400)
    expect(sendMock).toHaveBeenCalledTimes(1)
  })
})
