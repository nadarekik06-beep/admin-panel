/** Admin smart exchanges (/api/admin/exchanges, role:admin). {id} is the complaint id. */

import api from './axios'
import { downloadPdf } from './api/orders'

export interface ExchangeRow {
  id: number; reference: string; status: string; stage: string; created_at: string; since: string
  overdue: boolean; seller_fault: boolean; seller_problem: boolean; sync_status: string | null
  order_id: number; order_number: string | null
  client: { is_guest: boolean; name: string | null; phone: string | null; email: string | null }
  seller: { id: number | null; name: string | null }
  old_label: string; new_label: string; new_image_url: string | null; quantity: number; total_to_pay: number
}

export interface ExchangeDetail extends ExchangeRow {
  complaint_type: string; reason_label: string; description: string; image_urls: string[]
  admin_note: string | null; rejection_reason: string | null
  original_item: { product_name: string; variant_label: string | null; image_url: string | null; quantity: number } | null
  exchange: {
    quantity: number; price_basis: string; paid_unit_price: string; new_unit_price: string; price_difference: string
    default_fee: string; client_fee: string; intigo_cost: string; fee_waived: boolean; fee_note: string | null
    seller_difference: string; commission_rate: string; commission_amount: string; seller_credit: string
    old_label: string; old_image_url: string | null; new_label: string; new_image_url: string | null; same_item: boolean
    new_preparation_days: number | null; parcel_size: string; seller_problem_note: string | null; credited_at: string | null
    cod: number; seller_charge: number; stock_held: boolean; live_stock: number | null; replacement_made_to_order?: boolean; has_slip: boolean; slip_shared: boolean
  }
  client_address: { name: string | null; phone: string | null; phone_secondary: string | null; address: string | null; delegation: string | null; postal_code: string | null; wilaya: string | null; notes: string | null }
  seller_pickup: { shop_name: string | null; contact: string | null; phone: string | null; address: string | null; city: string | null; postal_code: string | null; wilaya: string | null }
  parcel: { tracking: string | null; sync_status: string | null; sync_error: string | null; carrier_status: string | null; carrier_at: string | null; problems: string[] }
  timeline: { status: string; at: string; by: string | null; role: string | null; note: string | null; from: string | null; to: string | null }[]
  whatsapp: { phone: string | null; text: string; url: string | null; sent_at: string | null; count: number; reminder_due: boolean } | null
  actions: Record<string, boolean>
}

export interface ExchangeSettings { enabled: boolean; client_fee: number; intigo_cost: number; waive_fee_seller_fault: boolean; window_hours: number }

export interface SuggestionCard {
  product_id: number; name: string; image_url: string | null
  options: { variant_id: number | null; label: string | null; stock: number; price: number; difference: number; selectable: boolean }[]
}

type One = { success: boolean; message: string | null; data: ExchangeDetail }

/** Axios errors carry the server's own sentence. */
async function call<T>(request: Promise<{ data: T }>): Promise<T> {
  try { return (await request).data } catch (e: any) {
    const errors = e?.response?.data?.errors
    throw new Error((errors && (Object.values(errors)[0] as string[])[0]) || e?.response?.data?.message || e?.message || 'Request failed')
  }
}

export const adminExchangeApi = {
  stats: () => call<{ data: { total: number; by_stage: Record<string, number>; overdue: number; to_send: number; seller_problems: number } }>(api.get('/admin/exchanges/stats')),
  list: (params: Record<string, unknown>) => call<{ data: { data: ExchangeRow[]; current_page: number; last_page: number; total: number } }>(api.get('/admin/exchanges', { params })),
  get: (id: number) => call<One>(api.get(`/admin/exchanges/${id}`)),
  step: (id: number, step: string, body: Record<string, unknown> = {}) => call<One>(api.patch(`/admin/exchanges/${id}/${step}`, body)),
  suggestions: (id: number, search: string, page = 1) => call<{ data: { same_product: SuggestionCard[]; others: { data: SuggestionCard[]; has_more: boolean } } }>(api.get(`/admin/exchanges/${id}/suggestions`, { params: { search: search || undefined, page } })),
  uploadSlip: (id: number, file: File, shareWithSeller: boolean) => { const fd = new FormData(); fd.append('file', file); fd.append('share_with_seller', shareWithSeller ? '1' : '0'); return call<One>(api.post(`/admin/exchanges/${id}/slip`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })) },
  openSlip: async (id: number) => {
    const res = await api.get(`/admin/exchanges/${id}/slip`, { responseType: 'blob' })
    const url = URL.createObjectURL(res.data as Blob)
    window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  },
  slipPdf: (id: number, reference: string) => downloadPdf(() => api.get(`/admin/complaints/${id}/return-slip`, { responseType: 'blob', timeout: 120_000 }), `CT-${reference}-exchange-slip.pdf`),
  whatsappSent: (id: number) => call<One>(api.post(`/admin/exchanges/${id}/whatsapp-sent`)),
  settings: () => call<{ data: ExchangeSettings }>(api.get('/admin/exchange-settings')),
  saveSettings: (body: ExchangeSettings) => call<{ data: ExchangeSettings; message: string }>(api.put('/admin/exchange-settings', body)),
}
