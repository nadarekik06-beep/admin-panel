'use client'

/**
 * Create or edit a quantity offer for a seller, on one short screen. Every
 * amount shown comes from the server, including the shortcut prices: the same
 * figures the seller sees.
 */

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import api from '@/lib/axios'
import { SellerPicker, useSellerProducts, fmtDT, input, button, primary, type Seller } from './shared'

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

interface FormData {
  unit_price: string
  prices_differ: boolean
  shortcuts: Record<number, string>
  current: Record<number, string>
  bigger_sizes: string[]
}

interface PreviewRow {
  quantity: number; client_pays: number; commission: number; you_receive: number; hidden: boolean
}

const tunisLocal = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)).replace(' ', 'T') : ''

/** Digits and one decimal separator (comma or point), 3 decimals at most. */
const typed = (v: string) => v.replace(/[^\d.,]/g, '').match(/^\d*([.,]\d{0,3})?/)?.[0] ?? ''
const sent = (v: string) => v.trim().replace(',', '.').replace(/\.$/, '')
const shown = (v: string | undefined) => (v ?? '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')

/** Quantities an offer can cover; 2 and 3 are always on screen. */
const QUANTITIES = [2, 3, 4, 5, 6, 7]

type Errors = Record<string, string>
const errorsOf = (err: any): Errors => {
  const list = Object.entries<string[]>(err?.response?.data?.errors ?? {})
  return list.length ? Object.fromEntries(list.map(([k, v]) => [k, v[0]]))
    : { form: err?.response?.data?.message ?? err?.message ?? 'Request failed' }
}

export default function OfferForm({ offer, onClose, onSaved }: { offer: OfferRow | null; onClose: () => void; onSaved: () => void }) {
  const [seller, setSeller] = useState<Seller | null>(offer ? offer.seller : null)
  const products = useSellerProducts(seller?.id ?? null)
  const [chosen, setChosen] = useState<number | null>(offer?.product?.id ?? null)
  const [search, setSearch] = useState('')
  const product = products.find(p => p.id === chosen) ?? null

  const [data, setData] = useState<FormData | null>(null)
  const [totals, setTotals] = useState<Record<number, string>>({})
  // Lines added under 2 and 3 (an existing offer's lines are there already)
  const [added, setAdded] = useState<number[]>(() => (offer?.tiers ?? []).map(x => x.quantity).filter(q => q > 3))
  const [percent, setPercent] = useState(offer?.preset === 'second_discount' ? String(offer.tiers[0]?.value ?? '') : '')
  // null = not answered: "yes" is assumed for 2 and 3 pieces only
  const [parcelAnswer, setParcelAnswer] = useState<boolean | null>(
    offer?.tiers.some(x => x.parcel_size) ? false : offer?.tiers.some(x => x.quantity > 3) ? true : null)
  const [sizes, setSizes] = useState<Record<number, string>>(() => Object.fromEntries(
    (offer?.tiers ?? []).map(x => [x.quantity, x.parcel_size ?? ''])))
  const [startsAt, setStartsAt] = useState(tunisLocal(offer?.starts_at))
  const [endsAt, setEndsAt] = useState(tunisLocal(offer?.ends_at))
  const [dated, setDated] = useState(!!(offer?.starts_at || offer?.ends_at))
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    setData(null); setLoadError('')
    if (!seller || !chosen) return
    let stale = false
    api.post('/admin/offers/form', { seller_id: seller.id, product_id: chosen, ...(offer ? { offer_id: offer.id } : {}) })
      .then(r => {
        if (stale) return
        setData(r.data.data)
        setTotals(Object.fromEntries(QUANTITIES.map(q => [q, shown(r.data.data.current[q])])))
      })
      .catch(err => { if (!stale) setLoadError(Object.values(errorsOf(err))[0]) })
    return () => { stale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seller?.id, chosen])

  // An old percentage offer stays one until a price is really changed
  const untouched = !!offer && offer.preset !== 'quantity_price' && !!data
    && QUANTITIES.every(q => sent(totals[q] ?? '') === sent(shown(data.current[q])))
  let shape: { preset: Preset; percent?: number; quantities: number[] } | null = null
  if (data?.prices_differ) {
    if (percent) shape = { preset: 'second_discount', percent: Number(percent), quantities: [2] }
    else if (offer?.preset === 'third_free') shape = { preset: 'third_free', quantities: [3] }
  } else if (data) {
    const filled = QUANTITIES.filter(q => sent(totals[q] ?? ''))
    if (untouched) shape = { preset: offer!.preset, ...(offer!.preset === 'second_discount' ? { percent: offer!.tiers[0].value } : {}), quantities: offer!.tiers.map(x => x.quantity) }
    else if (filled.length) shape = { preset: 'quantity_price', quantities: filled }
  }
  // From 4 pieces the parcel is often bigger: the answer must be given
  const askParcel = !!data && data.bigger_sizes.length > 0
  const sameParcel = parcelAnswer ?? ((shape?.quantities ?? []).some(q => q > 3) ? null : true)
  const body = !seller || !chosen || !shape ? null : {
    seller_id: seller.id,
    product_id: chosen,
    preset: shape.preset,
    ...(shape.percent !== undefined ? { percent: shape.percent } : {}),
    tiers: shape.quantities.map(q => ({
      quantity: q,
      ...(shape!.preset === 'quantity_price' ? { value: sent(totals[q]) } : {}),
      ...(sameParcel === false && sizes[q] ? { parcel_size: sizes[q] } : {}),
    })),
    starts_at: (dated && startsAt) || null,
    ends_at: (dated && endsAt) || null,
  }

  const [rows, setRows] = useState<PreviewRow[] | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const key = body ? JSON.stringify(body) : ''
  useEffect(() => {
    setRows(null); setErrors({})
    if (!body) return
    let stale = false
    const timer = setTimeout(() => {
      api.post('/admin/offers/preview', body)
        .then(r => { if (!stale) setRows(r.data.data) })
        .catch(err => { if (!stale) setErrors(errorsOf(err)) })
    }, 350)
    return () => { stale = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const results = (rows ?? []).filter(r => r.quantity > 1)
  const unanswered = askParcel && sameParcel === null
  const canPublish = !!body && !!rows && !unanswered && results.some(r => !r.hidden) && !saving
  const save = async () => {
    if (!body) return
    setSaving(true)
    try {
      if (offer) await api.put(`/admin/offers/${offer.id}`, body)
      else await api.post('/admin/offers', body)
      onSaved()
    } catch (err) {
      setErrors(errorsOf(err)); setSaving(false)
    }
  }

  const placed = [...QUANTITIES.map(q => `tiers.${q}`), 'percent', 'ends_at']
  const priceRows = [...new Set([2, 3, ...added])].sort((a, b) => a - b)
  const nextQuantity = QUANTITIES.find(q => !priceRows.includes(q))
  const removeRow = (q: number) => {
    setAdded(list => list.filter(x => x !== q))
    setTotals(v => ({ ...v, [q]: '' }))
  }
  const otherError = loadError || Object.entries(errors).find(([k]) => !placed.includes(k))?.[1] || ''
  const fieldError = (k: string) => errors[k]
    ? <p role="alert" style={{ margin: 0, color: '#f87171', fontSize: 13, fontWeight: 700 }}>{errors[k]}</p> : null

  const heading: React.CSSProperties = { margin: 0, fontSize: 13, fontWeight: 800, color: '#f1f5f9' }
  const hintText: React.CSSProperties = { margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.45 }
  const big: React.CSSProperties = { ...input, width: 150, minWidth: 0, fontSize: 18, fontWeight: 800, minHeight: 46 }
  const choice = (on: boolean): React.CSSProperties => ({
    ...button, minHeight: 40, fontSize: 13,
    ...(on ? { borderColor: '#db142e', background: 'rgba(219,20,46,0.18)', color: '#fff' } : {}),
  })
  const link: React.CSSProperties = {
    alignSelf: 'flex-start', background: 'none', border: 'none', padding: '6px 0', cursor: 'pointer',
    color: '#94a3b8', fontSize: 12.5, fontWeight: 700, textDecoration: 'underline',
  }
  const thumb = (src: string | null | undefined) => (
    <div style={{ width: 48, height: 48, flexShrink: 0, borderRadius: 9, background: '#0d1117', overflow: 'hidden' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
    </div>
  )

  const listed = products.filter(p => p.name.toLowerCase().includes(search.trim().toLowerCase()))
  const title = offer ? 'Edit quantity offer' : 'New quantity offer'

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8 }}>
      <div role="dialog" aria-modal="true" aria-label={title} style={{ width: '100%', maxWidth: 500, maxHeight: '100%', display: 'flex', flexDirection: 'column', background: '#161b27', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: '#f1f5f9' }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ ...button, padding: 8 }}><X size={15} /></button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!offer && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <p style={heading}>Seller</p>
              <SellerPicker value={seller} onChange={s => { setSeller(s); setChosen(null); setPercent(''); setSizes({}); setAdded([]) }} />
            </div>
          )}

          {seller && (chosen ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {thumb((product as any)?.primary_image_url ?? offer?.product?.image_url)}
              <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <p style={heading}>{product?.name ?? offer?.product?.name}</p>
                <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1' }}>{offer ? `${offer.seller.name} · ` : ''}{data ? fmtDT(Number(data.unit_price)) : ''}</p>
              </div>
              {!offer && <button type="button" style={link} onClick={() => { setChosen(null); setPercent(''); setSizes({}); setAdded([]) }}>Change</button>}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <p style={heading}>Product</p>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search a product…" style={input} />
              <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {listed.map(p => (
                  <button key={p.id} type="button" onClick={() => setChosen(p.id)} style={{ ...button, justifyContent: 'flex-start', gap: 10, textAlign: 'left', flexShrink: 0 }}>
                    {thumb((p as any).primary_image_url)}
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{p.name}<br /><span style={{ color: '#94a3b8', fontWeight: 500 }}>{fmtDT(p.price)}</span></span>
                  </button>
                ))}
              </div>
            </div>
          ))}

          {data && !data.prices_differ && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ ...heading, width: 70 }}>1 piece</span>
                <span style={{ fontSize: 15, fontWeight: 800, color: '#94a3b8' }}>{fmtDT(Number(data.unit_price))} <span style={{ fontSize: 11 }}>(normal price)</span></span>
              </div>
              {priceRows.map(q => (
                <div key={q} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <span style={{ ...heading, width: 70, flexShrink: 0 }}>{q} pieces</span>
                    <input inputMode="decimal" autoComplete="off" value={totals[q] ?? ''} onChange={e => setTotals(v => ({ ...v, [q]: typed(e.target.value) }))}
                      style={{ ...big, borderColor: errors[`tiers.${q}`] ? '#f87171' : 'rgba(255,255,255,0.12)' }} />
                    <span style={{ color: '#94a3b8', fontWeight: 800 }}>DT</span>
                    {q > 3 && (
                      <button type="button" onClick={() => removeRow(q)} aria-label={`Remove ${q} pieces`} title={`Remove ${q} pieces`}
                        style={{ ...button, marginLeft: 'auto', padding: 8, flexShrink: 0 }}><X size={14} /></button>
                    )}
                  </label>
                  {fieldError(`tiers.${q}`)}
                </div>
              ))}
              {nextQuantity && (
                <button type="button" onClick={() => setAdded(list => [...list, nextQuantity])} style={{ ...choice(false), borderStyle: 'dashed', justifyContent: 'center' }}>+ Add a quantity</button>
              )}
              <p style={hintText}>Total price before delivery. Fill in at least one quantity.</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" style={choice(false)} onClick={() => setTotals(v => ({ ...v, 2: shown(data.shortcuts[2]) }))}>2nd at -50%</button>
                <button type="button" style={choice(false)} onClick={() => setTotals(v => ({ ...v, 3: shown(data.shortcuts[3]) }))}>3rd free</button>
              </div>
            </div>
          )}

          {data?.prices_differ && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={heading}>Discount on the 2nd piece (%)</span>
                <input inputMode="numeric" value={percent} onChange={e => setPercent(e.target.value.replace(/\D/g, '').slice(0, 2))} style={big} />
              </label>
              {fieldError('percent')}
              <p style={hintText}>The variants of this product have different prices, so a fixed total is not possible.</p>
              {offer?.preset === 'third_free' && !percent && <p style={hintText}>Current offer: buy 2, get the 3rd free. Leave empty to keep it.</p>}
            </div>
          )}

          {data && data.bigger_sizes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={heading}>Do the pieces fit in the same parcel?</p>
              <div style={{ display: 'flex', gap: 8 }}>
                {[true, false].map(yes => (
                  <button key={String(yes)} type="button" aria-pressed={sameParcel === yes} style={choice(sameParcel === yes)} onClick={() => setParcelAnswer(yes)}>{yes ? 'Yes' : 'No'}</button>
                ))}
              </div>
              {unanswered && <p role="status" style={{ margin: 0, fontSize: 12.5, fontWeight: 700, color: '#f59e0b' }}>Answer this question to publish.</p>}
              {sameParcel === false && (shape?.quantities ?? []).map(q => (
                <div key={q} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ ...heading, width: 70 }}>{q} pieces</span>
                  {['', ...data.bigger_sizes].map(s => (
                    <button key={s || 'same'} type="button" aria-pressed={(sizes[q] ?? '') === s} style={choice((sizes[q] ?? '') === s)} onClick={() => setSizes(v => ({ ...v, [q]: s }))}>
                      {s ? `Size ${s}` : 'Same parcel'}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}

          {data && (dated ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <label style={hintText}>Starts (Tunis)<input type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} style={input} /></label>
                <label style={hintText}>Ends (Tunis)<input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} style={input} /></label>
              </div>
              {fieldError('ends_at')}
              <button type="button" style={link} onClick={() => { setDated(false); setStartsAt(''); setEndsAt('') }}>Remove the dates</button>
            </div>
          ) : (
            <button type="button" style={link} onClick={() => setDated(true)}>Add a date (optional)</button>
          ))}

          <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {results.map(r => (
              <div key={r.quantity} style={{ border: '1px solid rgba(16,185,129,0.35)', background: 'rgba(16,185,129,0.07)', borderRadius: 12, padding: '10px 12px', fontSize: 14, color: '#f1f5f9', lineHeight: 1.6 }}>
                {r.quantity} pieces: the customer pays <strong style={{ whiteSpace: 'nowrap' }}>{fmtDT(r.client_pays)}</strong>, the seller receives <strong style={{ whiteSpace: 'nowrap' }}>{fmtDT(r.you_receive)}</strong>
                <span style={{ display: 'block', fontSize: 11.5, color: '#94a3b8' }}>Delivery included · commission {fmtDT(r.commission)}</span>
                {r.hidden && <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#f59e0b' }}>Buyers will not see this quantity: it is not cheaper.</span>}
              </div>
            ))}
          </div>
          {otherError && <p role="alert" style={{ margin: 0, color: '#f87171', fontSize: 13, fontWeight: 700 }}>{otherError}</p>}
        </div>

        <div style={{ display: 'flex', gap: 8, padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <button type="button" onClick={onClose} style={{ ...button, flex: 1, minHeight: 44 }}>Cancel</button>
          <button type="button" onClick={save} disabled={!canPublish} style={{ ...primary, flex: 1.6, minHeight: 44, fontSize: 14, opacity: canPublish ? 1 : 0.5 }}>
            {saving ? 'Saving…' : offer ? 'Save' : 'Publish'}
          </button>
        </div>
      </div>
    </div>
  )
}
