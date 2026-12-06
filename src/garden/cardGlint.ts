export const cardGlintQuery = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

export function trackCardGlint(element: HTMLElement, clientX: number, clientY: number) {
  const { left, top, width, height } = element.getBoundingClientRect()
  if (!width || !height) return
  const x = Math.max(0, Math.min(1, (clientX - left) / width))
  const y = Math.max(0, Math.min(1, (clientY - top) / height))
  element.style.setProperty('--card-glint-x', `${x * 100}%`)
  element.style.setProperty('--card-glint-y', `${y * 100}%`)
  element.style.setProperty('--card-prism-angle', `${Math.atan2(y - .5, x - .5) * 180 / Math.PI}deg`)
  return { x, y }
}
