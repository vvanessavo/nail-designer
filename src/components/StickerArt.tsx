// One sticker's layers as SVG, for the small pictures outside the canvas (the sticker buttons
// and the nail previews). Gradients become SVG gradients and soft shadows become SVG
// drop-shadow filters, each with its own id. The canvas draws the same layers with Konva, in
// Hand.tsx, so the two look the same.

import { useId, type ReactElement } from 'react'
import { gradientStops, isRadial, resolve, type Paint, type StickerDesign } from '../stickers'

type StickerArtProps = {
  design: StickerDesign
  color: string // the sticker's main colour
}

function StickerArt({ design, color }: StickerArtProps) {
  const idBase = useId().replace(/:/g, '')
  const defId = (index: number, part: string) => `${idBase}-${index}-${part}`

  // A layer's fill or outline: a colour, a link to its gradient, or nothing.
  const svgPaint = (value: Paint | undefined, index: number, part: 'fill' | 'stroke') =>
    value === undefined ? 'none' : typeof value === 'string' ? resolve(value, color) : `url(#${defId(index, part)})`

  const defs: ReactElement[] = []
  design.layers.forEach((layer, index) => {
    for (const part of ['fill', 'stroke'] as const) {
      const value = layer[part]
      if (value === undefined || typeof value === 'string') continue
      const stops = gradientStops(value, color).map(([at, stopColour]) => (
        <stop
          key={at}
          offset={at}
          stopColor={stopColour}
        />
      ))
      defs.push(
        isRadial(value) ? (
          <radialGradient
            key={`${index}-${part}`}
            id={defId(index, part)}
            gradientUnits="userSpaceOnUse"
            cx={value.centre[0]}
            cy={value.centre[1]}
            r={value.radius}
            fx={(value.focus ?? value.centre)[0]}
            fy={(value.focus ?? value.centre)[1]}
          >
            {stops}
          </radialGradient>
        ) : (
          <linearGradient
            key={`${index}-${part}`}
            id={defId(index, part)}
            gradientUnits="userSpaceOnUse"
            x1={value.from[0]}
            y1={value.from[1]}
            x2={value.to[0]}
            y2={value.to[1]}
          >
            {stops}
          </linearGradient>
        ),
      )
    }
    if (layer.shadow) {
      // A canvas shadow's blur is about twice an SVG blur's "standard deviation".
      defs.push(
        <filter
          key={`${index}-shadow`}
          id={defId(index, 'shadow')}
          x="-50%"
          y="-50%"
          width="200%"
          height="200%"
        >
          <feDropShadow
            dx={layer.shadow.x}
            dy={layer.shadow.y}
            stdDeviation={layer.shadow.blur / 2}
            floodColor={resolve(layer.shadow.color, color)}
          />
        </filter>,
      )
    }
  })

  return (
    <>
      <defs>{defs}</defs>
      {design.layers.map((layer, index) => (
        <path
          key={index}
          d={layer.d}
          transform={layer.shift && `translate(${layer.shift[0]} ${layer.shift[1]})`}
          fill={svgPaint(layer.fill, index, 'fill')}
          stroke={svgPaint(layer.stroke, index, 'stroke')}
          strokeWidth={layer.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={layer.opacity}
          filter={layer.shadow && `url(#${defId(index, 'shadow')})`}
        />
      ))}
    </>
  )
}

export default StickerArt
