import {
  FileText,
  Inbox,
  LayoutDashboard,
  NotebookPen,
  ListTodo,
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
    title: 'Tasks',
    description: 'Today, upcoming, done, and all tasks.',
    path: '/tasks',
    icon: ListTodo,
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
    title: 'Finance',
    description: 'Budgets, recurring transactions, imports, and cash flow.',
    path: '/finance',
    icon: Wallet,
  },
  {
    title: 'Logs',
    description: 'Fitness and meals as supporting records.',
    path: '/logs',
    icon: NotebookPen,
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
