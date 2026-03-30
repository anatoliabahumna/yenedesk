import {
  Cpu,
  Dumbbell,
  FileText,
  LayoutDashboard,
  Settings,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'

export const appRoutes = [
  {
    title: 'Dashboard',
    description: 'Overview of tasks, notes, and daily progress.',
    path: '/',
    icon: LayoutDashboard,
  },
  {
    title: 'Notes',
    description: 'Capture, search, and organize your notes.',
    path: '/notes',
    icon: FileText,
  },
  {
    title: 'Finance',
    description: 'Track categories, transactions, and cash flow.',
    path: '/finance',
    icon: Wallet,
  },
  {
    title: 'Fitness',
    description: 'Log activity and review workout history.',
    path: '/fitness',
    icon: Dumbbell,
  },
  {
    title: 'Meals',
    description: 'Manage meal plans and recipe references.',
    path: '/meals',
    icon: UtensilsCrossed,
  },
  {
    title: 'PC Builder',
    description: 'Plan parts, purchases, and build status.',
    path: '/pc',
    icon: Cpu,
  },
  {
    title: 'Settings',
    description: 'Adjust display preferences and workspace controls.',
    path: '/settings',
    icon: Settings,
  },
]

export function getRouteMeta(pathname) {
  const normalizedPath =
    pathname !== '/' && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname

  return (
    appRoutes.find((route) => route.path === normalizedPath) ?? {
      title: 'Workspace',
      description: 'Manage your personal operating system.',
      path: normalizedPath,
      icon: LayoutDashboard,
    }
  )
}
