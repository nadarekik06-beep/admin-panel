/**
 * Logical display order of size values: letter sizes (XXS → 5XL), then numbers
 * (ages in months before years), then unknown values in their original order,
 * then "Taille unique".
 *
 * DISPLAY ONLY: every function returns a sorted COPY and never touches the given
 * array. Colors and other attributes keep their order.
 *
 * Same file in choosetounsi-frontend and admin-panel; mirrors the API's
 * app/Support/SizeOrder.php.
 */

const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL']

const ALIASES: Record<string, string> = { '2XS': 'XXS', '2XL': 'XXL', XXXL: '3XL', XXXXL: '4XL', XXXXXL: '5XL' }

/** Compared without spaces, upper case */
const ONE_SIZE = ['TAILLEUNIQUE', 'TU', 'ONESIZE', 'UNIQUE', 'مقاسواحد', 'مقاسموحد']

const SLUGS = ['size', 'shoe-size', 'taille', 'tailles', 'pointure']

const NAMES = ['size', 'sizes', 'taille', 'tailles', 'pointure', 'shoe size', 'مقاس', 'المقاس', 'قياس', 'القياس', 'مقاس الحذاء']

const MONTHS = '(?:mois|months?|أشهر|اشهر|شهور|شهر)'
const YEARS = '(?:ans?|years?|yrs?|سنوات|سنين|سنة|أعوام|عام)'
const NUMBER = '(\\d+(?:[.,]\\d+)?)'
// "38", "38,5", "EU 38", "38-40", "2 ans", "3-6 mois"
const NUMERIC = new RegExp(`^(?:(?:eu|fr)\\s*)?${NUMBER}\\s*(?:[-–/]\\s*\\d+(?:[.,]\\d+)?\\s*)?(${MONTHS}|${YEARS})?$`, 'i')
const IS_MONTHS = new RegExp(`^${MONTHS}$`, 'i')

type Rank = [group: number, position: number]

export interface SizeAttribute {
  slug?: string | null
  name?: string | null
}

/** Is this the size attribute? "Screen size" and other attributes are not. */
export function isSizeAttribute(attribute?: SizeAttribute | null): boolean {
  if (!attribute) return false
  const slug = (attribute.slug ?? '').trim().toLowerCase()
  if (SLUGS.includes(slug)) return true
  // Custom attributes such as "taille-pantalon" (not "taille-ecran")
  if (/^(taille|pointure)-/.test(slug) && !/[eé]cran/.test(slug)) return true
  return NAMES.includes((attribute.name ?? '').replace(/\s+/g, ' ').trim().toLowerCase())
}

export function sizeRank(value: unknown): Rank {
  const text = String(value ?? '').trim()
  const key = text.replace(/\s+/g, '').toUpperCase()

  if (ONE_SIZE.includes(key)) return [3, 0]

  const letter = LETTERS.indexOf(ALIASES[key] ?? key)
  if (letter !== -1) return [0, letter]

  const match = NUMERIC.exec(text)
  if (match) {
    const n = Number(match[1].replace(',', '.'))
    // Ages compare in years, so "6 mois" comes before "2 ans"
    return [1, match[2] && IS_MONTHS.test(match[2]) ? n / 12 : n]
  }

  return [2, 0]
}

function compareRanks(a: Rank, b: Rank): number {
  return a[0] - b[0] || a[1] - b[1]
}

export function compareSizes(a: unknown, b: unknown): number {
  return compareRanks(sizeRank(a), sizeRank(b))
}

/** Stable sort of any list by its size value. */
export function sortSizes<T>(items: readonly T[], valueOf: (item: T) => unknown = item => item): T[] {
  return items
    .map((item, index) => ({ item, index, rank: sizeRank(valueOf(item)) }))
    .sort((a, b) => compareRanks(a.rank, b.rank) || a.index - b.index)
    .map(row => row.item)
}

/** Options of one attribute: sorted when it is the size attribute, unchanged otherwise. */
export function sortSizeOptions<T extends { value?: unknown }>(attribute: SizeAttribute | null | undefined, options: T[]): T[] {
  return isSizeAttribute(attribute) ? sortSizes(options, o => o.value) : options
}

/** A list of attributes, each with its options in display order. */
export function sortAttributeOptions<A extends SizeAttribute & { options?: { value?: unknown }[] }>(attributes: A[]): A[] {
  return attributes.map(a => (a.options && isSizeAttribute(a) ? { ...a, options: sortSizes(a.options, o => o.value) } : a))
}

/**
 * Rows made of several options (variants, combinations): sizes sorted inside each
 * combination of the other options, so colors keep the order they first appear in.
 * Without any size the order is unchanged.
 *
 * @param optionsOf the row's options; `key` identifies a non-size option
 */
export function sortBySize<T>(
  rows: readonly T[],
  optionsOf: (row: T) => { attribute?: SizeAttribute | null; value?: unknown; key?: unknown }[],
): T[] {
  const groups = new Map<string, number>()
  let sized = false
  const keyed = rows.map((row, index) => {
    const sizes: Rank[] = []
    const others: string[] = []
    for (const option of optionsOf(row)) {
      if (isSizeAttribute(option.attribute)) {
        sizes.push(sizeRank(option.value))
        sized = true
      } else {
        others.push(String(option.key ?? option.value))
      }
    }
    const groupKey = others.sort().join('|')
    if (!groups.has(groupKey)) groups.set(groupKey, groups.size)
    return { row, index, sizes, group: groups.get(groupKey) as number }
  })

  if (!sized) return [...rows]

  return keyed
    .sort((a, b) => {
      if (a.group !== b.group) return a.group - b.group
      // A row without a size goes after the sized ones
      if (a.sizes.length !== b.sizes.length) return b.sizes.length - a.sizes.length
      for (let i = 0; i < a.sizes.length; i++) {
        const diff = compareRanks(a.sizes[i], b.sizes[i])
        if (diff) return diff
      }
      return a.index - b.index
    })
    .map(k => k.row)
}

/** Variants carrying the API's option_map: { size: { id, value }, color: { id, value } } */
export function sortByOptionMap<T extends { option_map?: object | null }>(rows: readonly T[]): T[] {
  return sortBySize(rows, row => Object.entries((row.option_map ?? {}) as Record<string, { id?: number; value?: unknown } | null>)
    .map(([slug, o]) => ({ attribute: { slug }, value: o?.value, key: o?.id })))
}

/** Rows that only hold option ids (variant forms), read against the form's attributes. */
export function sortByOptionIds<T>(
  rows: readonly T[],
  idsOf: (row: T) => number[],
  attributes: readonly (SizeAttribute & { options: { id: number; value?: unknown }[] })[],
): T[] {
  return sortBySize(rows, row => idsOf(row).map(id => {
    const attribute = attributes.find(a => a.options.some(o => o.id === id))
    return { attribute, value: attribute?.options.find(o => o.id === id)?.value, key: id }
  }))
}
