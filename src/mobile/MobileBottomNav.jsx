import React from 'react'
import { Home, Inbox, FileCheck2, User } from 'lucide-react'

export default function MobileBottomNav({
  activeTab = 'dashboard',
  onTabChange,
  pendingApprovalsCount = 0,
}) {
  const tabs = [
    {
      id: 'dashboard',
      label: 'Beranda',
      icon: Home,
    },
    {
      id: 'inbox',
      label: 'Inbox',
      icon: Inbox,
      badge: pendingApprovalsCount,
    },
    {
      id: 'memo',
      label: 'IM',
      icon: FileCheck2,
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: User,
    },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 max-w-md mx-auto pointer-events-none select-none px-4 pb-3.5">
      <div className="pointer-events-auto bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-[0_10px_30px_rgba(15,23,42,0.10)] rounded-2xl p-1.5 flex items-center justify-around gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.isAction && typeof tab.onClick === 'function') {
                  tab.onClick()
                } else {
                  onTabChange(tab.id)
                }
              }}
              className={`relative flex-1 flex flex-col items-center justify-center py-2 px-1 rounded-xl transition-all duration-200 active:scale-95 ${
                isActive
                  ? 'bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-extrabold shadow-sm shadow-blue-600/25'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/70 font-semibold'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  size={18}
                  strokeWidth={isActive ? 2.4 : 1.9}
                  className={`transition-colors ${isActive ? 'text-white' : 'text-slate-500'}`}
                />
                {tab.badge > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs ring-2 ${
                      isActive ? 'ring-indigo-600' : 'ring-white'
                    }`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] mt-1 tracking-tight leading-none truncate ${
                  isActive ? 'font-extrabold text-white' : 'text-slate-500'
                }`}
              >
                {tab.label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

