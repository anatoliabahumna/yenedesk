import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { ToastProvider } from './components/ui/toast'
import Layout from './components/Layout'
import { AuthProvider, useAuth } from './components/AuthProvider'
import Home from './pages/Home'
import Inbox from './pages/Inbox'
import Login from './pages/Login'
import Logs from './pages/Logs'
import Review from './pages/Review'
import Settings from './pages/Settings'
const Notes = lazy(() => import('./modules/Notes'))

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
                <Route path="/inbox" element={<Inbox />} />
                <Route path="/notes" element={<Notes />} />
                <Route path="/review" element={<Review />} />
                <Route path="/logs" element={<Logs />} />
                <Route path="/finance" element={<Navigate to="/logs?tab=money" replace />} />
                <Route path="/fitness" element={<Navigate to="/logs?tab=fitness" replace />} />
                <Route path="/meals" element={<Navigate to="/logs?tab=meals" replace />} />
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
