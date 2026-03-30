const express = require('express');

const router = express.Router();

const WARSAW = {
  latitude: 52.2297,
  longitude: 21.0122,
  location: 'Warsaw, PL',
  timezone: 'Europe/Warsaw',
};

const DEFAULT_WEATHER = {
  location: WARSAW.location,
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

async function getWarsawWeather() {
  if (cache.weather.value && cache.weather.expiresAt > Date.now()) {
    return cache.weather.value;
  }

  const weatherData = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${WARSAW.latitude}&longitude=${WARSAW.longitude}&current=temperature_2m,weather_code&timezone=${encodeURIComponent(WARSAW.timezone)}`,
  );

  if (typeof weatherData?.current?.temperature_2m !== 'number') {
    throw new Error('Weather response was missing current temperature');
  }

  const weather = {
    location: WARSAW.location,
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
    getWarsawWeather(),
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

module.exports = router;
