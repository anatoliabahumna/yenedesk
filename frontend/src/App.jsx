import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { ToastProvider } from './components/ui/toast'
import Layout from './components/Layout'
import Home from './pages/Home'
import Settings from './pages/Settings'
const Notes = lazy(() => import('./modules/Notes'))
const Finance = lazy(() => import('./modules/Finance'))
const Fitness = lazy(() => import('./modules/Fitness'))
const Meals = lazy(() => import('./modules/Meals'))
const PCBuilder = lazy(() => import('./modules/PCBuilder'))

function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground">Loading…</div>}>
          <Routes>
            <Route element={<Layout />}>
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
    </ToastProvider>
  )
}

export default App
