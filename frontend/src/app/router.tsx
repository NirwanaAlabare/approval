import { createBrowserRouter } from 'react-router'

import { OnlyForGuests, OnlyForLoggedInUsers } from '@/features/auth'
import { MainLayout } from '@/layouts/MainLayout'
import { ApprovalPaymentVoucherListPage } from '@/pages/ApprovalPaymentVoucherListPage'
import { ChangePasswordPage } from '@/pages/ChangePasswordPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { LoginPage } from '@/pages/LoginPage'
import { PageNotFound } from '@/pages/PageNotFound'

/**
 * Daftar semua halaman aplikasi.
 * Untuk menambah halaman baru: buat file di folder pages/, lalu daftarkan di sini.
 */
export const router = createBrowserRouter([
  {
    // Halaman untuk yang BELUM login
    element: <OnlyForGuests />,
    children: [{ path: '/login', element: <LoginPage /> }],
  },
  {
    // Halaman untuk yang SUDAH login, semuanya memakai MainLayout (header + menu)
    element: <OnlyForLoggedInUsers />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/approval/payment-voucher-list', element: <ApprovalPaymentVoucherListPage /> },
          { path: '/change-password', element: <ChangePasswordPage /> },
        ],
      },
    ],
  },
  {
    // Alamat yang tidak terdaftar
    path: '*',
    element: <PageNotFound />,
  },
])
