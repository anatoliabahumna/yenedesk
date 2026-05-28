const dns = require('node:dns').promises;
const net = require('node:net');

const KNOWN_PROVIDER_HOSTS = new Set([
  'api.openai.com',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'api.fireworks.ai',
]);

const UNSAFE_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.lan',
  '.home',
  '.internal',
  '.corp',
];

function securityError(message) {
  const error = new Error(message);
  error.status = 400;
  error.expose = true;
  return error;
}

function normalizeHostname(hostname) {
  return String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
}

function ipv4ToNumber(address) {
  return address.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function ipv4InRange(address, cidr, bits) {
  const value = ipv4ToNumber(address);
  const base = ipv4ToNumber(cidr);
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (value & mask) === (base & mask);
}

function isUnsafeIPv4(address) {
  return (
    ipv4InRange(address, '0.0.0.0', 8) ||
    ipv4InRange(address, '10.0.0.0', 8) ||
    ipv4InRange(address, '127.0.0.0', 8) ||
    ipv4InRange(address, '169.254.0.0', 16) ||
    ipv4InRange(address, '172.16.0.0', 12) ||
    ipv4InRange(address, '192.168.0.0', 16) ||
    ipv4InRange(address, '224.0.0.0', 4) ||
    address === '100.100.100.200'
  );
}

function expandedIPv6(address) {
  const [head, tail = ''] = address.toLowerCase().split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const missing = Math.max(0, 8 - headParts.length - tailParts.length);
  return [
    ...headParts,
    ...Array(missing).fill('0'),
    ...tailParts,
  ].map((part) => part.padStart(4, '0'));
}

function isUnsafeIPv6(address) {
  const normalized = normalizeHostname(address);
  if (normalized === '::1' || normalized === '::' || normalized === '0:0:0:0:0:0:0:1') return true;
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIP(mapped) === 4) return isUnsafeIPv4(mapped);
  }
  const expanded = expandedIPv6(normalized);
  const first = Number.parseInt(expanded[0], 16);
  return (
    (first & 0xffc0) === 0xfe80 ||
    (first & 0xfe00) === 0xfc00 ||
    (first & 0xff00) === 0xff00
  );
}

function assertPublicAddress(address) {
  const ipVersion = net.isIP(address);
  if (ipVersion === 4 && isUnsafeIPv4(address)) {
    throw securityError('AI provider URL resolves to an unsafe network address.');
  }
  if (ipVersion === 6 && isUnsafeIPv6(address)) {
    throw securityError('AI provider URL resolves to an unsafe network address.');
  }
}

function assertSafeHostname(hostname) {
  const normalized = normalizeHostname(hostname);
  if (!normalized) throw securityError('AI provider URL host is required.');
  if (normalized === 'localhost' || normalized === 'metadata.google.internal') {
    throw securityError('AI provider URL host is not allowed.');
  }
  if (UNSAFE_HOST_SUFFIXES.some((suffix) => normalized.endsWith(suffix))) {
    throw securityError('AI provider URL host is not allowed.');
  }
  if (!normalized.includes('.') && net.isIP(normalized) === 0) {
    throw securityError('AI provider URL must use a public fully-qualified host.');
  }
  if (net.isIP(normalized)) assertPublicAddress(normalized);
  return normalized;
}

function parseHttpsUrl(urlValue) {
  let parsed;
  try {
    parsed = new URL(String(urlValue || ''));
  } catch {
    throw securityError('AI provider URL is invalid.');
  }
  if (parsed.protocol !== 'https:') throw securityError('AI provider URL must use HTTPS.');
  if (parsed.username || parsed.password) throw securityError('AI provider URL must not contain credentials.');
  assertSafeHostname(parsed.hostname);
  return parsed;
}

async function resolvePublicHost(hostname, lookup = dns.lookup) {
  const normalized = assertSafeHostname(hostname);
  if (net.isIP(normalized)) return;

  const rows = await lookup(normalized, { all: true, verbatim: true });
  const addresses = Array.isArray(rows) ? rows : [rows];
  if (!addresses.length) throw securityError('AI provider URL host did not resolve.');
  for (const row of addresses) {
    assertPublicAddress(row.address || row);
  }
}

async function assertSafeAIUrl(urlValue, { lookup, resolve = true } = {}) {
  const parsed = parseHttpsUrl(urlValue);
  if (resolve) await resolvePublicHost(parsed.hostname, lookup || dns.lookup);
  return parsed;
}

async function fetchWithValidatedRedirects(fetchImpl, url, init, timeoutOptions, validationOptions = {}) {
  let currentUrl = String(url);
  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    await assertSafeAIUrl(currentUrl, validationOptions);
    const response = await fetchImpl(currentUrl, {
      ...init,
      redirect: 'manual',
    }, timeoutOptions);

    if (![301, 302, 303, 307, 308].includes(response.status)) return response;

    const location = typeof response.headers?.get === 'function'
      ? response.headers.get('location')
      : response.headers?.location;
    if (!location) return response;
    currentUrl = new URL(location, currentUrl).toString();
    await assertSafeAIUrl(currentUrl, validationOptions);
  }

  const error = new Error('AI provider redirected too many times.');
  error.status = 502;
  error.expose = true;
  throw error;
}

module.exports = {
  KNOWN_PROVIDER_HOSTS,
  assertSafeAIUrl,
  assertSafeHostname,
  fetchWithValidatedRedirects,
};
