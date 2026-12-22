// Semua pengaturan yang berasal dari file .env dikumpulkan di sini,
// supaya bagian lain aplikasi tidak perlu membaca import.meta.env secara langsung.

export const backendApiUrl: string = import.meta.env.VITE_BACKEND_API_URL || '/api'
