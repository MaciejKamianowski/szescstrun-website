import type { Metadata } from 'next'

import { DownloadCard } from '@/components/downloads/download-card'
import { Container } from '@/components/ui/container'
import { Reveal } from '@/components/ui/reveal'
import { getActiveDownloads, getSiteSettings } from '@/lib/queries'
import { buildMetadata } from '@/lib/seo'
import { resolveDownloadsPage, type SiteContentSettings } from '@/lib/site-content'

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  const page = resolveDownloadsPage(settings as typeof settings & SiteContentSettings)

  return buildMetadata({
    title: page.seoTitle,
    description: page.seoDescription,
    path: '/do-pobrania',
  })
}

export default async function DownloadsPage() {
  const [settings, files] = await Promise.all([getSiteSettings(), getActiveDownloads()])
  const page = resolveDownloadsPage(settings as typeof settings & SiteContentSettings)

  return (
    <section className="border-b border-border py-16 md:py-24">
      <Container className="max-w-3xl">
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">{page.eyebrow}</p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-foreground md:text-6xl">{page.title}</h1>
          {page.description ? (
            <p className="mt-5 text-base leading-relaxed text-muted md:text-lg">{page.description}</p>
          ) : null}
        </Reveal>

        {files.length === 0 ? (
          page.emptyMessage ? (
            <Reveal delay={0.08}>
              <p className="mt-12 text-base leading-relaxed text-muted">{page.emptyMessage}</p>
            </Reveal>
          ) : null
        ) : (
          <ul className="mt-12 space-y-4">
            {files.map((file) => (
              <DownloadCard key={file.id} file={file} />
            ))}
          </ul>
        )}
      </Container>
    </section>
  )
}
