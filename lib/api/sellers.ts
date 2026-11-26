// lib/api/sellers.ts — replace your existing file entirely
import api from '../axios'

interface SellersParams {
  status?: string
  pickup_status?: string
  delivery_mode?: string
  search?: string
  page?: number
  per_page?: number
}

export interface SellerUpdatePayload {
  name?: string
  email?: string
  phone?: string
  store_name?: string
  address?: string
  is_active?: boolean
}

export const sellersApi = {
  async list(params: SellersParams = {}) {
    const res = await api.get('/admin/sellers', { params })
    return res.data.data
  },
  async get(id: number) {
    const res = await api.get(`/admin/sellers/${id}`)
    return res.data.data
  },
  async update(id: number, payload: SellerUpdatePayload) {
    const res = await api.put(`/admin/sellers/${id}`, payload)
    return res.data.data
  },
  async delete(id: number) {
    await api.delete(`/admin/sellers/${id}`)
  },
  async changeRole(id: number, role: 'client' | 'seller') {
    await api.patch(`/admin/sellers/${id}/role`, { role })
  },
  async approve(id: number) {
    await api.patch(`/admin/sellers/${id}/approve`)
  },
  async reject(id: number, reason?: string) {
    await api.patch(`/admin/sellers/${id}/reject`, { reason })
  },
  /** Switches the delivery fee mode of one or several sellers (logged server-side). */
  async setDeliveryMode(sellerIds: number[], mode: 'included' | 'separate'): Promise<{ message: string }> {
    const res = await api.post('/admin/sellers/delivery-mode', { seller_ids: sellerIds, mode })
    return res.data
  },
  async suspend(id: number) {
    await api.patch(`/admin/sellers/${id}/suspend`)
  },
}