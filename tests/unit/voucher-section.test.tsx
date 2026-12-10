/**
 * @vitest-environment jsdom
 */
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

import { revalidatePath } from 'next/cache'

import { VouchersSection } from '../../src/components/sections/vouchers-section'
import { Vouchers } from '../../src/collections/Vouchers'
import type { VouchersPageContent } from '../../src/lib/site-content'

const content: VouchersPageContent = {
  showOnHomepage: true,
  eyebrow: 'Vouchery',
  title: 'Podaruj muzykę bliskiej osobie',
  subtitle: 'Voucher na lekcje gry na gitarze',
  description: 'Opis',
  image: null,
  buttonLabel: 'Zobacz vouchery',
  emptyMessage: 'Brak voucherów.',
  seoTitle: 'Vouchery',
  seoDescription: 'Opis SEO',
}

describe('sekcja voucherów', () => {
  it('znika, gdy nie ma opublikowanych voucherów', () => {
    const { container } = render(<VouchersSection content={content} vouchers={[]} />)
    expect(container.innerHTML).toBe('')
  })

  it('rewaliduje stronę główną i listę po zapisie', async () => {
    const hook = Vouchers.hooks?.afterChange?.[0]
    await hook?.({
      doc: { id: 1, slug: 'cztery-lekcje' },
      req: { context: {}, payload: { logger: { error: () => undefined } } },
    } as never)

    expect(revalidatePath).toHaveBeenCalledWith('/')
    expect(revalidatePath).toHaveBeenCalledWith('/vouchery')
  })
})
