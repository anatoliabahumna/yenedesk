import { useLocation, useOutlet } from 'react-router-dom'
import { LogOut, Menu, Search, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { CommandPalette } from './CommandPalette'
import { DeskChatDrawer } from './DeskChatDrawer'
import { Button } from './ui/button'
import { useToast } from './ui/use-toast'
import { useAuth } from './AuthProvider'
import { appRoutes } from '@/lib/routes'
import { DeskChatProvider, useDeskChatContext } from '@/contexts/DeskChatContext'

const MotionDiv = motion.div

function LayoutContent() {
  const location = useLocation()
  const outlet = useOutlet()
  const navigate = useNavigate()
  const [isSidebarOpen, setSidebarOpen] = useState(false)
  const [isCommandOpen, setCommandOpen] = useState(false)
  const { isOpen: isDeskChatOpen, setIsOpen: setDeskChatOpen } = useDeskChatContext()
  const [isMobile, setIsMobile] = useState(false)
  const goKeyRef = useRef(null)
  const goKeyTimerRef = useRef(null)
  const { toast } = useToast()
  const { logout } = useAuth()
  const prefersReducedMotion = useReducedMotion()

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

      if (isEditableTarget(event.target)) return

      const key = event.key.toLowerCase()
      if (key === 'a' && (event.metaKey || event.ctrlKey) && event.shiftKey) {
        event.preventDefault()
        setDeskChatOpen((prev) => !prev)
      }
    }

    document.addEventListener('keydown', handleGlobalShortcuts)
    return () => document.removeEventListener('keydown', handleGlobalShortcuts)
  }, [setDeskChatOpen])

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

  return (
    <div className="flex min-h-screen bg-transparent text-foreground">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setSidebarOpen} isMobile={isMobile} />

      <CommandPalette open={isCommandOpen} setOpen={setCommandOpen} />
      
      <DeskChatDrawer open={isDeskChatOpen} onOpenChange={setDeskChatOpen} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-xl">
          <div className="safe-px flex min-h-14 items-center gap-3 py-2">
            {isMobile ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarOpen(true)}
                className="-ml-2 h-9 w-9"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </Button>
            ) : null}

            <div className="min-w-0 flex-1" />

            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                className="h-9 gap-1.5 border-primary/20 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary-foreground hidden md:inline-flex rounded-full text-xs font-medium"
                onClick={() => setDeskChatOpen(true)}
                aria-label="Open Desk Chat"
              >
                <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
                Desk Chat
                <kbd className="pointer-events-none hidden h-5 select-none items-center gap-0.5 rounded border border-primary/20 bg-background px-1.5 font-mono text-[9px] font-medium text-foreground sm:flex">
                  <span>⇧⌘</span>A
                </kbd>
              </Button>

              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-primary md:hidden"
                onClick={() => setDeskChatOpen(true)}
                aria-label="Open Desk Chat"
              >
                <Sparkles className="h-5 w-5" />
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
                  <kbd className="pointer-events-none absolute right-1.5 top-1.5 hidden h-6 select-none items-center gap-1 rounded-full border border-sky/20 bg-surface px-2 font-mono text-[10px] font-medium text-foreground sm:flex">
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
                <Search className="h-5 w-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={async () => {
                  try {
                    await logout()
                    navigate('/login', { replace: true })
                  } catch (error) {
                    toast.error('Sign out failed', error.message)
                  }
                }}
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 overflow-auto">
          <div className="safe-px py-4 md:py-6">
            <AnimatePresence mode="wait" initial={false}>
              <MotionDiv
                key={location.pathname}
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.12 }}
                className="mx-auto max-w-7xl"
              >
                {outlet}
              </MotionDiv>
            </AnimatePresence>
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
