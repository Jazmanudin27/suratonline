import React from 'react'
import {
  Users,
  Building2,
  Monitor,
  LogOut,
  Shield,
  Briefcase,
  Hash,
  Download,
} from 'lucide-react'

export default function MobileProfile({
  currentUser,
  onLogout,
  onSwitchToDesktop,
  onOpenInstall,
}) {

  const initials = (currentUser?.name || 'User')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

  return (
    <div className="space-y-3.5 animate-fadeIn">
      {/* Header Profile Card (Clean horizontal identity card) */}
      <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.04)] flex items-center gap-3.5">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#152E6B] to-[#2563EB] flex items-center justify-center text-white text-base font-black shadow-md shadow-blue-600/20 shrink-0">
          {initials}
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-extrabold text-slate-900 truncate leading-tight">
            {currentUser?.name || 'Pengguna'}
          </h3>
          <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
            {currentUser?.position || currentUser?.role || 'Staff'}
          </p>

          <span className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
            <Building2 size={11} className="text-blue-500 shrink-0" />
            <span className="truncate">
              {currentUser?.branchName ? (currentUser.branchName.toLowerCase().startsWith('cabang') ? currentUser.branchName : `Cabang ${currentUser.branchName}`) : (currentUser?.branchId || 'Pusat')}
            </span>
          </span>
        </div>
      </div>

      {/* Account Details */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-2.5">
        <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
          Informasi Akun
        </h4>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Briefcase size={13} className="text-slate-400" />
              <span>Username / NIK</span>
            </span>
            <span className="font-semibold text-slate-800 font-mono text-[11px]">
              {currentUser?.username || currentUser?.nik || '-'}
            </span>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Hash size={13} className="text-slate-400" />
              <span>Kode Jabatan</span>
            </span>
            <span className="font-semibold text-slate-800 font-mono text-[11px]">
              {currentUser?.kodeJabatan || '-'}
            </span>
          </div>

          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Shield size={13} className="text-slate-400" />
              <span>Tingkat Approval</span>
            </span>
            <span className="font-semibold text-slate-800">
              Level {currentUser?.approvalLevel || '-'}
            </span>
          </div>

          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Users size={13} className="text-slate-400" />
              <span>Role Sistem</span>
            </span>
            <span className="font-bold text-blue-600 uppercase text-[11px]">
              {currentUser?.role || 'User'}
            </span>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="space-y-2 pt-1">
        {onOpenInstall && (
          <button
            onClick={onOpenInstall}
            className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/20 flex items-center justify-center gap-1.5 transition active:scale-98"
          >
            <Download size={14} />
            <span>Pasang Aplikasi (Install PWA)</span>
          </button>
        )}

        <button
          onClick={onSwitchToDesktop}
          className="w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition active:scale-98"
        >
          <Monitor size={14} />
          <span>Beralih ke Tampilan Desktop</span>
        </button>

        <button
          onClick={onLogout}
          className="w-full py-2.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition active:scale-98"
        >
          <LogOut size={14} />
          <span>Keluar dari Akun</span>
        </button>
      </div>
    </div>
  )
}

