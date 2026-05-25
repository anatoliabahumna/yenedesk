import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Suspense, lazy } from 'react'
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

function RequireAuth() {
  const { status, isAuthenticated, error } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground">Loading…</div>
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

function App() {
  return (
    <QueryProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground">Loading…</div>}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route element={<RequireAuth />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/inbox" element={<Inbox />} />
                  <Route path="/tasks" element={<Tasks />} />
                  <Route path="/notes" element={<Notes />} />
                  <Route path="/finance" element={<Finance />} />
                  <Route path="/fitness" element={<Fitness />} />
                  <Route path="/meals" element={<Meals />} />
                  <Route path="/review" element={<Review />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryProvider>
  )
}

export default App
