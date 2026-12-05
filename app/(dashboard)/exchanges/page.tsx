'use client'

/**
 * Smart exchanges: list (status, search, seller-fault, waiting too long), the
 * file of one exchange with every step allowed now, and the Exchanges
 * settings. ?id= opens one (notification bell / e-mails). Old exchanges filed
 * before the smart flow stay under Complaints.
 */

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { adminExchangeApi, type ExchangeDetail, type ExchangeRow, type ExchangeSettings, type SuggestionCard } from '@/lib/exchangeApi'
import BrandLoader from '@/components/brand/BrandLoader'

const RED = '#db142e'
const GREEN = '#198f41'
const LINE = 'rgba(255,255,255,0.1)'
const TEXT = '#f1f5f9'
const MUTED = '#94a3b8'

const STAGES: Record<string, { label: string; color: string }> = {
  requested: { label: 'Requested', color: '#f59e0b' }, approved: { label: 'Approved', color: '#3b82f6' },
  preparing: { label: 'Preparing', color: '#06b6d4' }, shipped: { label: 'Shipped', color: '#818cf8' },
  exchanged: { label: 'Exchanged', color: '#14b8a6' }, returned_to_seller: { label: 'Old item back', color: '#22c55e' },
  completed: { label: 'Completed', color: '#22c55e' }, exchange_failed: { label: 'Failed', color: '#ef4444' },
  rejected: { label: 'Rejected', color: '#ef4444' }, cancelled: { label: 'Cancelled', color: '#94a3b8' },
}
const EVENTS: Record<string, string> = {
  requested: 'Requested', admin_approved: 'Approved', exchange_preparing: 'Marked prepared', exchange_in_transit: 'Parcel registered',
  exchanged: 'Exchanged', exchange_returned: 'Old item back at the seller', exchange_completed: 'Completed', exchange_failed: 'Failed',
  rejected: 'Rejected', cancelled: 'Cancelled', exchange_booking: 'Parcel booking', exchange_fee_changed: 'Client fee changed',
  exchange_replacement_changed: 'Replacement changed', exchange_seller_problem: 'Seller reported a problem', replacement_released: 'Reserved stock released',
  exchange_whatsapp_sent: 'WhatsApp notice sent', exchange_slip_uploaded: 'Slip attached', old_item_not_restocked: 'Old item not restocked',
  exchange_parcel_returned: 'Undelivered parcel back at the seller', exchange_carrier_cancelled: 'Cancelled by the carrier', slip_exported: 'Slip exported',
}
const SYNC: Record<string, string> = { sending: 'Booking…', sent: 'Booked via the Intigo API', manual: 'To book by hand', needs_check: 'Check in Intigo, then paste the number', failed: 'Not created', cancelled: 'Cancelled by Intigo' }

const dt = (v: number | string | null | undefined) => `${Number(v ?? 0).toFixed(3)} DT`
const when = (v?: string | null) => v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

const input: React.CSSProperties = { background: '#0f131b', border: `1px solid ${LINE}`, borderRadius: 10, color: TEXT, padding: '9px 12px', fontSize: 13, minHeight: 40, width: '100%', boxSizing: 'border-box' }
const card: React.CSSProperties = { background: 'rgba(255,255,255,0.04)', border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }
const btn = (color?: string): React.CSSProperties => ({ minHeight: 38, padding: '8px 14px', borderRadius: 10, fontSize: 12.5, fontWeight: 800, cursor: 'pointer', border: color ? 'none' : `1px solid ${LINE}`, background: color ?? 'transparent', color: color ? '#fff' : TEXT })
const small: React.CSSProperties = { margin: 0, fontSize: 12.5, color: MUTED, lineHeight: 1.6 }
const strong: React.CSSProperties = { margin: 0, fontSize: 13, color: TEXT, fontWeight: 800 }

function Badge({ text, color }: { text: string; color: string }) {
  return <span style={{ fontSize: 10.5, fontWeight: 800, padding: '3px 9px', borderRadius: 999, color, background: `${color}22`, border: `1px solid ${color}44`, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>{text}</span>
}
const StageBadge = ({ stage }: { stage: string }) => <Badge text={STAGES[stage]?.label ?? stage} color={STAGES[stage]?.color ?? MUTED} />

function Item({ title, label, image, detail }: { title: string; label: string; image: string | null; detail: string }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
      {image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={image} alt={label} style={{ width: 54, height: 54, borderRadius: 10, objectFit: 'contain', background: '#f5f5f5', flexShrink: 0 }} />
        : <span style={{ width: 54, height: 54, borderRadius: 10, background: LINE, flexShrink: 0 }} />}
      <div style={{ minWidth: 0 }}>
        <p style={{ ...small, fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase' }}>{title}</p>
        <p style={{ ...strong, overflowWrap: 'anywhere' }}>{label}</p>
        <p style={small}>{detail}</p>
      </div>
    </div>
  )
}

// ── Change the replacement ────────────────────────────────────────────────────

function Replacements({ id, onPick, busy }: { id: number; onPick: (productId: number, variantId: number | null) => void; busy: boolean }) {
  const [search, setSearch] = useState('')
  const [cards, setCards] = useState<SuggestionCard[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let stale = false
    const timer = setTimeout(() => {
      adminExchangeApi.suggestions(id, search)
        .then(r => { if (!stale) setCards([...r.data.same_product, ...r.data.others.data]) })
        .catch(e => { if (!stale) setError(e.message) })
    }, 300)
    return () => { stale = true; clearTimeout(timer) }
  }, [id, search])
  return (
    <div style={card}>
      <input style={input} placeholder="Search the shop's eligible items" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search eligible items" />
      {error && <p style={{ ...small, color: '#f87171' }}>{error}</p>}
      {!cards ? <BrandLoader variant="inline" size={16} /> : cards.length === 0 ? <p style={small}>No eligible item: same shop, in stock, price at least what the client paid.</p> : cards.map(c => (
        <div key={c.product_id} style={{ borderTop: `1px solid ${LINE}`, paddingTop: 8 }}>
          <p style={strong}>{c.name}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {c.options.filter(o => o.selectable).map(o => (
              <button key={o.variant_id ?? 0} type="button" disabled={busy} style={btn()} onClick={() => onPick(c.product_id, o.variant_id)}>
                {o.label ?? 'This item'} · {dt(o.price)} (+{dt(o.difference)}) · {o.stock} in stock
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── One exchange ──────────────────────────────────────────────────────────────

type Form = null | 'reject' | 'cancel' | 'fee' | 'replacement' | 'nid' | 'returned'

function Drawer({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const [x, setX] = useState<ExchangeDetail | null>(null)
  const [form, setForm] = useState<Form>(null)
  const [text, setText] = useState('')
  const [fee, setFee] = useState('')
  const [restock, setRestock] = useState(true)
  // Ticked for every new attachment: the seller ships with it, like a normal order's bordereau
  const [share, setShare] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const load = useCallback(() => { adminExchangeApi.get(id).then(r => setX(r.data)).catch(e => setError(e.message)) }, [id])
  useEffect(() => { load() }, [load])

  const run = async (action: () => Promise<{ message: string | null; data: ExchangeDetail } | void>) => {
    setBusy(true); setError(''); setMessage('')
    try {
      const r = await action()
      if (r) { setX(r.data); setMessage(r.message ?? '') }
      setForm(null); setText(''); onChanged()
    } catch (e) { setError((e as Error).message); load() } finally { setBusy(false) }
  }
  const step = (name: string, body: Record<string, unknown> = {}) => run(() => adminExchangeApi.step(id, name, body))
  const open = (f: Form) => {
    setForm(f); setText(''); setError('')
    if (f === 'fee' && x) setFee(Number(x.exchange.client_fee).toFixed(3))
    if (f === 'returned' && x) setRestock(x.complaint_type !== 'damaged_product')
  }
  const a = x?.actions ?? {}
  const e = x?.exchange

  return (
    <div role="dialog" aria-modal="true" aria-label="Exchange" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.65)', display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={ev => ev.stopPropagation()} style={{ width: 'min(640px, 100%)', height: '100%', overflowY: 'auto', background: '#161a22', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <p style={{ ...strong, fontSize: 18 }}>{x?.reference ?? '…'}</p>
            {x && <p style={small}>Order <a href={`/orders?order=${x.order_id}`} style={{ color: '#93c5fd' }}>{x.order_number}</a> · {when(x.created_at)}</p>}
          </div>
          <button type="button" onClick={onClose} style={btn()} aria-label="Close">✕</button>
        </div>
        {error && <p role="alert" style={{ ...small, color: '#f87171', fontWeight: 700 }}>{error}</p>}
        {message && <p role="status" style={{ ...small, color: '#4ade80', fontWeight: 700 }}>{message}</p>}
        {!x || !e ? <BrandLoader variant="inline" size={18} /> : (
          <>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <StageBadge stage={x.stage} />
              {x.seller_fault && <Badge text="Seller fault" color="#f97316" />}
              {x.overdue && <Badge text="Waiting too long" color="#ef4444" />}
              {x.seller_problem && <Badge text="Seller reported a problem" color="#ef4444" />}
              {x.client.is_guest && <Badge text="Guest" color="#a78bfa" />}
            </div>

            <div style={card}>
              <Item title="Delivered item" label={e.old_label} image={e.old_image_url} detail={`${dt(e.paid_unit_price)} paid × ${e.quantity}`} />
              <Item title={e.same_item ? 'Replacement (same item)' : 'Replacement'} label={e.new_label} image={e.new_image_url}
                detail={`${dt(e.new_unit_price)} × ${e.quantity} · size ${e.parcel_size}${e.new_preparation_days ? ` · made to order (${e.new_preparation_days} days)` : ''}`} />
              {e.replacement_made_to_order ? (
                <p style={{ ...small, color: MUTED }}>Made-to-order replacement: it is produced for this exchange, no stock is needed or reserved.</p>
              ) : (
                <p style={{ ...small, color: (e.live_stock ?? 0) < e.quantity && !e.stock_held ? '#f87171' : MUTED }}>
                  Live stock of the replacement: <b>{e.live_stock ?? '—'}</b>{e.stock_held ? ` · ${e.quantity} reserved for this exchange` : ''}
                </p>
              )}
            </div>

            <div style={card}>
              <p style={strong}>Money ({e.price_basis === 'separate' ? 'separate delivery fees' : 'delivery included'})</p>
              <p style={small}>Price difference {dt(e.price_difference)} + client fee {dt(e.client_fee)}{e.fee_waived ? ' (waived: seller at fault)' : ''} = <b style={{ color: TEXT }}>cash to collect {dt(e.cod)}</b></p>
              {e.fee_note && <p style={small}>Fee note: {e.fee_note} (default {dt(e.default_fee)})</p>}
              <p style={small}>Intigo exchange cost {dt(e.intigo_cost)}{e.seller_charge > 0 ? ` · charged to the seller ${dt(e.seller_charge)}` : ' · platform expense'}</p>
              <p style={small}>Seller: difference {dt(e.seller_difference)} − commission {Number(e.commission_rate)}% ({dt(e.commission_amount)}) = <b style={{ color: TEXT }}>{dt(e.seller_credit)}</b> {e.credited_at ? `· booked ${when(e.credited_at)}` : '· only once exchanged'}</p>
            </div>

            <div style={card}>
              <p style={strong}>Reason: {x.reason_label}</p>
              <p style={small}>{x.description}</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {x.image_urls.map(u => (
                  <a key={u} href={u} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt="Client proof" style={{ width: 96, height: 84, objectFit: 'cover', borderRadius: 10 }} />
                  </a>
                ))}
              </div>
              {x.rejection_reason && <p style={{ ...small, color: '#f87171' }}>Shown to the client: {x.rejection_reason}</p>}
              {e.seller_problem_note && <p style={{ ...small, color: '#fbbf24' }}>Seller problem: {e.seller_problem_note}</p>}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
              <div style={card}>
                <p style={strong}>Client</p>
                <p style={small}>{x.client.name}<br />{x.client.phone}{x.client.email ? <><br />{x.client.email}</> : null}</p>
                <p style={small}>{[x.client_address.address, x.client_address.delegation, x.client_address.postal_code, x.client_address.wilaya].filter(Boolean).join(', ')}</p>
              </div>
              <div style={card}>
                <p style={strong}>Seller pick-up</p>
                <p style={small}>{x.seller_pickup.shop_name}<br />{x.seller_pickup.contact} · {x.seller_pickup.phone}</p>
                <p style={small}>{[x.seller_pickup.address, x.seller_pickup.city, x.seller_pickup.postal_code, x.seller_pickup.wilaya].filter(Boolean).join(', ')}</p>
              </div>
            </div>

            {(x.parcel.tracking || x.parcel.sync_status || x.parcel.problems.length > 0) && (
              <div style={card}>
                <p style={strong}>Exchange parcel</p>
                {x.parcel.tracking && <p style={small}>Tracking <b style={{ color: TEXT }}>{x.parcel.tracking}</b>{x.parcel.carrier_status ? ` · ${x.parcel.carrier_status} (${when(x.parcel.carrier_at)})` : ''}</p>}
                {x.parcel.sync_status && <p style={small}>{SYNC[x.parcel.sync_status] ?? x.parcel.sync_status}</p>}
                {x.parcel.sync_error && <p style={{ ...small, color: '#f87171' }}>{x.parcel.sync_error}</p>}
                {x.parcel.problems.map(p => <p key={p} style={{ ...small, color: '#fbbf24' }}>• {p}</p>)}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {a.approve && <button type="button" disabled={busy} style={btn(GREEN)} onClick={() => { if (window.confirm('Approve? The new item is reserved and the seller is asked to prepare it.')) step('approve') }}>Approve</button>}
              {a.reject && <button type="button" disabled={busy} style={btn(RED)} onClick={() => open('reject')}>Reject</button>}
              {a.cancel && <button type="button" disabled={busy} style={btn()} onClick={() => open('cancel')}>Cancel</button>}
              {a.update_fee && <button type="button" disabled={busy} style={btn()} onClick={() => open('fee')}>Waive / adjust fee</button>}
              {a.change_replacement && <button type="button" disabled={busy} style={btn()} onClick={() => open(form === 'replacement' ? null : 'replacement')}>Change replacement</button>}
              {a.retry_send && <button type="button" disabled={busy} style={btn('#2563eb')} onClick={() => step('retry')}>Send to Intigo again</button>}
              {a.enter_nid && <button type="button" disabled={busy} style={btn()} onClick={() => open('nid')}>Paste tracking number</button>}
              {a.delivered && <button type="button" disabled={busy} style={btn(GREEN)} onClick={() => { if (window.confirm('The new item was delivered and the old one collected? The seller is credited now.')) step('delivered') }}>Mark exchanged</button>}
              {a.failed && <button type="button" disabled={busy} style={btn(RED)} onClick={() => { if (window.confirm('Mark the exchange failed? The reserved stock goes back.')) step('failed') }}>Mark failed</button>}
              {a.retry_failed && <button type="button" disabled={busy} style={btn('#2563eb')} onClick={() => step('retry-failed')}>Try again (new parcel)</button>}
              {a.mark_returned && <button type="button" disabled={busy} style={btn(GREEN)} onClick={() => open('returned')}>Old item returned to seller</button>}
              {a.complete && <button type="button" disabled={busy} style={btn(GREEN)} onClick={() => step('complete')}>Complete</button>}
              {!['requested', 'rejected', 'cancelled'].includes(x.stage) && <button type="button" disabled={busy} style={btn()} onClick={() => run(async () => { await adminExchangeApi.slipPdf(x.id, x.reference) })}>Exchange slip (PDF)</button>}
              {e.has_slip && <button type="button" disabled={busy} style={btn()} onClick={() => run(async () => { await adminExchangeApi.openSlip(x.id) })}>Attached slip</button>}
              {a.upload_slip && (
                <label style={{ ...btn(), display: 'inline-flex', alignItems: 'center' }}>
                  {e.has_slip ? 'Replace slip' : 'Attach Intigo slip'}
                  <input type="file" accept="application/pdf,image/*" hidden onChange={ev => { const f = ev.target.files?.[0]; if (f) run(async () => { const r = await adminExchangeApi.uploadSlip(x.id, f, share); setShare(true); return r }); ev.target.value = '' }} />
                </label>
              )}
            </div>

            {a.upload_slip && (
              <label style={{ ...small, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <input type="checkbox" checked={share} onChange={ev => setShare(ev.target.checked)} style={{ marginTop: 4 }} />
                <span>Let the seller download the slip I attach (they are notified). <b style={{ color: '#fbbf24' }}>A courier label shows the client&apos;s name, phone and address.</b> Unticked, the seller gets the exchange slip without client details.</span>
              </label>
            )}
            {e.has_slip && <p style={small}>Attached slip: {e.slip_shared ? 'shared with the seller' : 'admin only'}.</p>}

            {(form === 'reject' || form === 'cancel') && (
              <div style={card}>
                <textarea style={{ ...input, minHeight: 80 }} placeholder="Reason (shown to the client)" value={text} onChange={ev => setText(ev.target.value)} aria-label="Reason" />
                <button type="button" disabled={busy || text.trim().length < 5} style={btn(RED)} onClick={() => step(form, { reason: text.trim() })}>Confirm {form}</button>
              </div>
            )}
            {form === 'fee' && (
              <div style={card}>
                <label style={small}>Client fee (DT)<input style={input} type="number" min="0" step="0.001" value={fee} onChange={ev => setFee(ev.target.value)} /></label>
                <textarea style={{ ...input, minHeight: 60 }} placeholder="Internal note (required)" value={text} onChange={ev => setText(ev.target.value)} aria-label="Internal note" />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" disabled={busy} style={btn()} onClick={() => setFee('0.000')}>Waive (0)</button>
                  <button type="button" disabled={busy || fee === '' || text.trim().length < 3} style={btn('#2563eb')} onClick={() => step('fee', { client_fee: Number(fee), note: text.trim() })}>Save fee</button>
                </div>
              </div>
            )}
            {form === 'nid' && (
              <div style={card}>
                <input style={input} placeholder="Intigo tracking number of the exchange parcel" value={text} maxLength={32} onChange={ev => setText(ev.target.value)} aria-label="Tracking number" />
                <button type="button" disabled={busy || !text.trim()} style={btn('#2563eb')} onClick={() => step('nid', { nid: text.trim() })}>Link parcel</button>
              </div>
            )}
            {form === 'returned' && (
              <div style={card}>
                <label style={{ ...small, display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={restock} onChange={ev => setRestock(ev.target.checked)} />Put the returned item back in stock</label>
                <button type="button" disabled={busy} style={btn(GREEN)} onClick={() => step('returned', { restock })}>Confirm</button>
              </div>
            )}
            {form === 'replacement' && <Replacements id={x.id} busy={busy} onPick={(p, v) => { if (window.confirm('Use this item instead? The client is told the new amount.')) step('replacement', { new_product_id: p, new_variant_id: v }) }} />}

            {x.whatsapp && (
              <div style={card}>
                <p style={strong}>Notify the seller {x.whatsapp.reminder_due && <Badge text="Reminder due" color="#ef4444" />}</p>
                <p style={{ ...small, whiteSpace: 'pre-wrap' }} dir="auto">{x.whatsapp.text}</p>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {x.whatsapp.url ? (
                    <a href={x.whatsapp.url} target="_blank" rel="noopener noreferrer" style={{ ...btn(GREEN), textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
                      onClick={() => run(() => adminExchangeApi.whatsappSent(x.id))}>Notify the seller on WhatsApp</a>
                  ) : <span style={small}>No phone number for this seller.</span>}
                  {x.whatsapp.sent_at && <span style={small}>Sent {x.whatsapp.count}× · last {when(x.whatsapp.sent_at)}</span>}
                </div>
              </div>
            )}

            <div style={card}>
              <p style={strong}>Timeline</p>
              {x.timeline.map((t, i) => (
                <p key={i} style={small}>
                  {when(t.at)} · <b style={{ color: TEXT }}>{EVENTS[t.status] ?? t.status}</b> · {t.by ?? t.role ?? 'system'}
                  {t.from || t.to ? ` · ${t.from ?? '—'} → ${t.to ?? '—'}` : ''}{t.note ? ` · “${t.note}”` : ''}
                </p>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Settings ──────────────────────────────────────────────────────────────────

function Settings() {
  const [s, setS] = useState<ExchangeSettings | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { adminExchangeApi.settings().then(r => setS(r.data)).catch(e => setError(e.message)) }, [])
  if (!s) return error ? <p style={{ ...small, color: '#f87171' }}>{error}</p> : <BrandLoader variant="inline" size={18} />
  const num = (key: 'client_fee' | 'intigo_cost' | 'window_hours', label: string, step: string, hint: string) => (
    <label style={{ ...small, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <b style={{ color: TEXT }}>{label}</b>
      <input style={input} type="number" min="0" step={step} value={s[key]} onChange={e => setS({ ...s, [key]: Number(e.target.value) })} />
      {hint}
    </label>
  )
  const toggle = (key: 'enabled' | 'waive_fee_seller_fault', label: string, hint: string) => (
    <label style={{ ...small, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <input type="checkbox" checked={s[key]} onChange={e => setS({ ...s, [key]: e.target.checked })} style={{ marginTop: 4 }} />
      <span><b style={{ color: TEXT }}>{label}</b><br />{hint}</span>
    </label>
  )
  return (
    <div style={{ ...card, maxWidth: 560, gap: 14 }}>
      {toggle('enabled', 'Exchange system enabled', 'Off: the storefront hides the exchange option.')}
      {num('client_fee', 'Exchange fee charged to the client (DT)', '0.001', 'Collected in cash with the price difference.')}
      {num('intigo_cost', 'Amount paid to Intigo per exchange parcel (DT)', '0.001', 'Used only in finances.')}
      {toggle('waive_fee_seller_fault', 'Waive the client fee for seller-fault reasons', 'The client pays 0 and the Intigo cost is charged to the seller.')}
      {num('window_hours', 'Exchange window after delivery (hours)', '1', 'How long a delivered item can be exchanged.')}
      <p style={small}>Existing requests keep the amounts frozen when they were filed.</p>
      {error && <p role="alert" style={{ ...small, color: '#f87171' }}>{error}</p>}
      {message && <p role="status" style={{ ...small, color: '#4ade80' }}>{message}</p>}
      <button type="button" disabled={busy} style={btn(RED)} onClick={async () => {
        setBusy(true); setError(''); setMessage('')
        try { const r = await adminExchangeApi.saveSettings(s); setS(r.data); setMessage(r.message) }
        catch (e) { setError((e as Error).message) } finally { setBusy(false) }
      }}>Save settings</button>
    </div>
  )
}

// ── List ──────────────────────────────────────────────────────────────────────

function Exchanges() {
  const params = useSearchParams()
  const [tab, setTab] = useState<'list' | 'settings'>('list')
  const [stage, setStage] = useState('')
  const [q, setQ] = useState('')
  const [sellerFault, setSellerFault] = useState(false)
  const [overdue, setOverdue] = useState(false)
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<ExchangeRow[] | null>(null)
  const [lastPage, setLastPage] = useState(1)
  const [stats, setStats] = useState<Awaited<ReturnType<typeof adminExchangeApi.stats>>['data'] | null>(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  const linked = Number(params.get('id')) || null
  const [open, setOpen] = useState<number | null>(linked)
  const [seen, setSeen] = useState(linked)
  if (linked !== seen) { setSeen(linked); setOpen(linked) }

  useEffect(() => {
    let stale = false
    const timer = setTimeout(() => {
      adminExchangeApi.list({ page, stage: stage || undefined, q: q.trim() || undefined, seller_fault: sellerFault ? 1 : undefined, overdue: overdue ? 1 : undefined })
        .then(r => { if (!stale) { setRows(r.data.data); setLastPage(r.data.last_page); setError('') } })
        .catch(e => { if (!stale) setError(e.message) })
    }, q ? 300 : 0)
    return () => { stale = true; clearTimeout(timer) }
  }, [page, stage, q, sellerFault, overdue, version])
  useEffect(() => { adminExchangeApi.stats().then(r => setStats(r.data)).catch(() => {}) }, [version])

  const tile = (label: string, value: number | undefined, color: string) => (
    <div style={card}><p style={{ ...small, fontSize: 11, textTransform: 'uppercase', fontWeight: 800 }}>{label}</p><p style={{ ...strong, fontSize: 22, color }}>{value ?? 0}</p></div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: TEXT }}>Exchanges</h1>
          <p style={small}>Client → Choose&apos;Tounsi → seller → delivery. Older exchanges are under Complaints.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" aria-pressed={tab === 'list'} style={btn(tab === 'list' ? RED : undefined)} onClick={() => setTab('list')}>Requests</button>
          <button type="button" aria-pressed={tab === 'settings'} style={btn(tab === 'settings' ? RED : undefined)} onClick={() => setTab('settings')}>Settings</button>
        </div>
      </div>

      {tab === 'settings' ? <Settings /> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            {tile('To approve', stats?.by_stage?.requested, '#f59e0b')}
            {tile('Waiting for the seller', stats?.by_stage?.approved, '#3b82f6')}
            {tile('Parcel to sort out', stats?.to_send, '#ef4444')}
            {tile('Waiting too long', stats?.overdue, '#ef4444')}
            {tile('Seller problems', stats?.seller_problems, '#f97316')}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <input style={{ ...input, maxWidth: 320 }} placeholder="Order number, client, seller, reference" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} aria-label="Search" />
            <select style={{ ...input, width: 'auto' }} value={stage} onChange={e => { setStage(e.target.value); setPage(1) }} aria-label="Status">
              <option value="">All statuses</option>
              {Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <label style={{ ...small, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={sellerFault} onChange={e => { setSellerFault(e.target.checked); setPage(1) }} />Seller fault</label>
            <label style={{ ...small, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={overdue} onChange={e => { setOverdue(e.target.checked); setPage(1) }} />Waiting too long</label>
          </div>
          {error && <p role="alert" style={{ ...small, color: '#f87171' }}>{error}</p>}
          {!rows && !error ? <BrandLoader variant="inline" size={18} /> : rows?.length === 0 ? <p style={{ ...card, ...small, textAlign: 'center' }}>No exchange matches.</p> : rows?.map(r => (
            <button key={r.id} type="button" onClick={() => setOpen(r.id)} style={{ ...card, textAlign: 'left', cursor: 'pointer', color: TEXT }}>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <b style={{ fontSize: 13.5 }}>{r.reference}</b>
                <StageBadge stage={r.stage} />
                {r.seller_fault && <Badge text="Seller fault" color="#f97316" />}
                {r.overdue && <Badge text="Waiting too long" color="#ef4444" />}
                {r.seller_problem && <Badge text="Seller problem" color="#ef4444" />}
                {(r.sync_status === 'failed' || r.sync_status === 'needs_check' || r.sync_status === 'manual') && <Badge text={SYNC[r.sync_status]} color="#fbbf24" />}
              </span>
              <span style={small}>Order {r.order_number} · {r.client.name}{r.client.is_guest ? ' (guest)' : ''} · {r.seller.name}</span>
              <span style={{ ...small, color: TEXT }}>{r.old_label} → {r.new_label} × {r.quantity} · collect {dt(r.total_to_pay)}</span>
              <span style={{ ...small, fontSize: 11 }}>Filed {when(r.created_at)} · in this status since {when(r.since)}</span>
            </button>
          ))}
          {lastPage > 1 && (
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', alignItems: 'center' }}>
              <button type="button" disabled={page <= 1} style={btn()} onClick={() => setPage(p => p - 1)}>Previous</button>
              <span style={small}>{page} / {lastPage}</span>
              <button type="button" disabled={page >= lastPage} style={btn()} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          )}
        </>
      )}
      {open && <Drawer key={open} id={open} onClose={() => setOpen(null)} onChanged={() => setVersion(v => v + 1)} />}
    </div>
  )
}

export default function ExchangesPage() {
  return <Suspense><Exchanges /></Suspense>
}
