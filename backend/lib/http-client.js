async function fetchWithTimeout(url, init, { timeoutMs = 10000 } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const requestInit = {
    ...init,
    signal: init?.signal || controller.signal,
  };

  try {
    return await globalThis.fetch(url, requestInit);
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { fetchWithTimeout };
