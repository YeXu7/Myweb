import { useEffect, useId, useLayoutEffect, type RefObject } from 'react'
import { createReadingDefocus, readingPointer } from '../garden/readingDefocus'
import { createReadingMotion, readingExitDistance } from '../garden/readingMotion'
import { readingJourney } from '../garden/readingJourney'
import { homeExitPosition } from '../garden/aboutJourney'
import {
  readingArc, decayVelocity, readingEcho, unprojectReadingPoint,
  readingPerspective, readingVelocityLimit, readingVelocitySettleMs,
} from './heroReadingEffects'

const clamp = (value: number) => Math.min(1, Math.max(0, value))

function startHeroReveal(hero: HTMLElement, shell: HTMLElement) {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const initialScroll = shell.scrollTop
  if (initialScroll >= 24 || motion?.matches) return

  const readingWindow = hero.querySelector<HTMLElement>('[data-reading-window]')!
  const lines = [...readingWindow.querySelectorAll<HTMLElement>('.garden-intro__reveal')]
  if (!lines.length) return
  const readySelector = '[data-webgl-ready="true"]'
  let fontsReady = !document.fonts
  let active = true
  let timer = 0
  let visibleLines: HTMLElement[] = []

  const finish = () => {
    if (!active) return
    active = false
    window.clearTimeout(timer)
    observer.disconnect()
    shell.removeEventListener('scroll', onScroll)
    motion?.removeEventListener('change', onMotionChange)
    hero.removeAttribute('data-hero-reveal')
    hero.style.removeProperty('--hero-reveal-duration')
    for (const line of visibleLines) {
      line.removeAttribute('data-hero-reveal-line')
      line.style.removeProperty('--hero-reveal-delay')
    }
  }
  const onScroll = () => { if (shell.scrollTop > 8) finish() }
  const onMotionChange = () => { if (motion?.matches) finish() }

  const begin = () => {
    if (motion?.matches || (shell.scrollTop > 8 && shell.scrollTop !== initialScroll)) {
      finish()
      return
    }
    const bounds = readingWindow.getBoundingClientRect()
    visibleLines = lines.filter(line => {
      const rect = line.parentElement!.getBoundingClientRect()
      return rect.bottom > Math.max(0, bounds.top) && rect.top < Math.min(window.innerHeight, bounds.bottom)
    })
    if (!visibleLines.length) {
      finish()
      return
    }
    const stagger = 150
    const lineDuration = 900
    const duration = lineDuration + (visibleLines.length - 1) * stagger
    hero.style.setProperty('--hero-reveal-duration', `${lineDuration}ms`)
    visibleLines.forEach((line, index) => {
      line.setAttribute('data-hero-reveal-line', '')
      line.style.setProperty('--hero-reveal-delay', `${index * stagger}ms`)
    })
    hero.dataset.heroReveal = 'writing'
    timer = window.setTimeout(finish, duration)
  }
  const buffer = () => {
    if (!active || hero.dataset.heroReveal !== 'waiting') return
    window.clearTimeout(timer)
    observer.disconnect()
    hero.dataset.heroReveal = 'buffering'
    timer = window.setTimeout(begin, 240)
  }
  const checkReady = () => {
    if (fontsReady && shell.querySelector(readySelector)) buffer()
  }
  const observer = new MutationObserver(checkReady)

  hero.dataset.heroReveal = 'waiting'
  observer.observe(shell, { subtree: true, attributes: true, attributeFilter: ['data-webgl-ready'] })
  shell.addEventListener('scroll', onScroll, { passive: true })
  motion?.addEventListener('change', onMotionChange)
  timer = window.setTimeout(buffer, 600)
  document.fonts?.ready.then(() => {
    if (!active) return
    fontsReady = true
    checkReady()
  })
  checkReady()
  return finish
}

/** One native scroll drives the reading track and the garden's slower travel. */
export function useHeroReading(heroRef: RefObject<HTMLElement | null>, language?: string) {
  const filterPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  useLayoutEffect(() => {
    const hero = heroRef.current
    const shell = hero?.closest<HTMLElement>('.site-shell')
    if (hero && shell) return startHeroReveal(hero, shell)
  }, [heroRef])
  useEffect(() => {
    const hero = heroRef.current
    const shell = hero?.closest<HTMLElement>('.site-shell')
    if (!hero || !shell) return
    const stage = hero.querySelector<HTMLElement>('.garden-intro__stage')!
    const windowEl = hero.querySelector<HTMLElement>('[data-reading-window]')!
    const track = hero.querySelector<HTMLElement>('[data-reading-track]')!
    const card = track.querySelector<HTMLElement>('[data-reading-card]')
    const quietZone = hero.querySelector<HTMLElement>('.hero__quiet-zone')
    const profileEntry = stage.querySelector<HTMLButtonElement>('.profile-entry')
    const projects = shell.querySelector<HTMLElement>('#projects')
    const continuation = track.querySelector<HTMLElement>('[data-reading-continuation]')
    const about = shell.querySelector<HTMLElement>('#about[data-about-chapter]')
    const continuationSlot = shell.querySelector<HTMLElement>('.reading-continuation')
    const aboutContent = about?.querySelector<HTMLElement>('[data-about-content]')
    const readingEnd = () => {
      const target = about ?? projects
      const top = target ? target.getBoundingClientRect().top - shell.getBoundingClientRect().top + shell.scrollTop : height * readingJourney.totalScreens
      return about ? homeExitPosition(top, height) : top
    }
    const lines = Array.from(track.querySelectorAll<HTMLElement>('[data-reading-line]'))
    const defocus = createReadingDefocus(filterPrefix, lines.length)
    hero.append(defocus.svg)
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let frame = 0
    let disposed = false
    let height = 1
    let measuredProjectsTop = 0
    let end = readingJourney.totalScreens
    let windowHeight = 1
    let firstTravel = 0
    let totalTravel = 0
    let centers: number[] = []
    let cardCenter = 0
    let travelAt = createReadingMotion(height, end, windowHeight, firstTravel, totalTravel)
    let lineBounds: { left: number; top: number; width: number; height: number }[] = []
    let trackOrigin = 0, lastTranslation = 0
    let pointer: { x: number; y: number; envelopeAt: number; from: number; releasing: boolean } | null = null
    let windowBounds = { left: 0, top: 0, width: 1, height: 1 }
    let tilt = { x: 0, y: 0 }, gaze: { x: number; y: number } | null = null
    let effectAt = performance.now(), scrollAt = -Infinity, lastScroll = shell.scrollTop
    let velocity = 0
    const setCardInteractive = (interactive: boolean) => {
      card?.toggleAttribute('inert', !interactive)
    }
    const clearEffects = () => {
      velocity = 0; gaze = null; tilt = { x: 0, y: 0 }
      windowEl.style.removeProperty('transform')
      card?.style.removeProperty('transform')
      lines.forEach(line => { line.style.removeProperty('transform'); line.style.removeProperty('text-shadow') })
    }
    const localPoint = (point: { x: number; y: number }, index: number, translation: number) => {
      const bounds = lineBounds[index]
      const position = (centers[index] + translation) / windowHeight
      return unprojectReadingPoint(point, windowBounds,
        { ...bounds, top: trackOrigin + bounds.top + translation },
        readingArc(position), tilt)
    }
    const filterStyles: (string | undefined)[] = []

    const envelopePower = (now: number) => {
      if (!pointer) return 0
      const duration = pointer.releasing ? readingPointer.settleMs : readingPointer.attackMs
      const t = clamp((now - pointer.envelopeAt) / duration)
      const eased = t * t * (3 - 2 * t)
      return pointer.from + ((pointer.releasing ? 0 : 1) - pointer.from) * eased
    }
    const releasePointer = (now: number) => {
      if (!pointer || pointer.releasing) return
      pointer.from = envelopePower(now)
      pointer.envelopeAt = now
      pointer.releasing = true
    }
    const samplePointer = (now: number) => {
      if (!pointer) return 0
      if (reducedMotion?.matches) { pointer = null; return 0 }
      const power = envelopePower(now)
      if (pointer.releasing && now - pointer.envelopeAt >= readingPointer.settleMs) pointer = null
      return power
    }

    const syncVisibility = () => {
      const complete = shell.scrollTop >= end
      const publish = () => {
        const galleryComplete = complete && shell.scrollTop >= measuredProjectsTop
        if (shell.dataset.readingComplete === String(galleryComplete) && shell.dataset.homeComplete === String(complete)) return
        shell.dataset.homeComplete = String(complete)
        shell.dataset.readingComplete = String(galleryComplete)
        shell.dispatchEvent(new Event('readingvisibilitychange'))
      }
      // Close the gallery before restoring the intro; open it only after the
      // actual intro layer is hidden. Both directions are atomic before paint.
      if (!complete) publish()
      stage.style.visibility = complete ? 'hidden' : 'visible'
      if (complete) { setCardInteractive(false); publish() }
      return complete
    }
    const paint = () => {
      frame = 0
      const complete = syncVisibility()
      const scroll = Math.max(0, shell.scrollTop)
      if (quietZone) {
        const remaining = complete ? 0 : clamp((end - scroll) / (.28 * height))
        const opacity = String(remaining * remaining * (3 - 2 * remaining))
        if (quietZone.style.opacity !== opacity) quietZone.style.opacity = opacity
      }
      const translation = -travelAt(scroll)
      lastTranslation = Number(translation.toFixed(2))
      const now = performance.now()
      const pointerPower = samplePointer(now)
      const transform = `translate3d(0, ${translation.toFixed(2)}px, 0)`
      if (track.style.transform !== transform) track.style.transform = transform
      if (stage.style.opacity !== '1') stage.style.opacity = '1'
      const dt = Math.max(0, now - effectAt)
      effectAt = now
      const speed = decayVelocity(velocity, now - scrollAt)
      // Stop aiming on scroll; only a fresh resting pointer move can re-arm gaze.
      const target = gaze && now - scrollAt >= readingVelocitySettleMs
        ? { x: gaze.y * -1.5, y: gaze.x * 2.2 } : { x: 0, y: 0 }
      const blend = 1 - Math.exp(-dt / 260)
      tilt.x += (target.x - tilt.x) * blend
      tilt.y += (target.y - tilt.y) * blend
      if (Math.abs(tilt.x - target.x) < .001) tilt.x = target.x
      if (Math.abs(tilt.y - target.y) < .001) tilt.y = target.y
      if (reducedMotion?.matches || complete) clearEffects()
      else windowEl.style.transform = tilt.x || tilt.y ? `rotateY(${tilt.y}deg) rotateX(${tilt.x}deg)` : ''
      if (complete) return
      if (card) {
        const position = (cardCenter + translation) / windowHeight
        setCardInteractive(position >= .14 && position <= .84)
        if (!reducedMotion?.matches) {
          const arc = readingArc(position)
          const curvature = `perspective(${readingPerspective}px) translate3d(0, 0, ${arc.depth * .55}px) rotateX(${arc.angle * .55}deg)`
          if (card.style.transform !== curvature) card.style.transform = curvature
        }
      }
      const shadow = reducedMotion?.matches ? '' : readingEcho(speed)
      lines.forEach((line, index) => {
        const position = (centers[index] + lastTranslation) / windowHeight
        const arc = readingArc(position)
        const curvature = reducedMotion?.matches ? ''
          : `perspective(${readingPerspective}px) translate3d(0, 0, ${arc.depth}px) rotateX(${arc.angle}deg)`
        if (line.style.transform !== curvature) line.style.transform = curvature
        if (line.style.textShadow !== shadow) line.style.textShadow = shadow
        // Let the type soften into the outer gutter before the spatial mask fades it.
        // Smoothstep keeps the clear/soft boundary free of a sudden change in slope.
        const edge = clamp(Math.max((0.18 - position) / 0.275, (position - 0.78) / 0.36))
        const softness = edge * edge * (3 - 2 * edge)
        const bounds = lineBounds[index]
        const local = pointer && bounds ? localPoint(pointer, index, lastTranslation) : { x: 0, y: 0 }
        const localX = local.x, localY = local.y
        const dx = bounds ? Math.max(0, -localX, localX - bounds.width) : Infinity
        const dy = bounds ? Math.max(0, -localY, localY - bounds.height) : Infinity
        // A shared screen-space ellipse can soften multiple nearby clear lines.
        const localPointer = softness === 0 && pointer && bounds
          && (dx / readingPointer.radiusX) ** 2 + (dy / readingPointer.radiusY) ** 2 < 1
          ? { x: localX, y: localY, strength: pointerPower } : undefined
        let filter: string
        if (((softness > 0 && softness < 1) || localPointer) && !reducedMotion?.matches) {
          defocus.filters[index].update(softness, localPointer)
          filter = `url(#${defocus.filters[index].id})`
        } else {
          // Skip texture sampling for clear text and fully defocused outer lines.
          filter = softness === 1 && !reducedMotion?.matches ? 'blur(5px)' : 'none'
        }
        if (filterStyles[index] !== filter) { line.style.filter = filter; filterStyles[index] = filter }
      })
      if ((pointer && (pointer.releasing || now < pointer.envelopeAt + readingPointer.attackMs))
        || (!reducedMotion?.matches && (speed !== 0 || tilt.x !== target.x || tilt.y !== target.y))) schedule()

    }
    const schedule = () => {
      if (!frame && !disposed && !document.hidden) {
        effectAt = performance.now()
        frame = requestAnimationFrame(paint)
      }
    }
    const handleVisibility = () => {
      if (document.hidden) { pointer = null; clearEffects(); cancelAnimationFrame(frame); frame = 0 }
      else schedule()
    }
    const measure = () => {
      if (disposed) return
      const previousEnd = end
      height = Math.max(shell.clientHeight || window.innerHeight, 1)
      end = readingEnd()
      // Measure layout, never the bounds enlarged/shortened by the visual transforms.
      windowEl.style.removeProperty('transform')
      card?.style.removeProperty('transform')
      lines.forEach(line => line.style.removeProperty('transform'))
      const measuredWindow = windowEl.getBoundingClientRect()
      windowBounds = { left: measuredWindow.left, top: measuredWindow.top, width: measuredWindow.width, height: measuredWindow.height }
      const trackTop = track.getBoundingClientRect().top
      trackOrigin = trackTop - lastTranslation
      lineBounds = lines.map(line => {
        const rect = line.getBoundingClientRect()
        return { left: rect.left, top: rect.top - trackTop, width: rect.width, height: rect.height }
      })
      centers = lineBounds.map(rect => rect.top + rect.height / 2)
      // The blur gutters are visual overflow, not extra reading or scroll distance.
      const windowStyle = window.getComputedStyle(windowEl)
      windowHeight = parseFloat(windowStyle.height) || measuredWindow.height || 1
      const cardBounds = card?.getBoundingClientRect()
      cardCenter = cardBounds ? cardBounds.top - trackTop + cardBounds.height / 2 : 0
      totalTravel = cardBounds ? Math.max(0, cardCenter - windowHeight * .5)
        : Math.max(0, (centers.at(-1) ?? 0) - windowHeight * .6)
      const continuationTop = continuation ? continuation.getBoundingClientRect().top - trackTop : totalTravel
      firstTravel = Math.min(totalTravel, Math.max(0, continuationTop - windowHeight * .12))
      // Clear the full card, including the upper mask shoulder on short screens.
      const topPadding = parseFloat(windowStyle.paddingTop) || 0
      const exitTravel = cardBounds
        ? Math.max(windowHeight * .95, windowHeight * .5 + cardBounds.height / 2 + topPadding + 20)
        : undefined
      travelAt = createReadingMotion(height, end, windowHeight, firstTravel, totalTravel, exitTravel)
      const nextProjectsTop = projects ? projects.getBoundingClientRect().top - shell.getBoundingClientRect().top + shell.scrollTop : end
      const geometryChanged = Math.abs(end - previousEnd) > .5 || Math.abs(nextProjectsTop - measuredProjectsTop) > .5
      measuredProjectsTop = nextProjectsTop
      if (geometryChanged) {
        shell.dispatchEvent(new Event('readinggeometrychange'))
      }
      syncVisibility()
      schedule()
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(windowEl)
    observer?.observe(track)
    observer?.observe(hero)
    if (about) observer?.observe(about)
    if (aboutContent) observer?.observe(aboutContent)
    if (continuationSlot) observer?.observe(continuationSlot)
    const handlePointer = (event: PointerEvent) => {
      if (disposed || document.hidden || reducedMotion?.matches || event.pointerType === 'touch' || event.buttons) return
      const next = { x: event.clientX, y: event.clientY }
      const now = performance.now()
      const inside = next.x >= windowBounds.left && next.x <= windowBounds.left + windowBounds.width
        && next.y >= windowBounds.top && next.y <= windowBounds.top + windowBounds.height
      gaze = inside && now - scrollAt >= readingVelocitySettleMs ? {
        x: clamp((next.x - windowBounds.left) / windowBounds.width) * 2 - 1,
        y: clamp((next.y - windowBounds.top) / windowBounds.height) * 2 - 1,
      } : null
      const nearClearText = lineBounds.some((bounds, index) => {
        const position = (centers[index] + lastTranslation) / windowHeight
        const local = localPoint(next, index, lastTranslation)
        const dx = Math.max(0, -local.x, local.x - bounds.width)
        const dy = Math.max(0, -local.y, local.y - bounds.height)
        return (dx / readingPointer.radiusX) ** 2 + (dy / readingPointer.radiusY) ** 2 < 1
          && position >= .18 && position <= .78
      })
      if (nearClearText) {
        const power = samplePointer(now)
        if (pointer) {
          if (pointer.releasing) { pointer.from = power; pointer.envelopeAt = now; pointer.releasing = false }
          pointer.x = next.x; pointer.y = next.y
        } else pointer = { ...next, envelopeAt: now, from: 0, releasing: false }
      } else releasePointer(now)
      schedule()
    }

    const leavePointer = () => { gaze = null; releasePointer(performance.now()); schedule() }
    const handleScroll = () => {
      const now = performance.now(), delta = shell.scrollTop - lastScroll
      if (delta !== 0) {
        const elapsed = Math.max(16, Math.min(32, now - scrollAt))
        const sampled = Math.max(-readingVelocityLimit, Math.min(readingVelocityLimit, delta / elapsed))
        velocity = decayVelocity(velocity, now - scrollAt) * .35 + sampled * .65
        scrollAt = now; lastScroll = shell.scrollTop
        gaze = null
      }
      pointer = null
      syncVisibility()
      schedule()
    }
    const focusProfile = () => {
      const control = card?.querySelector<HTMLElement>('button')
      if (!control) return
      const top = end - readingExitDistance(height, end)
      if (typeof shell.scrollTo === 'function') shell.scrollTo({ top, behavior: 'instant' })
      else shell.scrollTop = top
      lastScroll = shell.scrollTop
      pointer = null
      clearEffects()
      cancelAnimationFrame(frame)
      paint()
      control.focus({ preventScroll: true })
    }
    profileEntry?.addEventListener('click', focusProfile)
    shell.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('pointermove', handlePointer, { passive: true })
    document.addEventListener('pointerleave', leavePointer)
    window.addEventListener('blur', leavePointer)
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('resize', measure)
    reducedMotion?.addEventListener('change', schedule)
    document.fonts?.ready.then(measure)
    measure()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer?.disconnect()
      shell.removeEventListener('scroll', handleScroll)
      profileEntry?.removeEventListener('click', focusProfile)
      window.removeEventListener('pointermove', handlePointer)
      document.removeEventListener('pointerleave', leavePointer)
      window.removeEventListener('blur', leavePointer)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('resize', measure)
      reducedMotion?.removeEventListener('change', schedule)
      clearEffects()
      setCardInteractive(false)
      quietZone?.style.removeProperty('opacity')
      defocus.svg.remove()
      lines.forEach(line => line.style.removeProperty('filter'))
    }
  }, [heroRef, filterPrefix, language])
}
