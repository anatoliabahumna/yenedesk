import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CloudSun, Loader2, MapPin, Save } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { FieldLabel } from '@/components/ui/field-label'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { publicFeatureEnabled } from '@/lib/runtime-config'
import { StatusRows } from './shared'

const EMPTY_WEATHER_LOCATION = {
  location: '',
  latitude: '',
  longitude: '',
  timezone: '',
}

export function WeatherPanel({
  theme = 'system',
  onThemeChange = () => {},
}) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [weatherLocation, setWeatherLocation] = useState(EMPTY_WEATHER_LOCATION)
  const [weatherSearch, setWeatherSearch] = useState('')
  const [cityResults, setCityResults] = useState([])
  const citySearchInFlightRef = useRef(false)
  const weatherEnabled = publicFeatureEnabled('weather', true)

  const weatherLocationQuery = useQuery({
    queryKey: queryKeys.settingsWeatherLocation,
    queryFn: ({ signal }) => apiJsonRequest('/api/dashboard/weather-location', { signal }, 'Failed to load weather location'),
    enabled: weatherEnabled,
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
    onSettled: () => {
      citySearchInFlightRef.current = false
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
    if (!query || citySearchInFlightRef.current || citySearchMutation.isPending) return

    citySearchInFlightRef.current = true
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
      toast.error('Invalid location', 'Select a city result first.')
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
  const locationRows = [
    {
      label: 'City',
      value: weatherLocation.location || 'Not set',
    },
    {
      label: 'Timezone',
      value: weatherLocation.timezone || 'Not set',
    },
  ]

  return (
    <SectionCard
      title="Workspace"
      description="Appearance preferences and the dashboard weather location."
    >
      <div className="space-y-6">
        <div className="border-b border-border/70 pb-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem] sm:items-center">
            <div>
              <h3 className="text-sm font-semibold leading-5 text-foreground">Appearance</h3>
              <p className="text-sm leading-5 text-muted-foreground">Theme stays local to this device.</p>
            </div>
            <div className="grid gap-2">
              <div className="space-y-1.5">
                <FieldLabel htmlFor="workspace-theme">Theme</FieldLabel>
                <Select
                  id="workspace-theme"
                  value={theme}
                  onChange={(event) => onThemeChange(event.target.value)}
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </Select>
              </div>
            </div>
          </div>
        </div>

        {weatherEnabled ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold leading-5 text-foreground">Location</h3>
              <p className="text-sm leading-5 text-muted-foreground">Search for a city. The selected result sets dashboard weather and timezone.</p>
            </div>

            {weatherLocationQuery.isLoading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status" aria-live="polite">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading weather location…
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <FieldLabel htmlFor="weather-search">Find city</FieldLabel>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id="weather-search"
                      value={weatherSearch}
                      onChange={(event) => setWeatherSearch(event.target.value)}
                      placeholder="Berlin, Paris, Amsterdam"
                      disabled={isSearchingCity}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          searchCity()
                        }
                      }}
                    />
                    <Button type="button" variant="outline" onClick={searchCity} disabled={isSearchingCity || !weatherSearch.trim()}>
                      {isSearchingCity ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CloudSun className="h-4 w-4" aria-hidden="true" />}
                      {isSearchingCity ? 'Searching cities' : 'Search'}
                    </Button>
                  </div>
                  <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                    {isSearchingCity ? 'Searching cities.' : ''}
                  </div>
                </div>

                {cityResults.length ? (
                  <div className="divide-y divide-border/70 border-y border-border/70">
                    {cityResults.map((city) => (
                      <button
                        key={`${city.id}-${city.latitude}-${city.longitude}`}
                        type="button"
                        onClick={() => selectCity(city)}
                        className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-3 text-left text-sm transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="flex-1">
                          <span className="font-medium text-foreground">{city.name}</span>
                          {city.admin1 ? <span className="text-muted-foreground">, {city.admin1}</span> : null}
                          {city.country ? <span className="text-muted-foreground"> - {city.country}</span> : null}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <StatusRows rows={locationRows} />

                <div className="flex justify-end border-t border-border pt-4">
                  <Button onClick={saveWeatherLocation} disabled={isSavingWeather}>
                    {isSavingWeather ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                    Use city
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="rounded-md border border-border/70 bg-surface-muted px-3 py-3 text-sm text-muted-foreground">
            Dashboard weather is unavailable during the cloud beta.
          </div>
        )}
      </div>
    </SectionCard>
  )
}

export default WeatherPanel
