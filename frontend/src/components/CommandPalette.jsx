import { useCallback, useEffect, useRef, useState } from 'react'
import { Command } from 'cmdk'
import { useNavigate } from 'react-router-dom'
import { Moon, Search, Sun } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ShortcutsDialog } from '@/components/help/ShortcutsDialog'
import { appRoutes } from '@/lib/routes'
import { useTheme } from './use-theme'

export function CommandPalette({ open, setOpen }) {
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()
  const commandLockRef = useRef(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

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
    }
  }, [navigate, runCommand, toggleTheme])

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
          <Command className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-4 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]]:px-2 [&_[cmdk-input]]:h-14 [&_[cmdk-item]]:rounded-2xl [&_[cmdk-item]]:px-3 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
            <div className="flex items-center border-b border-border/70 px-4" cmdk-input-wrapper="">
              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
              <Command.Input
                className="flex h-14 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="Jump to a page or action…"
              />
            </div>
            <Command.List className="max-h-[420px] overflow-y-auto overflow-x-hidden p-2">
              <Command.Empty className="py-6 text-center text-sm">No results found.</Command.Empty>

            <Command.Group heading="Navigation">
              {appRoutes.map((route) => {
                const Icon = route.icon

                return (
                  <Command.Item
                    key={route.path}
                    onSelect={() => runCommand(() => navigate(route.path))}
                    className="relative cursor-pointer touch-manipulation select-none rounded-2xl p-0 text-sm outline-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      data-command-route={route.path}
                      onPointerDown={() => runCommand(() => navigate(route.path))}
                      onMouseDown={() => runCommand(() => navigate(route.path))}
                      onPointerUp={() => runCommand(() => navigate(route.path))}
                      onClick={() => runCommand(() => navigate(route.path))}
                      className="flex w-full touch-manipulation items-center gap-3 rounded-2xl px-3 py-3 text-left"
                    >
                      <span className="rounded-2xl bg-primary/10 p-2 text-primary">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium">{route.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{route.description}</span>
                      </span>
                    </button>
                  </Command.Item>
                )
              })}
            </Command.Group>

            <Command.Group heading="Actions">
              <Command.Item
                onSelect={() => runCommand(toggleTheme)}
                className="relative cursor-pointer touch-manipulation select-none rounded-2xl p-0 text-sm outline-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
              >
                <button
                  type="button"
                  tabIndex={-1}
                  data-command-action="toggle-theme"
                  onPointerDown={() => runCommand(toggleTheme)}
                  onMouseDown={() => runCommand(toggleTheme)}
                  onPointerUp={() => runCommand(toggleTheme)}
                  onClick={() => runCommand(toggleTheme)}
                  className="flex w-full touch-manipulation items-center gap-3 rounded-2xl px-3 py-3 text-left"
                >
                  <span className="rounded-2xl bg-primary/10 p-2 text-primary">
                    {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </span>
                  <span>
                    <span className="block font-medium">Toggle Theme</span>
                    <span className="block text-xs text-muted-foreground">Switch between light and dark workspace modes.</span>
                  </span>
                </button>
              </Command.Item>
            </Command.Group>
            </Command.List>
          </Command>
        </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
