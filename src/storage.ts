// Keeps designs in this browser (localStorage), so nothing leaves the device:
// - the current design, saved after every change and opened again on the next visit
// - "My designs": designs the user chose to keep, each with a name and a small picture
//
// The browser can refuse (private browsing, storage full), so every read and write is
// wrapped in try / catch and the app keeps working without it.

import {
  BASE_EFFECTS,
  createNail,
  FINISHES,
  FRENCH_TIP_STYLES,
  initialState,
  MAX_LENGTH,
  MAX_TIP_THICKNESS,
  MIN_LENGTH,
  MIN_TIP_THICKNESS,
  NAIL_SHAPES,
  PEN_TYPES,
  TEXT_FONT_NAMES,
  UNDERTONES,
  type Design,
  type Nail,
  type Sticker,
  type Stroke,
} from './state/nailState'
import { originalColorOf, RETIRED_STICKERS, STICKER_DESIGNS, TEXT_MAX_LENGTH, type StickerType } from './stickers'

const CURRENT_KEY = 'nail-designer.v1.current'
const DESIGNS_KEY = 'nail-designer.v1.designs'
const RECENT_KEY = 'nail-designer.v1.recent-colours'

export type SavedDesign = {
  id: string
  name: string
  savedAt: number // Date.now() when it was last saved
  thumbnail: string // a small JPEG of the design, as a data URL
  design: Design
}

// ---------------------------------------------------------------------------------------------
// Checking a design that came from outside the app's own code: from this browser's storage
// (maybe saved by an older version of the app) or from a share link (which anyone can edit).
// Anything missing or not understood is replaced by the usual starting value, and a sticker or
// line that can't be drawn is left out, so a broken design can never crash the app.

type Loose = Record<string, unknown>
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null

// A colour like #F6DCD6 (3, 4, 6 or 8 hex digits).
const colourOr = (value: unknown, fallback: string): string =>
  typeof value === 'string' && /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value : fallback

// A real number, kept between `min` and `max`.
const numberOr = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback

// One of the allowed choices (e.g. a nail shape).
function oneOf<T extends string>(choices: readonly T[], value: unknown, fallback: T): T {
  return choices.includes(value as T) ? (value as T) : fallback
}

// `key` (the nail and position) makes an id for a sticker or line saved without one.
function checkSticker(value: unknown, key: string): Sticker | null {
  if (!isObject(value) || typeof value.type !== 'string') return null
  // Stickers that were taken out of the app show as the piece that replaced them.
  const type: string = RETIRED_STICKERS[value.type] ?? value.type
  if (type !== 'text' && !(type in STICKER_DESIGNS)) return null // a sticker this app doesn't have
  const sticker: Sticker = {
    id: typeof value.id === 'string' ? value.id : `sticker-loaded-${key}`,
    type: type as StickerType | 'text',
    x: numberOr(value.x, 0, -200, 200),
    y: numberOr(value.y, 0, -200, 200),
    scale: numberOr(value.scale, 1, 0.1, 5),
    rotation: numberOr(value.rotation, 0, -3600, 3600),
    color: colourOr(value.color, originalColorOf(type as StickerType | 'text')),
  }
  if (type !== 'text') return sticker
  const text = typeof value.text === 'string' ? value.text.slice(0, TEXT_MAX_LENGTH) : ''
  if (text.trim() === '') return null
  return { ...sticker, text, font: oneOf(TEXT_FONT_NAMES, value.font, 'script') }
}

function checkStroke(value: unknown, key: string): Stroke | null {
  if (!isObject(value) || !Array.isArray(value.points)) return null
  const points = value.points.filter((point): point is number => typeof point === 'number' && Number.isFinite(point))
  if (points.length < 2 || points.length !== value.points.length || points.length % 2 !== 0) return null
  return {
    id: typeof value.id === 'string' ? value.id : `stroke-loaded-${key}`,
    color: colourOr(value.color, '#1C1C1C'),
    width: numberOr(value.width, 1, 0.1, 20),
    points,
    // Lines drawn before pen types existed have no pen or opacity, and show as a solid fine liner.
    ...(value.pen === undefined ? {} : { pen: oneOf(PEN_TYPES, value.pen, 'fine') }),
    ...(value.opacity === undefined ? {} : { opacity: numberOr(value.opacity, 1, 0.15, 1) }),
  }
}

function checkNail(value: unknown, id: number): Nail {
  const start = createNail(id)
  if (!isObject(value)) return start
  return {
    id,
    shape: oneOf(NAIL_SHAPES, value.shape, start.shape),
    length: numberOr(value.length, start.length, MIN_LENGTH, MAX_LENGTH),
    baseColor: colourOr(value.baseColor, start.baseColor),
    baseEffect: oneOf(BASE_EFFECTS, value.baseEffect, start.baseEffect),
    effectColor: colourOr(value.effectColor, start.effectColor),
    effectAmount: numberOr(value.effectAmount, start.effectAmount, 0, 1),
    finish: oneOf(FINISHES, value.finish, start.finish),
    hasFrenchTip: value.hasFrenchTip === true,
    frenchTipColor: colourOr(value.frenchTipColor, start.frenchTipColor),
    frenchTipThickness: numberOr(value.frenchTipThickness, start.frenchTipThickness, MIN_TIP_THICKNESS, MAX_TIP_THICKNESS),
    frenchTipStyle: oneOf(FRENCH_TIP_STYLES, value.frenchTipStyle, start.frenchTipStyle),
    stickers: Array.isArray(value.stickers)
      ? value.stickers.flatMap((sticker, index) => checkSticker(sticker, `${id}-${index}`) ?? [])
      : [],
    strokes: Array.isArray(value.strokes) ? value.strokes.flatMap((stroke, index) => checkStroke(stroke, `${id}-${index}`) ?? []) : [],
  }
}

// Returns a design that is safe to open, or null if this isn't a design at all.
export function upgrade(value: unknown): Design | null {
  if (!isObject(value)) return null
  if (!Array.isArray(value.nails) || value.nails.length !== initialState.nails.length) return null
  return {
    skinTone: colourOr(value.skinTone, initialState.skinTone),
    undertone: oneOf(UNDERTONES, value.undertone, initialState.undertone),
    grayscaleHand: value.grayscaleHand === true,
    linesOverStickers: value.linesOverStickers === true,
    nails: value.nails.map((nail, id) => checkNail(nail, id)),
  }
}

function read(key: string): unknown {
  try {
    const text = localStorage.getItem(key)
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export const loadCurrentDesign = (): Design | null => upgrade(read(CURRENT_KEY))
export const saveCurrentDesign = (design: Design): boolean => write(CURRENT_KEY, design)

export function loadSavedDesigns(): SavedDesign[] {
  const list = read(DESIGNS_KEY)
  if (!Array.isArray(list)) return []
  return list.flatMap((item) => {
    const design = upgrade(item?.design)
    return design ? [{ ...item, design } as SavedDesign] : []
  })
}

// The colours used most recently (newest first), shown at the start of every colour row.
export function loadRecentColors(): string[] {
  const list = read(RECENT_KEY)
  return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []
}
export const saveRecentColors = (colors: string[]): boolean => write(RECENT_KEY, colors)

// Saves the whole list. Returns false if the browser refused (e.g. storage is full).
export const storeSavedDesigns = (designs: SavedDesign[]): boolean => write(DESIGNS_KEY, designs)

// Forgets the autosaved design (My designs and recent colours are kept), so the next visit
// starts fresh. Used by the "Start a fresh design" button if the app ever crashes.
export function clearCurrentDesign() {
  try {
    localStorage.removeItem(CURRENT_KEY)
  } catch {
    // Storage isn't available, so there's nothing to clear.
  }
}
