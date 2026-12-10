import Image from 'next/image'
import Link from 'next/link'

import { buttonVariants } from '@/components/ui/button'
import { resolveRenderableMedia } from '@/lib/media'
import { cn } from '@/lib/utils'
import { listVoucherFacts, optionalText, voucherButtonLabel } from '@/lib/vouchers'
import type { Media, Voucher } from '@/payload-types'

export function VoucherCard({
  voucher,
  heading = 'h2',
  detailed = false,
}: {
  voucher: Voucher
  heading?: 'h2' | 'h3'
  detailed?: boolean
}) {
  const Heading = heading
  const image = resolveRenderableMedia(voucher.image as Media | number | null | undefined, voucher.title)
  const facts = listVoucherFacts(voucher)
  const validity = optionalText(voucher.validityDescription)
  const terms = optionalText(voucher.terms)
  const button = voucherButtonLabel(voucher.contactButtonLabel)

  return (
    <article className="flex h-full flex-col border border-border bg-background-secondary">
      {image ? (
        <div className="relative aspect-[3/2] border-b border-border bg-background">
          <Image
            src={image.src}
            alt={image.alt || voucher.title}
            fill
            sizes="(max-width: 768px) 100vw, 33vw"
            className="object-contain"
          />
        </div>
      ) : null}
      <div className="flex flex-1 flex-col p-6">
        <Heading className="text-xl font-semibold tracking-tight text-foreground">{voucher.title}</Heading>
        {voucher.description ? (
          <p className={cn('mt-3 text-sm leading-relaxed text-muted md:text-base', !detailed && 'line-clamp-4')}>
            {voucher.description}
          </p>
        ) : null}
        {facts.length > 0 ? (
          <dl className="mt-4 space-y-1 text-sm">
            {facts.map((fact) => (
              <div key={fact.label} className="flex justify-between gap-4">
                <dt className="text-muted">{fact.label}</dt>
                <dd className="text-right text-foreground">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {detailed && validity ? (
          <p className="mt-4 text-sm leading-relaxed text-muted">
            <span className="text-foreground">Ważność: </span>
            {validity}
          </p>
        ) : null}
        {detailed && terms ? (
          <p className="mt-3 text-sm leading-relaxed text-muted">
            <span className="text-foreground">Warunki: </span>
            {terms}
          </p>
        ) : null}
        <Link
          href={`/kontakt?voucher=${encodeURIComponent(voucher.slug)}`}
          className={cn(buttonVariants({ size: 'sm' }), 'mt-6 self-start')}
        >
          {button}
        </Link>
      </div>
    </article>
  )
}
