/**
 * @vitest-environment jsdom
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { SectionHeading } from '../../src/components/ui/section-heading'
import { HERO_HEADING_FALLBACK } from '../../src/lib/site-content'

function sourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) files.push(...sourceFiles(full))
    else if (full.endsWith('.tsx') || full.endsWith('.css')) files.push(full)
  }
  return files
}

describe('nagłówki', () => {
  it('pokazuje wielkość liter i polskie znaki zapisane w treści', () => {
    render(<SectionHeading as="h1" title="Sześć Strun" eyebrow="Nadtytuł" />)

    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).toBe('Sześć Strun')
    expect(heading.className).not.toContain('uppercase')
    expect(HERO_HEADING_FALLBACK).toBe('Sześć Strun.\nNieskończone możliwości.')
  })

  it('nie wymusza wielkich liter w znacznikach nagłówków', () => {
    const root = path.resolve(import.meta.dirname, '../../src')
    const offenders: string[] = []

    for (const file of sourceFiles(root)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, index) => {
        const isHeading = /<h[1-6]\b/.test(line) || /\bHeadingTag\b/.test(line) || /\[&_h[1-6]\]:uppercase/.test(line)
        if (isHeading && line.includes('uppercase')) {
          offenders.push(`${path.relative(root, file)}:${index + 1}`)
        }
      })
    }

    expect(offenders).toEqual([])
  })
})
