import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Component, Suspense, lazy } from 'react'
import { ToastProvider } from './components/ui/toast'
import Layout from './components/Layout'
import { AuthProvider, useAuth } from './components/AuthProvider'
import { QueryProvider } from './lib/query'
const Home = lazy(() => import('./pages/Home'))
const Inbox = lazy(() => import('./pages/Inbox'))
const Login = lazy(() => import('./pages/Login'))
const Review = lazy(() => import('./pages/Review'))
const Settings = lazy(() => import('./pages/Settings'))
const Notes = lazy(() => import('./modules/Notes'))
const Tasks = lazy(() => import('./modules/Tasks'))
const Finance = lazy(() => import('./modules/Finance'))
const Fitness = lazy(() => import('./modules/Fitness'))
const Meals = lazy(() => import('./modules/Meals'))

function AppLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground" role="status" aria-live="polite">
      Loading…
    </div>
  )
}

export function RouteErrorFallback({ onRetry = () => window.location.reload() }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-background p-6 text-center text-foreground">
      <div role="alert" className="max-w-md rounded-md border border-border bg-surface p-6 shadow-sm">
        <p className="font-data text-xs uppercase text-muted-foreground">Load error</p>
        <h1 className="mt-2 text-lg font-semibold text-foreground">Page failed to load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong while opening this page. Reload the app, or go home and try again.
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onClick={onRetry}
          >
            Reload app
          </button>
          <a
            href="/"
            className="inline-flex min-h-10 items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-semibold text-foreground transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  )
}

export class RouteErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Route render failed', {
      componentStack: errorInfo.componentStack,
      error,
      route: this.props.routePath,
    })
  }

  componentDidUpdate(previousProps) {
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  render() {
    if (this.state.error) {
      return <RouteErrorFallback />
    }

    return this.props.children
  }
}

function RequireAuth() {
  const { status, isAuthenticated, error } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <AppLoading />
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div role="alert" className="max-w-md rounded-md border border-border bg-surface p-5">
          <h1 className="text-base font-semibold text-foreground">Session check failed</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error?.message || 'Try again after the backend is reachable.'}</p>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Layout />
}

function NotFound() {
  return (
    <div role="alert" className="rounded-md border border-border bg-surface p-6">
      <h1 className="text-base font-semibold text-foreground">Page not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">This route does not exist in YeneDesk.</p>
    </div>
  )
}

function RouteBoundary({ children }) {
  const location = useLocation()
  const resetKey = `${location.key}:${location.pathname}${location.search}${location.hash}`

  return (
    <RouteErrorBoundary resetKey={resetKey} routePath={location.pathname}>
      {children}
    </RouteErrorBoundary>
  )
}

function AppRoutes() {
  return (
    <Suspense fallback={<AppLoading />}>
      <Routes>
        <Route path="/login" element={<RouteBoundary><Login /></RouteBoundary>} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={<RouteBoundary><Home /></RouteBoundary>} />
          <Route path="/inbox" element={<RouteBoundary><Inbox /></RouteBoundary>} />
          <Route path="/tasks" element={<RouteBoundary><Tasks /></RouteBoundary>} />
          <Route path="/notes" element={<RouteBoundary><Notes /></RouteBoundary>} />
          <Route path="/finance" element={<RouteBoundary><Finance /></RouteBoundary>} />
          <Route path="/fitness" element={<RouteBoundary><Fitness /></RouteBoundary>} />
          <Route path="/meals" element={<RouteBoundary><Meals /></RouteBoundary>} />
          <Route path="/review" element={<RouteBoundary><Review /></RouteBoundary>} />
          <Route path="/settings" element={<RouteBoundary><Settings /></RouteBoundary>} />
          <Route path="*" element={<RouteBoundary><NotFound /></RouteBoundary>} />
        </Route>
      </Routes>
    </Suspense>
  )
}

function App() {
  return (
    <QueryProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryProvider>
  )
}

export default App
