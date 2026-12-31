import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { CheckIcon, ChevronDownIcon, FilterIcon, SearchIcon, XIcon } from '@/components/icons'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import { groupMenus } from '../menuGroups'
import { lookOfGroup, lookOfMenu, lookStyle } from '../menuLooks'
import type { AppMenu, MenuLooks } from '../types'

/** Kunci pilihan "All menus" di daftar; kunci menu asli tidak pernah kosong. */
const ALL_MENUS = ''
/** Tinggi daftar di PC: paling tinggi segini, dan dibuka ke atas kalau ruang di bawah tombol kurang dari ini. */
const POPUP_MAX_HEIGHT = 440
const POPUP_ROOM_NEEDED = 300
/** Jarak daftar dari tombol ditambah sisa ruang di tepi layar. */
const POPUP_EDGE_SPACE = 20
/** Warna pilihan "All menus": navy seperti ikon saringan. */
const ALL_MENUS_STYLE = { '--menu-color': 'var(--color-navy)', '--menu-tint': '#eef3fa' } as CSSProperties

interface MenuFilterProperties {
  menus: AppMenu[]
  userCounts: Record<string, number>
  /** Jumlah semua user yang punya menu, untuk pilihan "All menus". */
  usersWithAccess: number
  chosenKey: string | null
  looks: MenuLooks | undefined
  onChange: (menuKey: string | null) => void
}

function describeUserCount(count: number) {
  return `${count} ${count === 1 ? 'user' : 'users'}`
}

/**
 * Saringan "hanya user dengan menu ini". Di PC daftarnya turun di bawah tombol, di HP muncul dari bawah layar.
 * Menu dikelompokkan per grup dengan ikon, warna, dan jumlah user, dengan kotak cari di atasnya. Bisa
 * dipakai dengan keyboard: panah untuk pindah, Enter untuk memilih, Escape untuk menutup.
 */
export function MenuFilter({ menus, userCounts, usersWithAccess, chosenKey, looks, onChange }: MenuFilterProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const [isOpen, setIsOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [activeKey, setActiveKey] = useState(ALL_MENUS)
  const [placement, setPlacement] = useState({ opensUp: false, maxHeight: POPUP_MAX_HEIGHT })
  const filterElement = useRef<HTMLDivElement>(null)
  const popupElement = useRef<HTMLDivElement>(null)
  const triggerButton = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const listElement = useRef<HTMLDivElement>(null)
  const listId = useId()

  const chosen = menus.find((menu) => menu.key === chosenKey)
  const chosenLook = chosen && lookOfMenu(looks, chosen.key)
  const ChosenIcon = chosenLook?.icon ?? FilterIcon

  const search = searchText.trim().toLowerCase()
  const shownMenus = search
    ? menus.filter((menu) => `${menu.name} ${menu.group}`.toLowerCase().includes(search))
    : menus
  // Urutan pilihan sama dengan urutan tampil: "All menus" lalu menu per grup.
  const optionKeys = [
    ...(search ? [] : [ALL_MENUS]),
    ...groupMenus(shownMenus).flatMap((group) => group.menus.map((menu) => menu.key)),
  ]
  const currentKey = optionKeys.includes(activeKey) ? activeKey : optionKeys[0]
  const optionId = (key: string) => `${listId}-${key || 'all'}`
  const activeOptionId = currentKey === undefined ? undefined : optionId(currentKey)
  const chosenOptionId = optionId(chosenKey ?? ALL_MENUS)

  // Saat dibuka: di PC fokus ke kotak cari; di HP ke daftar, supaya keyboard tidak langsung muncul menutupi daftar.
  useEffect(() => {
    if (!isOpen) return
    if (!isPhoneScreen) searchInput.current?.focus()
    else listElement.current?.focus({ preventScroll: true })
    document.getElementById(chosenOptionId)?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, isPhoneScreen, chosenOptionId])

  // Tutup kalau pengguna menekan di luar tombol dan daftar.
  useEffect(() => {
    if (!isOpen) return

    function closeWhenPressedOutside(event: PointerEvent) {
      const target = event.target as Node
      if (filterElement.current?.contains(target) || popupElement.current?.contains(target)) return
      setIsOpen(false)
    }

    document.addEventListener('pointerdown', closeWhenPressedOutside)
    return () => document.removeEventListener('pointerdown', closeWhenPressedOutside)
  }, [isOpen])

  function open() {
    // Di PC daftar dibuat setinggi ruang yang ada, supaya tidak terpotong di bawah layar laptop.
    const triggerBox = triggerButton.current?.getBoundingClientRect()
    if (triggerBox) {
      const navbarBottom = document.querySelector('.navbar')?.getBoundingClientRect().bottom ?? 0
      const roomBelow = window.innerHeight - triggerBox.bottom - POPUP_EDGE_SPACE
      const roomAbove = triggerBox.top - navbarBottom - POPUP_EDGE_SPACE
      const opensUp = roomBelow < POPUP_ROOM_NEEDED && roomAbove > roomBelow
      setPlacement({ opensUp, maxHeight: Math.min(POPUP_MAX_HEIGHT, Math.max(opensUp ? roomAbove : roomBelow, 180)) })
    }
    setSearchText('')
    setActiveKey(chosenKey ?? ALL_MENUS)
    setIsOpen(true)
  }

  function close(returnsFocus: boolean) {
    setIsOpen(false)
    if (returnsFocus) triggerButton.current?.focus({ preventScroll: true })
  }

  function choose(key: string) {
    close(true)
    if (key !== (chosenKey ?? ALL_MENUS)) onChange(key || null)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = currentKey === undefined ? -1 : optionKeys.indexOf(currentKey)
    const isTypingInSearch = event.target === searchInput.current
    let nextIndex: number | null = null

    switch (event.key) {
      case 'ArrowDown':
        nextIndex = Math.min(index + 1, optionKeys.length - 1)
        break
      case 'ArrowUp':
        nextIndex = Math.max(index - 1, 0)
        break
      case 'Home':
        if (!isTypingInSearch) nextIndex = 0
        break
      case 'End':
        if (!isTypingInSearch) nextIndex = optionKeys.length - 1
        break
      case 'Enter':
        if (currentKey === undefined) return
        event.preventDefault()
        choose(currentKey)
        return
      case 'Escape':
        event.preventDefault()
        event.stopPropagation()
        close(true)
        return
      case 'Tab':
        close(false)
        return
      default:
        return
    }

    if (nextIndex === null || optionKeys.length === 0) return
    event.preventDefault()
    const nextKey = optionKeys[nextIndex]
    setActiveKey(nextKey)
    document.getElementById(optionId(nextKey))?.scrollIntoView({ block: 'nearest' })
  }

  const popupContent = (
    <>
      {isPhoneScreen && (
        <div className="menu-filter-sheet-head">
          <span className="menu-filter-sheet-grip" aria-hidden="true" />
          <b>Show users of</b>
          <button type="button" className="menu-filter-sheet-close" aria-label="Close" onClick={() => close(true)}>
            <XIcon size={16} />
          </button>
        </div>
      )}

      <label className="menu-filter-search">
        <SearchIcon size={16} />
        <input
          ref={searchInput}
          type="search"
          placeholder="Find menu"
          aria-label="Find menu"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
      </label>

      <div
        ref={listElement}
        id={listId}
        className="menu-filter-list"
        role="listbox"
        aria-label="Menus"
        tabIndex={-1}
        aria-activedescendant={activeOptionId}
      >
        {!search && (
          <FilterOption
            optionKey={ALL_MENUS}
            id={optionId(ALL_MENUS)}
            isChosen={!chosen}
            isActive={currentKey === ALL_MENUS}
            onChoose={choose}
            onPoint={setActiveKey}
            style={ALL_MENUS_STYLE}
            icon={<FilterIcon size={16} />}
            name="All menus"
            count={usersWithAccess}
          />
        )}

        {groupMenus(shownMenus).map(({ group, menus: groupMenuList }, groupIndex) => {
          const groupLook = lookOfGroup(looks, group)
          const GroupIcon = groupLook.icon
          const headingId = `${listId}-group-${groupIndex}`
          return (
            <div
              key={group}
              className="menu-filter-group"
              role="group"
              aria-labelledby={headingId}
              style={lookStyle(groupLook)}
            >
              <div id={headingId} className="menu-filter-group-name">
                <span className="menu-filter-group-icon">
                  <GroupIcon size={12} />
                </span>
                {group}
              </div>
              {groupMenuList.map((menu) => {
                const look = lookOfMenu(looks, menu.key)
                const MenuIcon = look.icon
                return (
                  <FilterOption
                    key={menu.key}
                    optionKey={menu.key}
                    id={optionId(menu.key)}
                    isChosen={menu.key === chosenKey}
                    isActive={menu.key === currentKey}
                    onChoose={choose}
                    onPoint={setActiveKey}
                    style={lookStyle(look)}
                    icon={<MenuIcon size={16} />}
                    name={menu.name}
                    count={userCounts[menu.key] ?? 0}
                  />
                )
              })}
            </div>
          )
        })}

        {shownMenus.length === 0 && <p className="menu-filter-empty">No menu matches “{searchText.trim()}”.</p>}
      </div>
    </>
  )

  const filterClassName = ['menu-filter', chosen && 'is-chosen', isOpen && 'is-open'].filter(Boolean).join(' ')

  return (
    <div ref={filterElement} className={filterClassName} style={chosenLook && lookStyle(chosenLook)}>
      <span className="menu-filter-icon">
        <ChosenIcon size={18} />
      </span>
      <button
        ref={triggerButton}
        type="button"
        className="menu-filter-button"
        aria-label={`Show users of ${chosen?.name ?? 'all menus'}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        disabled={menus.length === 0}
        onClick={() => (isOpen ? close(false) : open())}
        onKeyDown={(event) => {
          if (isOpen || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
          event.preventDefault()
          open()
        }}
      >
        <span className="menu-filter-label">{chosen?.name ?? 'All menus'}</span>
      </button>
      {chosen ? (
        <button type="button" className="menu-filter-clear" aria-label="Show all menus" onClick={() => onChange(null)}>
          <XIcon size={14} />
        </button>
      ) : (
        <span className="menu-filter-chevron">
          <ChevronDownIcon size={16} />
        </span>
      )}

      {isOpen &&
        (isPhoneScreen ? (
          createPortal(
            <div ref={popupElement} className="menu-filter-sheet-layer">
              <div className="menu-filter-backdrop" onClick={() => close(true)} />
              <div
                className="menu-filter-popup is-sheet"
                role="dialog"
                aria-label="Show users of"
                onKeyDown={handleKeyDown}
              >
                {popupContent}
              </div>
            </div>,
            document.body,
          )
        ) : (
          <div
            ref={popupElement}
            className={placement.opensUp ? 'menu-filter-popup is-up' : 'menu-filter-popup'}
            style={{ maxHeight: placement.maxHeight }}
            onKeyDown={handleKeyDown}
          >
            {popupContent}
          </div>
        ))}
    </div>
  )
}

/** Satu baris pilihan: ikon berwarna menu, nama, jumlah user, dan centang kalau sedang dipilih. */
function FilterOption({
  optionKey,
  id,
  style,
  icon,
  name,
  count,
  isChosen,
  isActive,
  onChoose,
  onPoint,
}: {
  optionKey: string
  id: string
  style: CSSProperties
  icon: ReactNode
  name: string
  count: number
  isChosen: boolean
  isActive: boolean
  onChoose: (optionKey: string) => void
  onPoint: (optionKey: string) => void
}) {
  const className = ['menu-filter-option', isChosen && 'is-chosen', isActive && 'is-active'].filter(Boolean).join(' ')

  return (
    <div
      id={id}
      className={className}
      role="option"
      aria-selected={isChosen}
      style={style}
      onClick={() => onChoose(optionKey)}
      // Hanya mouse yang menyorot baris; di layar sentuh, menggulir daftar tidak boleh memindahkan sorotan.
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse' && !isActive) onPoint(optionKey)
      }}
    >
      <span className="menu-filter-option-icon">{icon}</span>
      <span className="menu-filter-option-name">{name}</span>
      <span className={count === 0 ? 'menu-filter-option-count is-zero' : 'menu-filter-option-count'}>
        {describeUserCount(count)}
      </span>
      <span className="menu-filter-option-check">{isChosen && <CheckIcon size={16} />}</span>
    </div>
  )
}
