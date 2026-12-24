'use client'

/** Create or edit a quantity offer for a seller. Amounts are the server preview's, the same the seller sees. */

import { useEffect, useState } from 'react'
import api from '@/lib/axios'
import { Modal, Label, SellerPicker, useSellerProducts, fmtDT, apiErrorText, input, button, primary, type Seller } from './shared'

export type Preset = 'second_discount' | 'third_free' | 'quantity_price'

export interface OfferRow {
  id: number
  preset: Preset
  label: string
  status: 'active' | 'scheduled' | 'ended' | 'paused' | 'disabled'
  is_active: boolean
  starts_at: string | null
  ends_at: string | null
  created_by: 'seller' | 'admin'
  units_sold: number
  tiers: { quantity: number; value: number; parcel_size: string | null }[]
  product: { id: number; name: string; price: number; image_url: string | null; is_live: boolean } | null
  seller: { id: number; name: string }
}

interface PreviewRow {
  quantity: number; total: number; products_total: number; commission: number; you_receive: number; savings: number; hidden: boolean
}

const SIZES = ['S', 'L', 'XL']
const tunisLocal = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)).replace(' ', 'T') : ''

export default function OfferForm({ offer, onClose, onSaved }: { offer: OfferRow | null; onClose: () => void; onSaved: () => void }) {
  const [seller, setSeller] = useState<Seller | null>(offer ? offer.seller : null)
  const products = useSellerProducts(seller?.id ?? null)
  const [productId, setProductId] = useState<number>(offer?.product?.id ?? 0)
  const product = products.find(p => p.id === productId)

  const tierOf = (q: number) => offer?.tiers.find(t => t.quantity === q)
  const [preset, setPreset] = useState<Preset>(offer?.preset ?? 'second_discount')
  const [percent, setPercent] = useState(offer?.preset === 'second_discount' ? String(offer.tiers[0]?.value ?? 50) : '50')
  const [totals, setTotals] = useState<Record<number, string>>(() => Object.fromEntries(
    [2, 3, 4].map(q => [q, offer?.preset === 'quantity_price' && tierOf(q) ? String(tierOf(q)!.value) : ''])))
  const [sizes, setSizes] = useState<Record<number, string>>(() => Object.fromEntries([2, 3, 4].map(q => [q, tierOf(q)?.parcel_size ?? ''])))
  const [startsAt, setStartsAt] = useState(tunisLocal(offer?.starts_at))
  const [endsAt, setEndsAt] = useState(tunisLocal(offer?.ends_at))
  const [isActive, setIsActive] = useState(offer?.is_active ?? true)

  const quantities = preset === 'second_discount' ? [2] : preset === 'third_free' ? [3] : [2, 3, 4].filter(q => totals[q]?.trim())
  const body = seller && productId && quantities.length ? {
    seller_id: seller.id,
    product_id: productId,
    preset,
    ...(preset === 'second_discount' ? { percent: Number(percent) } : {}),
    tiers: quantities.map(q => ({
      quantity: q,
      ...(preset === 'quantity_price' ? { value: totals[q].trim() } : {}),
      ...(sizes[q] ? { parcel_size: sizes[q] } : {}),
    })),
    starts_at: startsAt || null,
    ends_at: endsAt || null,
    is_active: isActive,
  } : null

  const [rows, setRows] = useState<PreviewRow[] | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const key = body ? JSON.stringify([body.seller_id, body.product_id, body.preset, body.percent, body.tiers]) : ''
  useEffect(() => {
    setRows(null); setError('')
    if (!body) return
    let stale = false
    const timer = setTimeout(() => {
      api.post('/admin/offers/preview', body)
        .then(r => { if (!stale) setRows(r.data.data) })
        .catch(err => { if (!stale) setError(apiErrorText(err)) })
    }, 350)
    return () => { stale = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const save = async () => {
    if (!body) return
    setSaving(true); setError('')
    try {
      if (offer) await api.put(`/admin/offers/${offer.id}`, body)
      else await api.post('/admin/offers', body)
      onSaved()
    } catch (err) {
      setError(apiErrorText(err)); setSaving(false)
    }
  }

  const bigger = SIZES.slice(SIZES.indexOf(product?.parcel_size || 'S') + 1)

  return (
    <Modal title={offer ? 'Edit quantity offer' : 'New quantity offer for a seller'} onClose={onClose}>
      {offer ? <p style={{ margin: 0, color: '#cbd5e1', fontSize: 13 }}><strong>{offer.seller.name}</strong> · {offer.product?.name}</p> : (
        <>
          <Label text="Seller"><SellerPicker value={seller} onChange={s => { setSeller(s); setProductId(0) }} /></Label>
          {seller && (
            <Label text="Product">
              <select value={productId} onChange={e => setProductId(Number(e.target.value))} style={input}>
                <option value={0}>Choose a product…</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name} — {fmtDT(p.price)}</option>)}
              </select>
            </Label>
          )}
        </>
      )}

      <Label text="Offer">
        <select value={preset} onChange={e => setPreset(e.target.value as Preset)} style={input}>
          <option value="second_discount">2nd item at -X%</option>
          <option value="third_free">Buy 2, get the 3rd free</option>
          <option value="quantity_price">Price by quantity</option>
        </select>
      </Label>
      {preset === 'second_discount' && (
        <Label text="Discount on the 2nd piece (%)">
          <input value={percent} inputMode="numeric" onChange={e => setPercent(e.target.value.replace(/[^\d]/g, '').slice(0, 2))} style={input} />
        </Label>
      )}
      {preset === 'quantity_price' && [2, 3, 4].map(q => (
        <Label key={q} text={`Total price for ${q} pieces (DT)${q > 2 ? ' — optional' : ''}`}>
          <input value={totals[q]} inputMode="decimal" onChange={e => setTotals(v => ({ ...v, [q]: e.target.value.replace(',', '.') }))} style={input} />
        </Label>
      ))}
      {bigger.length > 0 && quantities.map(q => (
        <Label key={q} text={`Parcel for ${q} pieces`}>
          <select value={sizes[q] ?? ''} onChange={e => setSizes(s => ({ ...s, [q]: e.target.value }))} style={input}>
            <option value="">Same parcel as the product</option>
            {bigger.map(s => <option key={s} value={s}>Bigger parcel: size {s}</option>)}
          </select>
        </Label>
      ))}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <Label text="Starts (Tunis, optional)"><input type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} style={input} /></Label>
        <Label text="Ends (Tunis, optional)"><input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} style={input} /></Label>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#f1f5f9', fontSize: 13, fontWeight: 700 }}>
        <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} /> Offer switched on
      </label>

      {rows && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, color: '#cbd5e1' }}>
            <thead>
              <tr style={{ textAlign: 'right', color: '#64748b' }}>
                <th style={{ textAlign: 'left', padding: 6 }}>Pieces</th><th>Buyer pays</th><th>Products after discount</th><th>Commission</th><th>Seller receives</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.quantity} style={{ textAlign: 'right', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
                  <td style={{ textAlign: 'left', padding: 6 }}>{r.quantity}{r.hidden ? ' (hidden: not cheaper)' : ''}</td>
                  <td>{fmtDT(r.total)}</td><td>{fmtDT(r.products_total)}</td><td>{fmtDT(r.commission)}</td><td><strong>{fmtDT(r.you_receive)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p role="alert" style={{ margin: 0, color: '#f87171', fontSize: 13, fontWeight: 700 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onClose} style={button}>Cancel</button>
        <button type="button" onClick={save} disabled={!body || !rows || saving} style={{ ...primary, opacity: !body || !rows || saving ? 0.5 : 1 }}>
          {saving ? 'Saving…' : offer ? 'Save' : 'Publish'}
        </button>
      </div>
    </Modal>
  )
}
