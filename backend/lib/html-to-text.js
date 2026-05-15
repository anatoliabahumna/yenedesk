'use strict';

const ENTITY_MAP = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

function decodeEntity(entity) {
  const value = entity.slice(1, -1);
  if (value[0] === '#') {
    const radix = value[1] && value[1].toLowerCase() === 'x' ? 16 : 10;
    const number = Number.parseInt(radix === 16 ? value.slice(2) : value.slice(1), radix);
    if (Number.isFinite(number) && number > 0) {
      try {
        return String.fromCodePoint(number);
      } catch {
        return entity;
      }
    }
    return entity;
  }

  return ENTITY_MAP[value.toLowerCase()] || entity;
}

function htmlToText(html) {
  if (html == null) return '';

  return String(html)
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|section|article|header|footer|h[1-6]|li|ul|ol|blockquote|pre|tr)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/gi, decodeEntity)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

module.exports = { htmlToText };
