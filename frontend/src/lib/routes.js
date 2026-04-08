import {
  FileText,
  Inbox,
  LayoutDashboard,
  NotebookPen,
  Settings,
  Wallet,
} from 'lucide-react'

export const appRoutes = [
  {
    title: 'Today',
    description: 'What matters now, quick capture, and your daily signals.',
    path: '/',
    icon: LayoutDashboard,
  },
  {
    title: 'Inbox',
    description: 'Review, confirm, or cancel pending captures.',
    path: '/inbox',
    icon: Inbox,
  },
  {
    title: 'Notes',
    description: 'Capture notes and journals in one place.',
    path: '/notes',
    icon: FileText,
  },
  {
    title: 'Review',
    description: 'Look back at the week and decide what carries forward.',
    path: '/review',
    icon: NotebookPen,
  },
  {
    title: 'Logs',
    description: 'Money, fitness, and meals as supporting records.',
    path: '/logs',
    icon: Wallet,
  },
  {
    title: 'Settings',
    description: 'Workspace, integrations, and security controls.',
    path: '/settings',
    icon: Settings,
  },
]

export function getRouteMeta(pathname) {
  const normalizedPath =
    pathname !== '/' && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname

  return (
    appRoutes.find((route) => route.path === normalizedPath) ?? {
      title: 'Today',
      description: 'Capture, decide, and review from one private system.',
      path: normalizedPath,
      icon: LayoutDashboard,
    }
  )
}
