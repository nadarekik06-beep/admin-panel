import type { Attribute } from '@/components/types'
import type { EditorDocument, EditorPayload, ManifestItem } from '@/lib/api/productEditor'
import { DEFAULT_PARCEL_SIZE } from '@/lib/deliverySettingsApi'

// ── State ─────────────────────────────────────────────────────────────────────

export type ImgItem =
  | { uid: string; kind: 'existing'; id: number; url: string }
  | { uid: string; kind: 'new'; file: File; url: string; replaces?: number }

export interface VariantRow {
  /** Stable client key: the variant id for saved variants, "new_x" for added ones. */
  key: string
  id: number | null
  option_ids: number[]
  stock: string
  price_override: string
  sku: string
  is_active: boolean
  has_orders: boolean
}

export interface EditorState {
  name: string
  slug: string
  sku: string
  description: string
  short_description: string
  price: string
  stock: string
  category_id: string
  subcategory_id: string
  is_active: boolean
  is_pack: boolean
  pack_quantity: string
  pack_contents: string
  parcel_size: 'S' | 'L' | 'XL'
  /** Made to order ("Sur commande"): preparation time in business days (1–30), only when is_made_to_order */
  is_made_to_order: boolean
  preparation_days: string
  /** '' = automatic (seller value / subcategory); otherwise the admin's choice */
  gender: '' | 'women' | 'men' | 'unisex' | 'kids'
  occasions: string[]
  admin_note: string
  attributes: Record<string, any>
  variants: VariantRow[]
  gallery: ImgItem[]
  /** color group key ("5|7") → images */
  colorImages: Record<string, ImgItem[]>
}

export type Errors = Record<string, string>

export const ACCEPTED_TYPES = 'image/jpeg,image/png,image/webp,image/gif'
const ACCEPTED_EXT = /\.(jpe?g|png|webp|gif)$/i

let seq = 0
export const uid = (prefix = 'u') => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`

export function newImageItem(file: File, replaces?: number): ImgItem {
  return { uid: uid('up'), kind: 'new', file, url: URL.createObjectURL(file), replaces }
}

export function validateImageFile(file: File, maxKb: number): string | null {
  if (!ACCEPTED_EXT.test(file.name) && !ACCEPTED_TYPES.split(',').includes(file.type)) {
    return `${file.name}: only JPG, PNG, WEBP or GIF images are allowed.`
  }
  if (file.size > maxKb * 1024) return `${file.name} is larger than ${Math.round(maxKb / 1024)} MB.`
  return null
}

export function fromPayload(p: EditorPayload): EditorState {
  const existing = (i: { id: number; url: string }): ImgItem => ({ uid: `img${i.id}`, kind: 'existing', id: i.id, url: i.url })
  const pr = p.product
  return {
    name:              pr.name ?? '',
    slug:              pr.slug ?? '',
    sku:               pr.sku ?? '',
    description:       pr.description ?? '',
    short_description: pr.short_description ?? '',
    price:             pr.price != null ? String(Number(pr.price)) : '',
    stock:             pr.stock != null ? String(pr.stock) : '',
    category_id:       pr.category_id ? String(pr.category_id) : '',
    subcategory_id:    pr.subcategory_id ? String(pr.subcategory_id) : '',
    is_active:         pr.is_active,
    is_pack:           pr.is_pack,
    pack_quantity:     pr.pack_quantity != null ? String(pr.pack_quantity) : '',
    pack_contents:     pr.pack_contents ?? '',
    parcel_size:       pr.parcel_size ?? DEFAULT_PARCEL_SIZE,
    is_made_to_order:  !!pr.is_made_to_order,
    preparation_days:  pr.preparation_days != null ? String(pr.preparation_days) : '',
    gender:            (pr.gender_override ?? '') as '' | 'women' | 'men' | 'unisex' | 'kids',
    occasions:         pr.occasions?.length ? pr.occasions : ['all_season'],
    admin_note:        pr.admin_note ?? '',
    attributes:        { ...(p.attributes ?? {}) },
    variants: p.variants.map((v) => ({
      key:            String(v.id),
      id:             v.id,
      option_ids:     v.option_ids,
      stock:          String(v.stock),
      price_override: v.price_override ? String(Number(v.price_override)) : '',
      sku:            v.sku ?? '',
      is_active:      v.is_active,
      has_orders:     v.has_orders,
    })),
    gallery:     p.images.gallery.map(existing),
    colorImages: Object.fromEntries(p.images.color_groups.map((g) => [g.key, g.images.map(existing)])),
  }
}

// ── Variants / color groups ─────────────────────────────────────────────────

export const isColorAxis = (a: Attribute) => a.slug === 'color' || a.type === 'color'

export function colorIdsOf(row: VariantRow, colorAxis: Attribute | null): number[] {
  if (!colorAxis) return []
  const ids = new Set(colorAxis.options.map((o) => o.id))
  return row.option_ids.filter((id) => ids.has(id)).sort((a, b) => a - b)
}

export const groupKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join('|')

/** Color groups used by the current variants, in first-appearance order. */
export function activeColorGroups(rows: VariantRow[], colorAxis: Attribute | null): string[] {
  const keys: string[] = []
  for (const r of rows) {
    const ids = colorIdsOf(r, colorAxis)
    if (!ids.length) continue
    const k = groupKey(ids)
    if (!keys.includes(k)) keys.push(k)
  }
  return keys
}

export function variantLabel(row: VariantRow, axes: Attribute[]): string {
  const parts: string[] = []
  const color = axes.find(isColorAxis)
  if (color) {
    const names = colorIdsOf(row, color).map((id) => color.options.find((o) => o.id === id)?.value ?? '?')
    if (names.length) parts.push(names.join('+'))
  }
  for (const axis of axes) {
    if (isColorAxis(axis)) continue
    const opt = axis.options.find((o) => row.option_ids.includes(o.id))
    if (opt) parts.push(opt.value)
  }
  return parts.join(' / ') || 'New variant'
}

// ── Document ───────────────────────────────────────────────────────────────

const nullIfBlank = (s: string) => (s.trim() === '' ? null : s.trim())

export function toDocument(s: EditorState, loadedUpdatedAt: string, colorAxis: Attribute | null) {
  const uploads: Record<string, File> = {}
  const manifest = (items: ImgItem[]): ManifestItem[] => items.map((it) => {
    if (it.kind === 'existing') return { id: it.id }
    uploads[it.uid] = it.file
    return it.replaces ? { upload: it.uid, replaces: it.replaces } : { upload: it.uid }
  })

  const hasVariants = s.variants.length > 0
  const usedGroups = new Set(activeColorGroups(s.variants, colorAxis))

  // Groups still used by a variant come first so the server's indexes match the UI order
  const groupEntries = Object.entries(s.colorImages)
    .filter(([, items]) => items.length > 0)
    .sort(([a], [b]) => Number(!usedGroups.has(a)) - Number(!usedGroups.has(b)))

  const doc: EditorDocument = {
    loaded_updated_at: loadedUpdatedAt,
    name:              s.name.trim(),
    slug:              nullIfBlank(s.slug),
    sku:               nullIfBlank(s.sku),
    description:       nullIfBlank(s.description),
    short_description: nullIfBlank(s.short_description),
    price:             s.price.trim(),
    stock:             hasVariants ? s.variants.reduce((n, v) => n + (parseInt(v.stock, 10) || 0), 0) : parseInt(s.stock, 10) || 0,
    category_id:       s.category_id ? Number(s.category_id) : null,
    subcategory_id:    s.subcategory_id ? Number(s.subcategory_id) : null,
    is_active:         s.is_active,
    is_pack:           s.is_pack,
    pack_quantity:     s.is_pack && s.pack_quantity.trim() ? Number(s.pack_quantity) : null,
    pack_contents:     s.is_pack ? nullIfBlank(s.pack_contents) : null,
    parcel_size:       s.parcel_size,
    is_made_to_order:  s.is_made_to_order,
    preparation_days:  s.is_made_to_order ? Number(s.preparation_days) : null,
    gender:            s.gender || 'auto',
    // Categories without occasions are stored as all_season by the backend
    occasions:         s.occasions.length ? s.occasions : ['all_season'],
    admin_note:        nullIfBlank(s.admin_note),
    attributes:        Object.fromEntries(Object.entries(s.attributes).filter(([, v]) => !isEmptyValue(v))),
    variants: s.variants.map((v) => ({
      id:             v.id,
      key:            v.key,
      option_ids:     v.option_ids,
      stock:          parseInt(v.stock, 10) || 0,
      price_override: nullIfBlank(v.price_override),
      sku:            nullIfBlank(v.sku),
      is_active:      v.is_active,
    })),
    images: {
      gallery:      manifest(s.gallery),
      color_groups: groupEntries.map(([key, items]) => ({ color_option_ids: key.split('|').map(Number), items: manifest(items) })),
    },
  }
  return { doc, uploads, groupOrder: groupEntries.map(([k]) => k) }
}

/** Serialized form used to detect unsaved changes (new files count by their client id). */
export function fingerprint(s: EditorState, colorAxis: Attribute | null): string {
  const { doc } = toDocument(s, '', colorAxis)
  return JSON.stringify(doc)
}

export function isEmptyValue(v: unknown) {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
}

// ── Validation (mirrors AdminProductEditor::validate) ───────────────────────

export const SHORT_DESCRIPTION_MIN = 20
/** Tunisian phone number once the separators between digits are removed */
const PHONE_RE = /(?<!\d)(?:\+?216|00216)?[2459]\d{7}(?!\d)/

/** "3-18": a variant's option ids, sorted */
export function comboKey(ids: number[]): string {
  return [...ids].sort((a, b) => a - b).join('-')
}

export function validate(
  s: EditorState,
  ctx: {
    variantAxes: Attribute[]; infoAxes: Attribute[]; approve: boolean; galleryMax: number; setMax: number; maxColors: number; occasionsApply: boolean
    /** Sorted option-id keys ("3-18") of the variants already saved: legacy ones keep missing axes */
    existingSets?: Set<string>
    /** New product ("Add product"): the creation rules of every new product apply */
    creating?: boolean
    /** The category has subcategories */
    subcategoryRequired?: boolean
  },
): Errors {
  const e: Errors = {}
  const colorAxis = ctx.variantAxes.find(isColorAxis) ?? null

  // Creation rules (backend: ProductListingRules::creationErrors)
  if (ctx.creating) {
    if (s.category_id && ctx.subcategoryRequired && !s.subcategory_id) e.subcategory_id = 'Choose a subcategory: this category has some.'
    const short = s.short_description.trim()
    if (!short) e.short_description = `Add a short description (at least ${SHORT_DESCRIPTION_MIN} characters).`
    else if (PHONE_RE.test(short.replace(/(?<=\d)[\s.-]+(?=\d)/g, ''))) e.short_description = 'No phone numbers in the description.'
    else if (short.length < SHORT_DESCRIPTION_MIN) e.short_description = `At least ${SHORT_DESCRIPTION_MIN} characters (${short.length} now). Describe the item: material, color, use.`
    if (!s.is_made_to_order && s.variants.length === 0 && /^\d+$/.test(s.stock.trim()) && Number(s.stock) < 1) e.stock = 'Enter the real quantity available (at least 1).'
    if (!s.is_made_to_order && s.variants.length > 0 && s.variants.filter((v) => v.is_active).reduce((n, v) => n + (parseInt(v.stock, 10) || 0), 0) < 1) {
      e.variants = 'The variants have 0 stock in total: enter the real quantities (at least 1).'
    }
    const anyImage = s.gallery.length > 0 || Object.values(s.colorImages).some((l) => l.length > 0)
    if (!anyImage) e['images.gallery'] = 'Add at least one photo.'
  }

  if (!s.name.trim()) e.name = 'Product name is required.'
  else if (s.name.length > 255) e.name = 'At most 255 characters.'
  if (s.short_description.length > 500) e.short_description = 'At most 500 characters.'
  if (!s.category_id) e.category_id = 'Choose a category.'

  for (const attr of ctx.infoAxes) {
    if (attr.is_required && isEmptyValue(s.attributes[attr.slug])) e[`attributes.${attr.slug}`] = `${attr.name} is required.`
  }

  if (s.price.trim() === '' || isNaN(Number(s.price))) e.price = 'Enter a price.'
  else if (Number(s.price) <= 0) e.price = 'Price must be greater than 0.'
  const stockOk = (value: string) => /^\d+$/.test(value.trim()) || (s.is_made_to_order && value.trim() === '')
  if (s.variants.length === 0 && !stockOk(s.stock)) e.stock = 'Stock must be a whole number ≥ 0.'
  if (ctx.occasionsApply && s.occasions.length === 0) e.occasions = 'Select at least one season / occasion.'
  if (s.is_made_to_order && (!/^\d+$/.test(s.preparation_days.trim()) || Number(s.preparation_days) < 1 || Number(s.preparation_days) > 30)) {
    e.preparation_days = 'Enter a preparation time between 1 and 30 business days.'
  }
  if (s.is_pack && (!/^\d+$/.test(s.pack_quantity.trim()) || Number(s.pack_quantity) < 2 || Number(s.pack_quantity) > 1000)) {
    e.pack_quantity = 'Enter how many units the multi-pack contains (at least 2).'
  }
  if (s.pack_contents.length > 500) e.pack_contents = 'At most 500 characters.'
  if (s.sku.length > 100) e.sku = 'At most 100 characters.'

  if (s.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.slug.trim())) e.slug = 'Use lowercase letters, numbers and single hyphens only.'
  if (s.admin_note.length > 5000) e.admin_note = 'At most 5000 characters.'

  // Variants
  const seen = new Map<string, number>()
  s.variants.forEach((v, i) => {
    const missing: string[] = []
    const isExisting = !!ctx.existingSets?.has(comboKey(v.option_ids))
    for (const axis of ctx.variantAxes) {
      const picked = axis.options.filter((o) => v.option_ids.includes(o.id)).length
      if (picked === 0 && !isExisting) missing.push(axis.name)
      else if (isColorAxis(axis) && picked > ctx.maxColors) e[`variants.${i}.option_ids`] = `At most ${ctx.maxColors} colors per variant.`
    }
    if (missing.length) e[`variants.${i}.option_ids`] = `Choose ${missing.join(' and ')}.`
    const combo = [...v.option_ids].sort((a, b) => a - b).join('-')
    if (combo && seen.has(combo)) e[`variants.${i}.option_ids`] = `Same options as variant #${(seen.get(combo) ?? 0) + 1}.`
    else seen.set(combo, i)
    if (!stockOk(v.stock)) e[`variants.${i}.stock`] = 'Whole number ≥ 0.'
    if (v.price_override.trim() !== '' && !(Number(v.price_override) > 0)) e[`variants.${i}.price_override`] = 'Must be greater than 0.'
    if (v.sku.length > 100) e[`variants.${i}.sku`] = 'At most 100 characters.'
  })

  // Images
  if (s.gallery.length > ctx.galleryMax) e['images.gallery'] = `At most ${ctx.galleryMax} gallery images.`
  const used = new Set(activeColorGroups(s.variants, colorAxis))
  for (const [key, items] of Object.entries(s.colorImages)) {
    if (!items.length) continue
    if (!used.has(key)) e[`images.color.${key}`] = 'No variant uses this color group anymore — move or remove these images.'
    else if (items.length > ctx.setMax) e[`images.color.${key}`] = `At most ${ctx.setMax} images per color group.`
  }
  if (ctx.approve) {
    const any = s.gallery.length > 0
      || Object.values(s.colorImages).some((l) => l.length > 0)
    if (!any) e['images.gallery'] = 'Add at least one image before approving.'
  }
  return e
}

// ── Tabs ───────────────────────────────────────────────────────────────────

export type TabId = 'general' | 'pricing' | 'images' | 'variants' | 'seo' | 'history'

export function tabOf(errorKey: string): TabId {
  if (errorKey.startsWith('variants')) return 'variants'
  if (errorKey.startsWith('images.color')) return 'variants'
  if (errorKey.startsWith('images')) return 'images'
  if (['price', 'stock', 'occasions', 'sku', 'is_active', 'is_pack', 'pack_quantity', 'pack_contents', 'parcel_size', 'is_made_to_order', 'preparation_days'].includes(errorKey)) return 'pricing'
  if (['slug', 'admin_note'].includes(errorKey)) return 'seo'
  return 'general'
}

/** Maps server keys that use array indexes onto the client keys the UI renders. */
export function mapServerErrors(raw: Record<string, string[]>, groupOrder: string[]): Errors {
  const out: Errors = {}
  for (const [k, msgs] of Object.entries(raw)) {
    const msg = msgs[0]
    let m = k.match(/^images\.color_groups\.(\d+)/)
    if (m) { out[`images.color.${groupOrder[Number(m[1])] ?? ''}`] ??= msg; continue }
    m = k.match(/^images\.gallery/)
    if (m) { out['images.gallery'] ??= msg; continue }
    m = k.match(/^variants\.(\d+)\.(\w+)/)
    if (m) { out[`variants.${m[1]}.${m[2] === 'option_ids' ? 'option_ids' : m[2]}`] ??= msg; continue }
    out[k.replace(/\.\d+$/, '')] ??= msg
  }
  return out
}
