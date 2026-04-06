const ALLOWED_TAGS = new Set([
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
])

const DROP_WITH_CONTENT_TAGS = new Set(['iframe', 'object', 'script', 'style', 'svg', 'math', 'template'])

function sanitizeNode(node, document) {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode(node.textContent || '')
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return document.createDocumentFragment()
  }

  const tagName = node.tagName.toLowerCase()

  if (DROP_WITH_CONTENT_TAGS.has(tagName)) {
    return document.createDocumentFragment()
  }

  if (!ALLOWED_TAGS.has(tagName)) {
    const fragment = document.createDocumentFragment()
    for (const child of Array.from(node.childNodes)) {
      fragment.appendChild(sanitizeNode(child, document))
    }
    return fragment
  }

  const cleanNode = document.createElement(tagName)
  for (const child of Array.from(node.childNodes)) {
    cleanNode.appendChild(sanitizeNode(child, document))
  }

  return cleanNode
}

export function sanitizeRichHtml(html) {
  const raw = String(html || '').trim()
  if (!raw) return ''

  const parser = new DOMParser()
  const parsed = parser.parseFromString(`<div>${raw}</div>`, 'text/html')
  const wrapper = parsed.body.firstElementChild
  if (!wrapper) return ''

  const cleanWrapper = parsed.createElement('div')
  for (const child of Array.from(wrapper.childNodes)) {
    cleanWrapper.appendChild(sanitizeNode(child, parsed))
  }

  return cleanWrapper.innerHTML
}

export function stripRichText(html) {
  const cleanHtml = sanitizeRichHtml(html)
  if (!cleanHtml) return ''

  const container = document.createElement('div')
  container.innerHTML = cleanHtml
  return container.textContent || ''
}
