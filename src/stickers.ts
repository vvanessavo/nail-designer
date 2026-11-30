// The nail art you can place: drawn to look like what nail artists actually do in a salon,
// not like emoji. Four kinds:
// - Gems: rhinestones, pearls and studs, faceted and shiny.
// - Chrome: 3D pieces in mirror-shiny metal (hearts, stars, liquid-chrome blobs, swirls).
// - Gel: 3D pieces sculpted in gel, glossy and a little see-through (bows, flowers, droplets).
// - Painted: fine, delicate hand-painted art (thin lines, tiny flowers, dainty fruit).
//
// Each piece is a small stack of shapes ("layers") on a 24 x 24 grid, centred on (12, 12).
// A layer is painted in the piece's main colour ('main', which the user can change), a lighter
// or darker shade of it ('main-light', 'main-dark'), its own fixed colour, or a gradient of
// those (how chrome gets its mirror bands). So recolouring keeps the shading looking right.

import { darken, lighten, withAlpha } from './colour'
import type { Sticker, TextFont } from './state/nailState'

// The drawn pieces. Text is a sticker too ('text'), but it's written, not drawn.
export type StickerType = Exclude<Sticker['type'], 'text'>

// Text on a nail: the longest it can be, its starting colour, its size and its fonts
// (loaded in index.html).
export const TEXT_MAX_LENGTH = 12
export const TEXT_COLOR = '#1C1C1C'
export const TEXT_SIZE = 10 // font size, in the 24 x 24 sticker grid
export const TEXT_FONTS: Record<TextFont, string> = {
  script: '"Dancing Script", cursive',
  bold: 'Nunito, sans-serif',
}

// Every piece is drawn on a 24 x 24 grid, centred on (12, 12).
export const STICKER_SIZE = 24

// A colour, by name: 'main' (the chosen colour), a shade of it ('main-shine', 'main-light',
// 'main-soft', 'main-dark', 'main-deep', lightest to darkest), 'white', 'black', or a fixed colour like '#F2C14E'.
// Add "/" and a number to make it see-through: 'main-light/0.4' is 40% solid, 'white/0' is
// fully see-through (handy for a glow that fades out).
type Colour = string

type Point = [number, number]

// A straight fade between colours, from one point to another on the 24 x 24 grid.
// stops: [position (0 to 1), colour] pairs.
export type Gradient = { from: Point; to: Point; stops: [number, Colour][] }

// A round fade, spreading out from `centre` to `radius` (0 to 1 in the stops). `focus` moves
// the brightest point off-centre, which is what makes a ball or a dome look lit from one side.
export type RadialGradient = { centre: Point; radius: number; focus?: Point; stops: [number, Colour][] }

export type Paint = Colour | Gradient | RadialGradient

// A soft shadow under a layer: moved by (x, y), blurred by `blur`, all in grid units.
export type Shadow = { x: number; y: number; blur: number; color: Colour }

export type StickerLayer = {
  d: string // the outline, as SVG path text
  fill?: Paint
  stroke?: Paint
  strokeWidth?: number
  opacity?: number
  shift?: Point // moves the layer by this much (x, y)
  shadow?: Shadow
}

export type StickerGroup = 'Gems' | 'Chrome' | 'Gel' | 'Painted'

export type StickerDesign = {
  type: StickerType
  label: string
  group: StickerGroup
  defaultColor: string // the main colour it comes in
  layers: StickerLayer[]
}

const SHADES: Record<string, (main: string) => string> = {
  main: (main) => main,
  'main-shine': (main) => lighten(main, 0.88),
  'main-light': (main) => lighten(main, 0.6),
  'main-soft': (main) => darken(main, 0.12),
  'main-dark': (main) => darken(main, 0.42),
  'main-deep': (main) => darken(main, 0.7),
  white: () => '#FFFFFF',
  black: () => '#000000',
}

// A colour name turned into a real colour, for a piece in `mainColor`.
export function resolve(colour: Colour, mainColor: string): string {
  const [name, alpha] = colour.split('/')
  const solid = SHADES[name]?.(mainColor) ?? name
  return alpha === undefined ? solid : withAlpha(solid, Number(alpha))
}

export const isRadial = (paint: Gradient | RadialGradient): paint is RadialGradient => 'radius' in paint

// A gradient's stops with real colours.
export function gradientStops(gradient: Gradient | RadialGradient, mainColor: string): [number, string][] {
  return gradient.stops.map(([at, colour]) => [at, resolve(colour, mainColor)])
}

// Konva's settings for a layer's fill, outline and shadow, gradients included (see Hand.tsx).
export function konvaPaint(layer: StickerLayer, mainColor: string) {
  const settings: Record<string, unknown> = {}
  for (const part of ['fill', 'stroke'] as const) {
    const value = layer[part]
    if (value === undefined) continue
    if (typeof value === 'string') {
      settings[part] = resolve(value, mainColor)
    } else if (isRadial(value)) {
      const focus = value.focus ?? value.centre
      settings[`${part}RadialGradientStartPoint`] = { x: focus[0], y: focus[1] }
      settings[`${part}RadialGradientStartRadius`] = 0
      settings[`${part}RadialGradientEndPoint`] = { x: value.centre[0], y: value.centre[1] }
      settings[`${part}RadialGradientEndRadius`] = value.radius
      settings[`${part}RadialGradientColorStops`] = gradientStops(value, mainColor).flat()
      settings[`${part}Priority`] = 'radial-gradient'
    } else {
      settings[`${part}LinearGradientStartPoint`] = { x: value.from[0], y: value.from[1] }
      settings[`${part}LinearGradientEndPoint`] = { x: value.to[0], y: value.to[1] }
      settings[`${part}LinearGradientColorStops`] = gradientStops(value, mainColor).flat()
      settings[`${part}Priority`] = 'linear-gradient'
    }
  }
  if (layer.shadow) {
    // Konva grows the shadow with the sticker's size and the zoom, like the shape itself.
    settings.shadowColor = resolve(layer.shadow.color, mainColor)
    settings.shadowBlur = layer.shadow.blur
    settings.shadowOffset = { x: layer.shadow.x, y: layer.shadow.y }
  }
  return settings
}

// Fixed colours.
const WHITE = '#FFFFFF'
const SAGE = '#6E8B5E' // a soft, muted leaf green, the one nail artists use
const LEAF_DARK = '#4E6B44'
const GOLD_LIGHT = '#FFE07A'
const GOLD = '#F2B53A'
const GOLD_DARK = '#B97A16'

// A 3D piece's soft shadow on the nail. `height` is roughly how far it stands up from the
// nail: taller pieces cast a shadow further away, and blurrier.
const castShadow = (height: number, strength = 0.35): Shadow => ({
  x: height * 0.35,
  y: height * 0.6,
  blur: height * 1.4,
  color: `rgba(0, 0, 0, ${strength})`,
})
// Painted art is flat, but polish has a tiny thickness: a very small, faint shadow.
const PAINT_EDGE: Shadow = { x: 0.1, y: 0.18, blur: 0.35, color: 'rgba(0, 0, 0, 0.22)' }

// --- Small helpers to build outlines ---------------------------------------------------------

const fmt = (n: number) => Number(n.toFixed(2))
const pt = (p: Point) => p.map(fmt).join(' ')

// Turns a point around (cx, cy) by `degrees`.
function turn([x, y]: Point, degrees: number, cx = 12, cy = 12): Point {
  const a = (degrees * Math.PI) / 180
  const dx = x - cx
  const dy = y - cy
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]
}

function circle(cx: number, cy: number, r: number): string {
  return `M ${fmt(cx - r)} ${fmt(cy)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)} Z`
}

// An ellipse centred on (cx, cy), long axis turned by `degrees` from vertical.
function ellipse(cx: number, cy: number, rx: number, ry: number, degrees = 0): string {
  const top = turn([cx, cy - ry], degrees, cx, cy)
  const bottom = turn([cx, cy + ry], degrees, cx, cy)
  return `M ${pt(top)} A ${rx} ${ry} ${degrees} 1 0 ${pt(bottom)} A ${rx} ${ry} ${degrees} 1 0 ${pt(top)} Z`
}

// A petal: pointed at the middle (cx, cy), round at the far end, `length` long, pointing
// `degrees` round from straight up.
function petal(cx: number, cy: number, length: number, width: number, degrees: number): string {
  const p = (x: number, y: number) => pt(turn([cx + x, cy - y], degrees, cx, cy))
  const w = width / 2
  return (
    `M ${p(0, 0)} C ${p(-w * 1.2, length * 0.35)} ${p(-w, length)} ${p(0, length)} ` +
    `C ${p(w, length)} ${p(w * 1.2, length * 0.35)} ${p(0, 0)} Z`
  )
}

// A four-point sparkle centred on (cx, cy): long thin rays.
function sparkle(cx: number, cy: number, r: number, thin = 0.14): string {
  const w = r * thin
  return (
    `M ${cx} ${cy - r} Q ${cx + w} ${cy - w} ${cx + r} ${cy} Q ${cx + w} ${cy + w} ${cx} ${cy + r} ` +
    `Q ${cx - w} ${cy + w} ${cx - r} ${cy} Q ${cx - w} ${cy - w} ${cx} ${cy - r} Z`
  )
}

// A five-point star centred on (cx, cy).
function star(cx: number, cy: number, outer: number, inner: number): string {
  const points = Array.from({ length: 10 }, (_, i) => turn([cx, cy - (i % 2 ? inner : outer)], i * 36, cx, cy))
  return `M ${points.map(pt).join(' L ')} Z`
}

// The corners of a regular polygon around (cx, cy), starting at the top.
function polygonPoints(sides: number, radius: number, offsetDegrees = 0, cx = 12, cy = 12): Point[] {
  return Array.from({ length: sides }, (_, i) => turn([cx, cy - radius], (360 / sides) * i + offsetDegrees, cx, cy))
}
const polygon = (points: Point[]) => `M ${points.map(pt).join(' L ')} Z`
const lines = (pairs: [Point, Point][]) => pairs.map(([a, b]) => `M ${pt(a)} L ${pt(b)}`).join(' ')

const around = (count: number, make: (degrees: number) => string, offset = 0) =>
  Array.from({ length: count }, (_, i) => make((360 / count) * i + offset)).join(' ')

// The heart shape, centred on (cx, cy), `size` wide.
function heart(cx: number, cy: number, size: number): string {
  const s = size / 17
  const p = (x: number, y: number) => `${fmt(cx + (x - 12) * s)} ${fmt(cy + (y - 12) * s)}`
  return (
    `M ${p(12, 20.2)} C ${p(4.4, 15.2)} ${p(3, 10.8)} ${p(4.6, 7.4)} C ${p(6.4, 4.2)} ${p(10.4, 4.4)} ${p(12, 7.6)} ` +
    `C ${p(13.6, 4.4)} ${p(17.6, 4.2)} ${p(19.4, 7.4)} C ${p(21, 10.8)} ${p(19.6, 15.2)} ${p(12, 20.2)} Z`
  )
}

// --- Lighting ------------------------------------------------------------------------------
// Every piece is lit from the top left, so they all agree with each other and with the nail's
// own shine.

const normalise = ([x, y]: Point): Point => {
  const length = Math.hypot(x, y) || 1
  return [x / length, y / length]
}
const LIGHT = normalise([-0.55, -0.85])
const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const middleOf = (points: Point[]): Point => [
  points.reduce((sum, p) => sum + p[0], 0) / points.length,
  points.reduce((sum, p) => sum + p[1], 0) / points.length,
]
const towards = (from: Point, to: Point): Point => normalise([to[0] - from[0], to[1] - from[1]])

// A soft white highlight: a white shape with a white glow round it, so its edges are blurred.
const softLight = (d: string, opacity = 0.85, blur = 0.8): StickerLayer => ({
  d,
  fill: WHITE,
  opacity,
  shadow: { x: 0, y: 0, blur, color: WHITE },
})

// A bright glint: a soft glow with a crisp four-point sparkle in the middle.
function glint(x: number, y: number, size: number): StickerLayer[] {
  return [
    {
      d: circle(x, y, size * 0.6),
      fill: { centre: [x, y], radius: size * 0.6, stops: [[0, 'white/0.9'], [0.35, 'white/0.45'], [1, 'white/0']] },
    },
    { d: sparkle(x, y, size, 0.1), fill: WHITE },
  ]
}

// Rounded edges: the colour deepens towards the rim, so a flat outline looks puffy.
const puffyEdge = (d: string, centre: Point, radius: number, strength = 0.45): StickerLayer => ({
  d,
  fill: { centre, radius, stops: [[0, 'black/0'], [0.7, 'black/0'], [1, `black/${strength}`]] },
})

// The same layers in a fixed colour instead of the piece's main colour (e.g. a clear crystal
// in the middle of a coloured gel flower).
function inFixedColour(layers: StickerLayer[], hex: string): StickerLayer[] {
  const fix = (paint: Paint | undefined): Paint | undefined => {
    if (paint === undefined) return undefined
    if (typeof paint === 'string') return resolve(paint, hex)
    return { ...paint, stops: gradientStops(paint, hex) }
  }
  return layers.map((layer) => ({
    ...layer,
    fill: fix(layer.fill),
    stroke: fix(layer.stroke),
    shadow: layer.shadow && { ...layer.shadow, color: resolve(layer.shadow.color, hex) },
  }))
}

// --- Gems --------------------------------------------------------------------------------
// Real rhinestones flash: dozens of small facets, each catching the light or not, so a stone
// is a crisp pattern of bright and dark pieces over its colour, with tiny flashes of rainbow.

// Facet shades, brightest to darkest, laid over the stone's colour.
const FACET_SHADES: Colour[] = [
  'white/0.75',
  'white/0.45',
  'white/0.2',
  'black/0.06',
  'black/0.14',
  'black/0.26',
]

type Facet = { points: Point[]; shade: number }

// How bright a facet is: how much it faces the light, plus a `twist` (-1 to 1) so that
// neighbouring facets differ, the way a cut stone sparkles.
function facetShade(facing: Point, twist: number): number {
  const lit = 0.55 * (facing[0] * LIGHT[0] + facing[1] * LIGHT[1]) + 0.4 * twist + 0.15
  return lit > 0.55 ? 0 : lit > 0.25 ? 1 : lit > 0 ? 2 : lit > -0.3 ? 3 : lit > -0.6 ? 4 : 5
}

// All the facets as one layer per shade (fewer layers draw faster).
function facetLayers(facets: Facet[]): StickerLayer[] {
  return FACET_SHADES.flatMap((fill, shade) => {
    const d = facets
      .filter((facet) => facet.shade === shade)
      .map((facet) => polygon(facet.points))
      .join(' ')
    return d ? [{ d, fill }] : []
  })
}

// Little flashes of rainbow ("fire") that real crystals throw.
const FIRE = ['#8FE9FF', '#FF9AD5', '#FFE48A']
function fire([cx, cy]: Point, r: number): StickerLayer[] {
  return [150, 25, 255].map((degrees, i) => {
    const [x, y] = turn([cx, cy - r * 0.68], degrees, cx, cy)
    return { d: circle(x, y, r * 0.06), fill: FIRE[i], opacity: 0.9, shadow: { x: 0, y: 0, blur: r * 0.18, color: FIRE[i] } }
  })
}

// The stone's body: deeper in colour towards its edge, with a soft shadow on the nail.
function stoneBody(d: string, [cx, cy]: Point, r: number): StickerLayer {
  return {
    d,
    fill: {
      centre: [cx, cy],
      radius: r,
      focus: [cx - r * 0.3, cy - r * 0.3],
      stops: [[0, 'main-light'], [0.6, 'main'], [1, 'main-dark']],
    },
    shadow: castShadow(r * 0.3, 0.4),
  }
}

// A brilliant-cut stone of any outline: a flat top ("table") in the middle, and a ring of
// triangular facets from the table out to the edge.
function brilliant(outline: Point[], centre: Point, r: number): StickerLayer[] {
  const [cx, cy] = centre
  const count = outline.length
  const table = outline.map((p) => between(centre, p, 0.5))
  const facets: Facet[] = []
  const edges: [Point, Point][] = []
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    const mid = between(outline[i], outline[j], 0.5)
    const flip = i % 2 === 0 ? 1 : -1
    const triangles: [Point[], number][] = [
      [[table[i], outline[i], mid], 0.8 * flip],
      [[table[i], mid, table[j]], -0.5 * flip],
      [[table[j], mid, outline[j]], -0.8 * flip],
    ]
    for (const [points, twist] of triangles) {
      facets.push({ points, shade: facetShade(towards(centre, middleOf(points)), twist) })
    }
    edges.push([table[i], outline[i]], [table[i], mid], [table[j], mid])
  }
  const outlinePath = polygon(outline)
  return [
    stoneBody(outlinePath, centre, r),
    ...facetLayers(facets),
    // The table: light shining through it, and the facets underneath reflected in it.
    {
      d: polygon(table),
      fill: {
        centre: [cx - r * 0.12, cy - r * 0.15],
        radius: r * 0.6,
        stops: [[0, 'white/0.55'], [0.7, 'main-light/0.2'], [1, 'main/0']],
      },
    },
        { d: lines(edges), stroke: 'white/0.4', strokeWidth: r * 0.022 },
    { d: outlinePath, stroke: 'main-deep/0.5', strokeWidth: r * 0.05 },
    ...fire(centre, r),
    ...glint(cx - r * 0.38, cy - r * 0.4, r * 0.42),
  ]
}

const roundStone = (cx: number, cy: number, r: number) => brilliant(polygonPoints(16, r, 0, cx, cy), [cx, cy], r)

// A pear-shaped stone: a round bottom and a point at the top.
function teardropOutline(): Point[] {
  const [cx, cy, r] = [12, 15.2, 7.2]
  const arc: Point[] = Array.from({ length: 15 }, (_, i) => {
    const angle = ((-28 + (i * 236) / 14) * Math.PI) / 180
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)]
  })
  const tip: Point = [12, 2.6]
  const right = between(tip, arc[0], 0.5)
  const left = between(arc[arc.length - 1], tip, 0.5)
  return [tip, [right[0] + 0.7, right[1]], ...arc, [left[0] - 0.7, left[1]]]
}
const GEM_TEARDROP = brilliant(teardropOutline(), [12, 14], 8)

// A step-cut ("emerald cut") stone: rings of long flat facets round a big flat table, with
// the corners cut off.
function stepCut(cx: number, cy: number, half: number): StickerLayer[] {
  const ring = (scale: number): Point[] => {
    const h = half * scale
    const k = half * 0.22 * scale
    return [
      [cx - h + k, cy - h], [cx + h - k, cy - h], [cx + h, cy - h + k], [cx + h, cy + h - k],
      [cx + h - k, cy + h], [cx - h + k, cy + h], [cx - h, cy + h - k], [cx - h, cy - h + k],
    ]
  }
  const rings = [1, 0.78, 0.58, 0.4].map(ring)
  const facets: Facet[] = []
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8
      const points = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]
      facets.push({ points, shade: facetShade(towards([cx, cy], middleOf(points)), k % 2 === 0 ? 0.3 : -0.7) })
    }
  }
  const outline = polygon(rings[0])
  const tableRing = rings[rings.length - 1]
  return [
    stoneBody(outline, [cx, cy], half * 1.1),
    ...facetLayers(facets),
    {
      d: polygon(tableRing),
      fill: {
        from: tableRing[7],
        to: tableRing[3],
        stops: [[0, 'white/0.55'], [0.5, 'main/0'], [1, 'main-deep/0.3']],
      },
    },
    { d: rings.slice(1).map(polygon).join(' '), stroke: 'white/0.35', strokeWidth: half * 0.025 },
    { d: lines(rings[0].map((p, i) => [p, tableRing[i]])), stroke: 'white/0.35', strokeWidth: half * 0.025 },
    { d: outline, stroke: 'main-deep/0.5', strokeWidth: half * 0.05 },
    ...fire([cx, cy], half),
    ...glint(cx - half * 0.45, cy - half * 0.5, half * 0.45),
  ]
}
const GEM_SQUARE = stepCut(12, 12, 8.4)

// A pearl: round and glowing, with a faint pink-and-green sheen, light bouncing up from the
// nail onto its underside, and a soft (not sharp) highlight.
function pearl(cx: number, cy: number, r: number): StickerLayer[] {
  const ball = circle(cx, cy, r)
  return [
    {
      d: ball,
      fill: {
        centre: [cx - r * 0.2, cy - r * 0.22],
        radius: r * 1.25,
        focus: [cx - r * 0.38, cy - r * 0.42],
        stops: [[0, 'main-shine'], [0.3, 'main-light'], [0.7, 'main'], [1, 'main-dark']],
      },
      shadow: castShadow(r * 0.3, 0.38),
    },
    {
      d: ball,
      fill: {
        from: [cx + r, cy - r],
        to: [cx - r, cy + r],
        stops: [[0, 'rgba(255, 170, 215, 0.22)'], [0.5, 'rgba(255, 255, 255, 0)'], [1, 'rgba(150, 230, 215, 0.2)']],
      },
    },
    { d: ball, fill: { centre: [cx + r * 0.15, cy + r * 0.95], radius: r * 0.75, stops: [[0, 'white/0.45'], [1, 'white/0']] } },
    {
      d: circle(cx - r * 0.36, cy - r * 0.4, r * 0.32),
      fill: {
        centre: [cx - r * 0.36, cy - r * 0.4],
        radius: r * 0.32,
        stops: [[0, 'white/0.95'], [0.4, 'white/0.5'], [1, 'white/0']],
      },
    },
  ]
}

// A polished metal stud: a dome with a sharp highlight and light bouncing up from the nail.
const STUD_DOME = circle(12, 12, 6.4)
const STUD: StickerLayer[] = [
  {
    d: STUD_DOME,
    fill: {
      centre: [11, 10.6],
      radius: 7.6,
      focus: [9.6, 9],
      stops: [[0, 'main-shine'], [0.18, 'main-light'], [0.45, 'main'], [0.75, 'main-dark'], [0.9, 'main-deep'], [1, 'main-dark']],
    },
    shadow: castShadow(2.2, 0.42),
  },
  { d: STUD_DOME, fill: { centre: [13, 17.6], radius: 4.6, stops: [[0, 'main-shine/0.6'], [1, 'main-shine/0']] } },
  { d: STUD_DOME, stroke: 'main-deep/0.6', strokeWidth: 0.3 },
  ...glint(9.6, 9.2, 2.4),
]

const GEM_CLUSTER: StickerLayer[] = [
  ...roundStone(12, 12, 4.6),
  ...roundStone(5.6, 14.4, 2.8),
  ...roundStone(18.2, 9.4, 2.6),
  ...roundStone(17.4, 16.6, 2),
  ...roundStone(7.4, 7.4, 1.8),
]

// --- Chrome and metal (3D) ---------------------------------------------------------------
// Mirror-finish metal reflects the room, so it swings from almost white to almost black with
// a sharp "horizon" in the middle. Puffy pieces deepen at the rim and catch crisp glints.

// Mirror bands for chrome lines (swirls, tip lines): across the line.
const CHROME_BANDS: [number, Colour][] = [
  [0, 'main-shine'],
  [0.2, 'main-light'],
  [0.38, 'main'],
  [0.47, 'main-deep'],
  [0.5, 'main-shine'],
  [0.6, 'main-light'],
  [0.82, 'main'],
  [1, 'main-dark'],
]
const chromeFill = (from: Point, to: Point): Gradient => ({ from, to, stops: CHROME_BANDS })

// Mirror bands for puffy pieces: they curve round the shape, the way a rounded mirror
// reflects the room. A bright middle, a dark band just inside the edge, and a bright rim.
const puffyChrome = (centre: Point, radius: number): RadialGradient => ({
  centre,
  radius,
  focus: [centre[0] - radius * 0.3, centre[1] - radius * 0.35],
  stops: [
    [0, 'main-shine'],
    [0.3, 'main-light'],
    [0.55, 'main'],
    [0.72, 'main-deep'],
    [0.86, 'main-light'],
    [1, 'main-dark'],
  ],
})

// A puffy chrome piece from one outline: curved mirror bands, a soft shadow, a thin dark
// edge and highlights. `centre` and `radius` say roughly where the piece is and how big.
function chrome(
  outline: string,
  highlights: StickerLayer[],
  centre: Point = [12, 12.4],
  radius = 9.5,
  height = 2.2,
): StickerLayer[] {
  return [
    { d: outline, fill: puffyChrome(centre, radius), shadow: castShadow(height, 0.4) },
    { d: outline, stroke: 'main-deep/0.55', strokeWidth: 0.3 },
    ...highlights,
  ]
}

const CHROME_HEART = chrome(heart(12, 12.4, 17), [
  softLight(ellipse(8.4, 8.8, 1.1, 2.6, 35), 0.9, 0.9),
  softLight(circle(16.4, 8.2, 0.7), 0.95, 0.5),
  softLight('M 12.8 18.4 C 15.6 16.6 17.6 14.4 18.4 12.2 L 18.7 12.5 C 18 14.9 15.9 17.1 13.1 18.8 Z', 0.55, 0.4),
  ...glint(8.2, 7.4, 1.8),
])

// A plump star with rounded points, like a chrome star charm.
const STAR_OUTLINE = star(12, 12.4, 10, 4.8)
const CHROME_STAR = chrome(STAR_OUTLINE, [
  // Each arm is folded down the middle: one half lit, the other in shade.
  {
    d: polygonPoints(5, 9.6, 0, 12, 12.4)
      .map((p, i) => polygon([[12, 12.4], p, turn([12, 12.4 - 4.6], i * 72 + 36, 12, 12.4)]))
      .join(' '),
    fill: 'black/0.18',
  },
  { d: lines(polygonPoints(5, 9.4, 0, 12, 12.4).map((p) => [[12, 12.4], p])), stroke: 'white/0.7', strokeWidth: 0.3 },
  ...glint(10.4, 7.2, 1.8),
])

// A liquid-chrome blob: a soft, melted-metal puddle, wider at the bottom.
const BLOB = 'M 11.4 4 C 15.2 3.4 18.4 5.6 18.6 8.8 C 18.8 11.2 20.4 12.6 20 15.4 C 19.6 18.8 16.4 20.4 12.6 20.2 C 8.4 20 4.4 19 4.2 15.4 C 4 12.8 6 11.8 6.2 9.4 C 6.4 6.4 8.2 4.4 11.4 4 Z'
const CHROME_BLOB = chrome(BLOB, [
  softLight('M 9 6.6 C 7.6 8.2 7.6 10.2 8.4 11.8 L 9.2 11.6 C 8.6 10.2 8.6 8.4 9.8 7 Z', 0.9, 0.6),
  softLight('M 13.8 19.2 C 16.2 19 18.4 17.6 18.8 15.2 L 19.1 15.4 C 18.8 17.9 16.4 19.5 13.9 19.6 Z', 0.55, 0.4),
  ...glint(15.2, 7, 1.7),
])

// A raised liquid-chrome swirl line: a round tube of metal, dark underneath, bright on top.
const SWIRL_LINE = 'M 4.6 18 C 4.4 10 12 5.6 16.6 8.6 C 20 10.8 18.6 15.8 14.6 15.6 C 11.6 15.4 11.4 12 13.8 11.4'
const CHROME_SWIRL: StickerLayer[] = [
  { d: SWIRL_LINE, stroke: chromeFill([4, 6], [20, 18]), strokeWidth: 2.4, shadow: castShadow(1.2, 0.38) },
  { d: SWIRL_LINE, stroke: 'main-deep/0.45', strokeWidth: 0.7, shift: [0.4, 0.55] },
  { d: SWIRL_LINE, stroke: WHITE, strokeWidth: 0.45, opacity: 0.85, shift: [-0.4, -0.4], shadow: { x: 0, y: 0, blur: 0.5, color: WHITE } },
]

// A thin chrome line that curves across the nail, for a chrome French tip line.
const TIP_LINE = 'M 2.6 15.4 Q 12 6.4 21.4 15.4'
const CHROME_LINE: StickerLayer[] = [
  { d: TIP_LINE, stroke: chromeFill([3, 10], [21, 14]), strokeWidth: 1.3, shadow: castShadow(0.7, 0.35) },
  { d: TIP_LINE, stroke: 'main-deep/0.4', strokeWidth: 0.4, shift: [0, 0.35] },
  { d: TIP_LINE, stroke: WHITE, strokeWidth: 0.3, opacity: 0.9, shift: [0, -0.3], shadow: { x: 0, y: 0, blur: 0.4, color: WHITE } },
]

// A metal bow charm: two loops, a knot and two tails, in mirror-shiny metal.
const BOW_LOOPS = `${ellipse(7.2, 10.2, 3.2, 5, -64)} ${ellipse(16.8, 10.2, 3.2, 5, 64)}`
const BOW_TAILS = 'M 10.8 12.2 L 8 20.4 L 9.8 19.6 L 10.8 21.2 L 12.4 12.8 Z M 13.2 12.2 L 16 20.4 L 14.2 19.6 L 13.2 21.2 L 11.6 12.8 Z'
const BOW_KNOT = ellipse(12, 11, 2.2, 2.6)
const CHARM_BOW = [
  ...chrome(`${BOW_TAILS} ${BOW_LOOPS}`, [
    softLight(ellipse(6.4, 8.4, 0.6, 2, -64), 0.9, 0.6),
    softLight(ellipse(15.6, 8.4, 0.6, 2, 64), 0.9, 0.6),
  ], [12, 12], 10, 1.6),
  // The loops' inner folds, seen through the metal.
  { d: `${ellipse(7.6, 10.4, 1, 2.2, -64)} ${ellipse(16.4, 10.4, 1, 2.2, 64)}`, fill: 'main-deep', opacity: 0.5 },
  ...chrome(BOW_KNOT, [...glint(11.3, 10, 1.1)], [12, 11], 2.8, 1),
]

// --- Gel (3D) ----------------------------------------------------------------------------
// Sculpted in gel: smooth, glossy and a little see-through. Light passes through the gel, so
// its shadow is tinted with its own colour, and the rim looks deeper than the middle.

function gel(outline: string, highlights: StickerLayer[], clear = 0.9, height = 1.6): StickerLayer[] {
  return [
    {
      d: outline,
      fill: { centre: [10, 9.5], radius: 12, focus: [8, 7], stops: [[0, 'main-light'], [0.45, 'main'], [1, 'main-dark']] },
      opacity: clear,
      shadow: { x: height * 0.35, y: height * 0.6, blur: height * 1.5, color: 'main-deep/0.45' },
    },
    puffyEdge(outline, [12, 12], 10.5, 0.3),
    { d: outline, stroke: 'main-dark/0.4', strokeWidth: 0.25 },
    ...highlights,
  ]
}

// A clear gel water droplet: almost see-through, darker round its edge where it bends the
// light, a bright spot of focused light inside its lower side, and a crisp highlight.
const DROP = 'M 12 3.4 C 15.6 7.8 18.6 11.4 18.6 14.6 A 6.6 6.6 0 0 1 5.4 14.6 C 5.4 11.4 8.4 7.8 12 3.4 Z'
const WATER_DROP: StickerLayer[] = [
  {
    d: DROP,
    fill: {
      centre: [12, 14.2],
      radius: 8.4,
      stops: [[0, 'main/0.08'], [0.6, 'main/0.12'], [0.88, 'main-dark/0.3'], [1, 'main-dark/0.5']],
    },
    shadow: { x: 1, y: 1.5, blur: 1.8, color: 'rgba(0, 0, 0, 0.6)' },
  },
  { d: ellipse(14.4, 17.2, 1.8, 2.8, 60), fill: { centre: [14.4, 17.2], radius: 2.8, stops: [[0, 'white/0.85'], [1, 'white/0']] } },
  { d: DROP, stroke: 'white/0.6', strokeWidth: 0.3 },
  softLight(ellipse(9.2, 11.8, 1.1, 2.8, 22), 0.95, 0.6),
  { d: circle(8.9, 9.8, 0.45), fill: WHITE },
  { d: circle(15.6, 18, 0.45), fill: WHITE, opacity: 0.8 },
]

const GEL_BOW = [
  ...gel(`${BOW_TAILS} ${BOW_LOOPS}`, [
    softLight(ellipse(6.2, 8.6, 0.7, 2.2, -64), 0.8, 0.7),
    softLight(ellipse(15.8, 8.6, 0.7, 2.2, 64), 0.8, 0.7),
  ]),
  ...gel(BOW_KNOT, [softLight(circle(11.2, 10.1, 0.6), 0.95, 0.4)], 1, 0.9),
]

// A 3D gel flower: five soft petals with a vein down each, and a clear crystal in the middle.
const GEL_PETALS = around(5, (deg) => petal(12, 12, 9, 7.4, deg))
const GEL_FLOWER: StickerLayer[] = [
  ...gel(GEL_PETALS, [
    { d: around(5, (deg) => `M ${pt(turn([12, 9.6], deg))} L ${pt(turn([12, 5.4], deg))}`), stroke: 'main-dark/0.45', strokeWidth: 0.35 },
    ...Array.from({ length: 5 }, (_, i) => softLight(ellipse(...turn([10.6, 5.8], i * 72), 0.45, 1.3, i * 72 - 15), 0.75, 0.5)),
  ]),
  ...inFixedColour(roundStone(12, 12, 2.6), '#F4F7FB'),
]

// Pearls of different sizes, grouped.
const PEARL_CLUSTER = [...pearl(8.2, 14, 4.4), ...pearl(15.6, 9.6, 3.6), ...pearl(16, 17, 2.6), ...pearl(9.4, 6.8, 2.2)]

// --- Hand-painted ------------------------------------------------------------------------
// Fine and delicate, like a nail artist's brush: the brush leaves more colour where a stroke
// starts, so petals are deeper at the middle of the flower and lighter at their tips.

const HAIRLINE = 0.45 // the finest painted line

// Painted in `stops` spreading out from the flower's middle at (cx, cy).
const fromMiddle = (cx: number, cy: number, radius: number, stops: [number, Colour][]): RadialGradient => ({
  centre: [cx, cy],
  radius,
  stops,
})

// A shiny round blob of polish (a dot, a berry), lit from the top left.
const glossyBall = (cx: number, cy: number, r: number, stops: [number, Colour][]): RadialGradient => ({
  centre: [cx - r * 0.15, cy - r * 0.15],
  radius: r * 1.15,
  focus: [cx - r * 0.4, cy - r * 0.45],
  stops,
})

// A tiny painted daisy: thin petals, a faint line down each, and a textured yellow middle.
const DAISY_PETALS = around(10, (deg) => petal(12, 12, 8.6, 2.6, deg))
const DAISY: StickerLayer[] = [
  { d: DAISY_PETALS, fill: fromMiddle(12, 12, 8.6, [[0.2, 'main-soft'], [0.5, 'main'], [1, 'main']]), shadow: PAINT_EDGE },
  { d: around(10, (deg) => `M ${pt(turn([12, 9], deg))} L ${pt(turn([12, 5], deg))}`), stroke: 'main-dark/0.3', strokeWidth: 0.16 },
  { d: circle(12, 12, 2.3), fill: glossyBall(12, 12, 2.3, [[0, GOLD_LIGHT], [0.6, GOLD], [1, GOLD_DARK]]), shadow: PAINT_EDGE },
  { d: around(9, (deg) => circle(...turn([12, 10.6], deg), 0.22)), fill: GOLD_DARK, opacity: 0.6 },
]

// A dotting-tool flower: five round dots and a dot in the middle, the most classic nail art.
// Each dot is a little raised blob of polish, so it gets its own shine.
const DOT_FLOWER: StickerLayer[] = [
  ...Array.from({ length: 5 }, (_, i): StickerLayer => {
    const [x, y] = turn([12, 7.4], i * 72)
    return { d: circle(x, y, 3), fill: glossyBall(x, y, 3, [[0, 'main-shine'], [0.55, 'main'], [1, 'main-soft']]), shadow: PAINT_EDGE }
  }),
  { d: circle(12, 12, 2.1), fill: glossyBall(12, 12, 2.1, [[0, GOLD_LIGHT], [0.6, GOLD], [1, GOLD_DARK]]), shadow: PAINT_EDGE },
]

// A "blooming gel" flower: colour dropped into wet gel spreads out with soft, feathered
// edges, deeper in the middle.
const BLOOM: StickerLayer[] = [
  { d: around(5, (deg) => petal(12, 12, 9.4, 8.6, deg)), fill: 'main', opacity: 0.35, shadow: { x: 0, y: 0, blur: 1.4, color: 'main' } },
  { d: around(5, (deg) => petal(12, 12, 6.4, 5.6, deg)), fill: 'main', opacity: 0.45, shadow: { x: 0, y: 0, blur: 1, color: 'main' } },
  { d: around(5, (deg) => petal(12, 12, 3.6, 3, deg)), fill: 'main-dark', opacity: 0.45, shadow: { x: 0, y: 0, blur: 0.8, color: 'main-dark' } },
  { d: around(5, (deg) => `M 12 12 L ${pt(turn([12, 5], deg))}`), stroke: 'main-dark/0.5', strokeWidth: HAIRLINE * 0.6 },
  { d: around(5, (deg) => circle(...turn([12, 9], deg), 0.45), 36), fill: GOLD, shadow: PAINT_EDGE },
]

// A painted cherry blossom: five notched petals, deeper pink at the middle, fine stamens.
function blossomPetal(degrees: number): string {
  const p = (x: number, y: number) => pt(turn([x, y], degrees))
  return `M ${p(12, 12)} C ${p(8.4, 10.4)} ${p(8, 5.6)} ${p(10.6, 4)} C ${p(11.2, 4.6)} ${p(11.6, 5.2)} ${p(12, 5.6)} C ${p(12.4, 5.2)} ${p(12.8, 4.6)} ${p(13.4, 4)} C ${p(16, 5.6)} ${p(15.6, 10.4)} ${p(12, 12)} Z`
}
const BLOSSOM: StickerLayer[] = [
  {
    d: around(5, blossomPetal),
    fill: fromMiddle(12, 12, 8.2, [[0, 'main-dark'], [0.35, 'main'], [1, 'main-light']]),
    shadow: PAINT_EDGE,
  },
  { d: around(5, (deg) => `M 12 12 L ${pt(turn([12, 8.4], deg))}`, 36), stroke: 'main-deep/0.7', strokeWidth: HAIRLINE * 0.5 },
  { d: around(5, (deg) => circle(...turn([12, 8.3], deg), 0.42), 36), fill: GOLD_DARK },
  { d: circle(12, 12, 1), fill: 'main-deep', opacity: 0.8 },
]

// A painted rose: a scalloped bloom, deep in the middle and lighter at the outer petals,
// petals curling round the middle, light catching the petal edges, and two small leaves.
const ROSE_BLOOM = around(7, (deg) => circle(...turn([12, 7.6], deg), 3.4))
const LEAF_FILL: Gradient = { from: [4, 15], to: [20, 21], stops: [[0, SAGE], [0.5, LEAF_DARK], [1, SAGE]] }
const ROSE: StickerLayer[] = [
  { d: `${ellipse(5.4, 17.8, 1.4, 3, -60)} ${ellipse(18.6, 17.8, 1.4, 3, 60)}`, fill: LEAF_FILL, shadow: PAINT_EDGE },
  {
    d: `${ROSE_BLOOM} ${circle(12, 12, 4.6)}`,
    fill: fromMiddle(12, 12, 8.6, [[0, 'main-deep'], [0.35, 'main-dark'], [0.7, 'main'], [1, 'main-light']]),
    shadow: PAINT_EDGE,
  },
  {
    d: 'M 8.6 11.2 C 8.8 7.8 14.4 7.2 15.6 10.6 M 15.6 13 C 15 16.6 9.6 16.8 8.4 13.6 M 10.6 11.6 C 11 9.8 13.6 10 13.6 11.8 C 13.6 13.2 11.6 13.4 11.4 12.2',
    stroke: 'main-deep/0.8',
    strokeWidth: HAIRLINE * 1.2,
  },
  { d: 'M 7.4 9 C 8.4 6.2 11.6 5 14.4 5.8 M 17 14.4 C 16.4 17 14 18.6 11 18.4', stroke: 'main-shine/0.75', strokeWidth: HAIRLINE },
]

// A fine leaf sprig: a thin curved stem with small leaves, each lighter at its tip.
const VINE_LEAVES = [
  ellipse(7.8, 15.6, 1.1, 2.5, -20),
  ellipse(10.2, 15.8, 1.1, 2.5, 70),
  ellipse(10.4, 11.6, 1, 2.3, -15),
  ellipse(13, 12, 1, 2.3, 75),
  ellipse(13.6, 7.8, 0.9, 2.1, -10),
  ellipse(16.2, 8.2, 0.9, 2.1, 80),
  ellipse(18.6, 4.2, 0.8, 1.7, 45),
].join(' ')
const VINE: StickerLayer[] = [
  { d: 'M 6 20.4 C 8 15 12.4 9.6 18.8 4.6', stroke: 'main-dark', strokeWidth: HAIRLINE, shadow: PAINT_EDGE },
  { d: VINE_LEAVES, fill: { from: [6, 20], to: [19, 4], stops: [[0, 'main-dark'], [0.5, 'main'], [1, 'main-light']] }, shadow: PAINT_EDGE },
]

// A small painted heart: a smooth glossy blob of polish.
const HEART_SHAPE = heart(12, 12, 15)
const HEART: StickerLayer[] = [
  { d: HEART_SHAPE, fill: glossyBall(12, 11.6, 7.5, [[0, 'main-light'], [0.45, 'main'], [1, 'main-dark']]), shadow: PAINT_EDGE },
  softLight(ellipse(8.8, 9.4, 0.7, 1.5, 35), 0.7, 0.5),
]

// Gold foil: soft bands of light and dark, like the foil nail artists press onto gel.
const foil = (from: Point, to: Point): Gradient => ({
  from,
  to,
  stops: [[0, 'main-light'], [0.3, 'main'], [0.5, 'main-dark'], [0.7, 'main-light'], [1, 'main']],
})

// A sparkle: long, thin rays and a tiny companion.
const TWINKLE: StickerLayer[] = [
  {
    d: `${sparkle(11, 13, 8.4)} ${sparkle(18.4, 5.8, 3, 0.18)} ${circle(5.6, 5.4, 0.7)}`,
    fill: foil([3, 4], [20, 21]),
    shadow: PAINT_EDGE,
  },
  ...glint(11, 13, 1.6),
]

// A scatter of tiny stars and dots.
const STARS: StickerLayer[] = [
  {
    d: [
      star(9, 9.4, 4.4, 1.9),
      star(16.6, 15.4, 3, 1.3),
      star(7.2, 18, 2, 0.9),
      circle(16.4, 6.4, 0.6),
      circle(19.6, 10.6, 0.45),
      circle(12.6, 19.4, 0.5),
      circle(4, 13, 0.45),
    ].join(' '),
    fill: foil([4, 4], [20, 20]),
    shadow: PAINT_EDGE,
  },
]

// A fine-line swirl, painted in one stroke.
const SWIRL: StickerLayer[] = [
  { d: 'M 3.6 19.4 C 5 10 13.6 4.4 18.4 8.4 C 21.4 11 19 15.8 15 15 C 12.2 14.4 12.4 11 14.8 10.8', stroke: 'main', strokeWidth: HAIRLINE * 1.4, shadow: PAINT_EDGE },
]

// Dainty cherries: thin stems, a tiny leaf, and two glossy round fruit.
const cherry = (cx: number, cy: number): StickerLayer[] => [
  {
    d: circle(cx, cy, 3.4),
    fill: glossyBall(cx, cy, 3.4, [[0, 'main-light'], [0.35, 'main'], [0.85, 'main-dark'], [1, 'main-deep']]),
    shadow: PAINT_EDGE,
  },
  softLight(ellipse(cx - 1.2, cy - 1.2, 0.55, 0.95, 35), 0.9, 0.4),
]
const CHERRIES: StickerLayer[] = [
  { d: 'M 8.4 15.4 C 9.4 11 11.6 7.4 14.6 5.4 M 15.6 15.6 C 15.2 11.6 15 8.2 14.6 5.4', stroke: LEAF_DARK, strokeWidth: HAIRLINE, shadow: PAINT_EDGE },
  { d: ellipse(17, 5.4, 1.1, 2.6, 70), fill: { from: [15, 4], to: [19, 7], stops: [[0, SAGE], [1, LEAF_DARK]] }, shadow: PAINT_EDGE },
  ...cherry(8.2, 17.4),
  ...cherry(15.8, 17.6),
]

// A small painted strawberry: rounded and glossy, with tiny seeds and a leafy top.
const BERRY = 'M 12 21 C 7.4 18.4 5.4 13.8 6.4 10.6 C 7.2 8.2 10 7.6 12 8.6 C 14 7.6 16.8 8.2 17.6 10.6 C 18.6 13.8 16.6 18.4 12 21 Z'
const STRAWBERRY: StickerLayer[] = [
  { d: BERRY, fill: glossyBall(12, 13.6, 6.4, [[0, 'main-light'], [0.4, 'main'], [1, 'main-dark']]), shadow: PAINT_EDGE },
  {
    d: [[9.4, 11.4], [12, 11.2], [14.6, 11.4], [8.6, 14], [11, 14.2], [13.4, 14.2], [15.6, 14], [10, 16.8], [12.4, 17], [14.4, 16.6], [12, 19.2]]
      .map(([x, y]) => ellipse(x, y, 0.28, 0.5))
      .join(' '),
    fill: '#F7E3A1',
  },
  softLight(ellipse(8.6, 11.2, 0.6, 1.4, 25), 0.6, 0.5),
  {
    d: 'M 12 9.2 L 8.4 7.8 L 10.4 7 L 9.4 5.2 L 11.4 6.2 L 12 4.4 L 12.6 6.2 L 14.6 5.2 L 13.6 7 L 15.6 7.8 Z',
    fill: { from: [12, 4.4], to: [12, 9.2], stops: [[0, SAGE], [1, LEAF_DARK]] },
    shadow: PAINT_EDGE,
  },
]

// A dainty ribbon bow painted in fine lines (the "coquette" bow).
const BOW: StickerLayer[] = [
  {
    d:
      'M 12 11.2 C 9.6 8.4 4.6 6.8 4.2 9.6 C 3.8 12.4 8.6 12.8 12 11.2 Z ' +
      'M 12 11.2 C 14.4 8.4 19.4 6.8 19.8 9.6 C 20.2 12.4 15.4 12.8 12 11.2 Z ' +
      'M 11.4 11.6 C 10.6 14 9.2 17.4 7.6 20 M 12.6 11.6 C 13.4 14 14.8 17.4 16.4 20',
    stroke: 'main',
    strokeWidth: HAIRLINE * 1.6,
    shadow: PAINT_EDGE,
  },
  { d: ellipse(12, 11.2, 1.1, 1.2), fill: 'main', shadow: PAINT_EDGE },
]

// --- The list ----------------------------------------------------------------------------
// In the order shown in the Stickers tab: gems, chrome, gel, then painted art.

export const STICKERS: StickerDesign[] = [
  { type: 'gem-round', label: 'Round rhinestone', group: 'Gems', defaultColor: '#E6F1FA', layers: roundStone(12, 12, 8.8) },
  { type: 'gem-teardrop', label: 'Teardrop rhinestone', group: 'Gems', defaultColor: '#F2C6D6', layers: GEM_TEARDROP },
  { type: 'gem-square', label: 'Square rhinestone', group: 'Gems', defaultColor: '#BFD8F2', layers: GEM_SQUARE },
  { type: 'gem-cluster', label: 'Rhinestone cluster', group: 'Gems', defaultColor: '#E6F1FA', layers: GEM_CLUSTER },
  { type: 'pearl', label: 'Pearl', group: 'Gems', defaultColor: '#F6F0E6', layers: pearl(12, 12, 8.4) },
  { type: 'stud', label: 'Gold stud', group: 'Gems', defaultColor: '#D4AF37', layers: STUD },
  { type: 'chrome-heart', label: 'Chrome heart', group: 'Chrome', defaultColor: '#B9BEC6', layers: CHROME_HEART },
  { type: 'chrome-star', label: 'Chrome star', group: 'Chrome', defaultColor: '#B9BEC6', layers: CHROME_STAR },
  { type: 'chrome-blob', label: 'Liquid chrome', group: 'Chrome', defaultColor: '#B9BEC6', layers: CHROME_BLOB },
  { type: 'chrome-swirl', label: 'Chrome swirl', group: 'Chrome', defaultColor: '#D4AF37', layers: CHROME_SWIRL },
  { type: 'chrome-line', label: 'Chrome tip line', group: 'Chrome', defaultColor: '#B9BEC6', layers: CHROME_LINE },
  { type: 'charm-bow', label: 'Gold bow charm', group: 'Chrome', defaultColor: '#D4AF37', layers: CHARM_BOW },
  { type: 'water-drop', label: 'Water droplet', group: 'Gel', defaultColor: '#FFFFFF', layers: WATER_DROP },
  { type: 'gel-bow', label: 'Gel bow', group: 'Gel', defaultColor: '#F6D3DC', layers: GEL_BOW },
  { type: 'gel-flower', label: 'Gel flower', group: 'Gel', defaultColor: '#F7E9EE', layers: GEL_FLOWER },
  { type: 'pearl-cluster', label: 'Pearl cluster', group: 'Gel', defaultColor: '#F6F0E6', layers: PEARL_CLUSTER },
  { type: 'daisy', label: 'Daisy', group: 'Painted', defaultColor: WHITE, layers: DAISY },
  { type: 'dot-flower', label: 'Dot flower', group: 'Painted', defaultColor: WHITE, layers: DOT_FLOWER },
  { type: 'bloom', label: 'Blooming flower', group: 'Painted', defaultColor: '#D9649A', layers: BLOOM },
  { type: 'blossom', label: 'Cherry blossom', group: 'Painted', defaultColor: '#F4B6C8', layers: BLOSSOM },
  { type: 'rose', label: 'Rose', group: 'Painted', defaultColor: '#C8304A', layers: ROSE },
  { type: 'vine', label: 'Leaf sprig', group: 'Painted', defaultColor: SAGE, layers: VINE },
  { type: 'heart', label: 'Tiny heart', group: 'Painted', defaultColor: '#D7263D', layers: HEART },
  { type: 'twinkle', label: 'Sparkle', group: 'Painted', defaultColor: '#D4AF37', layers: TWINKLE },
  { type: 'stars', label: 'Tiny stars', group: 'Painted', defaultColor: '#D4AF37', layers: STARS },
  { type: 'swirl', label: 'Fine swirl', group: 'Painted', defaultColor: '#1C1C1C', layers: SWIRL },
  { type: 'cherries', label: 'Cherries', group: 'Painted', defaultColor: '#B3122E', layers: CHERRIES },
  { type: 'strawberry', label: 'Strawberry', group: 'Painted', defaultColor: '#E5394B', layers: STRAWBERRY },
  { type: 'bow', label: 'Ribbon bow', group: 'Painted', defaultColor: '#E68AA6', layers: BOW },
]

export const STICKER_DESIGNS = Object.fromEntries(
  STICKERS.map((design) => [design.type, design]),
) as Record<StickerType, StickerDesign>

// Stickers that were in the app before this set, and the piece now shown in their place, so
// designs saved with them still open.
export const RETIRED_STICKERS: Record<string, StickerType> = {
  butterfly: 'bow',
  smiley: 'heart',
  'evil-eye': 'dot-flower',
  moon: 'stars',
  '3d-heart': 'chrome-heart',
  '3d-bow': 'gel-bow',
  '3d-flower': 'gel-flower',
  '3d-star': 'chrome-star',
}

// The colour a sticker comes in before the user picks one.
export const originalColorOf = (type: Sticker['type']) =>
  type === 'text' ? TEXT_COLOR : STICKER_DESIGNS[type].defaultColor
