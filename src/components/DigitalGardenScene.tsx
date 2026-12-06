import { useLayoutEffect, useRef } from 'react'
import { backgroundFrame } from '../garden/backgroundFrame'
import { createGardenScene } from '../garden/scene'
import { capabilitiesBlurStart, homeExitPosition } from '../garden/aboutJourney'
import { depthProgress } from '../garden/gardenDepthMotion'
import { readingJourney } from '../garden/readingJourney'

export function DigitalGardenScene() {
  const containerRef = useRef<HTMLDivElement>(null)

  // Establish the original-region crop before the fallback can paint its first frame.
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    const backdrop = container.closest<HTMLElement>('.shared-garden')
    const shell = container.closest<HTMLElement>('.site-shell')
    let controller: ReturnType<typeof createGardenScene> | undefined

    try {
      // Mount the canopies beside the filtered backdrop and the reading chapters.
      const canopyHost = shell && backdrop?.parentElement === shell ? shell : undefined
      controller = createGardenScene(container, canopyHost)
    } catch {
      container.dataset.webglFailed = 'true'
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const plane = container.closest<HTMLElement>('.reading-garden-plane')
    const projects = shell?.querySelector<HTMLElement>('#projects')
    const about = shell?.querySelector<HTMLElement>('#about[data-about-chapter]')
    let frame = 0, disposed = false
    let width = 0, height = 0, timelineHeight = 1, projectStart = readingJourney.totalScreens, blurStart = projectStart
    let homeEnd = 1, initialCropX = 0
    const paintFraming = () => {
      frame = 0
      if (disposed) return
      const scroll = shell?.scrollTop ?? 0
      const framing = backgroundFrame(width, height, scroll, projectStart, motionQuery.matches, timelineHeight, !!about, blurStart)
      container.style.backgroundSize = `100% 100%, ${framing.imageWidth}px ${framing.imageHeight}px`
      container.style.backgroundPosition = `0 0, ${framing.imageX}px ${framing.imageY}px`
      backdrop?.style.setProperty('--background-defocus', String(framing.defocus))
      backdrop?.style.setProperty('--background-scale', String(framing.outerScale))
      backdrop?.style.setProperty('--reading-shade', String(framing.readingShade))
      if (plane) plane.style.transform = `translate3d(0, ${framing.innerY}px, 0) scale(${framing.innerScale})`
      const waterPan = (framing.crop.x - initialCropX) / framing.crop.width
      controller?.setDepth(
        depthProgress(scroll, homeEnd, blurStart, projectStart, motionQuery.matches, timelineHeight * .16),
        framing.crop, waterPan,
      )
    }
    const scheduleFraming = () => {
      if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(paintFraming)
    }
    const measure = () => {
      if (disposed) return
      cancelAnimationFrame(frame); frame = 0
      const nextWidth = Math.max(container.clientWidth || window.innerWidth, 1)
      const nextHeight = Math.max(container.clientHeight || window.innerHeight, 1)
      const sizeChanged = Math.abs(width - nextWidth) >= .5 || Math.abs(height - nextHeight) >= .5
      width = nextWidth
      height = nextHeight
      timelineHeight = Math.max(shell?.clientHeight || height, 1)
      const handoff = projects
      const handoffTop = handoff && shell ? handoff.getBoundingClientRect().top - shell.getBoundingClientRect().top + shell.scrollTop : timelineHeight * readingJourney.totalScreens
      projectStart = handoffTop
      const aboutTop = about && shell ? about.getBoundingClientRect().top - shell.getBoundingClientRect().top + shell.scrollTop : projectStart
      homeEnd = homeExitPosition(aboutTop, timelineHeight)
      const capabilities = about?.querySelector<HTMLElement>('[data-about-reading-end]')
        ?? about?.querySelector<HTMLElement>('.about-experience__capabilities')
      const contentBottom = capabilities && shell ? capabilities.getBoundingClientRect().bottom - shell.getBoundingClientRect().top + shell.scrollTop : projectStart
      blurStart = capabilitiesBlurStart(contentBottom, timelineHeight)
      if (sizeChanged) {
        initialCropX = backgroundFrame(width, height, 0, projectStart, true).crop.x
        controller?.resize()
      }
      paintFraming()
    }
    const syncMotion = () => { controller?.setReducedMotion(motionQuery.matches); scheduleFraming() }
    const handleVisibility = () => {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0 }
      else scheduleFraming()
    }
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') controller?.setPointer(event.clientX, event.clientY, true)
    }
    const handlePointerLeave = () =>
      controller?.setPointer(window.innerWidth * 0.72, window.innerHeight * 0.45, false)
    const handleResize = () => measure()

    syncMotion()
    measure()
    // Existing readinggeometrychange covers shared layout; observe only stable layout
    // containers for standalone size changes, never pointer-transformed card surfaces.
    const observedSizes = new WeakMap<Element, { width: number; height: number }>()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
      let changed = false
      for (const { target, borderBoxSize } of entries) {
        const box = borderBoxSize?.[0]
        const { width, height } = box
          ? { width: box.inlineSize, height: box.blockSize }
          : target.getBoundingClientRect()
        const previous = observedSizes.get(target)
        if (!previous || Math.abs(previous.width - width) >= .5 || Math.abs(previous.height - height) >= .5) {
          observedSizes.set(target, { width, height })
          changed = true
        }
      }
      if (changed) measure()
    })
    const observe = (element: HTMLElement | null | undefined) => {
      if (!observer || !element) return
      const { width, height } = element.getBoundingClientRect()
      observedSizes.set(element, { width, height })
      observer.observe(element, { box: 'border-box' })
    }
    observe(about)
    observe(about?.querySelector<HTMLElement>('[data-about-content]'))
    document.fonts?.ready.then(measure)
    shell?.addEventListener('scroll', scheduleFraming, { passive: true })
    document.addEventListener('visibilitychange', handleVisibility)
    motionQuery.addEventListener('change', syncMotion)
    // 在 window 上监听：移动到 DOM 文字上方时仍持续追踪，让 quiet mode 平滑消退而非冻结
    window.addEventListener('pointermove', handlePointerMove)
    document.addEventListener('pointerleave', handlePointerLeave)
    window.addEventListener('resize', handleResize)
    shell?.addEventListener('readinggeometrychange', measure)

    return () => {
      disposed = true; cancelAnimationFrame(frame)
      observer?.disconnect()
      shell?.removeEventListener('scroll', scheduleFraming)
      document.removeEventListener('visibilitychange', handleVisibility)
      motionQuery.removeEventListener('change', syncMotion)
      window.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('pointerleave', handlePointerLeave)
      window.removeEventListener('resize', handleResize)
      shell?.removeEventListener('readinggeometrychange', measure)
      controller?.destroy()
    }
  }, [])

  return (
    <div
      ref={containerRef}
      className="garden-scene"
      aria-hidden="true"
    />
  )
}
