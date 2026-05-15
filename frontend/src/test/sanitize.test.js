import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { describe, expect, it } from 'vitest'

import { sanitizeRichHtml } from '@/lib/sanitize'

// Policy mirror for backend/lib/sanitize.js. This intentional duplicate makes
// backend/frontend rich-text allowlist drift fail in tests.
const EXPECTED_ALLOWED_TAGS = [
  'blockquote',
  'br',
  'code',
  'em',
  'h1',
  'h2',
  'hr',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'strong',
  'u',
  'ul',
]

function readDeclaredAllowedTags() {
  const source = readFileSync(resolve(process.cwd(), 'src/lib/sanitize.js'), 'utf8')
  const match = source.match(/const ALLOWED_TAGS = new Set\(\[([\s\S]*?)\]\)/)
  if (!match) return []

  return [...match[1].matchAll(/'([^']+)'/g)].map((tag) => tag[1])
}

describe('sanitizeRichHtml', () => {
  it('keeps the declared allowlist matched to the documented policy', () => {
    expect(readDeclaredAllowedTags()).toEqual(EXPECTED_ALLOWED_TAGS)
  })

  it('preserves every expected tag and strips attributes', () => {
    const html = EXPECTED_ALLOWED_TAGS.map((tag) => (
      tag === 'br' || tag === 'hr'
        ? `<${tag} class="x">`
        : `<${tag} class="x">text</${tag}>`
    )).join('')
    const sanitized = sanitizeRichHtml(html)

    for (const tag of EXPECTED_ALLOWED_TAGS) {
      if (tag === 'br' || tag === 'hr') {
        expect(sanitized).toContain(`<${tag}>`)
      } else {
        expect(sanitized).toContain(`<${tag}>text</${tag}>`)
      }
    }
    expect(sanitized).not.toContain('class=')
  })
})
