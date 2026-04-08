const express = require('express');
const { asyncRoute } = require('../lib/http-errors');
const { getSavedSetting, saveSettings } = require('../lib/settings-store');
const {
  answerWorkspaceQueryWithFireworks,
  parseMessageWithFireworks,
} = require('../lib/integrations/fireworks');
const { executeQuery } = require('../lib/integrations/query-executor');
const { formatNaturalQueryFallback } = require('../lib/integrations/response-formatter');
const { normalizeQueryPayloadForMessage } = require('../lib/integrations/telegram-service');

const router = express.Router();

const DEFAULT_LOCATION = {
  latitude: 52.2297,
  longitude: 21.0122,
  location: 'Warsaw, PL',
  timezone: 'Europe/Warsaw',
};

function getWeatherLocation() {
  const saved = getSavedSetting('WEATHER_LOCATION');
  if (!saved) return DEFAULT_LOCATION;

  try {
    const parsed = JSON.parse(saved);
    if (
      Number.isFinite(parsed?.latitude) &&
      Number.isFinite(parsed?.longitude) &&
      typeof parsed?.location === 'string' &&
      parsed.location.trim()
    ) {
      return {
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        location: parsed.location.trim(),
        timezone: typeof parsed?.timezone === 'string' && parsed.timezone.trim()
          ? parsed.timezone.trim()
          : DEFAULT_LOCATION.timezone,
      };
    }
  } catch {
    // Fall back to the default weather location when saved settings are malformed.
  }

  return DEFAULT_LOCATION;
}

const DEFAULT_WEATHER = {
  location: DEFAULT_LOCATION.location,
  temp: '—',
  condition: 'Unavailable',
};

const DEFAULT_QUOTE = {
  text: 'Stay close to what matters, and let the noise wait.',
  author: 'Yene Desk',
  source: 'Fallback',
  sourceUrl: 'https://zenquotes.io/',
};

const cache = {
  weather: {
    expiresAt: 0,
    value: null,
  },
  quote: {
    expiresAt: 0,
    value: null,
  },
};

function getWeatherLabel(code) {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code <= 99) return 'Storm';
  return 'Conditions Unavailable';
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
}

async function getWeather() {
  if (cache.weather.value && cache.weather.expiresAt > Date.now()) {
    return cache.weather.value;
  }

  const location = getWeatherLocation();

  const weatherData = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,weather_code&timezone=${encodeURIComponent(location.timezone)}`,
  );

  if (typeof weatherData?.current?.temperature_2m !== 'number') {
    throw new Error('Weather response was missing current temperature');
  }

  const weather = {
    location: location.location,
    temp: `${Math.round(weatherData.current.temperature_2m)}°C`,
    condition: getWeatherLabel(weatherData.current.weather_code),
  };

  cache.weather = {
    value: weather,
    expiresAt: Date.now() + 15 * 60 * 1000,
  };

  return weather;
}

async function getQuoteOfTheDay() {
  if (cache.quote.value && cache.quote.expiresAt > Date.now()) {
    return cache.quote.value;
  }

  const quoteData = await fetchJson('https://zenquotes.io/api/today');
  const [quote] = Array.isArray(quoteData) ? quoteData : [];

  if (!quote?.q || !quote?.a) {
    throw new Error('Quote response was missing fields');
  }

  const dailyQuote = {
    text: quote.q,
    author: quote.a,
    source: 'ZenQuotes',
    sourceUrl: 'https://zenquotes.io/api/today',
  };

  cache.quote = {
    value: dailyQuote,
    expiresAt: Date.now() + 12 * 60 * 60 * 1000,
  };

  return dailyQuote;
}

router.get('/context', async (_req, res) => {
  const [weatherResult, quoteResult] = await Promise.allSettled([
    getWeather(),
    getQuoteOfTheDay(),
  ]);

  if (weatherResult.status === 'rejected') {
    console.warn('Dashboard weather fetch failed:', weatherResult.reason?.message || weatherResult.reason);
  }

  if (quoteResult.status === 'rejected') {
    console.warn('Dashboard quote fetch failed:', quoteResult.reason?.message || quoteResult.reason);
  }

  res.set('Cache-Control', 'no-store');
  res.json({
    weather:
      weatherResult.status === 'fulfilled'
        ? weatherResult.value
        : cache.weather.value || DEFAULT_WEATHER,
    quote:
      quoteResult.status === 'fulfilled'
        ? quoteResult.value
        : cache.quote.value || DEFAULT_QUOTE,
  });
});

router.get('/weather-location', (_req, res) => {
  res.json(getWeatherLocation());
});

router.put('/weather-location', (req, res) => {
  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);
  const location = typeof req.body?.location === 'string' ? req.body.location.trim() : '';
  const timezone = typeof req.body?.timezone === 'string' && req.body.timezone.trim()
    ? req.body.timezone.trim()
    : 'UTC';

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return res.status(400).json({ error: 'latitude and longitude are required numbers' });
  }

  if (!location) {
    return res.status(400).json({ error: 'location name is required' });
  }

  const nextLocation = {
    latitude,
    longitude,
    location,
    timezone,
  };

  saveSettings({ WEATHER_LOCATION: JSON.stringify(nextLocation) });
  cache.weather = {
    expiresAt: 0,
    value: null,
  };

  return res.json(nextLocation);
});

router.post('/ask', asyncRoute(async (req, res) => {
  const question = String(req.body?.question || '').trim();

  if (!question) {
    return res.status(400).json({ error: 'question is required' });
  }

  const parseResult = await parseMessageWithFireworks(question);

  res.set('Cache-Control', 'no-store');

  if (parseResult.isQuery) {
    const queryPayload = normalizeQueryPayloadForMessage(question, parseResult.payload);
    const data = executeQuery(queryPayload);

    let reply;
    try {
      reply = await answerWorkspaceQueryWithFireworks({
        question,
        query: queryPayload,
        data,
      });
    } catch {
      reply = formatNaturalQueryFallback(queryPayload, data);
    }

    return res.json({
      mode: 'query',
      module: queryPayload.module,
      reply,
    });
  }

  if (parseResult.tool === null) {
    return res.json({
      mode: 'assistant',
      reply: parseResult.textContent || 'I could not find an answer.',
    });
  }

  return res.status(400).json({
    error: 'Ask a question instead of creating a new record.',
  });
}));

module.exports = router;
