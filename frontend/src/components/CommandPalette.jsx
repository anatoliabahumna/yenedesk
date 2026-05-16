import { useCallback, useEffect, useRef, useState } from 'react'
import { Command } from 'cmdk'
import { useNavigate } from 'react-router-dom'
import { Moon, Plus, Search, Sun } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ShortcutsDialog } from '@/components/help/ShortcutsDialog'
import { appRoutes } from '@/lib/routes'
import { useTheme } from './use-theme'
import { KbdChip } from '@/components/ui/kbd-chip'
import { CommandPreview } from '@/components/command/CommandPreview'
import { Button } from '@/components/ui/button'
import { apiJsonRequest } from '@/lib/api'

const DEFAULT_COMMANDS = [
  {
    id: 'new-task',
    label: 'New task',
    description: 'Open the command layer for task capture.',
    shortcut: 'N',
    icon: Plus,
    action: 'new-task',
  },
]

function filterCount(query, rows) {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return rows.length
  return rows.filter((row) => `${row.label} ${row.description}`.toLowerCase().includes(normalized)).length
}

export function CommandPalette({ open, setOpen }) {
  const navigate = useNavigate()
  const { resolvedTheme, toggleTheme } = useTheme()
  const commandLockRef = useRef(false)
  const previewTimerRef = useRef(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [commandPreview, setCommandPreview] = useState(null)
  const [commandError, setCommandError] = useState('')
  const [isExecutingCommand, setIsExecutingCommand] = useState(false)

  useEffect(() => {
    const down = (event) => {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((currentState) => !currentState)
      }
      if (event.key === '?' && !open && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target
        if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }

    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [open, setOpen])

  const runCommand = useCallback((command) => {
    if (commandLockRef.current) return

    commandLockRef.current = true
    setOpen(false)
    command()
    window.setTimeout(() => {
      commandLockRef.current = false
    }, 0)
  }, [setOpen])

  const executeTextCommand = useCallback(async () => {
    const text = searchText.trim()
    if (!text || !commandPreview || commandPreview.needsConfirmation || isExecutingCommand) return

    try {
      setIsExecutingCommand(true)
      const result = await apiJsonRequest('/api/commands/execute', {
        method: 'POST',
        body: { text },
      }, 'Failed to execute command')

      setOpen(false)
      if (result?.result?.route) navigate(result.result.route)
      setSearchText('')
      setCommandPreview(null)
    } catch (error) {
      setCommandError(error.message || 'Command failed')
    } finally {
      setIsExecutingCommand(false)
    }
  }, [commandPreview, isExecutingCommand, navigate, searchText, setOpen])

  useEffect(() => {
    const text = searchText.trim()
    window.clearTimeout(previewTimerRef.current)
    setCommandError('')

    if (!open || text.length < 3) {
      setCommandPreview(null)
      return undefined
    }

    const controller = new AbortController()
    previewTimerRef.current = window.setTimeout(async () => {
      try {
        const preview = await apiJsonRequest('/api/commands/preview', {
          method: 'POST',
          body: { text },
          signal: controller.signal,
        }, 'Failed to preview command')
        setCommandPreview(preview)
      } catch (error) {
        if (controller.signal.aborted) return
        setCommandPreview(null)
        if (error.status === 422) {
          setCommandError('Command could not be parsed.')
        }
      }
    }, 180)

    return () => {
      controller.abort()
      window.clearTimeout(previewTimerRef.current)
    }
  }, [open, searchText])

  const handleCommandPointerDown = useCallback((event) => {
    const commandButton = event.target.closest('[data-command-route], [data-command-action]')

    if (!commandButton || !event.currentTarget.contains(commandButton)) return

    const route = commandButton.getAttribute('data-command-route')
    const action = commandButton.getAttribute('data-command-action')

    event.preventDefault()

    if (route) {
      runCommand(() => navigate(route))
      return
    }

    if (action === 'toggle-theme') {
      runCommand(toggleTheme)
      return
    }

    if (action === 'new-task') {
      runCommand(() => navigate('/tasks'))
    }
  }, [navigate, runCommand, toggleTheme])

  const routeCommands = appRoutes.map((route) => ({
    id: route.path,
    label: `Go ${route.title}`,
    description: route.description,
    route: route.path,
    shortcut: `G ${route.shortcut}`,
    icon: route.icon,
  }))
  const actionCommands = [
    {
      id: 'appearance',
      label: 'Change appearance',
      description: 'Use paper or graphite mode.',
      action: 'toggle-theme',
      icon: resolvedTheme === 'dark' ? Sun : Moon,
      shortcut: 'A',
    },
  ]
  const resultCount = filterCount(searchText, [...DEFAULT_COMMANDS, ...routeCommands, ...actionCommands])

  return (
    <>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl overflow-hidden p-0" showCloseButton={false}>
        <DialogTitle className="sr-only">Navigation palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search pages and workspace actions.
        </DialogDescription>
        <div
          onPointerDownCapture={handleCommandPointerDown}
          onMouseDownCapture={handleCommandPointerDown}
        >
          <Command className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-4 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]]:px-2 [&_[cmdk-input]]:h-14 [&_[cmdk-item]]:rounded-lg [&_[cmdk-item]]:px-3 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
            <div className="flex items-center border-b border-border/70 px-4" cmdk-input-wrapper="">
              <Search className="mr-2 h-4 w-4 shrink-0 text-sky" />
              <Command.Input
                value={searchText}
                onValueChange={setSearchText}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && commandPreview && !commandPreview.needsConfirmation) {
                    event.preventDefault()
                    executeTextCommand()
                  }
                }}
                className="flex h-14 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="Type a command or page…"
              />
            </div>
            {commandPreview || commandError ? (
              <div className="border-b border-border/70 bg-sky-soft/40 px-4 py-3">
                {commandPreview ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <CommandPreview
                      intent={commandPreview.intent}
                      confidence={commandPreview.confidence}
                      badges={commandPreview.badges}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={commandPreview.needsConfirmation || isExecutingCommand}
                      onClick={executeTextCommand}
                    >
                      Run
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">{commandError}</p>
                )}
              </div>
            ) : null}
            <div className="sr-only" aria-live="polite">
              {resultCount} command results
            </div>
            <Command.List className="max-h-[420px] overflow-y-auto overflow-x-hidden p-2">
              <Command.Empty className="py-6 text-center text-sm">No results found.</Command.Empty>

            <Command.Group heading="Common commands">
              {DEFAULT_COMMANDS.map((command) => {
                const Icon = command.icon

                return (
                  <Command.Item
                    key={command.id}
                    value={`${command.label} ${command.description}`}
                    onSelect={() => runCommand(() => navigate('/tasks'))}
                    className="relative cursor-pointer touch-manipulation select-none rounded-lg p-0 text-sm outline-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      data-command-action={command.action}
                      onPointerDown={() => runCommand(() => navigate('/tasks'))}
                      onMouseDown={() => runCommand(() => navigate('/tasks'))}
                      onPointerUp={() => runCommand(() => navigate('/tasks'))}
                      onClick={() => runCommand(() => navigate('/tasks'))}
                      className="flex w-full touch-manipulation items-center gap-3 rounded-lg px-3 py-3 text-left"
                    >
                      <span className="rounded-md bg-sun-soft p-2 text-sun-strong">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{command.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{command.description}</span>
                      </span>
                      <KbdChip>{command.shortcut}</KbdChip>
                    </button>
                  </Command.Item>
                )
              })}
            </Command.Group>

            <Command.Group heading="Navigation">
              {routeCommands.map((command) => {
                const Icon = command.icon

                return (
                  <Command.Item
                    key={command.id}
                    value={`${command.label} ${command.description}`}
                    onSelect={() => runCommand(() => navigate(command.route))}
                    className="relative cursor-pointer touch-manipulation select-none rounded-lg p-0 text-sm outline-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      data-command-route={command.route}
                      onPointerDown={() => runCommand(() => navigate(command.route))}
                      onMouseDown={() => runCommand(() => navigate(command.route))}
                      onPointerUp={() => runCommand(() => navigate(command.route))}
                      onClick={() => runCommand(() => navigate(command.route))}
                      className="flex w-full touch-manipulation items-center gap-3 rounded-lg px-3 py-3 text-left"
                    >
                      <span className="rounded-md bg-sky-soft p-2 text-sky">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{command.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{command.description}</span>
                      </span>
                      <KbdChip>{command.shortcut}</KbdChip>
                    </button>
                  </Command.Item>
                )
              })}
            </Command.Group>

            <Command.Group heading="Actions">
              {actionCommands.map((command) => {
                const Icon = command.icon

                return (
                  <Command.Item
                    key={command.id}
                    value={`${command.label} ${command.description}`}
                    onSelect={() => runCommand(toggleTheme)}
                    className="relative cursor-pointer touch-manipulation select-none rounded-lg p-0 text-sm outline-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      data-command-action={command.action}
                      onPointerDown={() => runCommand(toggleTheme)}
                      onMouseDown={() => runCommand(toggleTheme)}
                      onPointerUp={() => runCommand(toggleTheme)}
                      onClick={() => runCommand(toggleTheme)}
                      className="flex w-full touch-manipulation items-center gap-3 rounded-lg px-3 py-3 text-left"
                    >
                      <span className="rounded-md bg-sky-soft p-2 text-sky">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{command.label}</span>
                        <span className="block text-xs text-muted-foreground">{command.description}</span>
                      </span>
                      <KbdChip>{command.shortcut}</KbdChip>
                    </button>
                  </Command.Item>
                )
              })}
            </Command.Group>
            </Command.List>
          </Command>
        </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
