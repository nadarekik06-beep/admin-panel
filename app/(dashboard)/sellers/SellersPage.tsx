'use client'

import { useEffect, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Search, CheckCircle, XCircle, PauseCircle, Eye, Pencil, X, Save, MapPinned } from 'lucide-react'
import DataTable, { Column } from '@/components/ui/DataTable'
import Badge from '@/components/ui/Badge'
import Pagination from '@/components/ui/Pagination'
import Modal from '@/components/ui/Modal'
import DirectPaymentActions from '@/components/payments/DirectPaymentActions'
import { sellersApi, SellerUpdatePayload } from '@/lib/api/sellers'
import { Seller, PaginatedResponse, DeliveryFeeMode } from '@/types'
import { format } from 'date-fns'

import BrandLoader from '@/components/brand/BrandLoader'
import { usePageLoading } from '@/components/brand/NavigationLoader'
import { PickupStatusBadge } from '@/components/pickup/PickupAddressCard'
import { PICKUP_STATUS, type PickupStatus } from '@/lib/sellerPickupApi'
type ActionType = 'approve' | 'reject' | 'suspend'

// ─── Extended type: merges User + SellerApplication fields ───────────────────
interface SellerDetail extends Seller {
  full_name?:            string | null
  phone_number?:         string | null
  business_name?:        string | null
  business_category?:    string | null
  business_categories?:  string[]              // ← NEW
  business_description?: string | null
  wilaya?:               string | null
  city?:                 string | null
  profile_picture?:      string | null
  facebook_url?:         string | null
  instagram_url?:        string | null
  website_url?:          string | null
  app_status?:           string | null
  reviewed_at?:          string | null
  active_plan?:          'free' | 'red' | 'black' | null
  preferred_plan?:       'green' | 'red' | 'black' | null
  pricing_range?:        'budget' | 'mid' | 'premium' | null  // ← NEW
  sample_captions?:      string[] | null                      // ← NEW
  intigo_pickup_index?:  number | null   // Intigo pickup address of this seller
  intigo_pickup_label?:  string | null
  delivery_mode_history?: { id: number; old_mode: DeliveryFeeMode; new_mode: DeliveryFeeMode; created_at: string; changed_by_name: string | null }[]
}

const modeOf = (s: Seller): DeliveryFeeMode => s.delivery_fee_mode ?? 'included'
const MODE_LABEL: Record<DeliveryFeeMode, string> = { included: 'Included', separate: 'Separate' }
const MODE_EFFECT: Record<DeliveryFeeMode, string> = {
  separate: 'Their products will show the base price with "+ X DT delivery". At checkout one delivery fee per parcel (the admin client fee of the largest size) is added as its own line, and the multi-item discount no longer applies to them.',
  included: 'Delivery is shown as free on their products again, with the usual multi-item discount.',
}

function getSellerStatus(seller: Seller): 'pending' | 'approved' | 'suspended' {
  if (!seller.is_active)  return 'suspended'
  if (seller.is_approved) return 'approved'
  return 'pending'
}

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error'; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 3500); return () => clearTimeout(t) }, [onClose])
  return (
    <div className={`fixed bottom-5 right-5 z-[100] flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg text-white text-sm font-medium ${type === 'success' ? 'bg-accent-green' : 'bg-accent-red'}`}>
      {type === 'success' ? <CheckCircle size={16} /> : <X size={16} />}
      {message}
    </div>
  )
}

// ─── Info card used in the view modal ────────────────────────────────────────
function InfoCard({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="p-3 rounded-lg border" style={{ background: '#0d0f14', borderColor: '#1e2128' }}>
      <p className="text-[10px] font-semibold uppercase tracking-widest mb-1" style={{ color: '#6b7280' }}>{label}</p>
      <p className="text-sm font-medium" style={{ color: value && value !== '—' ? '#fcfdfd' : '#4b5563' }}>
        {value || '—'}
      </p>
    </div>
  )
}

// ─── Shell of the seller details modal ───────────────────────────────────────
// Fixed header and footer, scrolling body, never taller than the viewport.
// Rendered in document.body so the page's fade-in transform and the layout's
// overflow-hidden containers can't clip or reposition it.
function SellerDetailsShell({ open, onClose, label, header, footer, children }: {
  open: boolean
  onClose: () => void
  label: string
  header: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  // Close on Escape
  useEffect(() => {
    if (!open) return
    const handle = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', handle)
    return () => document.removeEventListener('keydown', handle)
  }, [open, onClose])

  // Lock page scroll while open, restore on close
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain px-3 sm:px-4 py-8"
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Panel — dvh where supported so mobile browser bars don't hide the footer */}
      <div
        className="relative w-full max-w-2xl max-h-[calc(100vh-4rem)] flex flex-col overflow-hidden bg-bg-card border border-border rounded-xl shadow-card animate-fade-in"
        style={{ maxHeight: 'calc(100dvh - 4rem)' }}
      >
        <div className="shrink-0 flex items-center gap-3 p-4 sm:p-5 border-b border-border">
          <div className="flex-1 min-w-0">{header}</div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 flex flex-wrap gap-3 justify-end p-4 sm:px-5 border-t border-border">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

export default function SellersPage() {
  const [sellers, setSellers]             = useState<PaginatedResponse<Seller> | null>(null)
  const [loading, setLoading]             = useState(true)
  // holds the navigation loader until the first load is done
  usePageLoading(loading)
  const [search, setSearch]               = useState('')
  const [status, setStatus]               = useState('')
  const [pickupStatus, setPickupStatus]   = useState('')
  const [page, setPage]                   = useState(1)
  const [actionLoading, setActionLoading] = useState<number | null>(null)
  const [rejectReason, setRejectReason]   = useState('')

  const [viewSeller, setViewSeller]       = useState<SellerDetail | null>(null)
  const [viewLoading, setViewLoading]     = useState(false)
  const [editMode, setEditMode]           = useState(false)
  const [editForm, setEditForm]           = useState<SellerUpdatePayload>({})
  const [saveLoading, setSaveLoading]     = useState(false)
  const [formErrors, setFormErrors]       = useState<Record<string, string>>({})
  const [toast, setToast]                 = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [confirmModal, setConfirmModal]   = useState<{ type: ActionType; seller: Seller } | null>(null)
  const [deliveryMode, setDeliveryMode]   = useState('')
  const [selected, setSelected]           = useState<Set<number>>(() => new Set())
  const [modeModal, setModeModal]         = useState<{ ids: number[]; names: string[]; mode: DeliveryFeeMode } | null>(null)
  const [modeSaving, setModeSaving]       = useState(false)

  const fetchSellers = useCallback(async () => {
    setLoading(true)
    try {
      const res = await sellersApi.list({ search: search || undefined, status: status || undefined, pickup_status: pickupStatus || undefined, delivery_mode: deliveryMode || undefined, page })
      setSellers(res)
      setSelected(new Set())   // a selection never outlives the rows it was made on
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [search, status, pickupStatus, deliveryMode, page])

  useEffect(() => { const t = setTimeout(fetchSellers, 300); return () => clearTimeout(t) }, [fetchSellers])

  // ── Open view modal ──────────────────────────────────────────────────────
  const openView = async (seller: Seller) => {
    setViewLoading(true)
    setViewSeller(null)
    setEditMode(false)
    try {
      const full: SellerDetail = await sellersApi.get(seller.id)
      setViewSeller(full)
      setEditForm({
        name:       full.name         ?? '',
        email:      full.email        ?? '',
        phone:      full.phone_number ?? '',
        store_name: full.business_name ?? '',
        address:    full.city ? `${full.city}, ${full.wilaya ?? ''}`.trim() : '',
        is_active:  full.is_active,
      })
      setFormErrors({})
    } catch { setToast({ message: 'Failed to load seller details.', type: 'error' }) }
    finally { setViewLoading(false) }
  }

  const closeView = useCallback(() => { setViewSeller(null); setEditMode(false) }, [])

  // Deep link: /sellers?view={id} opens that seller's details (used by the product review page)
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get('view'))
    if (id) openView({ id } as Seller)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const validate = (): boolean => {
    const errors: Record<string, string> = {}
    if (!editForm.name?.trim())  errors.name  = 'Name is required.'
    if (!editForm.email?.trim()) errors.email = 'Email is required.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editForm.email)) errors.email = 'Enter a valid email.'
    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSave = async () => {
    if (!viewSeller || !validate()) return
    setSaveLoading(true)
    try {
      const updated = await sellersApi.update(viewSeller.id, editForm)
      setViewSeller(prev => prev ? { ...prev, ...updated } : prev)
      setEditMode(false)
      setToast({ message: 'Seller updated successfully.', type: 'success' })
      fetchSellers()
    } catch { setToast({ message: 'Failed to update seller.', type: 'error' }) }
    finally { setSaveLoading(false) }
  }

  const handleAction = async () => {
    if (!confirmModal) return
    setActionLoading(confirmModal.seller.id)
    try {
      if (confirmModal.type === 'approve') await sellersApi.approve(confirmModal.seller.id)
      if (confirmModal.type === 'reject')  await sellersApi.reject(confirmModal.seller.id, rejectReason)
      if (confirmModal.type === 'suspend') await sellersApi.suspend(confirmModal.seller.id)
      setConfirmModal(null); setRejectReason(''); fetchSellers()
    } catch { console.error('Action failed') }
    finally { setActionLoading(null) }
  }

  const rows = sellers?.data ?? []
  const allSelected = rows.length > 0 && rows.every(r => selected.has(r.id))
  const toggleOne = (id: number) => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  // Only the sellers that would actually change are sent and named in the confirmation
  const askMode = (list: Seller[], mode: DeliveryFeeMode) => {
    const changing = list.filter(s => modeOf(s) !== mode)
    if (!changing.length) { setToast({ message: `Already "${MODE_LABEL[mode]}".`, type: 'success' }); return }
    setModeModal({ ids: changing.map(s => s.id), names: changing.map(s => s.name), mode })
  }
  const applyMode = async () => {
    if (!modeModal || modeSaving) return
    setModeSaving(true)
    try {
      const res = await sellersApi.setDeliveryMode(modeModal.ids, modeModal.mode)
      setModeModal(null)
      setToast({ message: res.message, type: 'success' })
      fetchSellers()
    } catch { setToast({ message: 'Failed to change the delivery fee mode.', type: 'error' }) }
    finally { setModeSaving(false) }
  }

  const columns: Column<Seller>[] = [
    {
      key: 'select',
      header: (
        <input type="checkbox" aria-label="Select all sellers on this page" checked={allSelected}
          onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map(r => r.id)))} />
      ),
      render: (row) => (
        <input type="checkbox" aria-label={`Select ${row.name}`} checked={selected.has(row.id)} onChange={() => toggleOne(row.id)} />
      ),
    },
    {
  key: 'name', header: 'Seller',
  render: (row) => (
    <div>
      <p className="font-medium text-text-primary">{row.name}</p>
      <p className="text-xs text-text-muted">{row.email}</p>
      {(row as SellerDetail).phone_number && (
        <p className="text-xs" style={{ color: '#475569' }}>{(row as SellerDetail).phone_number}</p>
      )}
    </div>
  ),
},
    {
      key: 'is_approved', header: 'Status',
      render: (row) => { const s = getSellerStatus(row); return <Badge variant={s}>{s}</Badge> },
    },
    {
      key: 'pickup_status' as keyof Seller, header: 'Pickup address',
      render: (row) => (
        <Link href={`/sellers/${row.id}`} title="Open the seller page" className="hover:opacity-80">
          <PickupStatusBadge status={row.pickup_status ?? 'needs_review'} />
        </Link>
      ),
    },
    {
      key: 'delivery_fee_mode', header: 'Delivery fees',
      render: (row) => {
        const mode = modeOf(row)
        const next: DeliveryFeeMode = mode === 'separate' ? 'included' : 'separate'
        return (
          <button type="button" role="switch" aria-checked={mode === 'separate'}
            aria-label={`Delivery fees of ${row.name}: ${MODE_LABEL[mode]}. Switch to ${MODE_LABEL[next]}`}
            title={`Switch to ${MODE_LABEL[next]}`} onClick={() => askMode([row], next)}
            className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className={`relative inline-block w-8 h-[18px] rounded-full transition-colors ${mode === 'separate' ? 'bg-accent-orange' : 'bg-accent-green'}`}>
              <span className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${mode === 'separate' ? 'left-[16px]' : 'left-[2px]'}`} />
            </span>
            <span className="text-xs font-semibold text-text-secondary">{MODE_LABEL[mode]}</span>
          </button>
        )
      },
    },
    {
      key: 'products_count', header: 'Products',
      render: (row) => <span className="text-text-secondary">{row.products_count ?? 0}</span>,
    },
    {
      key: 'active_plan' as keyof Seller, header: 'Plan',
      render: (row) => {
        const plan = (row as SellerDetail).active_plan ?? 'free'
        const cfg = {
          free:  { label: '🟢 Free',  color: '#198f41', bg: 'rgba(25,143,65,0.12)'   },
          red:   { label: '🔴 Red',   color: '#db142e', bg: 'rgba(219,20,46,0.12)'   },
          black: { label: '⚫ Black', color: '#94a3b8', bg: 'rgba(148,163,184,0.12)' },
        } as const
        const { label, color, bg } = cfg[plan as keyof typeof cfg] ?? cfg.free
        return (
          <span style={{
            background: bg, color, border: `1px solid ${color}33`,
            padding: '2px 10px', borderRadius: 999,
            fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap',
          }}>
            {label}
          </span>
        )
      },
    },
    {
      key: 'created_at', header: 'Joined',
      render: (row) => <span className="text-text-muted text-xs">{format(new Date(row.created_at), 'MMM d, yyyy')}</span>,
    },
    {
      key: 'actions', header: 'Actions',
      render: (row) => {
        const s = getSellerStatus(row)
        return (
          <div className="flex items-center gap-1.5">
            <button onClick={() => openView(row)} className="p-1.5 rounded-md text-text-muted hover:text-accent-purple-light hover:bg-accent-purple/10 transition-colors" title="View details">
              <Eye size={15} />
            </button>
            <Link href={`/sellers/${row.id}`} className="p-1.5 rounded-md text-text-muted hover:text-accent-cyan hover:bg-accent-cyan/10 transition-colors" title="Seller page (pickup address)">
              <MapPinned size={15} />
            </Link>
            {(s === 'pending' || s === 'suspended') && (
              <button onClick={() => setConfirmModal({ type: 'approve', seller: row })} className="p-1.5 rounded-md text-accent-green hover:bg-accent-green/10 transition-colors" title="Approve">
                <CheckCircle size={15} />
              </button>
            )}
            {s === 'pending' && (
              <button onClick={() => setConfirmModal({ type: 'reject', seller: row })} className="p-1.5 rounded-md text-accent-red hover:bg-accent-red/10 transition-colors" title="Reject">
                <XCircle size={15} />
              </button>
            )}
            {s === 'approved' && (
              <button onClick={() => setConfirmModal({ type: 'suspend', seller: row })} className="p-1.5 rounded-md text-accent-orange hover:bg-accent-orange/10 transition-colors" title="Suspend">
                <PauseCircle size={15} />
              </button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* ── Filters ── */}
      <div className="bg-bg-card border border-border rounded-xl p-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3">
          <div className="relative flex-1 sm:min-w-[240px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input type="text" placeholder="Search sellers…" value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              className="w-full bg-bg-primary border border-border rounded-lg pl-9 pr-4 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple transition-colors" />
          </div>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}
            className="bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-purple transition-colors">
            <option value="">All Sellers</option>
            <option value="approved">Approved</option>
            <option value="suspended">Suspended</option>
          </select>
          <select value={pickupStatus} onChange={(e) => { setPickupStatus(e.target.value); setPage(1) }} aria-label="Pickup address"
            className="bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-purple transition-colors">
            <option value="">All pickup addresses</option>
            <option value="to_update">À traiter (modifiée / non vérifiée / à créer)</option>
            {(Object.keys(PICKUP_STATUS) as PickupStatus[]).map(k => <option key={k} value={k}>{PICKUP_STATUS[k].label}</option>)}
          </select>
          <select value={deliveryMode} onChange={(e) => { setDeliveryMode(e.target.value); setPage(1) }} aria-label="Delivery fee mode"
            className="bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-purple transition-colors">
            <option value="">All delivery fee modes</option>
            <option value="included">Delivery fees: included</option>
            <option value="separate">Delivery fees: separate</option>
          </select>
        </div>
      </div>

      {/* ── Table ── */}
      <div className="bg-bg-card border border-border rounded-xl overflow-hidden">
        <div className="p-4 border-b border-border">
          <h2 className="font-semibold text-text-primary">
            Sellers {sellers && <span className="ml-2 text-xs font-normal text-text-muted">({sellers.total} total)</span>}
          </h2>
        </div>
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border bg-bg-hover/40">
            <span className="text-sm text-text-primary font-medium">{selected.size} selected</span>
            <span className="text-xs text-text-muted">Delivery fees:</span>
            {(['separate', 'included'] as DeliveryFeeMode[]).map(mode => (
              <button key={mode} type="button" onClick={() => askMode(rows.filter(r => selected.has(r.id)), mode)}
                className="px-3 py-1.5 rounded-lg border border-border text-sm text-text-secondary hover:bg-bg-hover transition-colors">
                Set to {MODE_LABEL[mode]}
              </button>
            ))}
            <button type="button" onClick={() => setSelected(new Set())} className="text-xs text-text-muted hover:text-text-primary">Clear</button>
          </div>
        )}
        <DataTable columns={columns} data={rows} loading={loading} emptyMessage="No sellers found." keyField="id" />
        {sellers && sellers.last_page > 1 && (
          <Pagination currentPage={sellers.current_page} lastPage={sellers.last_page} total={sellers.total} from={sellers.from} to={sellers.to} onPageChange={setPage} />
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          VIEW / EDIT MODAL
      ══════════════════════════════════════════════════════════════════ */}
      <SellerDetailsShell
        open={!!viewSeller || viewLoading}
        onClose={closeView}
        label={editMode ? 'Edit Seller' : 'Seller Details'}
        header={
          viewSeller && !editMode ? (
            /* ── Header: avatar + name + status ── */
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              {viewSeller.profile_picture ? (
                <img src={viewSeller.profile_picture} alt={viewSeller.full_name ?? viewSeller.name}
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover flex-shrink-0"
                  style={{ border: '2px solid #db142e' }} />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-xl text-white"
                  style={{ background: 'linear-gradient(135deg, #db142e 0%, #9b0d1f 100%)', boxShadow: '0 0 12px rgba(219,20,46,0.4)' }}>
                  {(viewSeller.full_name ?? viewSeller.name).charAt(0).toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="font-bold text-base truncate" style={{ color: '#fcfdfd' }}>
                  {viewSeller.full_name ?? viewSeller.name}
                </p>
                <p className="text-xs truncate" style={{ color: '#6b7280' }}>{viewSeller.email}</p>
                {viewSeller.business_category && (
                  <span className="inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ background: 'rgba(25,143,65,0.15)', color: '#22b356' }}>
                    {viewSeller.business_category}
                  </span>
                )}
              </div>
              <div className="flex-shrink-0">
                <Badge variant={getSellerStatus(viewSeller)}>{getSellerStatus(viewSeller)}</Badge>
              </div>
            </div>
          ) : (
            <h2 className="text-base font-semibold text-text-primary">{editMode ? 'Edit Seller' : 'Seller Details'}</h2>
          )
        }
        footer={
          viewSeller && !editMode ? (
            <>
              <button onClick={closeView}
                className="px-4 py-2 rounded-lg border border-border text-text-secondary hover:bg-bg-hover transition-colors text-sm">
                Close
              </button>
              <button onClick={() => setEditMode(true)}
                className="px-4 py-2 rounded-lg text-white text-sm font-medium flex items-center gap-2 transition-colors"
                style={{ background: 'linear-gradient(135deg, #db142e 0%, #9b0d1f 100%)', boxShadow: '0 4px 12px rgba(219,20,46,0.3)' }}>
                <Pencil size={14} /> Edit Seller
              </button>
            </>
          ) : viewSeller && editMode ? (
            <>
              <button onClick={() => setEditMode(false)} className="px-4 py-2 rounded-lg border border-border text-text-secondary hover:bg-bg-hover transition-colors text-sm">Cancel</button>
              <button onClick={handleSave} disabled={saveLoading}
                className="px-4 py-2 rounded-lg text-white text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-60"
                style={{ background: '#198f41' }}>
                {saveLoading ? <BrandLoader variant="inline" size={14} /> : <Save size={14} />}
                {saveLoading ? 'Saving…' : 'Save Changes'}
              </button>
            </>
          ) : null
        }
      >
        {/* Loading state */}
        {viewLoading && !viewSeller && (
          <BrandLoader variant="section" minHeight={200} />
        )}

        {viewSeller && !editMode && (
          <div className="space-y-5">

            {/* ── Info grid ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link href={`/sellers/${viewSeller.id}`} className="sm:col-span-2 flex flex-wrap items-center gap-3 p-3 rounded-lg border hover:border-accent-purple transition-colors" style={{ background: '#0d0f14', borderColor: '#1e2128' }}>
                <MapPinned size={18} className="text-accent-purple-light shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-widest mb-1" style={{ color: '#6b7280' }}>Adresse de pickup (Intigo)</p>
                  <PickupStatusBadge status={viewSeller.pickup_status ?? 'needs_review'} />
                  {viewSeller.intigo_pickup_index != null && <span className="ml-2 text-xs text-text-secondary">index #{viewSeller.intigo_pickup_index}</span>}
                </div>
                <span className="text-xs font-semibold text-accent-purple-light whitespace-nowrap">Open seller page →</span>
              </Link>
              <InfoCard label="Seller ID"            value={`#${viewSeller.id}`} />
              <InfoCard label="Products"             value={viewSeller.products_count ?? 0} />
              <InfoCard label="Phone"                value={viewSeller.phone_number} />
              <InfoCard label="Store / Business Name" value={viewSeller.business_name} />
              <InfoCard label="Wilaya"               value={viewSeller.wilaya} />
              <InfoCard label="City"                 value={viewSeller.city} />
              <InfoCard label="Joined"               value={format(new Date(viewSeller.created_at), 'MMM d, yyyy')} />
              <InfoCard label="App Status"           value={viewSeller.app_status} />
              <div className="sm:col-span-2 p-3 rounded-lg border" style={{ background: '#0d0f14', borderColor: '#1e2128' }}>
                <p className="text-[10px] font-semibold uppercase tracking-widest mb-1" style={{ color: '#6b7280' }}>Delivery fees</p>
                <p className="text-sm font-medium" style={{ color: '#fcfdfd' }}>{MODE_LABEL[modeOf(viewSeller)]}</p>
                {viewSeller.delivery_mode_history?.map(h => (
                  <p key={h.id} className="text-xs text-text-muted mt-1">
                    {format(new Date(h.created_at.replace(' ', 'T') + (h.created_at.includes('Z') ? '' : 'Z')), 'MMM d, yyyy HH:mm')}
                    {' · '}{MODE_LABEL[h.old_mode]} → {MODE_LABEL[h.new_mode]} · {h.changed_by_name ?? 'unknown admin'}
                  </p>
                ))}
              </div>
              <InfoCard label="Active Plan"          value={
                viewSeller.active_plan === 'red'   ? '🔴 Red Pepper'   :
                viewSeller.active_plan === 'black' ? '⚫ Black Pepper' :
                '🟢 Free (Green Pepper)'
              } />
              <InfoCard label="Preferred Plan"       value={
                viewSeller.preferred_plan === 'red'   ? '🔴 Red Pepper'   :
                viewSeller.preferred_plan === 'black' ? '⚫ Black Pepper' :
                '🟢 Green Pepper'
              } />

              {/* ── NEW: Pricing Range ── */}
              <InfoCard label="Pricing Range" value={
                viewSeller.pricing_range === 'budget'  ? '💚 Budget'    :
                viewSeller.pricing_range === 'mid'     ? '💛 Mid-range' :
                viewSeller.pricing_range === 'premium' ? '🖤 Premium'   :
                null
              } />

              {/* ── NEW: Categories (multi) — spans full row ── */}
              <div className="sm:col-span-2 p-3 rounded-lg border" style={{ background: '#0d0f14', borderColor: '#1e2128' }}>
                <p className="text-[10px] font-semibold uppercase tracking-widest mb-2" style={{ color: '#6b7280' }}>Categories</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(
                    viewSeller.business_categories?.length
                      ? viewSeller.business_categories
                      : viewSeller.business_category
                        ? [viewSeller.business_category]
                        : ['—']
                  ).map((cat, i) => (
                    <span key={i} style={{
                      fontSize: '0.72rem', fontWeight: 600,
                      padding: '2px 10px', borderRadius: 999,
                      background: cat === '—' ? 'transparent' : 'rgba(25,143,65,0.1)',
                      color: cat === '—' ? '#4b5563' : '#22b356',
                      border: cat === '—' ? 'none' : '1px solid rgba(25,143,65,0.2)',
                    }}>
                      {cat}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* ── Payments received outside a request (WhatsApp / D17 / cash) ── */}
            {viewSeller.app_status === 'approved' && (
              <details className="p-3 rounded-lg border" style={{ background: '#0d0f14', borderColor: '#1e2128' }}>
                <summary className="text-[10px] font-semibold uppercase tracking-widest cursor-pointer" style={{ color: '#6b7280' }}>
                  Paiement reçu — recharger le portefeuille / changer de plan
                </summary>
                <div className="mt-3">
                  <DirectPaymentActions sellerId={viewSeller.id} onDone={text => setToast({ message: text, type: 'success' })} />
                </div>
              </details>
            )}

            {/* ── Business description ── */}
            {viewSeller.business_description && (
              <div className="p-3 rounded-lg border" style={{ background: '#0d0f14', borderColor: '#1e2128' }}>
                <p className="text-[10px] font-semibold uppercase tracking-widest mb-1" style={{ color: '#6b7280' }}>Business Description</p>
                <p className="text-sm leading-relaxed" style={{ color: '#c8cad0' }}>{viewSeller.business_description}</p>
              </div>
            )}

            {/* ── Social links ── */}
            {(viewSeller.facebook_url || viewSeller.instagram_url || viewSeller.website_url) && (
              <div className="grid grid-cols-1 gap-2">
                {viewSeller.facebook_url && (
                  <a href={viewSeller.facebook_url} target="_blank" rel="noreferrer"
                    className="flex items-center gap-2 p-2.5 rounded-lg text-xs truncate transition-colors"
                    style={{ background: '#0d0f14', border: '1px solid #1e2128', color: '#6b7280' }}
                    onMouseEnter={e => (e.currentTarget.style.color = '#fcfdfd')}
                    onMouseLeave={e => (e.currentTarget.style.color = '#6b7280')}>
                    <span className="font-semibold" style={{ color: '#4267B2' }}>fb</span>
                    {viewSeller.facebook_url}
                  </a>
                )}
                {viewSeller.instagram_url && (
                  <a href={viewSeller.instagram_url} target="_blank" rel="noreferrer"
                    className="flex items-center gap-2 p-2.5 rounded-lg text-xs truncate transition-colors"
                    style={{ background: '#0d0f14', border: '1px solid #1e2128', color: '#6b7280' }}
                    onMouseEnter={e => (e.currentTarget.style.color = '#fcfdfd')}
                    onMouseLeave={e => (e.currentTarget.style.color = '#6b7280')}>
                    <span className="font-semibold" style={{ color: '#E1306C' }}>ig</span>
                    {viewSeller.instagram_url}
                  </a>
                )}
                {viewSeller.website_url && (
                  <a href={viewSeller.website_url} target="_blank" rel="noreferrer"
                    className="flex items-center gap-2 p-2.5 rounded-lg text-xs truncate transition-colors"
                    style={{ background: '#0d0f14', border: '1px solid #1e2128', color: '#6b7280' }}
                    onMouseEnter={e => (e.currentTarget.style.color = '#fcfdfd')}
                    onMouseLeave={e => (e.currentTarget.style.color = '#6b7280')}>
                    <span className="font-semibold" style={{ color: '#198f41' }}>🌐</span>
                    {viewSeller.website_url}
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── EDIT MODE ── */}
        {viewSeller && editMode && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Name *</label>
              <input value={editForm.name ?? ''} onChange={(e) => setEditForm(f => ({ ...f, name: e.target.value }))}
                className={`w-full bg-bg-primary border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none transition-colors ${formErrors.name ? 'border-accent-red' : 'border-border focus:border-accent-purple'}`}
                placeholder="Full name" />
              {formErrors.name && <p className="text-xs text-accent-red mt-1">{formErrors.name}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Email *</label>
              <input type="email" value={editForm.email ?? ''} onChange={(e) => setEditForm(f => ({ ...f, email: e.target.value }))}
                className={`w-full bg-bg-primary border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none transition-colors ${formErrors.email ? 'border-accent-red' : 'border-border focus:border-accent-purple'}`}
                placeholder="email@example.com" />
              {formErrors.email && <p className="text-xs text-accent-red mt-1">{formErrors.email}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Phone</label>
              <input value={editForm.phone ?? ''} onChange={(e) => setEditForm(f => ({ ...f, phone: e.target.value }))}
                className="w-full bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-purple transition-colors"
                placeholder="+216 XX XXX XXX" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Store Name</label>
              <input value={editForm.store_name ?? ''} onChange={(e) => setEditForm(f => ({ ...f, store_name: e.target.value }))}
                className="w-full bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-purple transition-colors"
                placeholder="Store name" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-text-muted mb-1">Address</label>
              <input value={editForm.address ?? ''} onChange={(e) => setEditForm(f => ({ ...f, address: e.target.value }))}
                className="w-full bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-purple transition-colors"
                placeholder="Full address" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-text-muted mb-1">Account Status</label>
              <select value={editForm.is_active ? 'active' : 'suspended'} onChange={(e) => setEditForm(f => ({ ...f, is_active: e.target.value === 'active' }))}
                className="w-full bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-purple transition-colors">
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
        )}
      </SellerDetailsShell>

      {/* ── Confirm delivery fee mode ── */}
      <Modal
        open={!!modeModal}
        onClose={() => { if (!modeSaving) setModeModal(null) }}
        title={modeModal ? `Delivery fees: ${MODE_LABEL[modeModal.mode]}` : ''}
        size="sm"
      >
        {modeModal && (
          <>
            <p className="text-text-secondary text-sm mb-2">
              Switch {modeModal.ids.length === 1 ? `"${modeModal.names[0]}"` : `${modeModal.ids.length} sellers`} to <strong>{MODE_LABEL[modeModal.mode]}</strong>?
            </p>
            {modeModal.ids.length > 1 && <p className="text-xs text-text-muted mb-2">{modeModal.names.join(', ')}</p>}
            <p className="text-text-secondary text-sm mb-2">{MODE_EFFECT[modeModal.mode]}</p>
            <p className="text-text-muted text-xs mb-4">
              Applies at once to product pages, carts and new orders. Past orders do not change. Seller payout, commission and the total a buyer pays at checkout stay the same.
            </p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setModeModal(null)} disabled={modeSaving} className="px-4 py-2 rounded-lg border border-border text-text-secondary hover:bg-bg-hover transition-colors text-sm">Cancel</button>
              <button onClick={applyMode} disabled={modeSaving}
                className="px-4 py-2 rounded-lg text-white text-sm font-medium bg-accent-green hover:bg-accent-green/90 transition-colors disabled:opacity-60">
                {modeSaving ? 'Saving…' : 'Confirm'}
              </button>
            </div>
          </>
        )}
      </Modal>

      {/* ── Confirm action modal ── */}
      <Modal
        open={!!confirmModal}
        onClose={() => { setConfirmModal(null); setRejectReason('') }}
        title={confirmModal?.type === 'approve' ? 'Approve Seller' : confirmModal?.type === 'reject' ? 'Reject Seller' : 'Suspend Seller'}
        size="sm"
      >
        <p className="text-text-secondary text-sm mb-4">
          {confirmModal?.type === 'approve' && `Approve "${confirmModal.seller.name}" as a seller?`}
          {confirmModal?.type === 'reject'  && `Reject "${confirmModal?.seller.name}"'s seller account?`}
          {confirmModal?.type === 'suspend' && `Suspend "${confirmModal?.seller.name}"? They won't be able to sell.`}
        </p>
        {confirmModal?.type === 'reject' && (
          <textarea placeholder="Reason for rejection (optional)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={3}
            className="w-full bg-bg-primary border border-border rounded-lg px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple mb-4 resize-none transition-colors" />
        )}
        <div className="flex gap-3 justify-end">
          <button onClick={() => { setConfirmModal(null); setRejectReason('') }} className="px-4 py-2 rounded-lg border border-border text-text-secondary hover:bg-bg-hover transition-colors text-sm">Cancel</button>
          <button onClick={handleAction} disabled={!!actionLoading}
            className={`px-4 py-2 rounded-lg text-white text-sm font-medium transition-colors disabled:opacity-60 ${
              confirmModal?.type === 'approve' ? 'bg-accent-green hover:bg-accent-green/90' :
              confirmModal?.type === 'suspend' ? 'bg-accent-orange hover:bg-accent-orange/90' :
              'bg-accent-red hover:bg-accent-red/90'
            }`}>
            {actionLoading ? 'Processing…' : 'Confirm'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
