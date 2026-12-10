import Image from 'next/image'
import Link from 'next/link'

import { VoucherCard } from '@/components/vouchers/voucher-card'
import { Container } from '@/components/ui/container'
import { Reveal } from '@/components/ui/reveal'
import { SectionHeading } from '@/components/ui/section-heading'
import type { VouchersPageContent } from '@/lib/site-content'
import type { Voucher } from '@/payload-types'

export function VouchersSection({
  content,
  vouchers,
}: {
  content: VouchersPageContent
  vouchers: Voucher[]
}) {
  if (!content.showOnHomepage || vouchers.length === 0) return null

  return (
    <section className="border-b border-border py-20 md:py-28" aria-labelledby="vouchers-heading">
      <Container>
        <Reveal>
          <div className="mb-12 grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <SectionHeading
              id="vouchers-heading"
              eyebrow={content.eyebrow}
              title={content.title}
              subtitle={content.subtitle || undefined}
              description={content.description}
            />
            <div className="flex flex-col gap-4 lg:items-end">
              {content.image ? (
                <div className="relative aspect-[3/2] w-full max-w-xs overflow-hidden border border-border">
                  <Image
                    src={content.image.src}
                    alt={content.image.alt || content.title}
                    fill
                    sizes="320px"
                    className="object-cover"
                  />
                </div>
              ) : null}
              <Link href="/vouchery" className="text-sm uppercase tracking-wide text-accent hover:underline">
                {content.buttonLabel}
              </Link>
            </div>
          </div>
        </Reveal>
        <ul className="grid list-none gap-6 md:grid-cols-2 xl:grid-cols-3">
          {vouchers.map((voucher, index) => (
            <li key={voucher.id} className="h-full">
              <Reveal delay={index * 0.05} className="h-full">
                <VoucherCard voucher={voucher} heading="h3" />
              </Reveal>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  )
}
