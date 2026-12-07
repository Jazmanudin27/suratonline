import React, { useState, useEffect } from 'react'
import {
  FileText,
  Monitor,
  Bell,
  Building2,
  Sun,
  Moon,
  Sunset,
  Download,
  RotateCw,
  ChevronLeft,
} from 'lucide-react'
import { forceRefreshFromDatabase } from '../services/storage'
import { notify } from '../utils/alert'

const TAB_META = {
  archive: {
    title: 'Daftar Arsip',
    subtitle: 'Pantau seluruh surat pengajuan & status resmi',
  },
  inbox: {
    title: 'Inbox Persetujuan',
    subtitle: 'Verifikasi, ACC, atau revisi surat yang masuk',
  },
  memo: {
    title: 'Internal Memo',
    subtitle: 'Sosialisasi kebijakan & ketentuan perusahaan',
  },
  products: {
    title: 'Katalog Produk',
    subtitle: 'Daftar SKU, satuan & informasi harga cabang',
  },
  profile: {
    title: 'Profil Akun',
    subtitle: 'Informasi akun, ganti peran & pengaturan tampilan',
  },
  gps: {
    title: 'GPS Fleet',
    subtitle: 'Pelacakan lokasi armada & operasional',
  },
}

export default function MobileHeader({
  currentUser,
  activeTab = 'dashboard',
  onNavigateTab,
  onSwitchToDesktop,
  pendingApprovalsCount = 0,
  onOpenInbox,
  onOpenInstall,
}) {
  const [currentTime, setCurrentTime] = useState('')
  const [currentDate, setCurrentDate] = useState('')
  const [greeting, setGreeting] = useState('Selamat Pagi')
  const [timeOfDay, setTimeOfDay] = useState('morning')
  const [isRefreshing, setIsRefreshing] = useState(false)

  const handleRefresh = async () => {
    if (isRefreshing) return
    setIsRefreshing(true)
    try {
      await forceRefreshFromDatabase()
      notify.success('Data Disinkronkan', 'Data surat terbaru berhasil disinkronkan langsung dari database.')
    } catch (e) {
      notify.error('Gagal Sinkronisasi', 'Tidak dapat mengambil data dari database.')
    } finally {
      setTimeout(() => setIsRefreshing(false), 500)
    }
  }

  useEffect(() => {
    const updateTime = () => {
      const now = new Date()
      const hours = now.getHours()

      if (hours >= 4 && hours < 11) {
        setGreeting('Selamat Pagi')
        setTimeOfDay('morning')
      } else if (hours >= 11 && hours < 15) {
        setGreeting('Selamat Siang')
        setTimeOfDay('day')
      } else if (hours >= 15 && hours < 18) {
        setGreeting('Selamat Sore')
        setTimeOfDay('afternoon')
      } else {
        setGreeting('Selamat Malam')
        setTimeOfDay('night')
      }

      const timeStr =
        now.toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }) + ' WIB'
      setCurrentTime(timeStr)

      const dateStr = now.toLocaleDateString('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
      setCurrentDate(dateStr)
    }

    updateTime()
    const timer = setInterval(updateTime, 15000)
    return () => clearInterval(timer)
  }, [])

  // Initials
  const initials = (currentUser?.name || 'User')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

  const isDashboard = activeTab === 'dashboard'
  const tabInfo = TAB_META[activeTab] || { title: 'E-Letter MP', subtitle: '' }

  return (
    <header
      className={`relative bg-gradient-to-br from-[#0B1736] via-[#152E6B] to-[#1D4ED8] text-white pt-3.5 px-4 overflow-hidden ${
        isDashboard ? 'pb-9' : 'pb-8'
      }`}
    >
      {/* Subtle radial ambient glow */}
      <div className="absolute -top-16 -right-14 w-52 h-52 bg-sky-400/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-10 -left-16 w-44 h-44 bg-indigo-400/15 rounded-full blur-3xl pointer-events-none" />

      {/* Top Bar */}
      <div className={`relative z-10 flex items-center justify-between gap-2 ${isDashboard ? 'mb-3.5' : 'mb-2'}`}>
        {isDashboard ? (
          <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-white/15">
            <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-sky-400 to-blue-500 flex items-center justify-center text-white shadow-xs">
              <FileText size={11} strokeWidth={2.5} />
            </div>
            <span className="font-bold text-xs tracking-tight text-white pr-0.5">E-Letter MP</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onNavigateTab && onNavigateTab('dashboard')}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 transition flex items-center justify-center border border-white/15 text-white shrink-0"
              title="Kembali ke Beranda"
            >
              <ChevronLeft size={16} strokeWidth={2.5} />
            </button>
            <h1 className="text-sm font-extrabold tracking-tight text-white truncate">
              {tabInfo.title}
            </h1>
          </div>
        )}

        {/* Quick Action Icons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className={`w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 transition flex items-center justify-center border border-white/15 text-white/90 ${
              isRefreshing ? 'opacity-70 cursor-not-allowed' : ''
            }`}
            title="Sinkronkan Data Langsung dari Database"
          >
            <RotateCw
              size={14}
              className={isRefreshing ? 'animate-spin text-emerald-300' : ''}
              strokeWidth={2.2}
            />
          </button>

          {onOpenInstall && (
            <button
              type="button"
              onClick={onOpenInstall}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 transition flex items-center justify-center border border-white/15 text-sky-200"
              title="Pasang / Install Aplikasi di HP"
            >
              <Download size={14} strokeWidth={2.2} />
            </button>
          )}

          <button
            type="button"
            onClick={onSwitchToDesktop}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 transition flex items-center justify-center border border-white/15 text-white/90"
            title="Beralih ke Tampilan Desktop"
          >
            <Monitor size={14} strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={onOpenInbox}
            className="relative w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 transition flex items-center justify-center border border-white/15 text-white/90"
            title="Inbox Persetujuan"
          >
            <Bell size={14} strokeWidth={2} />
            {pendingApprovalsCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs ring-2 ring-[#152E6B]">
                {pendingApprovalsCount > 9 ? '9+' : pendingApprovalsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Contextual Header Body */}
      {isDashboard ? (
        <div className="relative z-10 flex items-center gap-3">
          {/* Squircle Avatar with Status Dot */}
          <div className="relative shrink-0">
            <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-sm">
              <span className="text-sm font-black tracking-wider text-white">
                {initials}
              </span>
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-400 border-2 border-[#152E6B] rounded-full" />
          </div>

          {/* Greeting, Name, Branch */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 text-[11px] text-sky-200/90 font-medium">
              <span className="flex items-center gap-1 truncate">
                {timeOfDay === 'night' ? (
                  <Moon size={11} className="text-amber-300 shrink-0" />
                ) : timeOfDay === 'afternoon' ? (
                  <Sunset size={11} className="text-amber-300 shrink-0" />
                ) : (
                  <Sun size={11} className="text-amber-300 shrink-0" />
                )}
                <span>{greeting},</span>
              </span>
              <span className="text-[10px] text-sky-100/80 font-semibold shrink-0">
                {currentDate} &bull; {currentTime}
              </span>
            </div>

            <h2 className="text-sm font-extrabold text-white truncate leading-tight mt-0.5">
              {currentUser?.name || 'Pengguna'}
            </h2>

            <div className="flex items-center gap-1.5 mt-1">
              <span className="text-[11px] text-blue-100/85 truncate max-w-[140px]">
                {currentUser?.position || currentUser?.role || 'Staff'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/15 text-white border border-white/15 truncate">
                <Building2 size={10} className="shrink-0 text-sky-200" />
                <span className="truncate">
                  {currentUser?.branchName || currentUser?.branchId || currentUser?.branchCode || 'Pusat'}
                </span>
              </span>
            </div>
          </div>
        </div>
      ) : (
        <p className="relative z-10 text-[11px] text-sky-100/80 font-medium pl-10 truncate">
          {tabInfo.subtitle}
        </p>
      )}
    </header>
  )
}

