import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

let Button

function resolveAlias(specifier) {
  const basePath = path.join(root, 'src', specifier.slice(2))
  for (const extension of ['', '.js', '.jsx']) {
    if (fs.existsSync(`${basePath}${extension}`)) return `${basePath}${extension}`
  }
  return basePath
}

before(async () => {
  const result = await build({
    bundle: true,
    entryPoints: [path.join(root, 'src/components/ui/button.jsx')],
    format: 'esm',
    jsx: 'automatic',
    platform: 'node',
    plugins: [{
      name: 'ops-dashboard-alias',
      setup(builder) {
        builder.onResolve({ filter: /^@\// }, (args) => ({ path: resolveAlias(args.path) }))
      },
    }],
    write: false,
  })
  const source = result.outputFiles[0].text
  ;({ Button } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`))
})

test('ops Button defaults to a non-submit native button', () => {
  const html = renderToStaticMarkup(React.createElement(Button, null, 'Plain action'))

  assert.match(html, /type="button"/)
  assert.match(html, />Plain action</)
})

test('ops Button preserves explicit submit buttons', () => {
  const html = renderToStaticMarkup(React.createElement(Button, { type: 'submit' }, 'Submit action'))

  assert.match(html, /type="submit"/)
})

test('ops Button asChild does not inject a synthetic type attribute', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      Button,
      { asChild: true },
      React.createElement('a', { href: '/docs' }, 'Docs'),
    ),
  )

  assert.match(html, /^<a /)
  assert.doesNotMatch(html, /type=/)
  assert.match(html, /href="\/docs"/)
})
