import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { LogOut, PanelLeftClose, PanelLeftOpen, Search, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useEffect, useRef, useState } from 'react'
import { appRoutes } from '@/lib/routes'
import { BrandMark } from '@/components/brand/BrandMark'
import { publicFeatureEnabled } from '@/lib/runtime-config'

function getModuleAccent(module) {
  return `hsl(var(--m-${module || 'today'}))`
}

function getFocusableElements(container) {
  if (!container) return []
  return Array.from(container.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter((element) => element instanceof HTMLElement && element.getAttribute('aria-hidden') !== 'true')
}

export function Sidebar({ isOpen, setIsOpen, isMobile, onOpenCommand, onOpenDeskChat, onLogout }) {
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const mobileDrawerRef = useRef(null)
  const previouslyFocusedRef = useRef(null)

  useEffect(() => {
    if (!isMobile || !isOpen) return undefined
    previouslyFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    window.requestAnimationFrame(() => {
      const firstAction = getFocusableElements(mobileDrawerRef.current)[0]
      ;(firstAction || mobileDrawerRef.current)?.focus()
    })

    const handleEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false)
    }

    window.addEventListener('keydown', handleEscape)
    return () => {
      window.removeEventListener('keydown', handleEscape)
      previouslyFocusedRef.current?.focus?.()
    }
  }, [isMobile, isOpen, setIsOpen])

  const handleMobileDrawerKeyDown = (event) => {
    if (event.key !== 'Tab') return

    const focusable = getFocusableElements(event.currentTarget)

    if (!focusable.length) {
      event.preventDefault()
      return
    }

    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const activeElement = document.activeElement

    if (event.shiftKey && (activeElement === first || activeElement === event.currentTarget)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (activeElement === last || activeElement === event.currentTarget)) {
      event.preventDefault()
      first.focus()
    }
  }

  const routeByTitle = new Map(appRoutes.map((route) => [route.title, route]))
  const isCloudBeta = !publicFeatureEnabled('recurrence', true) || !publicFeatureEnabled('weather', true)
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
              <span className="block truncate text-sm font-semibold text-foreground">YeneDesk</span>
              <span className="block truncate yd-meta">{isCloudBeta ? 'private · cloud beta' : 'private workspace'}</span>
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
            {collapsed ? <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" /> : <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />}
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-muted-foreground"
            onClick={() => setIsOpen(false)}
            aria-label="Close navigation"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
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
              <div className="px-[17px] py-1 yd-eyebrow">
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
                      'group relative flex items-center gap-2.5 overflow-hidden rounded-md border border-transparent px-2.5 py-1.5 text-xs font-medium transition-[background-color,border-color,color]',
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
                      <span
                        className="pointer-events-none absolute inset-y-1 left-0 w-0.5 rounded-full bg-[var(--module-accent)]"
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
              <span className="text-xs font-medium text-foreground">{isCloudBeta ? 'Cloud beta' : 'Local'}</span>
              <span className="ml-auto yd-meta">ready</span>
            </div>
            <div className="mt-1 yd-meta">
              {isCloudBeta ? 'private cloud workspace' : 'private workspace'}
            </div>
          </div>
        ) : null}
        <div
          className={cn(
            'grid w-full min-w-0 items-center gap-1.5',
            collapsed && !isMobile ? 'grid-cols-1 justify-items-center' : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem]',
          )}
        >
          {onOpenDeskChat ? (
            <Button
              type="button"
              variant="ghost"
              size={collapsed && !isMobile ? 'icon' : 'sm'}
              className={cn('h-8 min-w-0 overflow-hidden text-muted-foreground hover:text-foreground', collapsed && !isMobile ? 'w-8' : 'w-full justify-start')}
              onClick={onOpenDeskChat}
              aria-label="Open Desk Chat"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {!collapsed || isMobile ? <span className="truncate">Ask</span> : null}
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
                'group relative flex h-8 min-w-0 items-center gap-2 overflow-hidden rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-surface hover:text-foreground',
                location.pathname === settingsRoute.path && 'bg-surface-sunken text-foreground',
                collapsed && !isMobile ? 'w-8 justify-center px-0' : 'w-full',
              )}
            >
              <settingsRoute.icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {!collapsed || isMobile ? <span className="truncate">Settings</span> : null}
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
    if (!isOpen) return null

    return (
      <>
        <div
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm"
        />
        <aside
          ref={mobileDrawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          tabIndex={-1}
          onKeyDown={handleMobileDrawerKeyDown}
          className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border/70 bg-surface-muted/95 [box-shadow:var(--shadow-pop)]"
        >
          <SidebarContent />
        </aside>
      </>
    )
  }

  return (
    <aside
      className={cn(
        'sticky top-0 z-30 hidden h-screen border-r border-border/70 bg-surface-muted transition-[width] duration-150 ease-out md:block motion-reduce:transition-none',
        collapsed ? 'w-[72px]' : 'w-[196px]',
      )}
    >
      <SidebarContent />
    </aside>
  )
}
