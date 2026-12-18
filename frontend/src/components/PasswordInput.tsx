import { useState } from 'react'

import { EyeIcon, EyeOffIcon, LockIcon } from './icons'

type PasswordInputProperties = {
  value: string
  onChange: (newValue: string) => void
  placeholder?: string
  autoComplete?: 'current-password' | 'new-password'
}

/** Kotak password dengan ikon gembok dan tombol mata untuk menampilkan isinya. */
export function PasswordInput({ value, onChange, placeholder, autoComplete = 'current-password' }: PasswordInputProperties) {
  const [passwordIsVisible, setPasswordIsVisible] = useState(false)

  return (
    <div className="input-box">
      <LockIcon size={19} />
      <input
        type={passwordIsVisible ? 'text' : 'password'}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="show-password-button"
        aria-label={passwordIsVisible ? 'Sembunyikan password' : 'Tampilkan password'}
        onClick={() => setPasswordIsVisible((wasVisible) => !wasVisible)}
      >
        {passwordIsVisible ? <EyeOffIcon size={19} /> : <EyeIcon size={19} />}
      </button>
    </div>
  )
}
