import { RouterProvider } from 'react-router'

import { AuthenticationProvider } from '@/features/auth'

import { router } from './router'

export function App() {
  return (
    <AuthenticationProvider>
      <RouterProvider router={router} />
    </AuthenticationProvider>
  )
}
