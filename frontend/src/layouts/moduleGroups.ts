import type { ComponentType } from 'react'

import { ClipboardCheckIcon, FileStackIcon, WalletIcon } from '@/components/icons'
import {
  countLateAndNew,
  PAYMENT_LIST_SECOND_QUEUE,
  PAYMENT_VOUCHER_LIST_QUEUE,
  type ApprovalOverview,
  type ApprovalQueueDefinition,
  type ApprovalQueueId,
} from '@/features/approval'

type IconComponent = ComponentType<{ size?: number }>

/** Satu menu di dalam grup modul, misalnya "Payment Voucher List" di grup Finance. */
export interface ModuleSection {
  /** Nama di menu samping, misalnya "Payment List (Second Approval)". */
  label: string
  /** Nama di kotak menu (halaman grup), dan keterangan tahap sebagai pil kecil, misalnya "Second approval". */
  title: string
  tag?: string
  /** Satu kalimat pendek di kotak menu. */
  description: string
  icon: IconComponent
  path: string
  /** Kata tambahan untuk pencarian menu di halaman grup, misalnya singkatannya ("PVL"). */
  searchWords?: string
  /**
   * Antrean approval di balik menu ini: angka di menu adalah jumlah dokumen yang menunggu,
   * dan menunya disembunyikan kalau pengguna tidak punya akses ke antrean itu.
   */
  approvalQueueId?: ApprovalQueueId
}

/** Grup modul: kartu di halaman Modules, halaman berisi kotak-kotak menunya, dan grup di menu samping. */
export interface ModuleGroup {
  id: string
  name: string
  icon: IconComponent
  /** Warna utama grup (ikon, angka, header halaman grup), dan warna latar kotaknya. */
  color: string
  tint: string
  /** Kalimat di header halaman grup (tablet, PC). */
  description: string
  /** Kata tambahan untuk pencarian modul, misalnya singkatan atau istilah bahasa Indonesia. */
  searchWords: string
  sections: ModuleSection[]
}

/** Angka di kartu atau kotak menu: dokumen yang menunggu, yang terlambat, dan yang masuk hari ini. */
export interface ModuleCounts {
  waiting: number
  late: number
  newToday: number
  paymentVouchers: number
}

/** Menu untuk satu antrean approval. Judul dan tahapnya diambil dari definisi antrean. */
function approvalSection(
  queue: ApprovalQueueDefinition,
  details: { label: string; description: string; icon: IconComponent },
): ModuleSection {
  return {
    ...details,
    title: queue.title,
    tag: queue.stageLabel,
    path: queue.pagePath,
    searchWords: queue.shortName,
    approvalQueueId: queue.id,
  }
}

/**
 * Cocok dengan pencarian kalau setiap kata yang diketik ada di salah satu teks (huruf besar/kecil diabaikan).
 * Pencarian kosong cocok dengan semuanya.
 */
export function matchesSearchText(texts: (string | undefined)[], searchText: string): boolean {
  const searchableText = texts.join(' ').toLowerCase()
  return searchText
    .toLowerCase()
    .split(/\s+/)
    .every((word) => searchableText.includes(word))
}

/** Menu yang cocok dengan pencarian di halaman grup: nama, tahap, keterangan, dan singkatannya. */
export function sectionMatchesSearchText(section: ModuleSection, searchText: string): boolean {
  return matchesSearchText(
    [section.label, section.title, section.tag, section.description, section.searchWords],
    searchText,
  )
}

/** Daftar grup modul. Tambahkan grup atau menu modul baru di sini. */
export const MODULE_GROUPS: ModuleGroup[] = [
  {
    id: 'finance',
    name: 'Finance',
    icon: WalletIcon,
    color: '#1f8a4c',
    tint: '#e7f4ec',
    description: 'Approvals of the AP module. Pick a menu to review what is waiting for you.',
    searchWords:
      'finance accounting ap payment voucher list pvl pv payment list pl second approval kedua keuangan',
    sections: [
      approvalSection(PAYMENT_VOUCHER_LIST_QUEUE, {
        label: 'Payment Voucher List',
        description: 'Draft PVLs waiting for approval',
        icon: FileStackIcon,
      }),
      approvalSection(PAYMENT_LIST_SECOND_QUEUE, {
        label: 'Payment List (Second Approval)',
        description: 'First approved PLs waiting for you',
        icon: ClipboardCheckIcon,
      }),
    ],
  },
]

/** Alamat halaman grup (kotak-kotak menunya), misalnya /modules/finance. */
export function moduleGroupPath(group: ModuleGroup): string {
  return `/modules/${group.id}`
}

export function findModuleGroup(groupId: string | undefined): ModuleGroup | undefined {
  return MODULE_GROUPS.find((group) => group.id === groupId)
}

/**
 * Tujuan tombol Back di halaman sebuah menu: halaman grupnya kalau grup itu punya lebih dari satu menu,
 * selain itu halaman Modules.
 */
export function backPathForSection(sectionPath: string): string {
  const group = MODULE_GROUPS.find((candidate) => candidate.sections.some((section) => section.path === sectionPath))
  return group && group.sections.length > 1 ? moduleGroupPath(group) : '/'
}

/**
 * Menu boleh tampil, kecuali kalau ringkasan approval sudah dimuat dan pengguna tidak punya akses
 * ke antrean di balik menu itu. Selama ringkasan belum dimuat (null), menu tetap tampil.
 */
export function sectionIsAccessible(section: ModuleSection, approvalOverview: ApprovalOverview | null): boolean {
  if (!section.approvalQueueId || !approvalOverview) return true
  return approvalOverview[section.approvalQueueId]?.hasAccess !== false
}

/** Grup dengan hanya menu yang boleh dibuka pengguna. */
export function withAccessibleSections(group: ModuleGroup, approvalOverview: ApprovalOverview | null): ModuleGroup {
  return { ...group, sections: group.sections.filter((section) => sectionIsAccessible(section, approvalOverview)) }
}

/** Ringkasan antrean di balik menu ini, atau null kalau bukan menu approval, belum dimuat, atau tanpa akses. */
export function approvalQueueOverviewOf(section: ModuleSection, approvalOverview: ApprovalOverview | null) {
  if (!section.approvalQueueId) return null
  const queueOverview = approvalOverview?.[section.approvalQueueId]
  return queueOverview?.hasAccess ? queueOverview : null
}

/**
 * Angka gabungan beberapa menu (satu menu untuk kotak menu, semua menu untuk kartu grup).
 * null = ringkasan masih dimuat, atau tidak ada menu approval di antaranya.
 */
export function countWaitingDocuments(
  sections: ModuleSection[],
  approvalOverview: ApprovalOverview | null,
): ModuleCounts | null {
  if (!approvalOverview || !sections.some((section) => section.approvalQueueId)) return null

  const queueOverviews = sections.flatMap((section) => approvalQueueOverviewOf(section, approvalOverview) ?? [])
  const { lateCount, newTodayCount } = countLateAndNew(queueOverviews.flatMap((queue) => queue.waitingSinceDates))
  return {
    waiting: queueOverviews.reduce((sum, queue) => sum + queue.waitingCount, 0),
    late: lateCount,
    newToday: newTodayCount,
    paymentVouchers: queueOverviews.reduce((sum, queue) => sum + queue.paymentVoucherCount, 0),
  }
}
