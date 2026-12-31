import type { ComponentType } from 'react'

import {
  BankInIcon,
  BankOutIcon,
  BanknoteIcon,
  CalculatorIcon,
  ClipboardCheckIcon,
  CoinsInIcon,
  CoinsOutIcon,
  CreditCardIcon,
  FileStackIcon,
  FileTextIcon,
  LayersIcon,
  ListChecksIcon,
  PackageIcon,
  PercentIcon,
  ReceiptIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShoppingCartIcon,
  TagIcon,
  UnlockIcon,
  WalletIcon,
} from '@/components/icons'
import { MENU_USER_ROLE, type MenuLooks } from '@/features/access'
import {
  countLateAndNew,
  PAYMENT_LIST_FIRST_QUEUE,
  PAYMENT_LIST_SECOND_QUEUE,
  PAYMENT_VOUCHER_LIST_QUEUE,
  type ApprovalOverview,
  type ApprovalQueueDefinition,
  type ApprovalOverviewId,
} from '@/features/approval'
import {
  INCOMING_BANK_APPROVAL,
  OUTGOING_BANK_APPROVAL,
  PAYMENT_REGULAR_APPROVAL,
  PAYMENT_VOUCHER_AP_FIRST_APPROVAL,
  PAYMENT_VOUCHER_AP_SECOND_APPROVAL,
  PAYMENT_VOUCHER_EXPENSE_APPROVAL,
  PETTY_CASH_IN_APPROVAL,
  PETTY_CASH_OUT_APPROVAL,
  type FinanceApprovalDefinition,
} from '@/features/finance/financeApprovals'
import { BOM_APPROVAL, BOM_UNLOCK, COSTING_APPROVAL, COSTING_UNLOCK } from '@/features/marketing/marketingApprovals'
import { GENERAL_REQUEST_APPROVAL } from '@/features/purchasing/generalRequests'
import { PO_GENERAL_DIRECTOR_APPROVAL, PO_GENERAL_MANAGER_APPROVAL } from '@/features/purchasing/poGeneral'
import { PO_NON_GENERAL_DIRECTOR_APPROVAL, PO_NON_GENERAL_MANAGER_APPROVAL } from '@/features/purchasing/poNonGeneral'
import { FTR_CBD_APPROVAL, FTR_DP_APPROVAL } from '@/features/purchasing/purchasingApprovals'
import hrisMark from '@/assets/hris-mark.png'
import { useEffect, useState } from 'react'
import { fetchGaList } from '@/features/ga/api/gaApi'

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
  approvalQueueId?: ApprovalOverviewId
  /**
   * Menu bukan antrean (misalnya User Role): hanya tampil kalau menu ini dinyalakan untuk pengguna
   * (lihat useMyMenus). Kotaknya tanpa angka.
   */
  menu?: string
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
  /** Contoh di kolom pencarian halaman grup, misalnya "PVL". */
  searchExample: string
  sections: ModuleSection[]
  watermark?: string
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

/** Menu untuk satu approval Finance tambahan (features/finance). */
function financeSection(
  approval: FinanceApprovalDefinition,
  details: { label: string; description: string; icon: IconComponent; searchWords: string },
): ModuleSection {
  return {
    ...details,
    title: approval.title,
    tag: approval.stageLabel,
    path: approval.pagePath,
    approvalQueueId: approval.id,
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
      'finance accounting ap payment voucher list pvl pv payment list pl regular expense bank petty cash kas second approval kedua keuangan',
    searchExample: 'PVL',
    sections: [
      financeSection(PAYMENT_REGULAR_APPROVAL, {
        label: 'Payment Regular',
        description: 'Draft payments of list payments',
        icon: CreditCardIcon,
        searchWords: 'payment regular pelunasan lp ftr',
      }),
      financeSection(PAYMENT_VOUCHER_AP_FIRST_APPROVAL, {
        label: 'Payment Voucher AP (First Approval)',
        description: 'Draft supplier PVs waiting for first approval',
        icon: ReceiptIcon,
        searchWords: 'pv ap kontra bon kontrabon regular installment cicilan dp cbd saldo awal first pertama',
      }),
      financeSection(PAYMENT_VOUCHER_AP_SECOND_APPROVAL, {
        label: 'Payment Voucher AP (Second Approval)',
        description: 'First approved supplier PVs waiting for you',
        icon: ReceiptIcon,
        searchWords: 'pv ap kontra bon kontrabon regular installment cicilan saldo awal second kedua',
      }),
      financeSection(PAYMENT_VOUCHER_EXPENSE_APPROVAL, {
        label: 'Payment Voucher Expense',
        description: 'Expense PVs, and DP / CBD PVs for second approval',
        icon: ReceiptIcon,
        searchWords: 'pv expense biaya dp cbd',
      }),
      approvalSection(PAYMENT_VOUCHER_LIST_QUEUE, {
        label: 'Payment Voucher List',
        description: 'Draft PVLs waiting for approval',
        icon: FileStackIcon,
      }),
      approvalSection(PAYMENT_LIST_FIRST_QUEUE, {
        label: 'Payment List (First Approval)',
        description: 'Draft PLs waiting for first approval',
        icon: ListChecksIcon,
      }),
      approvalSection(PAYMENT_LIST_SECOND_QUEUE, {
        label: 'Payment List (Second Approval)',
        description: 'First approved PLs waiting for you',
        icon: ClipboardCheckIcon,
      }),
      financeSection(INCOMING_BANK_APPROVAL, {
        label: 'Incoming Bank',
        description: 'Draft incoming bank transactions',
        icon: BankInIcon,
        searchWords: 'bank in masuk bm ar collection',
      }),
      financeSection(OUTGOING_BANK_APPROVAL, {
        label: 'Outgoing Bank',
        description: 'Draft outgoing bank transactions',
        icon: BankOutIcon,
        searchWords: 'bank out keluar bk',
      }),
      financeSection(PETTY_CASH_IN_APPROVAL, {
        label: 'Petty Cash In',
        description: 'Draft petty cash receipts',
        icon: CoinsInIcon,
        searchWords: 'petty cash in kas kecil masuk kkm',
      }),
      financeSection(PETTY_CASH_OUT_APPROVAL, {
        label: 'Petty Cash Out',
        description: 'Draft petty cash payments',
        icon: CoinsOutIcon,
        searchWords: 'petty cash out kas kecil keluar kkk',
      }),
    ],
  },
  {
    id: 'marketing',
    name: 'Marketing',
    icon: TagIcon,
    color: '#c2571a',
    tint: '#fcefe6',
    description: 'Approvals of the NDS Marketing Approval Center. Pick a menu to review what is waiting for you.',
    searchWords:
      'marketing costing cost bom bill of material sales order so nds approval center harga unlock buka kunci',
    searchExample: 'BOM',
    sections: [
      {
        label: COSTING_APPROVAL.title,
        title: COSTING_APPROVAL.title,
        description: 'Costings waiting before a Sales Order',
        icon: CalculatorIcon,
        path: COSTING_APPROVAL.pagePath,
        searchWords: 'costing cost harga sales order so',
        approvalQueueId: COSTING_APPROVAL.id,
      },
      {
        label: BOM_APPROVAL.title,
        title: BOM_APPROVAL.title,
        description: 'BOMs of approved Costings waiting for you',
        icon: LayersIcon,
        path: BOM_APPROVAL.pagePath,
        searchWords: 'bom bill of material material cons worksheet',
        approvalQueueId: BOM_APPROVAL.id,
      },
      {
        label: COSTING_UNLOCK.title,
        title: COSTING_UNLOCK.title,
        description: 'Approved Costings the staff asked to unlock',
        icon: UnlockIcon,
        path: COSTING_UNLOCK.pagePath,
        searchWords: 'costing unlock buka kunci request unlock revisi',
        approvalQueueId: COSTING_UNLOCK.id,
      },
      {
        label: BOM_UNLOCK.title,
        title: BOM_UNLOCK.title,
        description: 'Approved BOMs the staff asked to unlock',
        icon: UnlockIcon,
        path: BOM_UNLOCK.pagePath,
        searchWords: 'bom unlock buka kunci request unlock revisi worksheet',
        approvalQueueId: BOM_UNLOCK.id,
      },
    ],
  },
  {
    id: 'purchasing',
    name: 'Purchasing',
    icon: ShoppingCartIcon,
    color: '#0f7c8c',
    tint: '#e3f3f5',
    description:
      'Approvals of the AP module FTRs and the NDS General Requests, PO Generals and PO Non Generals. Pick a menu to review what is waiting for you.',
    searchWords:
      'purchasing purchase pembelian ftr cbd cash before delivery dp down payment uang muka po purchase order supplier general request permintaan barang gr po general manager director po non general production produksi worksheet ws style fabric unlock',
    searchExample: 'CBD',
    sections: [
      {
        label: FTR_CBD_APPROVAL.title,
        title: FTR_CBD_APPROVAL.title,
        description: 'Draft FTR CBDs waiting for approval',
        icon: BanknoteIcon,
        path: FTR_CBD_APPROVAL.pagePath,
        searchWords: 'ftr cbd cash before delivery po supplier',
        approvalQueueId: FTR_CBD_APPROVAL.id,
      },
      {
        label: FTR_DP_APPROVAL.title,
        title: FTR_DP_APPROVAL.title,
        description: 'Draft FTR DPs waiting for approval',
        icon: PercentIcon,
        path: FTR_DP_APPROVAL.pagePath,
        searchWords: 'ftr dp down payment uang muka po supplier',
        approvalQueueId: FTR_DP_APPROVAL.id,
      },
      {
        label: GENERAL_REQUEST_APPROVAL.title,
        title: GENERAL_REQUEST_APPROVAL.title,
        description: 'Item requests that chose you as their approver',
        icon: PackageIcon,
        path: GENERAL_REQUEST_APPROVAL.pagePath,
        searchWords: 'general request gr permintaan barang item department departemen pemohon requester',
        approvalQueueId: GENERAL_REQUEST_APPROVAL.id,
      },
      {
        label: PO_GENERAL_MANAGER_APPROVAL.title,
        title: PO_GENERAL_MANAGER_APPROVAL.title,
        description: 'PO Generals waiting for the Manager',
        icon: FileTextIcon,
        path: PO_GENERAL_MANAGER_APPROVAL.pagePath,
        searchWords: 'po general purchase order manager approval supplier',
        approvalQueueId: PO_GENERAL_MANAGER_APPROVAL.id,
      },
      {
        label: PO_GENERAL_DIRECTOR_APPROVAL.title,
        title: PO_GENERAL_DIRECTOR_APPROVAL.title,
        description: 'PO Generals approved by a Manager, waiting for the Director',
        icon: ShieldCheckIcon,
        path: PO_GENERAL_DIRECTOR_APPROVAL.pagePath,
        searchWords: 'po general purchase order director approval supplier signalbit',
        approvalQueueId: PO_GENERAL_DIRECTOR_APPROVAL.id,
      },
      {
        label: PO_NON_GENERAL_MANAGER_APPROVAL.title,
        title: PO_NON_GENERAL_MANAGER_APPROVAL.title,
        description: 'Production POs waiting for the Manager, and unlock requests',
        icon: LayersIcon,
        path: PO_NON_GENERAL_MANAGER_APPROVAL.pagePath,
        searchWords: 'po non general purchase order production worksheet ws style manager approval unlock supplier',
        approvalQueueId: PO_NON_GENERAL_MANAGER_APPROVAL.id,
      },
      {
        label: PO_NON_GENERAL_DIRECTOR_APPROVAL.title,
        title: PO_NON_GENERAL_DIRECTOR_APPROVAL.title,
        description: 'Production POs approved by a Manager, waiting for the Director',
        icon: FileStackIcon,
        path: PO_NON_GENERAL_DIRECTOR_APPROVAL.pagePath,
        searchWords: 'po non general purchase order production worksheet ws style director approval supplier signalbit',
        approvalQueueId: PO_NON_GENERAL_DIRECTOR_APPROVAL.id,
      },
    ],
  },
  {
    id: 'settings',
    name: 'Settings',
    icon: SettingsIcon,
    color: '#4f5bd5',
    tint: '#eceefc',
    description: 'Decide which menus each user can open.',
    searchWords: 'settings user role roles access permission menu admin hak akses pengguna pengaturan',
    searchExample: 'role',
    sections: [
      {
        label: 'User Role',
        title: 'User Role',
        description: 'Turn menus on or off for each user',
        icon: ShieldCheckIcon,
        path: '/settings/user-role',
        searchWords: 'user role access permission menu hak akses pengguna',
        menu: MENU_USER_ROLE,
      },
    ],
  },
   {
    id: 'ga-asset',
    name: 'General Affairs',
    icon: LayersIcon,
    color: '#7a4bb7',
    tint: '#f1eafa',
    watermark: hrisMark,
    description: 'General Affairs and asset menus.',
    searchWords: 'ga general affairs asset aset inventaris umum',
    searchExample: 'Asset',
    sections: [
      {
        label: 'General Affairs',
        title: 'General Affairs',
        description: 'GA requests',
        icon: FileStackIcon,
        path: '/ga',
        searchWords: 'ga general affairs umum',
      },
      // {
      //   label: 'LEMBUR',
      //   title: 'LEMBUR',
      //   description: 'LEMBUR',
      //   icon: LayersIcon,
      //   path: '/assets',
      //   searchWords: 'asset aset inventaris',
      // },
    ],
  },
]


/**
 * Ikon dan warna setiap menu (kunci antrean atau section.menu) dan grup, sama dengan di halaman Modules.
 * Dipakai halaman User Role supaya menunya mudah dikenali.
 */
export const MENU_LOOKS: MenuLooks = {
  menus: Object.fromEntries(
    MODULE_GROUPS.flatMap((group) =>
      group.sections.map((section) => [
        section.approvalQueueId ?? section.menu ?? section.path,
        { icon: section.icon, color: group.color, tint: group.tint },
      ]),
    ),
  ),
  groups: Object.fromEntries(
    MODULE_GROUPS.map((group) => [group.name, { icon: group.icon, color: group.color, tint: group.tint }]),
  ),
}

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
 * Menu antrean boleh tampil, kecuali kalau ringkasan approval sudah dimuat dan pengguna tidak punya akses
 * ke antrean itu; selama ringkasan belum dimuat (null), menu tetap tampil.
 * Menu bukan antrean (section.menu) hanya tampil kalau menu pengguna sudah dimuat dan berisi menu itu.
 */
export function sectionIsAccessible(
  section: ModuleSection,
  approvalOverview: ApprovalOverview | null,
  myMenus: string[] | null,
): boolean {
  if (section.menu) return myMenus?.includes(section.menu) ?? false
  if (!section.approvalQueueId || !approvalOverview) return true
  return approvalOverview[section.approvalQueueId]?.hasAccess !== false
}

/** Grup dengan hanya menu yang boleh dibuka pengguna. */
export function withAccessibleSections(
  group: ModuleGroup,
  approvalOverview: ApprovalOverview | null,
  myMenus: string[] | null,
): ModuleGroup {
  return {
    ...group,
    sections: group.sections.filter((section) => sectionIsAccessible(section, approvalOverview, myMenus)),
  }
}

/** true kalau di antara menu ini ada antrean approval (yang punya angka menunggu). */
export function hasApprovalSections(sections: ModuleSection[]): boolean {
  return sections.some((section) => section.approvalQueueId)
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
export function useGaCounts() {
  const [counts, setCounts] = useState<ModuleCounts | null | undefined>(null)

  useEffect(() => {
    fetchGaList()
      .then((rows) => {
        const waiting = rows.filter((row) => row.status === 'DITANDATANGANI')
        const { lateCount, newTodayCount } = countLateAndNew(waiting.flatMap((row) => row.tanggal ?? []))
        setCounts({ waiting: waiting.length, late: lateCount, newToday: newTodayCount, paymentVouchers: 0 })
      })
      .catch(() => setCounts(undefined))
  }, [])

  return counts
}

