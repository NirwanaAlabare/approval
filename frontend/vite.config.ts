import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const environmentVariables = loadEnv(mode, process.cwd(), '')

  // Alamat backend Go. Bisa diganti lewat file .env (lihat .env.example).
  const backendAddress = environmentVariables.BACKEND_ADDRESS || 'http://localhost:8081'

  return {
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    plugins: [react()],

    resolve: {
      alias: {
        // Supaya bisa menulis `import ... from '@/features/auth'`
        // daripada `import ... from '../../../features/auth'`.
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },

    server: {
      // Supaya bisa dibuka dari perangkat lain di jaringan yang sama (HP, tablet, laptop lain)
      // lewat IP PC ini, misalnya http://<IP-PC>:5173. Tanpa ini hanya bisa lewat localhost.
      host: true,
      proxy: {
        // Semua request ke /api/... diteruskan ke backend Go tanpa awalan /api.
        // Contoh: /api/login -> http://localhost:8081/login
        // Karena lewat proxy, backend tidak perlu mengatur CORS saat development.
        '/api': {
          target: backendAddress,
          changeOrigin: true,
          rewrite: (requestPath) => requestPath.replace(/^\/api/, ''),
        },
      },
    },
  }
})
