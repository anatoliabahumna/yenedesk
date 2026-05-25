import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { LogOut, PanelLeftClose, PanelLeftOpen, Search, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { appRoutes } from '@/lib/routes'
import { BrandMark } from '@/components/brand/BrandMark'

function getModuleAccent(module) {
  return `hsl(var(--m-${module || 'today'}))`
}

export function Sidebar({ isOpen, setIsOpen, isMobile, onOpenCommand, onOpenDeskChat, onLogout }) {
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

  const routeByTitle = new Map(appRoutes.map((route) => [route.title, route]))
  const groups = [
    {
      label: 'Workspace',
      routes: ['Today', 'Inbox', 'Tasks', 'Notes', 'Review'].map((title) => routeByTitle.get(title)).filter(Boolean),
    },
    {
      label: 'Modules',
      routes: ['Finance', 'Fitness', 'Meals'].map((title) => routeByTitle.get(title)).filter(Boolean),
    },
  ]
  const settingsRoute = routeByTitle.get('Settings')

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          'flex min-h-14 items-center gap-2.5 px-4',
          isMobile && 'border-b border-border/70',
          collapsed && !isMobile ? 'justify-center' : 'justify-between',
        )}
      >
        {!collapsed || isMobile ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size="xs" title="YeneDesk" />
            <div className="min-w-0 leading-none">
              <span className="block truncate text-[13px] font-semibold text-foreground">YeneDesk</span>
              <span className="block truncate font-data text-[9.5px] tracking-[0.06em] text-muted-foreground">private · local</span>
            </div>
          </div>
        ) : (
          <BrandMark size="xs" title="YeneDesk" />
        )}
        {!isMobile ? (
          <Button
            variant="ghost"
            size="icon"
            className="hidden h-7 w-7 text-muted-foreground md:flex"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {collapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
          </Button>
        ) : null}
      </div>

      <div className={cn('px-3 pb-1', collapsed && !isMobile ? 'px-2' : '')}>
        <button
          type="button"
          onClick={onOpenCommand}
          className={cn(
            'flex w-full items-center gap-2 rounded-[5px] border border-border/70 bg-surface px-2 py-1.5 text-left text-xs text-muted-foreground transition hover:border-border hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            collapsed && !isMobile ? 'justify-center px-0' : '',
          )}
          aria-label="Open command palette"
        >
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!collapsed || isMobile ? (
            <>
              <span className="min-w-0 flex-1 truncate">Find</span>
              <span className="yd-kbd">⌘K</span>
            </>
          ) : null}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-2" aria-label="Primary">
        {groups.map((group) => (
          <div key={group.label} className="mt-3 first:mt-0">
            {!collapsed || isMobile ? (
              <div className="px-[17px] py-1 font-data text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
                {group.label}
              </div>
            ) : null}
            <div className="space-y-0.5">
              {group.routes.map((item) => {
                const Icon = item.icon
                const isActive = location.pathname === item.path
                const moduleAccent = getModuleAccent(item.module)

                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={isActive ? 'page' : undefined}
                    title={collapsed && !isMobile ? item.title : undefined}
                    onClick={() => {
                      if (isMobile) setIsOpen(false)
                    }}
                    style={{
                      '--module-accent': moduleAccent,
                    }}
                    className={cn(
                      'group relative flex items-center gap-2.5 overflow-hidden rounded-md border border-transparent px-2.5 py-1.5 text-[12.5px] font-medium transition-[background-color,border-color,color]',
                      isActive ? 'bg-surface-sunken text-foreground' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                      collapsed && !isMobile ? 'justify-center px-2 py-2' : '',
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        isActive ? 'text-[var(--module-accent)]' : 'text-muted-foreground group-hover:text-foreground',
                      )}
                      aria-hidden="true"
                    />
                    {!collapsed || isMobile ? <span className="truncate">{item.title}</span> : null}
                    {isActive ? (
                      <MotionDiv
                        layoutId="activeTab"
                        className="pointer-events-none absolute inset-y-1 left-0 w-0.5 rounded-full bg-[var(--module-accent)]"
                        initial={false}
                        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                      />
                    ) : null}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={cn('space-y-2 border-t border-border/60 p-3', collapsed && !isMobile ? 'flex flex-col items-center' : '')}>
        {!collapsed || isMobile ? (
          <div className="rounded-md border border-border/70 bg-surface p-2">
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              <span className="text-[11px] font-medium text-foreground">Local</span>
              <span className="ml-auto font-data text-[9.5px] text-muted-foreground">ready</span>
            </div>
            <div className="mt-1 font-data text-[9.5px] tracking-[0.04em] text-muted-foreground">
              private workspace
            </div>
          </div>
        ) : null}
        <div className={cn('flex items-center gap-1.5', collapsed && !isMobile ? 'flex-col' : '')}>
          {onOpenDeskChat ? (
            <Button
              type="button"
              variant="ghost"
              size={collapsed && !isMobile ? 'icon' : 'sm'}
              className={cn('h-8 text-muted-foreground hover:text-foreground', collapsed && !isMobile ? 'w-8' : 'flex-1 justify-start')}
              onClick={onOpenDeskChat}
              aria-label="Open Desk Chat"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {!collapsed || isMobile ? 'Ask' : null}
            </Button>
          ) : null}
          {settingsRoute ? (
            <Link
              to={settingsRoute.path}
              aria-current={location.pathname === settingsRoute.path ? 'page' : undefined}
              title={collapsed && !isMobile ? settingsRoute.title : undefined}
              onClick={() => {
                if (isMobile) setIsOpen(false)
              }}
              style={{ '--module-accent': getModuleAccent(settingsRoute.module) }}
              className={cn(
                'group relative flex h-8 items-center gap-2 rounded-md px-2 text-[12.5px] font-medium text-muted-foreground hover:bg-surface hover:text-foreground',
                location.pathname === settingsRoute.path && 'bg-surface-sunken text-foreground',
                collapsed && !isMobile ? 'w-8 justify-center px-0' : 'flex-1',
              )}
            >
              <settingsRoute.icon className="h-3.5 w-3.5" aria-hidden="true" />
              {!collapsed || isMobile ? <span>Settings</span> : null}
            </Link>
          ) : null}
          {onLogout ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
              onClick={onLogout}
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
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
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border/70 bg-surface-muted/95 [box-shadow:var(--shadow-pop)]"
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
      animate={{ width: collapsed ? 72 : 196 }}
      className="sticky top-0 z-30 hidden h-screen border-r border-border/70 bg-surface-muted md:block"
    >
      <SidebarContent />
    </MotionAside>
  )
}
