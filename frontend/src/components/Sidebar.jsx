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
    if (isMobile && isOpen) setIsOpen(false)
  }, [isMobile, isOpen, location.pathname, setIsOpen])

  useEffect(() => {
    if (!isMobile || !isOpen) return undefined
    const handleEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [isMobile, isOpen, setIsOpen])

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          'flex min-h-14 items-center px-4',
          isMobile && 'border-b border-border/70',
          collapsed && !isMobile ? 'justify-center' : 'justify-between',
        )}
      >
        {!collapsed || isMobile ? (
          <div className="space-y-0.5">
            <span className="block font-display text-lg font-semibold text-foreground">Yene Desk</span>
          </div>
        ) : (
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
        {!isMobile ? (
          <Button
            variant="ghost"
            size="icon"
            className="hidden h-8 w-8 md:flex"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>
        ) : null}
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3" aria-label="Primary">
        {appRoutes.map((item) => {
          const Icon = item.icon
          const isActive = location.pathname === item.path

          return (
            <div key={item.path}>
              <Link
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                title={collapsed && !isMobile ? item.title : undefined}
                className={cn(
                  'group relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-sm font-medium transition-[background-color,color,box-shadow]',
                  isActive ? 'bg-primary/10 text-foreground shadow-sm' : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                  collapsed && !isMobile ? 'justify-center px-2' : '',
                )}
              >
                <Icon
                  className={cn(
                    'h-[18px] w-[18px] shrink-0',
                    isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                  aria-hidden="true"
                />
                {!collapsed || isMobile ? (
                  <span className="truncate">{item.title}</span>
                ) : null}
                {isActive ? (
                  <MotionDiv
                    layoutId="activeTab"
                    className="absolute inset-0 rounded-xl border border-primary/20 bg-primary/5"
                    initial={false}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  />
                ) : null}
              </Link>
            </div>
          )
        })}
      </nav>

      <div className={cn('border-t border-border/70 p-3', collapsed && !isMobile ? 'flex justify-center' : '')}>
        <div className={cn('flex items-center gap-2.5', collapsed && !isMobile ? '' : '')}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted/50 text-muted-foreground">
            <ChevronLeft className="h-3.5 w-3.5 -rotate-45" aria-hidden="true" />
          </div>
          {!collapsed || isMobile ? (
            <div className="flex-1 overflow-hidden">
              <p className="truncate text-xs font-medium text-muted-foreground">Capture • Decide • Review</p>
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
      animate={{ width: collapsed ? 72 : 260 }}
      className="sticky top-0 z-30 hidden h-screen border-r border-border/70 bg-background/75 backdrop-blur-xl md:block"
    >
      <SidebarContent />
    </MotionAside>
  )
}
