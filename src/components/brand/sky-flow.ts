import plugin from 'tailwindcss/plugin'
import panorama from './panorama-180.json' with { type: 'json' }

// WebKit repaints a moving SVG mask on every frame: this mask slides on the compositor instead.
const { W, H, d } = panorama
const steps = 32
const span = 80
const anchors = [...d.matchAll(/([\d.]+),([\d.]+)(?= C|$)/g)].map(([, x, y]) => [
  Number(x),
  Number(y),
])
const crest = Math.min(...anchors.map(([, y]) => y!))
// From the front's faint edge on the crest to its opaque edge past the bottom under the crest.
const reach = H - crest + span
const ease = (t: number) => t * t * (3 - 2 * t)
const ramp = (k: number) => ease(Math.min(1, Math.max(0, (k - 0.5) / steps)))
// The front's feather hides the gap between the line's curves and their chords.
const outline = anchors.map(([x, y]) => `${Math.round(x!)},${Math.round(y!)}`).join(' ')
const above = `M${outline} ${W},${-reach} 0,${-reach}Z`
// Copy k lets more of the fill through so that the bands it covers follow the eased ramp.
const copies = Array.from({ length: steps }, (_, i) => {
  const opacity = 1 - (1 - ramp(i + 1)) / (1 - ramp(i))
  return `<use href='#s' y='${reach - (i * span) / steps}' fill-opacity='${opacity.toFixed(3)}'/>`
}).join('')
const mask = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${W} ${H + reach}'><defs><path id='s' d='${above}'/></defs>${copies}<use href='#s' y='${reach - span}'/></svg>`
const percent = (ratio: number) => `${(ratio * 100).toFixed(3)}%`

export default plugin(({ addBase, addUtilities }) => {
  addUtilities({
    '.sky-flow': {
      height: percent((H + reach) / H),
      '--sky-flow-mask': `url("data:image/svg+xml,${mask.replace(/[<>#%"]/g, encodeURIComponent)}")`,
    },
    '.sky-flow-fill': { height: percent(H / (H + reach)) },
    '.sky-flow-mask': {
      'mask-image': 'var(--sky-flow-mask)',
      'mask-size': 'auto 100%',
      'mask-position': 'top',
      'mask-repeat': 'no-repeat',
    },
  })
  addBase({
    '@keyframes flow': { from: { transform: `translateY(-${percent(reach / (H + reach))})` } },
    '@keyframes steady': { from: { transform: `translateY(${percent(reach / H)})` } },
  })
})
