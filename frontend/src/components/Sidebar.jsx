import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { ChevronLeft, PanelLeftClose, PanelLeftOpen, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { appRoutes } from '@/lib/routes'

export function Sidebar({ isOpen, setIsOpen, isMobile }) {
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const MotionDiv = motion.div
  const MotionAside = motion.aside

  useEffect(() => {
    if (isMobile && isOpen) {
      setIsOpen(false)
    }
  }, [isMobile, isOpen, location.pathname, setIsOpen])

  useEffect(() => {
    if (!isMobile || !isOpen) return undefined

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [isMobile, isOpen, setIsOpen])

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          'flex h-16 items-center border-b border-border/70 px-4',
          collapsed && !isMobile ? 'justify-center' : 'justify-between',
        )}
      >
        {!collapsed || isMobile ? (
          <div className="space-y-0.5">
            <span className="block font-display text-xl font-semibold text-foreground">Yene Desk</span>
            <span className="block text-xs uppercase tracking-[0.18em] text-muted-foreground">Personal Workspace</span>
          </div>
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
        )}
        {!isMobile ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((currentState) => !currentState)}
            className="hidden md:flex"
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>
        ) : null}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary">
        {appRoutes.map((item) => {
          const Icon = item.icon
          const isActive = location.pathname === item.path

          return (
            <div key={item.path}>
              <Link
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'group relative flex items-center gap-3 overflow-hidden rounded-2xl px-3 py-3 text-sm font-medium transition-[background-color,color,box-shadow]',
                  isActive ? 'bg-primary/10 text-foreground shadow-sm' : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                  collapsed && !isMobile ? 'justify-center px-2' : '',
                )}
              >
                <Icon
                  className={cn(
                    'h-5 w-5 shrink-0',
                    isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                  aria-hidden="true"
                />
                {!collapsed || isMobile ? (
                  <div className="min-w-0">
                    <span className="block truncate">{item.title}</span>
                    <span className="block truncate text-xs font-normal text-muted-foreground">{item.description}</span>
                  </div>
                ) : null}
                {isActive ? (
                  <MotionDiv
                    layoutId="activeTab"
                    className="absolute inset-0 rounded-2xl border border-primary/20 bg-primary/5"
                    initial={false}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  />
                ) : null}
              </Link>
            </div>
          )
        })}
      </nav>

      <div className="border-t border-border/70 p-4">
        <div className={cn('flex items-center gap-3', collapsed && !isMobile ? 'justify-center' : '')}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <ChevronLeft className="h-4 w-4 -rotate-45" aria-hidden="true" />
          </div>
          {!collapsed || isMobile ? (
            <div className="flex-1 overflow-hidden">
              <p className="truncate text-sm font-medium text-foreground">Local Workspace</p>
              <p className="truncate text-xs text-muted-foreground">Stored on this device</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )

  if (isMobile) {
    return (
      <AnimatePresence>
        {isOpen ? (
          <>
            <MotionDiv
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm"
            />
            <MotionAside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border/70 bg-background/95 shadow-2xl"
            >
              <SidebarContent />
            </MotionAside>
          </>
        ) : null}
      </AnimatePresence>
    )
  }

  return (
    <MotionAside
      animate={{ width: collapsed ? 80 : 304 }}
      className="sticky top-0 z-30 hidden h-screen border-r border-border/70 bg-background/75 backdrop-blur-xl md:block"
    >
      <SidebarContent />
    </MotionAside>
  )
}
