const API_KEY = import.meta.env.VITE_API_KEY;

export function apiFetch(url, options = {}) {
  const headers = { ...options.headers };

  if (API_KEY) {
    headers['Authorization'] = `Bearer ${API_KEY}`;
  }

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(url, { ...options, headers });
}
