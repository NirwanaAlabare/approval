# Frontend

React 19 + TypeScript + Vite, terhubung ke backend Go di folder `../backend`.

## Menjalankan

```bash
npm install
npm run dev
```

Jalankan backend Go lebih dulu (default di `http://localhost:8081`). Saat development,
semua request ke `/api/...` diteruskan oleh Vite ke backend, jadi backend tidak perlu mengatur CORS.
Kalau alamat backend berbeda, salin `.env.example` menjadi `.env.local` lalu ubah `BACKEND_ADDRESS`.

## Struktur folder

```
src/
├── app/             Setup aplikasi: App.tsx dan daftar halaman (router.tsx)
├── assets/          Gambar, misalnya logo NDS
├── components/      Komponen tampilan yang dipakai banyak fitur (ikon, PasswordInput)
├── config/          Pengaturan dari file .env
├── features/        Satu folder per fitur bisnis
│   └── auth/
│       ├── api/         Pemanggilan endpoint backend (/login, /me, /change-password)
│       ├── components/  LoginForm, ChangePasswordForm, penjaga halaman
│       ├── context/     State "siapa yang sedang login"
│       ├── hooks/       useAuthentication(), useProfileOfLoggedInUser()
│       ├── storage/     Menyimpan sesi login di browser
│       ├── types.ts     Bentuk data
│       └── index.ts     Pintu depan fitur: import dari '@/features/auth'
├── layouts/         Kerangka halaman (navbar, menu profil)
├── lib/             Kode umum yang tidak tahu soal fitur apa pun (backendApi, pesan error)
├── pages/           Satu file per halaman, isinya tipis: cuma merangkai komponen dari features
└── main.tsx
```

## Aturan sederhana

1. **Halaman tidak memanggil backend secara langsung.** Pemanggilan API ada di folder `api/` milik fiturnya.
2. **Arah import satu arah:** `app` → `pages` / `layouts` → `features` → `lib`.
   Folder `lib/` tidak boleh import dari `features/`.
3. **Dari luar fitur, import lewat `index.ts`-nya**, misalnya `import { useAuthentication } from '@/features/auth'`.
4. **Pakai `@/`** untuk import, bukan `../../../`.
5. **Nama dibuat jelas walau panjang**, misalnya `fetchProfileOfLoggedInUser` lebih baik daripada `getMe`.

## Menambah fitur baru (contoh: approval)

1. Buat folder `src/features/approval/` berisi `api/`, `components/`, `types.ts`, dan `index.ts`.
2. Buat halamannya di `src/pages/ApprovalListPage.tsx`.
3. Daftarkan halamannya di `src/app/router.tsx`, lalu tambahkan menunya di `src/layouts/MainLayout.tsx`.
