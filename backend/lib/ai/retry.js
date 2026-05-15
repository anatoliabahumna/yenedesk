const DEFAULT_RETRY_ON = Object.freeze([408, 429, 500, 502, 503, 504]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(error, retryOn) {
  if (!error) return false;
  if (error.name === 'AbortError') return true;
  if (error instanceof TypeError) return true;
  return retryOn.includes(error.upstreamStatus);
}

function attachRetryCount(target, retryCount) {
  if (target && (typeof target === 'object' || typeof target === 'function')) {
    target.retry_count = retryCount;
  }
  return target;
}

async function withRetry(fn, options = {}) {
  const {
    max = 3,
    baseMs = 200,
    retryOn = DEFAULT_RETRY_ON,
    sleep: sleepImpl = sleep,
    random = Math.random,
  } = options;
  const retryableStatuses = Array.isArray(retryOn) ? retryOn : DEFAULT_RETRY_ON;
  const maxRetries = Math.max(0, Number.isInteger(max) ? max : 3);

  let retryCount = 0;
  for (;;) {
    try {
      const result = await fn({ attempt: retryCount });
      return attachRetryCount(result, retryCount);
    } catch (error) {
      if (!isRetryableError(error, retryableStatuses) || retryCount >= maxRetries) {
        error.retry_count = retryCount;
        throw error;
      }

      const delay = baseMs * (2 ** retryCount) * (0.5 + random());
      retryCount += 1;
      await sleepImpl(delay);
    }
  }
}

module.exports = {
  DEFAULT_RETRY_ON,
  withRetry,
};
