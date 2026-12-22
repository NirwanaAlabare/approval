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
