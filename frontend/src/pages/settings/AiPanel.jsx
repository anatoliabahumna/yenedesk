import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Loader2, RefreshCcw, Trash2 } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { getProviderLabel, normalizeConfig } from './constants'
import { StatusChip, StatusRows } from './shared'

const providerDefaults = {
  openai: { model: 'gpt-4o-mini', baseURL: 'https://api.openai.com/v1' },
  anthropic: { model: 'claude-sonnet-4-5', baseURL: 'https://api.anthropic.com/v1' },
  gemini: { model: 'gemini-2.5-flash', baseURL: 'https://generativelanguage.googleapis.com/v1beta' },
}

export function AiPanel() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [provider, setProvider] = useState('openai')
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(providerDefaults.openai.model)
  const [baseURL, setBaseURL] = useState(providerDefaults.openai.baseURL)

  const configQuery = useQuery({
    queryKey: queryKeys.settingsIntegrationsStatus,
    queryFn: ({ signal }) => apiJsonRequest('/api/integrations/status', { signal }, 'Failed to load integration status'),
  })

  useEffect(() => {
    if (configQuery.error) toast.error('Failed to load settings', configQuery.error.message)
  }, [configQuery.error, toast])

  const saveMutation = useMutation({
    mutationFn: () => apiJsonRequest('/api/integrations/ai/key', {
      method: 'PUT',
      body: { provider, apiKey, model, baseURL },
    }, 'Failed to save AI key'),
    onSuccess: () => {
      setApiKey('')
      queryClient.invalidateQueries({ queryKey: queryKeys.settingsIntegrationsStatus })
      toast.success('AI key saved')
    },
    onError: (error) => toast.error('AI key was not saved', error.message),
  })

  const deleteMutation = useMutation({
    mutationFn: () => apiJsonRequest('/api/integrations/ai/key', { method: 'DELETE' }, 'Failed to remove AI key'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settingsIntegrationsStatus })
      toast.success('AI key removed')
    },
    onError: (error) => toast.error('AI key was not removed', error.message),
  })

  const config = normalizeConfig(configQuery.data)
  const userAI = config.user.ai
  const rows = [
    {
      label: 'Provider',
      value: userAI.configured ? getProviderLabel(userAI.provider) : 'Not set',
    },
    {
      label: 'API key',
      value: userAI.apiKeyConfigured ? 'Saved for this account' : 'Missing',
      meta: 'Stored encrypted on the server. The key is never returned to the browser.',
    },
    {
      label: 'Model',
      value: userAI.model || 'Not set',
    },
    {
      label: 'Base URL',
      value: userAI.baseURL || 'Provider default',
      breakAll: true,
    },
  ]

  const defaultForProvider = providerDefaults[provider]

  return (
    <SectionCard
      title="AI"
      description="Bring your own OpenAI, Anthropic, or Gemini key for this account."
      action={<StatusChip tone={userAI.configured ? 'success' : 'warning'}>{userAI.configured ? 'Ready' : 'Needs key'}</StatusChip>}
    >
      {configQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading integration status…
        </div>
      ) : (
        <div className="space-y-5">
          <StatusRows rows={rows} />

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ai-provider">AI provider</Label>
              <Select
                id="ai-provider"
                value={provider}
                onChange={(event) => {
                  const nextProvider = event.target.value
                  setProvider(nextProvider)
                  setModel(providerDefaults[nextProvider].model)
                  setBaseURL(providerDefaults[nextProvider].baseURL)
                }}
              >
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="gemini">Gemini</option>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ai-model">Model</Label>
              <Input id="ai-model" value={model} onChange={(event) => setModel(event.target.value)} placeholder={defaultForProvider.model} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="ai-base-url">Base URL</Label>
              <Input id="ai-base-url" value={baseURL} onChange={(event) => setBaseURL(event.target.value)} placeholder={defaultForProvider.baseURL} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="ai-api-key">API key</Label>
              <Input id="ai-api-key" type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste API key" autoComplete="new-password" />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !apiKey.trim()}>
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
              Save AI key
            </Button>
            <Button variant="outline" onClick={() => configQuery.refetch()} disabled={configQuery.isFetching}>
              {configQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-4 w-4" aria-hidden="true" />}
              Refresh status
            </Button>
            <Button variant="outline" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending || !userAI.configured}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove key
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export default AiPanel
