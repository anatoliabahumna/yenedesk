import {
  Dumbbell,
  FileText,
  Inbox,
  LayoutDashboard,
  NotebookPen,
  ListTodo,
  Settings,
  Utensils,
  Wallet,
} from 'lucide-react'

export const appRoutes = [
  {
    title: 'Today',
    description: 'What matters now, quick capture, and your daily signals.',
    path: '/',
    icon: LayoutDashboard,
    module: 'today',
    shortcut: 'T',
  },
  {
    title: 'Tasks',
    description: 'Today, upcoming, done, and all tasks.',
    path: '/tasks',
    icon: ListTodo,
    module: 'tasks',
    shortcut: 'K',
  },
  {
    title: 'Inbox',
    description: 'Review, apply, reject, or edit pending captures.',
    path: '/inbox',
    icon: Inbox,
    module: 'inbox',
    shortcut: 'I',
  },
  {
    title: 'Notes',
    description: 'Capture notes and journals in one place.',
    path: '/notes',
    icon: FileText,
    module: 'notes',
    shortcut: 'N',
  },
  {
    title: 'Finance',
    description: 'Budgets, recurring transactions, imports, and cash flow.',
    path: '/finance',
    icon: Wallet,
    module: 'finance',
    shortcut: 'F',
  },
  {
    title: 'Fitness',
    description: 'Workouts you log.',
    path: '/fitness',
    icon: Dumbbell,
    module: 'fitness',
    shortcut: 'W',
  },
  {
    title: 'Meals',
    description: 'Meals you plan and recipes you save.',
    path: '/meals',
    icon: Utensils,
    module: 'meals',
    shortcut: 'M',
  },
  {
    title: 'Review',
    description: 'Look back at the week and decide what carries forward.',
    path: '/review',
    icon: NotebookPen,
    module: 'review',
    shortcut: 'R',
  },
  {
    title: 'Settings',
    description: 'Workspace, integrations, and security controls.',
    path: '/settings',
    icon: Settings,
    module: 'settings',
    shortcut: 'S',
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
      module: 'today',
      shortcut: 'T',
    }
  )
}
