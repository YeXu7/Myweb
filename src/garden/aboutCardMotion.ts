import { aboutEntryScreens } from './aboutJourney'

const deckSettledAt = .26
const clamp01 = (value: number) => Math.max(0, Math.min(1, value))

function ease(value: number) {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

export function aboutDeckScrollState(offset: number, viewportHeight: number, chapterHeight: number) {
  const viewport = Math.max(1, viewportHeight)
  const entry = offset / viewport + aboutEntryScreens
  const exit = (offset - Math.max(0, chapterHeight - viewport)) / viewport
  const cardPose = (start: number, duration: number, rise: number, exitStart: number, exitEnd: number, lift: number) => {
    const entering = ease((entry - start) / duration)
    const leaving = ease((exit - exitStart) / (exitEnd - exitStart))
    return { y: rise * (1 - entering) - lift * leaving, opacity: entering * (1 - leaving) }
  }

  // A small tolerance keeps exact viewport thresholds stable after division.
  const introEntry = entry >= .08 - Number.EPSILON ? 'trigger'
    : entry <= -.05 + Number.EPSILON ? 'reset' : 'hold'

  return {
    introEntry,
    introExit: ease((exit - .36) / .52),
    cards: [
      cardPose(0, .22, 42, .40, .92, 40),
      cardPose(.05, deckSettledAt - .05, 78, .45, .97, 32),
    ],
  }
}

export function aboutIntroLetterDelay(index: number, titleLength: number, bodyLength: number) {
  if (index < titleLength) return index * 68

  // Give the larger title letters room to draw, then finish the full copy at 1700ms.
  const bodyStart = 560
  const lastStart = 1530
  return bodyStart + (lastStart - bodyStart) * (index - titleLength) / Math.max(1, bodyLength - 1)
}

export function aboutPointerTilt(x: number, y: number, reading: boolean) {
  const horizontal = 2 * clamp01(x) - 1
  const vertical = 2 * clamp01(y) - 1
  const shift = reading ? 2 : 6
  const angle = reading ? 2 : 4.5
  return {
    x: -horizontal * shift,
    y: -vertical * shift,
    rotateX: vertical * angle,
    rotateY: -horizontal * angle,
  }
}
