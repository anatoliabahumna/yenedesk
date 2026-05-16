import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CloudSun, Loader2, MapPin, Save } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import SecurityPanel from './SecurityPanel'
import { ConfigField, StatusChip } from './shared'

const EMPTY_WEATHER_LOCATION = {
  location: '',
  latitude: '',
  longitude: '',
  timezone: '',
}

export function WeatherPanel({ theme, onThemeChange }) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [weatherLocation, setWeatherLocation] = useState(EMPTY_WEATHER_LOCATION)
  const [weatherSearch, setWeatherSearch] = useState('')
  const [cityResults, setCityResults] = useState([])

  const weatherLocationQuery = useQuery({
    queryKey: queryKeys.settingsWeatherLocation,
    queryFn: ({ signal }) => apiJsonRequest('/api/dashboard/weather-location', { signal }, 'Failed to load weather location'),
  })

  const citySearchMutation = useMutation({
    mutationFn: (query) => apiJsonRequest(`/api/dashboard/weather-search?q=${encodeURIComponent(query)}`, {}, 'Failed to search cities'),
    onSuccess: (data, query) => {
      const results = Array.isArray(data?.results) ? data.results : []

      setCityResults(results)
      if (!results.length) {
        toast.error('No results', `No cities found for "${query}".`)
      }
    },
    onError: (error) => {
      toast.error('Search failed', error.message)
    },
  })

  const saveWeatherLocationMutation = useMutation({
    mutationFn: (payload) => apiJsonRequest('/api/dashboard/weather-location', {
      method: 'PUT',
      body: payload,
    }, 'Failed to save weather location'),
    onSuccess: async (data) => {
      setWeatherLocation({
        location: data.location,
        latitude: String(data.latitude),
        longitude: String(data.longitude),
        timezone: data.timezone,
      })
      setCityResults([])
      await queryClient.invalidateQueries({ queryKey: queryKeys.settingsWeatherLocation })
      toast.success('Weather location saved')
    },
    onError: (error) => {
      toast.error('Save failed', error.message)
    },
  })

  useEffect(() => {
    const data = weatherLocationQuery.data
    if (!data) return

    setWeatherLocation({
      location: data.location || '',
      latitude: String(data.latitude ?? ''),
      longitude: String(data.longitude ?? ''),
      timezone: data.timezone || '',
    })
  }, [weatherLocationQuery.data])

  useEffect(() => {
    if (weatherLocationQuery.error) toast.error('Weather location failed', weatherLocationQuery.error.message)
  }, [toast, weatherLocationQuery.error])

  const searchCity = () => {
    const query = weatherSearch.trim()
    if (!query) return

    setCityResults([])
    citySearchMutation.mutate(query)
  }

  const selectCity = (city) => {
    setWeatherLocation({
      location: city.label || [city.name, city.admin1, city.country].filter(Boolean).join(', '),
      latitude: String(city.latitude ?? ''),
      longitude: String(city.longitude ?? ''),
      timezone: city.timezone || 'UTC',
    })
    setCityResults([])
    setWeatherSearch('')
  }

  const saveWeatherLocation = () => {
    const latitude = Number.parseFloat(weatherLocation.latitude)
    const longitude = Number.parseFloat(weatherLocation.longitude)

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !weatherLocation.location.trim()) {
      toast.error('Invalid location', 'City name, latitude, and longitude are required.')
      return
    }

    saveWeatherLocationMutation.mutate({
      latitude,
      longitude,
      location: weatherLocation.location.trim(),
      timezone: weatherLocation.timezone.trim() || 'UTC',
    })
  }

  const isSearchingCity = citySearchMutation.isPending
  const isSavingWeather = saveWeatherLocationMutation.isPending

  return (
    <SectionCard
      title="Workspace"
      description="Local appearance preferences and the weather location used on the dashboard."
      action={
        weatherLocation.location ? (
          <StatusChip tone="success">
            <MapPin className="mr-1 h-3 w-3" aria-hidden="true" />
            {weatherLocation.location}
          </StatusChip>
        ) : (
          <StatusChip tone="warning">Weather not set</StatusChip>
        )
      }
    >
      <div className="space-y-6">
        <div className="rounded-xl border border-border bg-background px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem] sm:items-center">
            <div>
              <h3 className="font-medium text-foreground">Appearance</h3>
              <p className="text-sm text-muted-foreground">Theme</p>
            </div>
            <Select
              aria-label="Theme"
              value={theme}
              onChange={(event) => onThemeChange(event.target.value)}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </Select>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h3 className="font-medium text-foreground">Location</h3>
            <p className="text-sm text-muted-foreground">Weather city and coordinates shown on the dashboard.</p>
          </div>

          {weatherLocationQuery.isLoading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading weather location...
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="weather-search">Find City</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="weather-search"
                    value={weatherSearch}
                    onChange={(event) => setWeatherSearch(event.target.value)}
                    placeholder="Berlin, Paris, Amsterdam"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        searchCity()
                      }
                    }}
                  />
                  <Button type="button" variant="outline" onClick={searchCity} disabled={isSearchingCity || !weatherSearch.trim()}>
                    {isSearchingCity ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CloudSun className="h-4 w-4" aria-hidden="true" />}
                    Search
                  </Button>
                </div>
              </div>

              {cityResults.length ? (
                <div className="rounded-xl border border-border bg-background">
                  {cityResults.map((city) => (
                    <button
                      key={`${city.id}-${city.latitude}-${city.longitude}`}
                      type="button"
                      onClick={() => selectCity(city)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/50 first:rounded-t-xl last:rounded-b-xl"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="flex-1">
                        <span className="font-medium text-foreground">{city.name}</span>
                        {city.admin1 ? <span className="text-muted-foreground">, {city.admin1}</span> : null}
                        {city.country ? <span className="text-muted-foreground"> - {city.country}</span> : null}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {city.latitude?.toFixed?.(2)}, {city.longitude?.toFixed?.(2)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="grid gap-4 md:grid-cols-2">
                <ConfigField
                  id="weather-city"
                  label="City Name"
                  value={weatherLocation.location}
                  onChange={(event) => setWeatherLocation((current) => ({ ...current, location: event.target.value }))}
                  placeholder="Warsaw, PL"
                />
                <ConfigField
                  id="weather-timezone"
                  label="Timezone"
                  value={weatherLocation.timezone}
                  onChange={(event) => setWeatherLocation((current) => ({ ...current, timezone: event.target.value }))}
                  placeholder="Europe/Warsaw"
                />
                <ConfigField
                  id="weather-latitude"
                  label="Latitude"
                  value={weatherLocation.latitude}
                  onChange={(event) => setWeatherLocation((current) => ({ ...current, latitude: event.target.value }))}
                  placeholder="52.2297"
                />
                <ConfigField
                  id="weather-longitude"
                  label="Longitude"
                  value={weatherLocation.longitude}
                  onChange={(event) => setWeatherLocation((current) => ({ ...current, longitude: event.target.value }))}
                  placeholder="21.0122"
                />
              </div>

              <div className="flex justify-end border-t border-border pt-4">
                <Button onClick={saveWeatherLocation} disabled={isSavingWeather}>
                  {isSavingWeather ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                  Save Location
                </Button>
              </div>
            </>
          )}
        </div>

        <SecurityPanel />
      </div>
    </SectionCard>
  )
}

export default WeatherPanel
