import { useLocation, useOutlet } from 'react-router-dom'
import { Menu, Search, Sparkles } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Button } from './ui/button'
import { useToast } from './ui/use-toast'
import { useAuth } from './AuthProvider'
import { appRoutes } from '@/lib/routes'
import { DeskChatProvider } from '@/contexts/DeskChatContext'
import { useDeskChatContext } from '@/contexts/deskChatContextValue'

const CommandPalette = lazy(() => import('./CommandPalette').then((module) => ({ default: module.CommandPalette })))
const DeskChatDrawer = lazy(() => import('./DeskChatDrawer').then((module) => ({ default: module.DeskChatDrawer })))
const ShortcutsDialog = lazy(() => import('./help/ShortcutsDialog').then((module) => ({ default: module.ShortcutsDialog })))

export class ShellLazyBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, errorInfo) {
    console.error(`${this.props.label} failed to load`, {
      componentStack: errorInfo.componentStack,
      error,
    })
  }

  componentDidUpdate(previousProps) {
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-md border border-border bg-surface p-4 text-sm shadow-lg" role="alert">
          <p className="font-semibold text-foreground">{this.props.label} failed to load</p>
          <p className="mt-1 text-muted-foreground">Reload the app to fetch the latest interface files.</p>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={this.props.onDismiss}>
              Dismiss
            </Button>
            <Button type="button" size="sm" onClick={() => window.location.reload()}>
              Reload app
            </Button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

function LayoutContent() {
  const location = useLocation()
  const outlet = useOutlet()
  const navigate = useNavigate()
  const [isSidebarOpen, setSidebarOpen] = useState(false)
  const [isCommandOpen, setCommandOpen] = useState(false)
  const [shouldRenderCommandPalette, setShouldRenderCommandPalette] = useState(false)
  const [isShortcutsOpen, setShortcutsOpen] = useState(false)
  const [shouldRenderShortcuts, setShouldRenderShortcuts] = useState(false)
  const { isOpen: isDeskChatOpen, setIsOpen: setDeskChatOpen } = useDeskChatContext()
  const [shouldRenderDeskChat, setShouldRenderDeskChat] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const goKeyRef = useRef(null)
  const goKeyTimerRef = useRef(null)
  const { toast } = useToast()
  const { logout } = useAuth()
  const isDeskSurface = ['/', '/inbox', '/tasks'].includes(location.pathname)
  const currentRoute = appRoutes.find((route) => route.path === location.pathname)

  useEffect(() => {
    if (isCommandOpen) setShouldRenderCommandPalette(true)
  }, [isCommandOpen])

  useEffect(() => {
    if (isShortcutsOpen) setShouldRenderShortcuts(true)
  }, [isShortcutsOpen])

  useEffect(() => {
    if (isDeskChatOpen) setShouldRenderDeskChat(true)
  }, [isDeskChatOpen])

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768)
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  useEffect(() => {
    const handleGlobalShortcuts = (event) => {
      const isEditableTarget = (target) =>
        target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')

      const key = event.key.toLowerCase()
      const hasBlockingShellModal = isShortcutsOpen || isDeskChatOpen
      if (key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        if (!hasBlockingShellModal) {
          setCommandOpen((prev) => !prev)
        }
        return
      }

      if (isEditableTarget(event.target)) return

      if (key === '?' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        if (!isCommandOpen && !hasBlockingShellModal) {
          setShortcutsOpen(true)
        }
        return
      }

      if (key === 'a' && (event.metaKey || event.ctrlKey) && event.shiftKey) {
        event.preventDefault()
        if (isDeskChatOpen || (!isCommandOpen && !isShortcutsOpen)) {
          setDeskChatOpen((prev) => !prev)
        }
      }
    }

    document.addEventListener('keydown', handleGlobalShortcuts)
    return () => document.removeEventListener('keydown', handleGlobalShortcuts)
  }, [isCommandOpen, isDeskChatOpen, isShortcutsOpen, setDeskChatOpen])

  useEffect(() => {
    const isEditableTarget = (target) =>
      target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')

    const handleGoNavigation = (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isEditableTarget(event.target)) return

      const key = event.key.toLowerCase()

      if (goKeyRef.current === 'g') {
        const destination = appRoutes.find((route) => route.shortcut?.toLowerCase() === key)
        goKeyRef.current = null
        window.clearTimeout(goKeyTimerRef.current)

        if (destination) {
          event.preventDefault()
          navigate(destination.path)
        }
        return
      }

      if (key === 'g') {
        goKeyRef.current = 'g'
        window.clearTimeout(goKeyTimerRef.current)
        goKeyTimerRef.current = window.setTimeout(() => {
          goKeyRef.current = null
        }, 1200)
      }
    }

    document.addEventListener('keydown', handleGoNavigation)
    return () => {
      document.removeEventListener('keydown', handleGoNavigation)
      window.clearTimeout(goKeyTimerRef.current)
    }
  }, [navigate])

  const handleLogout = async () => {
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (error) {
      toast.error('Sign out failed', error.message)
    }
  }

  const dismissCommandPalette = () => {
    setCommandOpen(false)
    setShouldRenderCommandPalette(false)
  }

  const dismissShortcuts = () => {
    setShortcutsOpen(false)
    setShouldRenderShortcuts(false)
  }

  const dismissDeskChat = () => {
    setDeskChatOpen(false)
    setShouldRenderDeskChat(false)
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar
        isOpen={isSidebarOpen}
        setIsOpen={setSidebarOpen}
        isMobile={isMobile}
        onOpenCommand={() => setCommandOpen(true)}
        onOpenDeskChat={() => setDeskChatOpen(true)}
        onLogout={handleLogout}
      />

      {shouldRenderCommandPalette ? (
        <ShellLazyBoundary label="Command palette" resetKey={isCommandOpen} onDismiss={dismissCommandPalette}>
          <Suspense fallback={null}>
            <CommandPalette open={isCommandOpen} setOpen={setCommandOpen} />
          </Suspense>
        </ShellLazyBoundary>
      ) : null}

      {shouldRenderShortcuts ? (
        <ShellLazyBoundary label="Keyboard shortcuts" resetKey={isShortcutsOpen} onDismiss={dismissShortcuts}>
          <Suspense fallback={null}>
            <ShortcutsDialog open={isShortcutsOpen} onOpenChange={setShortcutsOpen} />
          </Suspense>
        </ShellLazyBoundary>
      ) : null}

      {shouldRenderDeskChat ? (
        <ShellLazyBoundary label="Desk Chat" resetKey={isDeskChatOpen} onDismiss={dismissDeskChat}>
          <Suspense fallback={null}>
            <DeskChatDrawer open={isDeskChatOpen} onOpenChange={setDeskChatOpen} />
          </Suspense>
        </ShellLazyBoundary>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-xl md:hidden">
          <div className="safe-px flex min-h-14 items-center gap-3 py-2">
            {isMobile ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarOpen(true)}
                className="-ml-2 h-9 w-9"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
            ) : null}

            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-sm font-semibold text-foreground">{currentRoute?.title || 'YeneDesk'}</div>
              <div className="truncate yd-meta">private workspace</div>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-primary md:hidden"
                onClick={() => setDeskChatOpen(true)}
                aria-label="Open Desk Chat"
              >
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </Button>

              <div className="relative hidden md:block">
                <Button
                  variant="outline"
                  className="h-9 w-64 justify-start rounded-full border-sky/25 bg-sky-soft/70 text-sm text-muted-foreground hover:bg-sky-soft hover:text-foreground"
                  onClick={() => setCommandOpen(true)}
                  aria-label="Open command palette"
                >
                  <Search className="mr-2 h-3.5 w-3.5 text-sky" aria-hidden="true" />
                  Search…
                  <kbd className="pointer-events-none absolute right-1.5 top-1.5 hidden h-6 select-none items-center gap-1 rounded-full border border-sky/20 bg-surface px-2 yd-meta text-foreground sm:flex">
                    <span className="text-xs">⌘</span>K
                  </kbd>
                </Button>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 md:hidden"
                onClick={() => setCommandOpen(true)}
                aria-label="Open command palette"
              >
                <Search className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 overflow-auto">
          <div className={isDeskSurface ? 'min-h-full' : 'safe-px py-4 md:py-6'}>
            <div key={location.pathname} className={isDeskSurface ? 'min-h-full' : 'mx-auto max-w-7xl'}>
              {outlet}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

export default function Layout() {
  return (
    <DeskChatProvider>
      <LayoutContent />
    </DeskChatProvider>
  )
}
