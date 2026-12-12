import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

import { revalidatePath, revalidateTag } from 'next/cache'

import { revalidateSiteSettings } from '../../src/hooks/revalidate'

describe('rewalidacja ustawień', () => {
  it('odświeża stronę główną i O mnie po zapisie w CMS', () => {
    revalidateSiteSettings({
      doc: { id: 1 },
      req: {
        context: {},
        payload: { logger: { error: vi.fn() } },
      },
    } as never)

    expect(revalidatePath).toHaveBeenCalledWith('/')
    expect(revalidatePath).toHaveBeenCalledWith('/o-mnie')
    expect(revalidatePath).toHaveBeenCalledWith('/cennik')
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
    expect(revalidateTag).toHaveBeenCalledWith('settings', { expire: 0 })
  })
})
