/**
 * Ikon garis sederhana (gaya yang sama dengan prototipe NDS).
 * Warna ikon ikut warna teks di sekitarnya (currentColor).
 */

import type { ReactNode } from 'react'

type IconProperties = {
  size?: number
}

function IconFrame({ size = 18, children }: IconProperties & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function UserIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </IconFrame>
  )
}

export function LockIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="4" y="10" width="16" height="11" rx="2.5" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </IconFrame>
  )
}

/** Gembok terbuka (buka kunci dokumen). */
export function UnlockIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="4" y="10" width="16" height="11" rx="2.5" />
      <path d="M8 10V7a4 4 0 0 1 7.75-1.4" />
    </IconFrame>
  )
}

export function EyeIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </IconFrame>
  )
}

export function EyeOffIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.8 0 3.3-.5 4.6-1.2" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </IconFrame>
  )
}

export function ArrowRightIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </IconFrame>
  )
}

export function ArrowLeftIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </IconFrame>
  )
}

export function ChevronLeftIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M15 6l-6 6 6 6" />
    </IconFrame>
  )
}

export function ChevronRightIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M9 6l6 6-6 6" />
    </IconFrame>
  )
}

export function LogOutIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 17l-5-5 5-5M5 12h11" />
    </IconFrame>
  )
}

export function CheckIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </IconFrame>
  )
}

export function XIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M6 6l12 12M18 6L6 18" />
    </IconFrame>
  )
}

export function SearchIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </IconFrame>
  )
}

export function RefreshIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
      <path d="M20 20v-4h-4" />
    </IconFrame>
  )
}

export function FileStackIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M8 3h7l4 4v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M15 3v4h4M9.5 12h6M9.5 15.5h4" />
      <path d="M3 8v11a2 2 0 0 0 2 2h9" />
    </IconFrame>
  )
}

export function ClockIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </IconFrame>
  )
}

export function ClipboardCheckIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="5" y="4" width="14" height="17" rx="2.5" />
      <path d="M9 4.5V3h6v1.5M9 13l2 2 4-4" />
    </IconFrame>
  )
}

export function ShieldIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
      <path d="M12 9v4M12 16.5v.01" />
    </IconFrame>
  )
}

export function AlertTriangleIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M10.3 4.3L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4M12 17v.01" />
    </IconFrame>
  )
}

export function DashboardIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </IconFrame>
  )
}

export function MenuIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </IconFrame>
  )
}

export function FileTextIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </IconFrame>
  )
}

export function ChevronUpIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M6 15l6-6 6 6" />
    </IconFrame>
  )
}

export function ChevronDownIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M6 9l6 6 6-6" />
    </IconFrame>
  )
}

export function HomeIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
    </IconFrame>
  )
}

/** Dompet: ikon grup modul Finance. */
export function WalletIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M4 7a2 2 0 0 1 2-2h11v4" />
      <path d="M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2z" />
      <path d="M16 14.5h.01" />
    </IconFrame>
  )
}

export function CalendarIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />
    </IconFrame>
  )
}

/** Dua panah atas-bawah: tombol urutkan. */
export function SortIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" />
    </IconFrame>
  )
}

/** Jari menekan: petunjuk "tekan lama untuk memilih". */
export function HandPressIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M9 11V5a1.5 1.5 0 0 1 3 0v5M12 10V9a1.5 1.5 0 0 1 3 0v2M15 11a1.5 1.5 0 0 1 3 0v3a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-3-4a1.5 1.5 0 0 1 2.3-2L9 14" />
    </IconFrame>
  )
}

/** Coretan TTD di atas garis: menu TTD digital. */
export function SignatureIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M3 15c2.2-2.8 3.8-7 5.8-7 1.7 0-.6 6.4 1.3 6.4 1.5 0 2.3-3.2 3.8-3.2 1.2 0 .7 2.5 2 2.5.9 0 1.8-.9 2.6-1.8" />
      <path d="M3 20h18" />
    </IconFrame>
  )
}

/** Tiga penggeser: grup Settings. */
export function SettingsIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </IconFrame>
  )
}

/** Perisai dengan centang: menu User Role. */
export function ShieldCheckIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </IconFrame>
  )
}

export function PlusIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M12 5v14M5 12h14" />
    </IconFrame>
  )
}

/** Corong: menyaring daftar. */
export function FilterIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M4 5h16l-6.2 7.4V18l-3.6 2v-7.6L4 5z" />
    </IconFrame>
  )
}

export function TagIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <path d="M7.5 7.5h.01" />
    </IconFrame>
  )
}

export function CalculatorIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="5" y="2.5" width="14" height="19" rx="2" />
      <path d="M8.5 6.5h7v3h-7z" />
      <path d="M8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 17.5h.01M12 17.5h.01M15.5 17.5h.01" />
    </IconFrame>
  )
}

export function LayersIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="m12 3 9 5-9 5-9-5 9-5z" />
      <path d="m3 13 9 5 9-5" />
    </IconFrame>
  )
}

/** Panah melengkung ke kiri: Return to Staff (dikembalikan ke staf). */
export function UndoIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </IconFrame>
  )
}

export function ImageIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </IconFrame>
  )
}

/** Grup Purchasing. */
export function ShoppingCartIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 2-1.6L22 7H6.2" />
    </IconFrame>
  )
}

/** Uang kertas (FTR CBD, bayar sebelum barang dikirim). */
export function BanknoteIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01M18 12h.01" />
    </IconFrame>
  )
}

/** Persen (FTR DP, uang muka). */
export function PercentIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M19 5 5 19" />
      <circle cx="6.5" cy="6.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
    </IconFrame>
  )
}

/** Kotak barang (General Request: permintaan barang ke Purchasing). */
export function PackageIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
      <path d="M12 22V12" />
      <path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7" />
      <path d="m7.5 4.27 9 5.15" />
    </IconFrame>
  )
}

/** Daftar dengan centang (Payment List first approval). */
export function ListChecksIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="m3 7 2 2 4-4" />
      <path d="m3 17 2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </IconFrame>
  )
}

/** Kuitansi (Payment Voucher). */
export function ReceiptIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
      <path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" />
      <path d="M12 17.5v-11" />
    </IconFrame>
  )
}

/** Kartu pembayaran (Payment Regular). */
export function CreditCardIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
      <path d="M6 15h4" />
    </IconFrame>
  )
}

/** Bank dengan panah masuk (Incoming Bank). */
export function BankInIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M3 21h18" />
      <path d="M5 21v-8M9 21v-8M15 21v-8M19 21v-8" />
      <path d="M12 2v7" />
      <path d="m8.5 5.5 3.5 3.5 3.5-3.5" />
    </IconFrame>
  )
}

/** Bank dengan panah keluar (Outgoing Bank). */
export function BankOutIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <path d="M3 21h18" />
      <path d="M5 21v-8M9 21v-8M15 21v-8M19 21v-8" />
      <path d="M12 9V2" />
      <path d="m8.5 5.5 3.5-3.5 3.5 3.5" />
    </IconFrame>
  )
}

/** Tumpukan koin dengan panah masuk (Petty Cash In). */
export function CoinsInIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <ellipse cx="9" cy="7" rx="6" ry="3" />
      <path d="M3 7v5c0 1.66 2.69 3 6 3s6-1.34 6-3V7" />
      <path d="M3 12v5c0 1.66 2.69 3 6 3 1.3 0 2.5-.2 3.5-.6" />
      <path d="M19 13v8" />
      <path d="m16 18 3 3 3-3" />
    </IconFrame>
  )
}

/** Tumpukan koin dengan panah keluar (Petty Cash Out). */
export function CoinsOutIcon(properties: IconProperties) {
  return (
    <IconFrame {...properties}>
      <ellipse cx="9" cy="7" rx="6" ry="3" />
      <path d="M3 7v5c0 1.66 2.69 3 6 3s6-1.34 6-3V7" />
      <path d="M3 12v5c0 1.66 2.69 3 6 3 1.3 0 2.5-.2 3.5-.6" />
      <path d="M19 21v-8" />
      <path d="m16 16 3-3 3 3" />
    </IconFrame>
  )
}
