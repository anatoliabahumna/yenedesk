import { Outlet, useLocation } from 'react-router-dom'
import { Menu, Moon, Search, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Sidebar } from './Sidebar'
import { CommandPalette } from './CommandPalette'
import { Button } from './ui/button'
import { getRouteMeta } from '@/lib/routes'
import { useTheme } from './use-theme'

export default function Layout() {
  const location = useLocation()
  const MotionDiv = motion.div
  const [isSidebarOpen, setSidebarOpen] = useState(false)
  const [isCommandOpen, setCommandOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const { theme, toggleTheme } = useTheme()
  const prefersReducedMotion = useReducedMotion()
  const routeMeta = getRouteMeta(location.pathname)

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768)
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  return (
    <div className="flex min-h-screen bg-transparent text-foreground">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setSidebarOpen} isMobile={isMobile} />

      <CommandPalette open={isCommandOpen} setOpen={setCommandOpen} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-xl">
          <div className="safe-px flex min-h-16 items-center gap-4 py-3">
            {isMobile ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarOpen(true)}
                className="-ml-2"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </Button>
            ) : null}

            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-semibold text-foreground">{routeMeta.title}</p>
              <p className="hidden truncate text-sm text-muted-foreground md:block">{routeMeta.description}</p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative hidden md:block">
                <Button
                  variant="outline"
                  className="h-11 w-72 justify-start rounded-full bg-background/80 text-sm text-muted-foreground"
                  onClick={() => setCommandOpen(true)}
                >
                  <Search className="mr-2 h-4 w-4" aria-hidden="true" />
                  Search workspace…
                  <kbd className="pointer-events-none absolute right-1.5 top-1.5 hidden h-6 select-none items-center gap-1 rounded-full border border-border bg-muted px-2 font-mono text-[10px] font-medium text-foreground sm:flex">
                    <span className="text-xs">⌘</span>K
                  </kbd>
                </Button>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setCommandOpen(true)}
                className="md:hidden"
                aria-label="Open command palette"
              >
                <Search className="h-5 w-5" />
              </Button>
              <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
                {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </Button>
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 overflow-auto">
          <div className="safe-px py-4 md:py-8">
            <AnimatePresence mode="wait">
              <MotionDiv
                key={location.pathname}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -10 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                className="mx-auto max-w-7xl"
              >
                <Outlet />
              </MotionDiv>
            </AnimatePresence>
          </div>
        </main>
      </div>
    </div>
  )
}
