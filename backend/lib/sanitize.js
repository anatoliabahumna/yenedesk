const sanitizeHtml = require('sanitize-html');

// Mirror of the frontend allowlist in frontend/src/lib/sanitize.js. Keep both
// in sync — the backend pass is defense-in-depth for any client (Telegram,
// future integrations, a compromised browser) that skips the editor's client
// sanitizer.
const ALLOWED_TAGS = [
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
];

const SANITIZE_OPTIONS = {
  allowedTags: ALLOWED_TAGS,
  // No attributes are ever useful on our allow-listed tags, so drop them all.
  allowedAttributes: {},
  allowedSchemes: [],
  allowedSchemesByTag: {},
  disallowedTagsMode: 'discard',
  enforceHtmlBoundary: true,
};

function sanitizeNoteHtml(value) {
  if (value == null) return '';
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';

  return sanitizeHtml(trimmed, SANITIZE_OPTIONS);
}

module.exports = {
  ALLOWED_TAGS,
  sanitizeNoteHtml,
};
