'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import api from '@/lib/axios'

export const fmtDT = (n: number) =>
  new Intl.NumberFormat('fr-TN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(n) + ' DT'

export const apiErrorText = (err: any): string =>
  Object.values<string[]>(err?.response?.data?.errors ?? {})[0]?.[0] ?? err?.response?.data?.message ?? err?.message ?? 'Request failed'

export interface Seller { id: number; name: string; email?: string }

export const input: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: '#0d1117', border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 9, padding: '9px 12px', fontSize: 13, color: '#f1f5f9', outline: 'none',
}
export const button: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 14px', borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: '#cbd5e1', cursor: 'pointer', fontSize: 12, fontWeight: 700,
}
export const primary: React.CSSProperties = { ...button, background: '#db142e', border: '1px solid #db142e', color: '#fff' }

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <div role="dialog" aria-modal="true" aria-label={title} style={{ width: '100%', maxWidth: 560, maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: '#161b27', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: '#f1f5f9' }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ ...button, padding: 8 }}><X size={15} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>{children}</div>
      </div>
    </div>
  )
}

export function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8' }}>
      {text}
      {children}
    </label>
  )
}

/** Search a seller by shop name, name or email, then pick one. */
export function SellerPicker({ value, onChange }: { value: Seller | null; onChange: (s: Seller | null) => void }) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Seller[]>([])
  useEffect(() => {
    if (value) return
    const timer = setTimeout(() => {
      api.get('/admin/offers/sellers', { params: { search } }).then(r => setResults(r.data.data)).catch(() => setResults([]))
    }, 250)
    return () => clearTimeout(timer)
  }, [search, value])

  if (value) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, ...input }}>
        <strong>{value.name}</strong>
        <button type="button" onClick={() => onChange(null)} style={{ ...button, padding: '4px 10px' }}>Change</button>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search a seller by shop, name or email…" style={input} />
      <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {results.map(s => (
          <button key={s.id} type="button" onClick={() => onChange(s)} style={{ ...button, justifyContent: 'space-between' }}>
            <span>{s.name}</span><span style={{ color: '#64748b', fontWeight: 500 }}>{s.email}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export interface SellerProduct {
  id: number
  name: string
  price: number
  parcel_size?: string | null
  is_active?: boolean
  is_approved?: boolean
}

export function useSellerProducts(sellerId: number | null) {
  const [products, setProducts] = useState<SellerProduct[]>([])
  useEffect(() => {
    setProducts([])
    if (!sellerId) return
    let stale = false
    api.get(`/admin/offers/sellers/${sellerId}/products`, { params: { all: 1 } })
      .then(r => { if (!stale) setProducts((r.data.data ?? []).map((p: any) => ({ ...p, price: Number(p.price) || 0 }))) })
      .catch(() => {})
    return () => { stale = true }
  }, [sellerId])
  return products
}
