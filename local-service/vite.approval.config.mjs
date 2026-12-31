// Build frontend untuk Windows service (deploy.bat): aplikasi dibuka di http://<IP>:8088/approval. Kode frontend tidak
// diubah: awalan /approval ditambahkan saat build oleh plugin di bawah. Dev (npm run dev) tetap tanpa awalan. Dipakai dari folder frontend: npx vite build --config ..\local-service\vite.approval.config.mjs
import projectConfig from '../frontend/vite.config.ts'

const BASE = '/approval'

// Alamat API dari browser: /approval/api (approval-service meneruskannya ke backend), bukan /api dari .env.local.
process.env.VITE_BACKEND_API_URL = `${BASE}/api`

// Ganti teks di kode sumber saat build. Kalau teksnya tidak ada lagi (kodenya berubah), build gagal dengan pesan jelas,
// supaya tidak terpasang aplikasi yang rusak.
function replaceOnce(code, from, to, file) {
  if (!code.includes(from)) {
    throw new Error(`${file}: teks "${from}" tidak ditemukan. Sesuaikan local-service/vite.approval.config.mjs.`)
  }
  return code.replace(from, to)
}

function approvalBasePath() {
  return {
    name: 'approval-base-path',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0].replace(/\\/g, '/')
      if (file.endsWith('/src/app/router.tsx')) {
        // Semua halaman di bawah /approval: React Router diberi basename.
        return replaceOnce(
          code,
          "import { createBrowserRouter } from 'react-router'",
          "import { createBrowserRouter as createRouterWithoutBase } from 'react-router'\n" +
            `const createBrowserRouter = (routes, options) => createRouterWithoutBase(routes, { ...options, basename: '${BASE}' })`,
          'src/app/router.tsx',
        )
      }
      if (file.endsWith('/src/main.tsx')) {
        // Sesi habis: kembali ke /approval/login.
        return replaceOnce(code, "window.location.assign('/login')", `window.location.assign('${BASE}/login')`, 'src/main.tsx')
      }
      if (file.includes('/src/') && code.includes("pagePath: '/approval/")) {
        // Halaman antrean sudah diawali /approval/; tanpa ini alamatnya jadi /approval/approval/costing.
        return code.replaceAll("pagePath: '/approval/", "pagePath: '/")
      }
      return null
    },
  }
}

export default async (environment) => {
  const config = await projectConfig(environment)
  return { ...config, base: `${BASE}/`, plugins: [...(config.plugins ?? []), approvalBasePath()] }
}
