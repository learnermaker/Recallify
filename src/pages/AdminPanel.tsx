import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Upload, FolderTree, BookOpen, Menu, XMark } from './icons'

const navItems = [
  { to: 'upload', label: 'Content Upload', icon: Upload },
  { to: 'hierarchy', label: 'Hierarchy', icon: FolderTree },
  { to: 'questions', label: 'Question Bank', icon: BookOpen },
] as const

export default function AdminPanel() {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="min-h-dvh bg-dark-bg flex flex-col md:flex-row">
      {/* Mobile header */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 bg-dark-card border-b border-dark-border">
        <h1 className="font-heading text-lg font-semibold bg-gradient-to-r from-primary-400 to-primary-300 bg-clip-text text-transparent">
          Recallify Admin
        </h1>
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-2 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-dark-elevated min-w-[48px] min-h-[48px] flex items-center justify-center"
          aria-label={sidebarOpen ? 'Close menu' : 'Open menu'}
        >
          {sidebarOpen ? <XMark className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </header>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar — slide-in on mobile, fixed on desktop */}
      <aside
        className={`
          fixed top-0 left-0 z-40 h-full w-64 bg-dark-card border-r border-dark-border
          transform transition-transform duration-200
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
          md:relative md:translate-x-0 md:flex md:flex-col md:shrink-0
        `}
      >
        <div className="hidden md:flex items-center px-5 py-5">
          <h1 className="font-heading text-xl font-bold bg-gradient-to-r from-primary-400 to-primary-300 bg-clip-text text-transparent">
            Recallify Admin
          </h1>
        </div>

        {/* Close button on mobile sidebar */}
        <div className="flex md:hidden items-center justify-between px-4 py-3 border-b border-dark-border">
          <span className="font-heading text-lg font-semibold text-surface-100">Menu</span>
          <button
            onClick={() => setSidebarOpen(false)}
            className="p-2 rounded-lg text-surface-400 hover:text-surface-200 min-w-[48px] min-h-[48px] flex items-center justify-center"
            aria-label="Close menu"
          >
            <XMark className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium transition-colors duration-150 min-h-[48px] ${
                  isActive
                    ? 'bg-primary-950/60 text-primary-300 border border-primary-800/40'
                    : 'text-surface-400 hover:text-surface-200 hover:bg-dark-elevated'
                }`
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0">
        <div className="p-4 md:p-8 max-w-5xl mx-auto">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-dark-card border-t border-dark-border z-20">
        <div className="flex justify-around">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-2 px-3 min-w-[64px] min-h-[48px] text-xs transition-colors duration-150 ${
                  isActive ? 'text-primary-400' : 'text-surface-500'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
