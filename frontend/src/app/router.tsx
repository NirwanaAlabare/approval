import { createBrowserRouter } from 'react-router'

import { PAYMENT_LIST_FIRST_QUEUE, PAYMENT_LIST_SECOND_QUEUE, PAYMENT_VOUCHER_LIST_QUEUE } from '@/features/approval'
import { OnlyForGuests, OnlyForLoggedInUsers } from '@/features/auth'
import { FINANCE_APPROVALS } from '@/features/finance'
import { BOM_APPROVAL, BOM_UNLOCK, COSTING_APPROVAL, COSTING_UNLOCK } from '@/features/marketing'
import {
  FTR_CBD_APPROVAL,
  FTR_DP_APPROVAL,
  GENERAL_REQUEST_APPROVAL,
  PO_GENERAL_DIRECTOR_APPROVAL,
  PO_GENERAL_MANAGER_APPROVAL,
  PO_NON_GENERAL_DIRECTOR_APPROVAL,
  PO_NON_GENERAL_MANAGER_APPROVAL,
} from '@/features/purchasing'
import { AccountLayout } from '@/layouts/AccountLayout'
import { MainLayout } from '@/layouts/MainLayout'
import { ApprovalPaymentListFirstPage } from '@/pages/ApprovalPaymentListFirstPage'
import { ApprovalPaymentListSecondPage } from '@/pages/ApprovalPaymentListSecondPage'
import { ApprovalPaymentVoucherListPage } from '@/pages/ApprovalPaymentVoucherListPage'
import { ChangePasswordPage } from '@/pages/ChangePasswordPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { FinanceApprovalPage } from '@/pages/FinanceApprovalPage'
import { GeneralRequestApprovalPage } from '@/pages/GeneralRequestApprovalPage'
import { LoginPage } from '@/pages/LoginPage'
import { MarketingApprovalPage } from '@/pages/MarketingApprovalPage'
import { ModuleGroupPage } from '@/pages/ModuleGroupPage'
import { PageNotFound } from '@/pages/PageNotFound'
import { PoGeneralApprovalPage } from '@/pages/PoGeneralApprovalPage'
import { PoNonGeneralApprovalPage } from '@/pages/PoNonGeneralApprovalPage'
import { PurchasingApprovalPage } from '@/pages/PurchasingApprovalPage'
import { SignaturePage } from '@/pages/SignaturePage'
import { UserRolePage } from '@/pages/UserRolePage'
import { GaList } from '@/features/ga'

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
          { path: '/modules/:groupId', element: <ModuleGroupPage /> },
          { path: PAYMENT_VOUCHER_LIST_QUEUE.pagePath, element: <ApprovalPaymentVoucherListPage /> },
          { path: PAYMENT_LIST_FIRST_QUEUE.pagePath, element: <ApprovalPaymentListFirstPage /> },
          { path: PAYMENT_LIST_SECOND_QUEUE.pagePath, element: <ApprovalPaymentListSecondPage /> },
          ...FINANCE_APPROVALS.map((approval) => ({
            path: approval.pagePath,
            element: <FinanceApprovalPage approval={approval} />,
          })),
          { path: COSTING_APPROVAL.pagePath, element: <MarketingApprovalPage approval={COSTING_APPROVAL} /> },
          { path: BOM_APPROVAL.pagePath, element: <MarketingApprovalPage approval={BOM_APPROVAL} /> },
          { path: COSTING_UNLOCK.pagePath, element: <MarketingApprovalPage approval={COSTING_UNLOCK} /> },
          { path: BOM_UNLOCK.pagePath, element: <MarketingApprovalPage approval={BOM_UNLOCK} /> },
          { path: FTR_CBD_APPROVAL.pagePath, element: <PurchasingApprovalPage approval={FTR_CBD_APPROVAL} /> },
          { path: FTR_DP_APPROVAL.pagePath, element: <PurchasingApprovalPage approval={FTR_DP_APPROVAL} /> },
          { path: GENERAL_REQUEST_APPROVAL.pagePath, element: <GeneralRequestApprovalPage /> },
          {
            path: PO_GENERAL_MANAGER_APPROVAL.pagePath,
            element: <PoGeneralApprovalPage approval={PO_GENERAL_MANAGER_APPROVAL} />,
          },
          {
            path: PO_GENERAL_DIRECTOR_APPROVAL.pagePath,
            element: <PoGeneralApprovalPage approval={PO_GENERAL_DIRECTOR_APPROVAL} />,
          },
          {
            path: PO_NON_GENERAL_MANAGER_APPROVAL.pagePath,
            element: <PoNonGeneralApprovalPage approval={PO_NON_GENERAL_MANAGER_APPROVAL} />,
          },
          {
            path: PO_NON_GENERAL_DIRECTOR_APPROVAL.pagePath,
            element: <PoNonGeneralApprovalPage approval={PO_NON_GENERAL_DIRECTOR_APPROVAL} />,
          },
          { path: '/ga', element: <GaList /> },
          { path: '/settings/user-role', element: <UserRolePage /> },
          {
            // Halaman akun: satu kartu dengan menu Change password / Digital signature
            element: <AccountLayout />,
            children: [
              { path: '/change-password', element: <ChangePasswordPage /> },
              { path: '/signature', element: <SignaturePage /> },
            ],
          },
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
