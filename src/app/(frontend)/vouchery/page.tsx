import type { Metadata } from 'next'

import { VoucherCard } from '@/components/vouchers/voucher-card'
import { Container } from '@/components/ui/container'
import { Reveal } from '@/components/ui/reveal'
import { resolveRenderableMedia } from '@/lib/media'
import { getPublicVouchers, getSiteSettings } from '@/lib/queries'
import { buildMetadata } from '@/lib/seo'
import { resolveVouchersPage, type SiteContentSettings } from '@/lib/site-content'
import type { Media } from '@/payload-types'

export async function generateMetadata(): Promise<Metadata> {
  const [settings, vouchers] = await Promise.all([getSiteSettings(), getPublicVouchers()])
  const page = resolveVouchersPage(settings as typeof settings & SiteContentSettings)
  const firstImage = resolveRenderableMedia(
    vouchers[0]?.image as Media | number | null | undefined,
    page.title,
  )

  return buildMetadata({
    title: page.seoTitle,
    description: page.seoDescription,
    path: '/vouchery',
    image: page.image?.src || firstImage?.src,
  })
}

export default async function VouchersPage() {
  const [settings, vouchers] = await Promise.all([getSiteSettings(), getPublicVouchers()])
  const page = resolveVouchersPage(settings as typeof settings & SiteContentSettings)

  return (
    <section className="border-b border-border py-16 md:py-24">
      <Container>
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">{page.eyebrow}</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight text-foreground md:text-6xl">
            {page.title}
          </h1>
          {page.subtitle ? (
            <p className="mt-4 max-w-2xl text-lg text-foreground/90">{page.subtitle}</p>
          ) : null}
          {page.description ? (
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted md:text-lg">{page.description}</p>
          ) : null}
        </Reveal>

        {vouchers.length === 0 ? (
          <Reveal delay={0.08}>
            <p className="mt-12 max-w-2xl text-base leading-relaxed text-muted">{page.emptyMessage}</p>
          </Reveal>
        ) : (
          <ul className="mt-12 grid list-none gap-6 md:grid-cols-2 xl:grid-cols-3">
            {vouchers.map((voucher) => (
              <li key={voucher.id} className="h-full">
                <VoucherCard voucher={voucher} detailed />
              </li>
            ))}
          </ul>
        )}
      </Container>
    </section>
  )
}
