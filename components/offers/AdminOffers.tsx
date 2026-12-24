'use client'

/** Admin list of every seller's quantity offers: filters, create, edit, disable, delete. */

import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/axios'
import OfferForm, { type OfferRow } from './OfferForm'
import { SellerPicker, fmtDT, apiErrorText, input, button, primary, type Seller } from './shared'

const COLOR: Record<OfferRow['status'], string> = { active: '#10b981', scheduled: '#6366f1', ended: '#64748b', paused: '#f59e0b', disabled: '#ef4444' }

export default function AdminOffers() {
  const [rows, setRows] = useState<OfferRow[]>([])
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [seller, setSeller] = useState<Seller | null>(null)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<{ offer: OfferRow | null } | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api.get('/admin/offers', { params: { page, per_page: 20, seller_id: seller?.id, status: status || undefined, search: search || undefined } })
      .then(r => { setRows(r.data.data.data); setLastPage(r.data.data.last_page); setError('') })
      .catch(err => setError(apiErrorText(err)))
  }, [page, seller, status, search])
  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t) }, [load, search])

  const act = async (action: () => Promise<unknown>) => {
    try { await action(); load() } catch (err) { setError(apiErrorText(err)) }
  }
  const cell: React.CSSProperties = { padding: '10px 14px', fontSize: 12.5, color: '#cbd5e1', verticalAlign: 'top' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 220px' }}><SellerPicker value={seller} onChange={s => { setSeller(s); setPage(1) }} /></div>
        <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder="Product name…" style={{ ...input, flex: '1 1 160px', width: 'auto' }} />
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} style={{ ...input, width: 'auto' }}>
          <option value="">All status</option>
          <option value="active">Live</option>
          <option value="scheduled">Scheduled</option>
          <option value="paused">Paused</option>
          <option value="ended">Ended</option>
          <option value="disabled">Disabled</option>
        </select>
        <button type="button" style={primary} onClick={() => setForm({ offer: null })}>New quantity offer</button>
      </div>
      {error && <p role="alert" style={{ margin: 0, color: '#f87171', fontSize: 13 }}>{error}</p>}

      <div style={{ background: '#161b27', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
          <thead>
            <tr style={{ textAlign: 'left', fontSize: 10, textTransform: 'uppercase', color: '#64748b' }}>
              {['Product', 'Seller', 'Offer', 'Status', 'Created by', 'Sold', 'Actions'].map(h => <th key={h} style={{ padding: '9px 14px' }}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(o => (
              <tr key={o.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <td style={cell}><strong style={{ color: '#f1f5f9' }}>{o.product?.name ?? '—'}</strong><br />{o.product && fmtDT(o.product.price)}{o.product && !o.product.is_live && ' · not visible'}</td>
                <td style={cell}>{o.seller.name}</td>
                <td style={cell}>{o.label}</td>
                <td style={{ ...cell, color: COLOR[o.status], fontWeight: 800 }}>{o.status}</td>
                <td style={cell}>{o.created_by}</td>
                <td style={cell}>{o.units_sold}</td>
                <td style={cell}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" style={button} onClick={() => setForm({ offer: o })}>Edit</button>
                    <button type="button" style={button} onClick={() => act(() => api.patch(`/admin/offers/${o.id}/disable`))}>
                      {o.status === 'disabled' ? 'Re-enable' : 'Disable'}
                    </button>
                    <button type="button" style={{ ...button, color: '#f87171' }}
                      onClick={() => { if (confirm('Delete this offer? Past orders do not change.')) act(() => api.delete(`/admin/offers/${o.id}`)) }}>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} style={{ ...cell, textAlign: 'center', padding: 30 }}>No quantity offer.</td></tr>}
          </tbody>
        </table>
      </div>
      {lastPage > 1 && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center', color: '#94a3b8', fontSize: 12 }}>
          <button type="button" style={button} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
          {page} / {lastPage}
          <button type="button" style={button} disabled={page >= lastPage} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      )}
      {form && <OfferForm offer={form.offer} onClose={() => setForm(null)} onSaved={() => { setForm(null); load() }} />}
    </div>
  )
}
