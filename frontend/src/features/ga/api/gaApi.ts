import { backendApi } from '@/lib/backendApi'

import type { Ga, GaDetail } from '../types'

export async function fetchGaList(): Promise<Ga[]> {
  const response = await backendApi.get<{ data: Ga[] }>('/ga')
  return response.data.data
}

export async function fetchGaDetail(id: number): Promise<GaDetail[]> {
  const response = await backendApi.get<{ data: GaDetail[] }>(`/ga/${id}`)
  return response.data.data
}
export async function fetchGaFoto(detailId: number): Promise<Blob> {
  const response = await backendApi.get<Blob>(`/ga-foto/${detailId}`, { responseType: 'blob' })
  return response.data
}

export async function approveGa(id: number): Promise<void> {
  await backendApi.post(`/ga/${id}/approve`)
}

export async function cancelGa(id: number, alasan: string): Promise<void> {
  await backendApi.post(`/ga/${id}/cancel`, { alasan })
}