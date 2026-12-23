import type { ComponentType } from 'react'

import { WalletIcon } from '@/components/icons'

/** Satu menu di dalam grup modul, misalnya "Payment Voucher List" di grup Finance. */
export interface ModuleSection {
  label: string
  path: string
  /** Angka di samping menu. "waiting-approvals" = jumlah PVL yang menunggu approval. */
  badge?: 'waiting-approvals'
}

/** Grup modul di menu samping dan kartu di halaman Modules. */
export interface ModuleGroup {
  id: string
  name: string
  icon: ComponentType<{ size?: number }>
  /** Warna utama kartu modul (ikon dan angka), dan warna latar kartunya. */
  color: string
  tint: string
  /** Kata tambahan untuk pencarian modul, misalnya singkatan atau istilah bahasa Indonesia. */
  searchWords: string
  sections: ModuleSection[]
}

/** Daftar grup modul. Tambahkan grup atau menu modul baru di sini. */
export const MODULE_GROUPS: ModuleGroup[] = [
  {
    id: 'finance',
    name: 'Finance',
    icon: WalletIcon,
    color: '#1f8a4c',
    tint: '#e7f4ec',
    searchWords: 'finance accounting ap payment voucher list pvl pv approval keuangan',
    sections: [{ label: 'Payment Voucher List', path: '/approval/payment-voucher-list', badge: 'waiting-approvals' }],
  },
]
