'use client'

/** Create a pack for a seller (auto approved), or edit any pack. Same server rules as the seller's wizard. */

import { useEffect, useState } from 'react'
import api from '@/lib/axios'
import { Modal, Label, SellerPicker, useSellerProducts, fmtDT, apiErrorText, input, button, primary, type Seller } from './shared'

interface Row { quantity: number; allowed_variant_ids: number[] | null }
interface Preview { pack_price: number; original_price: number; savings: number; products_total: number; commission: number; you_receive: number }

export default function PackForm({ packId, onClose, onSaved }: { packId: number | null; onClose: () => void; onSaved: () => void }) {
  const [seller, setSeller] = useState<Seller | null>(null)
  const products = useSellerProducts(seller?.id ?? null)
  const [items, setItems] = useState<Record<number, Row>>({})
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!packId) return
    api.get(`/admin/packs/${packId}`).then(r => {
      const p = r.data.data
      setSeller(p.seller ? { id: p.seller.id, name: p.seller.name } : null)
      setName(p.name); setPrice(String(p.pack_price)); setIsActive(!!p.is_active)
      setItems(Object.fromEntries((p.items ?? []).map((i: any) => [i.product_id, { quantity: i.quantity, allowed_variant_ids: i.allowed_variant_ids ?? null }])))
    }).catch(err => setError(apiErrorText(err)))
  }, [packId])

  const list = Object.entries(items).map(([id, r]) => ({
    product_id: Number(id), quantity: r.quantity,
    ...(r.allowed_variant_ids ? { allowed_variant_ids: r.allowed_variant_ids } : {}),
  }))
  const priceOk = /^\d+(\.\d{1,3})?$/.test(price.trim()) && Number(price) > 0
  const key = JSON.stringify([seller?.id, price, list])
  useEffect(() => {
    setPreview(null)
    if (!seller || !priceOk || !list.length) return
    let stale = false
    const timer = setTimeout(() => {
      api.post(`/admin/offers/sellers/${seller.id}/packs/preview`, { pack_price: price, items: list })
        .then(r => { if (!stale) setPreview(r.data.data) })
        .catch(err => { if (!stale) setError(apiErrorText(err)) })
    }, 350)
    return () => { stale = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const save = async () => {
    if (!seller) return
    setSaving(true); setError('')
    const fd = new FormData()
    fd.append('name', name.trim())
    fd.append('pack_price', price.trim())
    fd.append('is_active', isActive ? '1' : '0')
    if (image) fd.append('image', image)
    list.forEach((item, i) => {
      fd.append(`items[${i}][product_id]`, String(item.product_id))
      fd.append(`items[${i}][quantity]`, String(item.quantity))
      item.allowed_variant_ids?.forEach((v, j) => fd.append(`items[${i}][allowed_variant_ids][${j}]`, String(v)))
    })
    try {
      await api.post(packId ? `/admin/packs/${packId}` : `/admin/offers/sellers/${seller.id}/packs`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      onSaved()
    } catch (err) {
      setError(apiErrorText(err)); setSaving(false)
    }
  }

  const ready = !!seller && !!name.trim() && priceOk && list.length > 0

  return (
    <Modal title={packId ? 'Edit pack' : 'New pack for a seller'} onClose={onClose}>
      <Label text="Seller">
        {packId ? <span style={{ ...input, display: 'block' }}>{seller?.name ?? '…'}</span>
          : <SellerPicker value={seller} onChange={s => { setSeller(s); setItems({}) }} />}
      </Label>
      {seller && (
        <Label text="Products in the pack">
          <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, textTransform: 'none', letterSpacing: 0 }}>
            {products.map(p => {
              const row = items[p.id]
              return (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, ...input }}>
                  <input type="checkbox" checked={!!row} aria-label={p.name}
                    onChange={e => setItems(prev => {
                      const next = { ...prev }
                      if (e.target.checked) next[p.id] = { quantity: 1, allowed_variant_ids: null }
                      else delete next[p.id]
                      return next
                    })} />
                  <span style={{ flex: 1, minWidth: 0 }}>{p.name} <span style={{ color: '#64748b' }}>{fmtDT(p.price)}</span></span>
                  {row && (
                    <input type="number" min={1} value={row.quantity} aria-label={`Quantity of ${p.name}`} style={{ ...input, width: 70 }}
                      onChange={e => setItems(prev => ({ ...prev, [p.id]: { ...row, quantity: Math.max(1, Number(e.target.value) || 1) } }))} />
                  )}
                </div>
              )
            })}
          </div>
        </Label>
      )}
      <Label text="Pack name"><input value={name} onChange={e => setName(e.target.value)} style={input} /></Label>
      <Label text="Pack price (DT)"><input value={price} inputMode="decimal" onChange={e => { setError(''); setPrice(e.target.value.replace(',', '.')) }} style={input} /></Label>
      <Label text={packId ? 'New image (optional)' : 'Image (optional)'}><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setImage(e.target.files?.[0] ?? null)} style={input} /></Label>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#f1f5f9', fontSize: 13, fontWeight: 700 }}>
        <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} /> Pack switched on
      </label>
      {preview && (
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 4, margin: 0, fontSize: 12.5, color: '#cbd5e1' }}>
          <dt>Buyer sees</dt><dd style={{ margin: 0 }}>{fmtDT(preview.pack_price)} (instead of {fmtDT(preview.original_price)})</dd>
          <dt>Commission</dt><dd style={{ margin: 0 }}>{fmtDT(preview.commission)}</dd>
          <dt>Seller receives</dt><dd style={{ margin: 0, fontWeight: 900 }}>{fmtDT(preview.you_receive)}</dd>
        </dl>
      )}
      {error && <p role="alert" style={{ margin: 0, color: '#f87171', fontSize: 13, fontWeight: 700 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onClose} style={button}>Cancel</button>
        <button type="button" onClick={save} disabled={!ready || saving} style={{ ...primary, opacity: !ready || saving ? 0.5 : 1 }}>
          {saving ? 'Saving…' : packId ? 'Save' : 'Create pack'}
        </button>
      </div>
    </Modal>
  )
}
