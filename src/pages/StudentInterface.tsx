import { NavLink, Outlet } from 'react-router-dom'
import { Microphone, Headphones, ChartBar } from './icons'

const tabs = [
  { to: 'revision', label: 'Revision', icon: Microphone },
  { to: 'listen', label: 'Listen', icon: Headphones },
  { to: 'dashboard', label: 'Dashboard', icon: ChartBar },
] as const

export default function StudentInterface() {
  return (
    <div className="min-h-dvh bg-dark-bg flex flex-col max-w-[420px] mx-auto">
      {/* Header */}
      <header className="flex items-center justify-center px-4 py-3 bg-dark-card/80 backdrop-blur-sm border-b border-dark-border sticky top-0 z-10">
        <h1 className="font-heading text-lg font-semibold bg-gradient-to-r from-primary-400 to-accent-400 bg-clip-text text-transparent">
          Recallify
        </h1>
      </header>

      {/* Main content — leaves room for bottom nav */}
      <main className="flex-1 pb-16 overflow-y-auto">
        <div className="p-4">
          <Outlet />
        </div>
      </main>

      {/* Bottom tab bar */}
      <nav
        className="fixed bottom-0 left-0 right-0 bg-dark-card/95 backdrop-blur-sm border-t border-dark-border z-20"
        role="tablist"
        aria-label="Student navigation"
      >
        <div className="flex justify-around max-w-[420px] mx-auto">
          {tabs.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              role="tab"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-2.5 px-3 min-w-[64px] min-h-[48px] text-xs font-medium transition-colors duration-150 ${
                  isActive
                    ? 'text-primary-400'
                    : 'text-surface-500 active:text-surface-300'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`w-6 h-6 ${isActive ? 'drop-shadow-[0_0_6px_rgba(129,140,248,0.4)]' : ''}`} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
