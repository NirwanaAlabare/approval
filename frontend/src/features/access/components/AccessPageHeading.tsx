import type { ComponentType, CSSProperties, ReactNode } from 'react'

import { SettingsIcon } from '@/components/icons'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

/** Warna grup Settings (sama dengan grup di halaman Modules). */
const SETTINGS_COLORS = { '--module-color': '#4f5bd5', '--module-tint': '#eceefc' } as CSSProperties

interface AccessPageHeadingProperties {
  titleId: string
  title: string
  description: string
  icon: ComponentType<{ size?: number }>
  /** Pil angka kecil di bawah judul, misalnya "3 users with access". */
  chips?: ReactNode
}

/**
 * Banner navy halaman pengaturan (User Role), seperti banner halaman grup modul.
 * Di HP kecil: ikon dan judul; di tablet dan PC ditambah label "Settings" dan keterangan.
 */
export function AccessPageHeading({ titleId, title, description, icon: Icon, chips }: AccessPageHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone module-group-hero" style={SETTINGS_COLORS}>
        <span className="module-group-hero-icon">
          <Icon size={20} />
        </span>
        <div>
          <h1 id={titleId}>{title}</h1>
          {chips && <div className="hero-chips">{chips}</div>}
        </div>
      </section>
    )
  }

  return (
    <section className="page-hero is-compact module-group-hero" style={SETTINGS_COLORS}>
      <div>
        <span className="hero-kicker">
          <SettingsIcon size={14} />
          Settings
        </span>
        <h1 id={titleId}>
          <span className="module-group-hero-icon">
            <Icon size={24} />
          </span>
          {title}
        </h1>
        <p>{description}</p>
        {chips && <div className="hero-chips">{chips}</div>}
      </div>
    </section>
  )
}

/** Kotak "belum punya akses" kalau backend menjawab 403. */
export function NoAccessNotice({ menuName, icon: Icon }: { menuName: string; icon: ComponentType<{ size?: number }> }) {
  return (
    <div className="queue-empty">
      <span className="queue-empty-icon is-danger">
        <Icon size={22} />
      </span>
      <b>You don't have access to {menuName} yet</b>
      Ask an admin to turn on the {menuName} menu for you.
    </div>
  )
}
