const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
const radians = (degrees: number) => degrees * Math.PI / 180
export const readingPerspective = 420
export const readingVelocityLimit = .95
export const readingVelocitySettleMs = 360

export function readingArc(position: number) {
  const offset = clamp((position - .5) * 2, -1, 1)
  return { angle: offset === 0 ? 0 : -44 * offset, depth: offset === 0 ? 0 : -72 * offset * offset }
}
export function readingStagger(position: number, velocity: number) {
  if (velocity === 0 || position === .5) return 0
  const offset = clamp((position - .5) * 2, -1, 1)
  return 18 * offset * clamp(velocity / readingVelocityLimit, -1, 1)
}
/** Finite smooth tail: no persistent RAF or almost-transparent shadow at rest. */
export function decayVelocity(velocity: number, elapsed: number) {
  const t = clamp(elapsed / readingVelocitySettleMs, 0, 1)
  return velocity * (1 - t) ** 2
}
export function readingEcho(velocity: number) {
  const power = clamp(Math.abs(velocity) / readingVelocityLimit, 0, 1)
  if (power < .001) return ''
  const near = (6 * power).toFixed(2), nearAlpha = (.38 * power).toFixed(4)
  const far = (16 * power).toFixed(2), farAlpha = (.20 * power).toFixed(4)
  return [
    `0 ${near}px 2px rgba(229, 229, 218, ${nearAlpha})`,
    `0 -${near}px 2px rgba(229, 229, 218, ${nearAlpha})`,
    `0 ${far}px 6px rgba(229, 229, 218, ${farAlpha})`,
    `0 -${far}px 6px rgba(229, 229, 218, ${farAlpha})`,
  ].join(', ')
}
type Point = { x: number; y: number }
type Box = { left: number; top: number; width: number; height: number }
/** Invert the flattened window tilt, then the line's own perspective and stagger.
 * Geometry is measured untransformed; this keeps the original SVG glyph mask local. */
export function unprojectReadingPoint(point: Point, window: Box, line: Box, arc: ReturnType<typeof readingArc>, tilt: Point, staggerY = 0): Point {
  const rx = radians(tilt.x), ry = radians(tilt.y), a = radians(arc.angle)
  const cy = window.height / 2, cx = window.width / 2
  const y = (point.y - window.top - cy) / Math.cos(rx) + cy
  const x = (point.x - window.left - cx - Math.sin(ry) * Math.sin(rx) * (y - cy)) / Math.cos(ry) + cx
  const q = y - (line.top - window.top + line.height / 2)
  const t = (q * (1 - arc.depth / readingPerspective) - staggerY)
    / (Math.cos(a) + q * Math.sin(a) / readingPerspective)
  const k = 1 - (arc.depth + Math.sin(a) * t) / readingPerspective
  const ox = line.width * .28
  return { x: (x - (line.left - window.left) - ox) * k + ox, y: t + line.height / 2 }
}
