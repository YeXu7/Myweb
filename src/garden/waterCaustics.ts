export const waterCausticsWidth = 160
export const waterCausticsHeight = 126

const frameInterval = 1000 / 28
const flowAngle = 26 * Math.PI / 180
const flowCos = Math.cos(flowAngle)
const flowSin = Math.sin(flowAngle)
const acrossFlowCells = 2.9
const alongFlowCells = acrossFlowCells / 1.35
// Covers both warped sampling domains, including their neighboring cells.
const firstSeedCell = -4
const seedStride = 9
const seedCount = seedStride ** 2

function seedValue(column: number, row: number, salt: number) {
  const hash = Math.sin(column * 127.1 + row * 311.7 + salt * 74.7) * 43758.5453
  return hash - Math.floor(hash)
}

const seeds = Array.from({ length: seedCount }, (_, index) => {
  const column = index % seedStride + firstSeedCell
  const row = Math.floor(index / seedStride) + firstSeedCell
  return {
    x: column + .28 + .44 * seedValue(column, row, 1),
    y: row + .28 + .44 * seedValue(column, row, 2),
    phase: 2 * Math.PI * seedValue(column, row, 3),
    speed: .22 + .18 * seedValue(column, row, 4),
  }
})
const seedX = new Float64Array(seedCount)
const seedY = new Float64Array(seedCount)

function patchMask(x: number, y: number, t: number) {
  const broad = .5 + .5 * Math.sin(6.9 * x + 4.1 * y - .17 * t)
  const cross = .5 + .5 * Math.cos(4.7 * x - 8.3 * y + .13 * t)
  const detail = .5 + .5 * Math.sin(3.7 * y - 10.1 * x + .09 * t)
  const illumination = .58 * broad + .27 * cross + .15 * detail
  return .14 + .86 * illumination ** 1.6
}

function ridgeLight(x: number, y: number, falloff: number) {
  const column = Math.floor(x) - firstSeedCell - 1
  const row = Math.floor(y) - firstSeedCell - 1
  let nearest = Infinity
  let nextNearest = Infinity
  // The two nearest seeds determine the ridge between neighboring cells.
  for (let offset = 0; offset < 3; offset++) {
    const first = (row + offset) * seedStride + column
    for (let i = first; i < first + 3; i++) {
      const dx = x - seedX[i]
      const dy = y - seedY[i]
      const distance = dx * dx + dy * dy
      if (distance < nearest) {
        nextNearest = nearest
        nearest = distance
      } else if (distance < nextNearest) {
        nextNearest = distance
      }
    }
  }
  const gap = Math.sqrt(nextNearest) - Math.sqrt(nearest)
  return Math.max(0, 1 - falloff * gap) ** 3
}

export function paintWaterCaustics(pixels: Uint8ClampedArray, seconds: number) {
  for (let i = 0; i < seedCount; i++) {
    const { x, y, phase, speed } = seeds[i]
    const angle = phase + speed * seconds
    seedX[i] = x + .15 * Math.cos(angle)
    seedY[i] = y + .11 * Math.sin(angle)
  }

  for (let y = 0, index = 0; y < waterCausticsHeight; y++) {
    const v = (y + .5) / waterCausticsHeight
    const centeredY = (v - .5) * waterCausticsHeight / waterCausticsWidth
    for (let x = 0; x < waterCausticsWidth; x++, index += 4) {
      const u = (x + .5) / waterCausticsWidth
      const centeredX = u - .5
      let px = alongFlowCells * (flowCos * centeredX + flowSin * centeredY)
      let py = acrossFlowCells * (flowCos * centeredY - flowSin * centeredX)

      // Each wave bends the domain perpendicular to its phase gradient.
      // The two broad shears form the main curl. A smaller, faster wave adds detail.
      const sweep = .29 * Math.sin(.9 * px + 2.5 * py + .23 * seconds)
      px += .94 * sweep
      py -= .34 * sweep
      const cross = .16 * Math.sin(-2.1 * px + 1.4 * py - .19 * seconds + .8)
      px += .55 * cross
      py += .83 * cross
      const ripple = .18 * Math.sin(3.7 * px - 3.3 * py - .31 * seconds + 1.7)
      px -= .67 * ripple
      py -= .75 * ripple

      const primary = ridgeLight(px, py, 3.8)
      const secondary = .32 * ridgeLight(px + .53, py - .47, 5.4)
      const light = (primary + (1 - primary) * secondary) * patchMask(u, v, seconds)
      pixels[index] = 183 + 62 * light
      pixels[index + 1] = 238 + 17 * light
      pixels[index + 2] = 247 + 8 * light
      pixels[index + 3] = 255 * light
    }
  }
}

export function observeWaterCaustics(
  slot: HTMLElement,
  shell: HTMLElement,
  front: HTMLCanvasElement,
  back: HTMLCanvasElement,
) {
  if (typeof IntersectionObserver === 'undefined') return

  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const contexts = new Map<HTMLCanvasElement, CanvasRenderingContext2D | null>()
  let pixels: ImageData | undefined
  let visible = false
  let disposed = false
  let frame = 0
  let elapsed = 0
  let lastFrame: number | undefined
  let nextPaint = frameInterval
  let paintedFace: HTMLCanvasElement | undefined
  let paintedStatic = false

  const activeFace = () => slot.dataset.view === 'back' ? back : front
  const canPaint = () => !disposed && visible && !document.hidden && !slot.hasAttribute('data-scroll-hidden')
  const stop = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    lastFrame = undefined
  }
  const draw = (face: HTMLCanvasElement, context: CanvasRenderingContext2D, still: boolean) => {
    pixels ??= context.createImageData(waterCausticsWidth, waterCausticsHeight)
    paintWaterCaustics(pixels.data, still ? 0 : elapsed / 1000)
    context.putImageData(pixels, 0, 0)
    paintedFace = face
    paintedStatic = still
  }
  const step = (now: number) => {
    frame = 0
    const face = activeFace()
    const context = contexts.get(face)
    if (!canPaint() || motion?.matches || !context) {
      stop()
      return
    }
    if (lastFrame !== undefined) elapsed += now - lastFrame
    lastFrame = now
    if (elapsed >= nextPaint) {
      draw(face, context, false)
      nextPaint += (Math.floor((elapsed - nextPaint) / frameInterval) + 1) * frameInterval
    }
    frame = requestAnimationFrame(step)
  }
  const sync = () => {
    if (!canPaint()) {
      stop()
      return
    }
    const face = activeFace()
    if (!contexts.has(face)) contexts.set(face, face.getContext('2d'))
    const context = contexts.get(face)
    if (!context) {
      stop()
      return
    }
    const still = Boolean(motion?.matches)
    if (face !== paintedFace || still !== paintedStatic) draw(face, context, still)
    if (still) stop()
    else if (!frame) frame = requestAnimationFrame(step)
  }

  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  }, { root: shell })
  intersection.observe(slot)
  const changes = new MutationObserver(sync)
  changes.observe(slot, { attributes: true, attributeFilter: ['data-scroll-hidden', 'data-view'] })
  document.addEventListener('visibilitychange', sync)
  motion?.addEventListener('change', sync)
  return () => {
    disposed = true
    intersection.disconnect()
    changes.disconnect()
    document.removeEventListener('visibilitychange', sync)
    motion?.removeEventListener('change', sync)
    stop()
  }
}
