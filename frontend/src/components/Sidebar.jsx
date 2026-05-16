import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { appRoutes } from '@/lib/routes'
import { BrandMark } from '@/components/brand/BrandMark'

function getModuleAccent(module) {
  return `hsl(var(--m-${module || 'today'}))`
}

export function Sidebar({ isOpen, setIsOpen, isMobile }) {
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const MotionDiv = motion.div
  const MotionAside = motion.aside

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
          'flex min-h-14 items-center gap-3 px-4',
          isMobile && 'border-b border-border/70',
          collapsed && !isMobile ? 'justify-center' : 'justify-between',
        )}
      >
        {!collapsed || isMobile ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size="sm" title="YeneDesk" />
            <span className="block truncate font-display text-lg font-semibold text-foreground">YeneDesk</span>
          </div>
        ) : (
          <BrandMark size="sm" title="YeneDesk" />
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
          const moduleAccent = getModuleAccent(item.module)

          return (
            <div key={item.path}>
              <Link
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                title={collapsed && !isMobile ? item.title : undefined}
                onClick={() => {
                  if (isMobile) setIsOpen(false)
                }}
                style={{
                  '--module-accent': moduleAccent,
                  ...(isActive
                    ? {
                        backgroundColor: 'color-mix(in srgb, var(--module-accent) 12%, transparent)',
                        borderColor: 'color-mix(in srgb, var(--module-accent) 28%, transparent)',
                      }
                    : {}),
                }}
                className={cn(
                  'group relative flex items-center gap-3 overflow-hidden rounded-md border border-transparent px-3 py-2 text-sm font-medium transition-[background-color,border-color,color,box-shadow]',
                  isActive ? 'text-foreground [box-shadow:var(--shadow-card)]' : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                  collapsed && !isMobile ? 'justify-center px-2' : '',
                )}
              >
                <Icon
                  className={cn(
                    'h-[18px] w-[18px] shrink-0',
                    isActive ? 'text-[var(--module-accent)]' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                  aria-hidden="true"
                />
                {!collapsed || isMobile ? (
                  <span className="truncate">{item.title}</span>
                ) : null}
                {isActive ? (
                  <MotionDiv
                    layoutId="activeTab"
                    className="pointer-events-none absolute inset-y-1 left-0 w-0.5 rounded-full bg-[var(--module-accent)]"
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
          {!collapsed || isMobile ? (
            <div className="flex-1 overflow-hidden">
              <p className="truncate text-xs font-medium text-muted-foreground">Paper command workshop</p>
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
              className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm"
            />
            <MotionAside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border/70 bg-surface/95 [box-shadow:var(--shadow-pop)]"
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
      className="sticky top-0 z-30 hidden h-screen border-r border-border/70 bg-surface/75 backdrop-blur-xl md:block"
    >
      <SidebarContent />
    </MotionAside>
  )
}
