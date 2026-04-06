import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { ToastProvider } from './components/ui/toast'
import Layout from './components/Layout'
import { AuthProvider, useAuth } from './components/AuthProvider'
import Home from './pages/Home'
import Login from './pages/Login'
import Settings from './pages/Settings'
const Notes = lazy(() => import('./modules/Notes'))
const Finance = lazy(() => import('./modules/Finance'))
const Fitness = lazy(() => import('./modules/Fitness'))
const Meals = lazy(() => import('./modules/Meals'))
const PCBuilder = lazy(() => import('./modules/PCBuilder'))

function RequireAuth() {
  const { status, isAuthenticated } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground">Loading…</div>
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Layout />
}

function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground">Loading…</div>}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route element={<RequireAuth />}>
                <Route path="/" element={<Home />} />
                <Route path="/notes" element={<Notes />} />
                <Route path="/finance" element={<Finance />} />
                <Route path="/fitness" element={<Fitness />} />
                <Route path="/meals" element={<Meals />} />
                <Route path="/pc" element={<PCBuilder />} />
                <Route path="/settings" element={<Settings />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}

export default App
