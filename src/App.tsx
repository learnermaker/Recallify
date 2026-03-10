import { useState, useEffect, useCallback } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AdminPanel from './pages/AdminPanel'
import ContentUploadPage from './pages/admin/ContentUploadPage'
import HierarchyManagementPage from './pages/admin/HierarchyManagementPage'
import QuestionBankPage from './pages/admin/QuestionBankPage'
import StudentInterface from './pages/StudentInterface'
import RevisionSessionPage from './pages/student/RevisionSessionPage'
import ListenModePage from './pages/student/ListenModePage'
import DashboardPage from './pages/student/DashboardPage'
import ApiKeySetup, { getStoredApiKey } from './components/shared/ApiKeySetup'
import ErrorBoundary from './components/shared/ErrorBoundary'
import OfflineIndicator from './components/shared/OfflineIndicator'

type AppState = 'loading' | 'needs-key' | 'ready'

function App() {
  const [appState, setAppState] = useState<AppState>('loading')

  useEffect(() => {
    let cancelled = false
    getStoredApiKey()
      .then((key) => {
        if (cancelled) return
        setAppState(key ? 'ready' : 'needs-key')
      })
      .catch(() => {
        if (cancelled) return
        // If we can't reach Firestore, let the user in anyway —
        // offline cache may have data. The key check will retry later.
        setAppState('ready')
      })
    return () => { cancelled = true }
  }, [])

  const handleKeySetupComplete = useCallback(() => {
    setAppState('ready')
  }, [])

  if (appState === 'loading') {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-dark-bg">
        <p className="text-sm text-surface-400 animate-pulse">Loading…</p>
      </div>
    )
  }

  if (appState === 'needs-key') {
    return (
      <ErrorBoundary>
        <ApiKeySetup onComplete={handleKeySetupComplete} />
        <OfflineIndicator />
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          {/* Admin Panel with nested routes */}
          <Route path="/admin" element={<AdminPanel />}>
            <Route index element={<Navigate to="upload" replace />} />
            <Route path="upload" element={<ContentUploadPage />} />
            <Route path="hierarchy" element={<HierarchyManagementPage />} />
            <Route path="questions" element={<QuestionBankPage />} />
          </Route>

          {/* Student Interface with bottom tab routes */}
          <Route path="/student" element={<StudentInterface />}>
            <Route index element={<Navigate to="revision" replace />} />
            <Route path="revision" element={<RevisionSessionPage />} />
            <Route path="listen" element={<ListenModePage />} />
            <Route path="dashboard" element={<DashboardPage />} />
          </Route>

          {/* Default: student-first experience */}
          <Route path="*" element={<Navigate to="/student/revision" replace />} />
        </Routes>
      </BrowserRouter>
      <OfflineIndicator />
    </ErrorBoundary>
  )
}

export default App
