import { getPayload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { POST as graphqlPost } from '../../src/app/(payload)/api/graphql/route'

import config from '../../src/payload.config'
import {
  resolveAboutPage,
  resolveHeroEyebrow,
  shouldShowHomePricing,
} from '../../src/lib/site-content'
import { seedTestUser } from '../helpers/seedUser'

describe('CMS — dostęp i treści', () => {
  beforeAll(async () => {
    await seedTestUser()
  })

  it('nie pozwala utworzyć użytkownika bez uwierzytelnienia', async () => {
    const payload = await getPayload({ config })

    await expect(
      payload.create({
        collection: 'users',
        data: {
          email: 'hacker@test.local',
          password: 'Hack123!',
          name: 'Hacker',
          role: 'admin',
          active: true,
        },
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('generuje slug i waliduje cennik', async () => {
    const { payload } = await seedTestUser()

    const plan = await payload.create({
      collection: 'pricing-plans',
      data: {
        name: 'Lekcja testowa 60 minut',
        slug: 'lekcja-testowa-60-minut',
        priceAmount: 15000,
        currency: 'PLN',
        type: 'single',
        durationMinutes: 60,
        active: true,
        displayOrder: 1,
      },
      context: { disableRevalidate: true },
    })

    expect(plan.slug).toBe('lekcja-testowa-60-minut')
    expect(plan.priceAmount).toBe(15000)

    await payload.delete({
      collection: 'pricing-plans',
      id: plan.id,
      context: { disableRevalidate: true },
    })
  })

  it('publikuje wpis i ukrywa szkic', async () => {
    const { payload, user } = await seedTestUser()

    const draft = await payload.create({
      collection: 'posts',
      draft: true,
      data: {
        title: 'Szkic testowy',
        slug: `szkic-testowy-${Date.now()}`,
        excerpt: 'To jest szkic testowy do weryfikacji dostępu.',
        content: {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: 'Treść szkicu.', version: 1 }],
                direction: 'ltr',
                format: '',
                indent: 0,
                textFormat: 0,
                version: 1,
              },
            ],
            direction: 'ltr',
            format: '',
            indent: 0,
            version: 1,
          },
        },
        category: 'aktualnosci',
        _status: 'draft',
        author: user.id,
      },
      context: { disableRevalidate: true },
    })

    const publicDraft = await payload.find({
      collection: 'posts',
      where: { slug: { equals: draft.slug } },
      overrideAccess: false,
      draft: false,
    })
    expect(publicDraft.docs).toHaveLength(0)

    const published = await payload.update({
      collection: 'posts',
      id: draft.id,
      data: {
        _status: 'published',
        publishedAt: new Date().toISOString(),
      },
      context: { disableRevalidate: true },
    })

    expect(published._status).toBe('published')

    const publicPublished = await payload.find({
      collection: 'posts',
      where: {
        and: [{ slug: { equals: draft.slug } }, { _status: { equals: 'published' } }],
      },
      overrideAccess: false,
    })
    expect(publicPublished.docs).toHaveLength(1)

    await payload.delete({
      collection: 'posts',
      id: draft.id,
      context: { disableRevalidate: true },
    })
  })

  it('pozwala administratorowi zmienić menu i odmawia gościowi', async () => {
    const { payload, user } = await seedTestUser()
    const before = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })

    await expect(
      payload.updateGlobal({
        slug: 'site-settings',
        data: {
          navigation: [
            { label: 'Niedozwolone', linkType: 'internal', internalPath: '/kontakt', active: true },
          ],
        },
        overrideAccess: false,
        context: { disableRevalidate: true },
      }),
    ).rejects.toThrow()

    const updated = await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        navigation: [
          { label: 'Kontakt test', linkType: 'internal', internalPath: '/kontakt', active: true },
          { label: 'Ukryte', linkType: 'internal', internalPath: '/cennik', active: false },
        ],
      },
      user,
      overrideAccess: false,
      context: { disableRevalidate: true },
    })

    expect(updated.navigation?.map((item) => item.label)).toEqual(['Kontakt test', 'Ukryte'])
    expect(updated.navigation?.find((item) => item.label === 'Ukryte')?.active).toBe(false)

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        navigation: before.navigation ?? [],
      },
      overrideAccess: true,
      context: { disableRevalidate: true },
    })
  })

  it('zapisuje nadtytuł, podtytuł i ukrycie cennika bez kasowania cen', async () => {
    const { payload, user } = await seedTestUser()
    const before = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    const planName = `Lekcja ukrytego cennika ${Date.now()}`
    let planId: number | undefined

    try {
      await expect(
        payload.updateGlobal({
          slug: 'site-settings',
          data: {
            heroEyebrow: 'Nowy nadtytuł',
            aboutIntro: 'Nowy podtytuł.',
            showHomePricing: false,
          },
          overrideAccess: false,
          context: { disableRevalidate: true },
        }),
      ).rejects.toThrow()

      const hidden = await payload.updateGlobal({
        slug: 'site-settings',
        data: {
          heroEyebrow: 'Nowy nadtytuł',
          aboutIntro: 'Nowy podtytuł.',
          showHomePricing: false,
        },
        user,
        overrideAccess: false,
        context: { disableRevalidate: true },
      })

      expect(hidden.heroEyebrow).toBe('Nowy nadtytuł')
      expect(resolveHeroEyebrow(hidden)).toBe('Nowy nadtytuł')
      expect(hidden.aboutIntro).toBe('Nowy podtytuł.')
      expect(resolveAboutPage(hidden).intro).toBe('Nowy podtytuł.')
      expect(hidden.showHomePricing).toBe(false)
      expect(shouldShowHomePricing(hidden)).toBe(false)

      const plan = await payload.create({
        collection: 'pricing-plans',
        data: {
          name: planName,
          slug: `lekcja-ukrytego-cennika-${Date.now()}`,
          priceAmount: 11100,
          currency: 'PLN',
          type: 'single',
          durationMinutes: 45,
          active: true,
          displayOrder: 99,
        },
        user,
        overrideAccess: false,
        context: { disableRevalidate: true },
      })
      planId = plan.id

      const edited = await payload.update({
        collection: 'pricing-plans',
        id: plan.id,
        data: { priceAmount: 22200 },
        user,
        overrideAccess: false,
        context: { disableRevalidate: true },
      })
      expect(edited.priceAmount).toBe(22200)
      expect(edited.name).toBe(planName)

      const visible = await payload.updateGlobal({
        slug: 'site-settings',
        data: { showHomePricing: true },
        user,
        overrideAccess: false,
        context: { disableRevalidate: true },
      })
      expect(visible.showHomePricing).toBe(true)
      expect(shouldShowHomePricing(visible)).toBe(true)
      expect(visible.heroEyebrow).toBe('Nowy nadtytuł')
      expect(visible.aboutIntro).toBe('Nowy podtytuł.')

      const kept = await payload.findByID({
        collection: 'pricing-plans',
        id: plan.id,
        overrideAccess: true,
      })
      expect(kept.priceAmount).toBe(22200)
      expect(kept.name).toBe(planName)
    } finally {
      if (planId) {
        await payload.delete({
          collection: 'pricing-plans',
          id: planId,
          overrideAccess: true,
          context: { disableRevalidate: true },
        })
      }
      await payload.updateGlobal({
        slug: 'site-settings',
        data: {
          heroEyebrow: before.heroEyebrow ?? null,
          aboutIntro: before.aboutIntro ?? null,
          showHomePricing: before.showHomePricing !== false,
        },
        overrideAccess: true,
        context: { disableRevalidate: true },
      })
    }
  })

  it('nie pokazuje szkicu ani nieaktywnego vouchera publicznie', async () => {
    const writesRemoteMedia = Boolean(
      process.env.R2_BUCKET && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY,
    )
    if (writesRemoteMedia) return

    const { payload, user } = await seedTestUser()
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    )
    const image = await payload.create({
      collection: 'media',
      data: { alt: 'Grafika testowego vouchera' },
      file: {
        data: png,
        mimetype: 'image/png',
        name: `voucher-test-${Date.now()}.png`,
        size: png.length,
      },
      overrideAccess: true,
      context: { disableRevalidate: true },
    })

    const slug = `voucher-test-${Date.now()}`
    const draft = await payload.create({
      collection: 'vouchers',
      draft: true,
      data: {
        title: 'Szkic vouchera',
        slug,
        description: 'Ten voucher nie może być widoczny publicznie.',
        image: image.id,
        price: 400,
        lessonCount: 4,
        lessonDurationMinutes: 45,
        isActive: true,
        showOnHomepage: true,
        sortOrder: 1,
        _status: 'draft',
      },
      overrideAccess: true,
      context: { disableRevalidate: true },
    })

    const hiddenDraft = await payload.find({
      collection: 'vouchers',
      where: { slug: { equals: slug } },
      overrideAccess: false,
    })
    expect(hiddenDraft.docs).toHaveLength(0)

    const bypass = await payload.find({
      collection: 'vouchers',
      overrideAccess: false,
      where: {
        or: [{ _status: { equals: 'draft' } }, { slug: { equals: slug } }],
      },
    })
    expect(bypass.docs).toHaveLength(0)

    const graphResponse = await graphqlPost(
      new Request('http://localhost/api/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          query: `query HiddenVoucher($slug: String) {
            Vouchers(where: { slug: { equals: $slug } }) { docs { slug } }
          }`,
          variables: { slug },
        }),
      }),
    )
    const graphBody = await graphResponse.json()
    expect(graphResponse.status).toBeLessThan(500)
    expect(JSON.stringify(graphBody)).not.toContain(slug)

    await payload.update({
      collection: 'vouchers',
      id: draft.id,
      data: { _status: 'published', isActive: false },
      overrideAccess: true,
      context: { disableRevalidate: true },
    })

    const hiddenInactive = await payload.find({
      collection: 'vouchers',
      where: { slug: { equals: slug } },
      overrideAccess: false,
    })
    expect(hiddenInactive.docs).toHaveLength(0)

    const published = await payload.update({
      collection: 'vouchers',
      id: draft.id,
      data: { _status: 'published', isActive: true, showOnHomepage: true },
      user,
      overrideAccess: false,
      context: { disableRevalidate: true },
    })
    expect(published.slug).toBe(slug)
    expect(published.price).toBe(400)

    const visible = await payload.find({
      collection: 'vouchers',
      where: { slug: { equals: slug } },
      overrideAccess: false,
    })
    expect(visible.docs).toHaveLength(1)

    await payload.delete({
      collection: 'vouchers',
      id: draft.id,
      overrideAccess: true,
      context: { disableRevalidate: true },
    })
    await payload.delete({
      collection: 'media',
      id: image.id,
      overrideAccess: true,
      context: { disableRevalidate: true },
    })
  })
})
