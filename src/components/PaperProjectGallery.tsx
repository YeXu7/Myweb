import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { projects } from '../garden/projects'
import { clamp01, paperWidth, advancePaperPhase, advancePaperFlex } from '../garden/paperGalleryMotion'
import { advancePaperScale, paperRenderOrder } from '../garden/paperGalleryInteraction'
import { createPaperGalleryScene } from '../garden/paperGalleryScene'
import { advancePaperEmphasis, paperEmphasisTargets, paperPresentation, projectAspects, type PaperSnapshot } from '../garden/paperGalleryFocus'
import { createPaperSurfaceTracker } from '../garden/paperGallerySurface'
import { paperPool, projectIdentity, resolvePaperEntry, loopGalleryPhase, wheelPixels, applyGalleryDelta } from '../garden/paperGalleryLoop'
import { galleryIndexMotion } from '../garden/galleryEditorial'
import { advanceGalleryEntrance, galleryEntranceProgress, galleryEntranceMs } from '../garden/galleryEntrance'
import { galleryProgress } from '../garden/galleryProgress'
import { galleryReturnHash, projectFromReturnHash, readGalleryReturn, saveGalleryReturn, clearGalleryReturn } from '../garden/galleryReturn'
import { projectDetails } from '../garden/projectDetails'
import { createSilkLight } from '../garden/silkLight'
import '../styles/paper-gallery.css'

const galleryDiveMs = 260

function clearReturnMarker(project: number) {
  window.history.replaceState(window.history.state, '', '#projects')
  clearGalleryReturn(project)
}

export function PaperProjectGallery() {
  const sectionRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const causticsRef = useRef<HTMLCanvasElement>(null)
  const [labels, setLabels] = useState([{ index: 0, key: 0 }])
  const [centralProject, setCentralProject] = useState(0)
  const [reducedMode, setReducedMode] = useState(false)
  const [copyReady, setCopyReady] = useState(false)
  const [entryReady, setEntryReady] = useState(false)
  useEffect(() => {
    const returnProject = projectFromReturnHash(window.location.hash)
    if (returnProject === null) return
    // Let the parent App finish handling its initial fragment before exposing #projects.
    let active = true
    queueMicrotask(() => {
      if (active && projectFromReturnHash(window.location.hash) === returnProject) clearReturnMarker(returnProject)
    })
    return () => { active = false }
  }, [])
  useLayoutEffect(() => {
    const section = sectionRef.current!
    const shell = section.closest<HTMLElement>('.site-shell')!
    const host = canvasRef.current!
    const sheets = Array.from(section.querySelectorAll<HTMLElement>('[data-sheet]'))
    const cards = Array.from(section.querySelectorAll<HTMLElement>('[data-paper]'))
    const stage = section.querySelector<HTMLElement>('.paper-gallery__stage')!
    const entranceGroup = section.querySelector<HTMLElement>('.paper-gallery__entrance')!
    const hasAbout = !!shell.querySelector('#about[data-about-chapter]')
    let entranceElapsed = 0, entranceStarted: number | null = null
    const entranceComplete = () => !hasAbout || !!motion?.matches || entranceElapsed >= galleryEntranceMs
    // Match the supplied local reference at its second-project hold, using the original camera-space poses.
    const referenceProgress = (progress: number) => hasAbout ? Math.max(0, progress) + .36 : progress
    const browsingPhase = (progress: number) => loopGalleryPhase(referenceProgress(progress))
    const indexContent = section.querySelector<HTMLElement>('.paper-gallery__index-content')!
    const progressFill = section.querySelector<HTMLElement>('.paper-gallery__progress-fill')!
    const writeTransform = (element: HTMLElement, value: string) => { if (element.style.transform !== value) element.style.transform = value }
    let editorialReady: boolean | null = null
    let interactionReady: boolean | null = null
    const paintEditorial = (reduced: boolean) => {
      const canInteract = shell.scrollTop >= start && entranceComplete()
      if (interactionReady !== canInteract) {
        interactionReady = canInteract
        section.dataset.entryReady = String(canInteract)
        setEntryReady(canInteract)
      }
      // Share the actual chapter boundary with the reading layer. Immediate hiding
      // on reverse prevents an opacity transition from overlapping the intro.
      const nextCopyReady = shell.classList.contains('reading-shell')
        ? shell.dataset.readingComplete === 'true'
        : shell.scrollTop >= start
      if (editorialReady !== nextCopyReady) {
        editorialReady = nextCopyReady
        section.dataset.copyReady = String(nextCopyReady)
        setCopyReady(nextCopyReady)
      }
      const entryProgress = hasAbout ? galleryEntranceProgress(entranceElapsed) : 1
      const editorialOffset = hasAbout ? entryProgress * height * .36 : shell.scrollTop - start
      const indexEntrance = galleryIndexMotion(editorialOffset, height, reduced)
      writeTransform(indexContent, `translate3d(0, ${indexEntrance.y.toFixed(2)}px, 0)`)
      const indexOpacity = (hasAbout ? entryProgress : indexEntrance.opacity).toFixed(4)
      if (indexContent.style.opacity !== indexOpacity) indexContent.style.opacity = indexOpacity
    }
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const hoverMedia = window.matchMedia?.('(hover: hover) and (pointer: fine)')
    const fallback = createPaperSurfaceTracker(paperPool)
    let scene: ReturnType<typeof createPaperGalleryScene> | undefined
    let frame = 0, start = 0, travel = 1, disposed = false, ready = false
    let width = 1280, height = 720, intersecting = true
    let displayedPhase: number | null = null, lastTime = 0, previousScroll = shell.scrollTop, idleTime = 0
    let flex = { bend: 0, velocity: 0 }, scales = Array(8).fill(1) as number[], emphasis = paperEmphasisTargets(0, null)
    let pointer: { x: number; y: number; clientX: number; clientY: number } | null = null
    let hitPending = false, overflow = 0
    let drag: { pointerId: number; startY: number; lastY: number; active: boolean } | null = null
    let suppressClick = false
    let hovered: number | null = null, focused: number | null = null, keyboard = true
    let labelIndex = 0, progressIndex = 0
    let navigating = false
    let navigationTimer: number | undefined
    const isVisible = () => intersecting && shell.scrollTop + height > start && shell.scrollTop < start + travel + height
    const schedule = () => {
      if (!frame && !disposed && !document.hidden && !navigating && isVisible()) frame = requestAnimationFrame(paint)
    }
    const selectLabel = (cardIndex: number | null) => {
      if (cardIndex === null) return
      const index = projectIdentity(cardIndex)
      if (index === labelIndex) return
      labelIndex = index
      const reduced = motion?.matches
      setLabels(layers => {
        const current = layers[layers.length - 1]
        const next = { index, key: current.key + 1 }
        return reduced ? [next] : [current, next]
      })
    }

    const causticsCanvas = causticsRef.current!
    let silkLight: ReturnType<typeof createSilkLight> | undefined
    let causticsFrame = 0, causticsElapsed = 0
    let lastCausticsFrame: number | undefined
    let staticSize: string | undefined
    const canPaintCaustics = () => !disposed && !document.hidden && isVisible() && editorialReady
    const stopCaustics = () => {
      if (causticsFrame) cancelAnimationFrame(causticsFrame)
      causticsFrame = 0
      lastCausticsFrame = undefined
    }
    const releaseCaustics = () => {
      stopCaustics()
      silkLight?.destroy()
      silkLight = undefined
      staticSize = undefined
    }
    const paintCaustics = (now: number) => {
      causticsFrame = 0
      if (!canPaintCaustics()) {
        releaseCaustics()
        return
      }
      if (motion?.matches || !silkLight) return
      if (lastCausticsFrame !== undefined) causticsElapsed += now - lastCausticsFrame
      lastCausticsFrame = now
      silkLight.draw(causticsElapsed / 1000, width, height)
      causticsFrame = requestAnimationFrame(paintCaustics)
    }
    const syncCaustics = () => {
      if (!canPaintCaustics()) {
        releaseCaustics()
        return
      }
      if (silkLight === undefined) silkLight = createSilkLight(causticsCanvas)
      if (!silkLight) return
      if (motion?.matches) {
        stopCaustics()
        const staticHeight = stage.clientHeight || height
        const size = `${width}x${staticHeight}`
        if (staticSize !== size) {
          silkLight.draw(0, width, staticHeight)
          staticSize = size
        }
      } else if (!causticsFrame) {
        staticSize = undefined
        causticsFrame = requestAnimationFrame(paintCaustics)
      }
    }
    const causticsLost = (event: Event) => {
      event.preventDefault()
      stopCaustics()
      silkLight = null
      staticSize = undefined
    }
    const causticsRestored = () => {
      silkLight = undefined
      syncCaustics()
    }

    const navigateToProject = (index: number, event: KeyboardEvent | MouseEvent) => {
      if (navigating || shell.scrollTop < start || !entranceComplete()) return
      const project = projectIdentity(index)
      const url = `${import.meta.env.BASE_URL}projects/${projectDetails[project].slug}/`
      event.preventDefault()
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || ('button' in event && event.button === 1)) {
        window.open(url, '_blank', 'noopener')
        return
      }

      navigating = true
      finishDrag()
      const reduced = motion?.matches ?? false
      saveGalleryReturn({
        reduced,
        index,
        scrollProgress: clamp01((shell.scrollTop - start) / travel),
        loopProgress: overflow / travel,
        flexVelocity: flex.velocity,
        snapshot: {
          phase: displayedPhase ?? browsingPhase((shell.scrollTop - start + overflow) / travel),
          scales, flutter: flex.bend, idleTime, emphasis,
        },
      })
      window.history.replaceState(window.history.state, '', galleryReturnHash(project))
      const go = () => {
        navigationTimer = undefined
        const link = document.createElement('a')
        link.href = url
        link.click()
      }
      if (reduced) go()
      else {
        section.dataset.diving = 'true'
        navigationTimer = window.setTimeout(go, galleryDiveMs)
      }
    }
    const domHit = (clientX: number, clientY: number) => {
      const element = document.elementFromPoint?.(clientX, clientY)?.closest<HTMLElement>('[data-sheet]')
      return element?.hasAttribute('data-paper') && section.contains(element) && element.getAttribute('aria-hidden') !== 'true' ? Number(element.dataset.cardIndex) : null
    }
    const hitAt = (clientX: number, clientY: number) => {
      const rect = stage.getBoundingClientRect() // Event-only read; never in the idle frame loop.
      const x = clientX - rect.left, y = clientY - rect.top
      if (x < 0 || y < 0 || x > width || y > height) return null
      return ready && scene ? scene.hitTest(x, y) : domHit(clientX, clientY)
    }
    const applyTone = (sheet: HTMLElement, brightness: number, rim: number) => {
      sheet.style.setProperty('--paper-brightness', String(brightness))
      // The cover's brightness filter also affects its border, so compensate the
      // border colour separately. Text captions are outside this filter.
      const ratio = rim / brightness
      sheet.style.setProperty('--paper-border', `rgb(${241 * ratio} ${239 * ratio} ${229 * ratio} / 80%)`)
    }
    const paint = (time: number, restoring = false) => {
      frame = 0
      if (disposed || document.hidden || navigating || !isVisible()) { lastTime = 0; return }
      const reduced = motion?.matches ?? false
      section.dataset.reduced = String(reduced)
      const dt = lastTime ? Math.max(1, Math.min(time - lastTime, 50)) : 16
      lastTime = time
      if (hasAbout) {
        if (shell.scrollTop < start) entranceStarted = null
        else if (entranceStarted === null) entranceStarted = time
        entranceElapsed = advanceGalleryEntrance(0, shell.scrollTop >= start, entranceStarted === null ? 0 : time - entranceStarted, reduced)
        section.dataset.entrance = entranceComplete() ? 'complete' : shell.scrollTop >= start ? 'entering' : 'waiting'
        writeTransform(entranceGroup, `translate3d(${(1 - galleryEntranceProgress(entranceElapsed)) * width * .35}px, ${(1 - galleryEntranceProgress(entranceElapsed)) * height * .55}px, 0)`)
      }
      paintEditorial(reduced)
      section.dataset.keyboardPreview = String(keyboard && focused !== null)
      if (reduced) {
        stage.style.opacity = '1'
        const selected = focused ?? hovered
        emphasis = paperEmphasisTargets(0, selected)
        sheets.forEach((card, i) => { card.style.cssText = ''; applyTone(card, 1 - .7 * emphasis.dimming[i], 1 - .82 * emphasis.dimming[i]) })
        cards.forEach(card => { card.setAttribute('aria-hidden', String(card.hidden)); card.tabIndex = card.hidden ? -1 : 0 })
        selectLabel(selected)
        return
      }
      const target = browsingPhase((shell.scrollTop - start + overflow) / travel)
      if (!restoring) {
        displayedPhase = advancePaperPhase(displayedPhase ?? target, target, dt)
        if (displayedPhase !== target) hitPending = true
        const scrollSpeed = (shell.scrollTop + overflow - previousScroll) / Math.max(1, height) / dt * 1000
        flex = advancePaperFlex(flex, scrollSpeed, dt); previousScroll = shell.scrollTop + overflow
        idleTime += dt / 1000
        const selected = focused ?? hovered
        scales = scales.map((scale, i) => advancePaperScale(scale, i === selected, dt))
        const targets = paperEmphasisTargets(displayedPhase, selected)
        emphasis = {
          dimming: emphasis.dimming.map((value, i) => advancePaperEmphasis(value, targets.dimming[i], dt)),
          clarity: emphasis.clarity.map((value, i) => advancePaperEmphasis(value, targets.clarity[i], dt)),
          spacing: emphasis.spacing.map((value, i) => advancePaperEmphasis(value, targets.spacing[i], dt)),
        }
      }
      const snapshot: PaperSnapshot = { phase: displayedPhase ?? target, scales, flutter: flex.bend, idleTime, emphasis }
      const { phase } = snapshot
      const reveal = hasAbout ? galleryEntranceProgress(entranceElapsed) : clamp01((shell.scrollTop - start + height * .2) / (height * .25))
      const selected = focused ?? hovered
      stage.style.opacity = String(reveal); section.dataset.phase = phase.toFixed(4)
      ready = reveal > 0 && (scene?.paint(phase, snapshot.flutter, snapshot.scales, selected, snapshot.idleTime, null, snapshot.emphasis) ?? false)
      section.dataset.canvasReady = String(ready)
      sheets.forEach((sheet, i) => {
        const entry = resolvePaperEntry(paperPool[i], phase)
        const pose = paperPresentation(entry, width, height, entry.projectIndex === null ? 16 / 9 : projectAspects[entry.projectIndex], snapshot)
        const order = paperRenderOrder(entry, phase)
        sheet.style.transform = `translate3d(calc(-50% + ${pose.x}px), calc(-50% - ${pose.y}px), ${pose.z}px) rotateX(${-pose.rotateX}rad) rotateY(${pose.rotateY}rad) rotateZ(${-pose.rotateZ}rad) scale(${pose.scale})`
        sheet.style.opacity = String(pose.opacity); sheet.style.zIndex = String(order)
        sheet.style.filter = `blur(${(Math.min(1, Math.abs(phase - entry.slot) / 2.5) ** 2 * 3 * (1 - pose.clarity)).toFixed(2)}px)${entry.projectIndex === null ? ` brightness(${pose.brightness})` : ''}`
        applyTone(sheet, pose.brightness, pose.rimBrightness)
        if (!ready) fallback.update(i, { ...pose, bend: 0, flutter: 0 }, order)
      })
      cards.forEach((card, i) => {
        const bounds = ready ? scene?.bounds(i) : fallback.bounds(i)
        const visible = reveal > 0 && !!bounds && bounds.right > 0 && bounds.left < width && bounds.bottom > 0 && bounds.top < height
        card.setAttribute('aria-hidden', String(!visible)); card.tabIndex = visible ? 0 : -1
        if (!visible && hovered === i) hovered = null
        if (!visible && focused === i) {
          focused = null
          if (document.activeElement === card) stage.focus({ preventScroll: true })
        }
      })
      if (pointer && hoverMedia?.matches && hitPending) {
        // Local coordinates are cached by the pointer event and remain valid in the sticky viewport.
        if (ready && scene) hovered = scene.hitTest(pointer.x, pointer.y)
        else hovered = domHit(pointer.clientX, pointer.clientY)
        hitPending = false
      }
      const active = focused ?? hovered
      const browsing = galleryProgress(Math.max(0, (shell.scrollTop - start + overflow) / travel))
      writeTransform(progressFill, `scaleX(${browsing.fill.toFixed(5)})`)
      if (browsing.project !== progressIndex) { progressIndex = browsing.project; setCentralProject(browsing.project) }
      if (reveal > 0) selectLabel(active)
      if (reveal > 0 || (hasAbout && shell.scrollTop >= start && !entranceComplete())) schedule()
    }
    const clearInteraction = () => { pointer = null; hovered = null; focused = null; section.dataset.keyboardPreview = 'false'; schedule() }
    const writeScroll = (value: number) => {
      const behavior = shell.style.scrollBehavior
      shell.style.scrollBehavior = 'auto'; shell.scrollTop = value; shell.style.scrollBehavior = behavior
    }
    const browse = (delta: number) => {
      const next = applyGalleryDelta(shell.scrollTop, overflow, delta, start + travel)
      overflow = next.overflow; writeScroll(next.native)
      hitPending = true; syncOffscreen(); schedule()
    }
    const finishDrag = () => {
      if (!drag) return
      const ended = drag; drag = null
      section.dataset.dragging = 'false'
      if (ended.active) suppressClick = true
      if (stage.hasPointerCapture?.(ended.pointerId)) stage.releasePointerCapture(ended.pointerId)
    }
    const dragMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return
      if (navigating || motion?.matches || document.hidden || !isVisible()) { finishDrag(); return }
      if (event.buttons === 0) { finishDrag(); return }
      const displacement = drag.startY - event.clientY
      if (!drag.active && Math.abs(displacement) < 6) return
      if (!drag.active) {
        drag.active = true; stage.setPointerCapture?.(event.pointerId)
        section.dataset.dragging = 'true'; clearInteraction()
      }
      event.preventDefault()
      browse(drag.lastY - event.clientY); drag.lastY = event.clientY
    }
    const pointerMove = (event: PointerEvent) => {
      if (drag?.active || navigating || event.pointerType === 'touch' || !hoverMedia?.matches) return
      keyboard = false; focused = null
      if ((event.target as Element).closest('.paper-gallery__index, .paper-gallery__chapter')) { pointerLeave(); return }
      if (motion?.matches) hovered = domHit(event.clientX, event.clientY)
      const rect = stage.getBoundingClientRect()
      pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top, clientX: event.clientX, clientY: event.clientY }; hitPending = true; schedule()
    }
    const pointerLeave = () => { pointer = null; hovered = null; schedule() }
    const pointerDown = (event: PointerEvent) => {
      if (navigating) return
      keyboard = false; focused = null; suppressClick = false; schedule()
      if (!entranceComplete() || shell.scrollTop < start || motion?.matches || event.button !== 0 || (event.pointerType && event.pointerType !== 'mouse') || !isVisible()) return
      if ((event.target as HTMLElement).closest('button, a, .paper-gallery__index')) return
      drag = { pointerId: event.pointerId, startY: event.clientY, lastY: event.clientY, active: false }
    }
    const pointerEnd = (event: PointerEvent) => { if (drag && drag.pointerId === event.pointerId) finishDrag() }
    const wheel = (event: WheelEvent) => {
      if (motion?.matches || event.ctrlKey || !isVisible() || shell.scrollTop < start) return
      if (navigating) { event.preventDefault(); return }
      const delta = wheelPixels(event.deltaY, event.deltaMode, height)
      if (!Number.isFinite(delta) || delta === 0 || (overflow === 0 && shell.scrollTop + delta <= start + travel)) return
      event.preventDefault(); browse(delta)
    }
    const windowBlur = () => { finishDrag(); clearInteraction() }
    const preventNativeDrag = (event: DragEvent) => { if (!motion?.matches) event.preventDefault() }
    const click = (event: MouseEvent) => {
      if (suppressClick) { suppressClick = false; event.preventDefault(); return }
      if (navigating || (event.type === 'auxclick' ? event.button !== 1 : event.button !== 0)
        || (event.target as HTMLElement).closest('a, button, .paper-gallery__index, .paper-gallery__chapter')) return
      let index: number | null
      if (motion?.matches) {
        const card = (event.target as HTMLElement).closest<HTMLElement>('[data-paper]')
        index = card && card.getAttribute('aria-hidden') !== 'true' ? Number(card.dataset.cardIndex) : null
      } else index = hitAt(event.clientX, event.clientY)
      if (index !== null) navigateToProject(index, event)
    }
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') keyboard = true
      if (event.key === 'Enter' || event.key === ' ') {
        const card = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-paper]') : null
        if (card && section.contains(card) && card.getAttribute('aria-hidden') !== 'true') {
          event.preventDefault()
          if (!event.repeat) navigateToProject(Number(card.dataset.cardIndex), event)
        }
      }
    }
    const focusIn = (event: FocusEvent) => {
      const card = (event.target as HTMLElement).closest<HTMLElement>('[data-paper]')
      if (keyboard && card && card.getAttribute('aria-hidden') !== 'true') {
        focused = Number(card.dataset.cardIndex)
        selectLabel(focused); schedule()
      }
    }
    const focusOut = () => { focused = null; schedule() }
    const syncOffscreen = () => {
      if (motion?.matches) {
        cards.forEach(card => { card.tabIndex = card.hidden ? -1 : 0; card.setAttribute('aria-hidden', String(card.hidden)) })
      } else if (!isVisible()) {
        finishDrag()
        pointer = null; hovered = null; focused = null
        cards.forEach(card => {
          card.tabIndex = -1; card.setAttribute('aria-hidden', 'true')
          if (document.activeElement === card) card.blur()
        })
      }
    }
    const measure = () => {
      const previousWidth = width, previousHeight = height, previousTravel = travel
      hitPending = true
      start = section.getBoundingClientRect().top - shell.getBoundingClientRect().top + shell.scrollTop
      width = host.clientWidth || shell.clientWidth || 1280; height = shell.clientHeight || 720
      travel = Math.max(1, section.offsetHeight - height)
      const resized = width !== previousWidth || height !== previousHeight || travel !== previousTravel
      if (resized) {
        overflow = overflow / previousTravel * travel
        if (overflow > 0) writeScroll(start + travel)
        previousScroll = shell.scrollTop + overflow
      }
      syncOffscreen()
      paintEditorial(motion?.matches ?? false)
      if (motion?.matches) {
        stage.style.opacity = '1'; sheets.forEach(sheet => { sheet.style.cssText = '' })
      } else sheets.forEach(sheet => { sheet.style.width = `${paperWidth(width, height)}px` })
      fallback.resize(width, height); scene?.resize(); syncCaustics(); schedule()
    }
    const configure = () => {
      setReducedMode(motion?.matches ?? false)
      finishDrag()
      sheets.forEach((sheet, i) => { sheet.hidden = !!motion?.matches && i > 8 })
      if (motion?.matches) {
        overflow = 0
        setLabels(layers => layers.length > 1 ? layers.slice(-1) : layers)
      }
      scene?.destroy(); scene = undefined; ready = false
      clearInteraction(); lastTime = 0; previousScroll = shell.scrollTop + overflow
      delete host.dataset.failed; section.dataset.canvasReady = 'false'
      section.dataset.reduced = String(motion?.matches ?? false)
      if (!motion?.matches && typeof WebGLRenderingContext !== 'undefined') {
        try { scene = createPaperGalleryScene(host, projects.map(p => p.image), schedule) }
        catch { host.replaceChildren(); section.dataset.canvasReady = 'false' }
      }
      measure()
    }
    const contextLost = (event: Event) => {
      event.preventDefault(); scene?.destroy(); scene = undefined; ready = false
      section.dataset.canvasReady = 'false'; clearInteraction()
    }
    const scroll = () => {
      if (hasAbout && shell.scrollTop < start) { entranceElapsed = 0; entranceStarted = null; stage.style.opacity = '0'; finishDrag(); clearInteraction() }
      paintEditorial(motion?.matches ?? false)
      if (overflow > 0 && shell.scrollTop < start + travel - 1) { overflow = 0; displayedPhase = null; clearInteraction() }
      hitPending = true
      syncOffscreen()
      if (!isVisible()) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; previousScroll = shell.scrollTop + overflow }
      else schedule()
      syncCaustics()
    }
    const visibility = () => {
      if (document.hidden) {
        finishDrag()
        if (!entranceComplete()) { entranceStarted = null; entranceElapsed = 0 }
      }
      cancelAnimationFrame(frame); frame = 0; lastTime = 0; previousScroll = shell.scrollTop + overflow
      syncCaustics()
      if (!document.hidden) schedule()
    }
    const restoreReturn = (returnProject: number) => {
      const stored = readGalleryReturn(returnProject)
      // A static list and the animated queue have different geometry and occurrence pools.
      const saved = stored?.reduced === !!motion?.matches ? stored : null
      const fallbackProgress = motion?.matches
        ? Math.max(0, Math.min(1, (cards[returnProject].getBoundingClientRect().top - shell.getBoundingClientRect().top + shell.scrollTop - start - 48) / travel))
        : Math.max(0, .18 + returnProject * .24 - (hasAbout ? .36 : 0))
      // Older dialog snapshots could sit just before the gallery chapter.
      const nativeProgress = Math.max(0, saved?.scrollProgress ?? fallbackProgress)
      overflow = motion?.matches ? 0 : (saved?.loopProgress ?? 0) * travel
      writeScroll(start + nativeProgress * travel)
      previousScroll = shell.scrollTop + overflow
      displayedPhase = saved?.snapshot.phase ?? browsingPhase(nativeProgress)
      if (hasAbout) { entranceElapsed = galleryEntranceMs; entranceStarted = -galleryEntranceMs }
      if (saved) {
        scales = [...saved.snapshot.scales]; emphasis = saved.snapshot.emphasis!
        idleTime = saved.snapshot.idleTime; flex = { bend: saved.snapshot.flutter, velocity: saved.flexVelocity }
      }
      shell.style.setProperty('--page-progress', '2')
      shell.style.setProperty('--first-screen-progress', '1')
      labelIndex = returnProject
      setLabels([{ index: returnProject, key: 0 }])
      // Restore the DOM fallback synchronously; WebGL can replace it once textures are ready.
      cancelAnimationFrame(frame); frame = 0; paint(0, !!saved)
      shell.dispatchEvent(new Event('scroll'))
    }
    const resetDive = () => {
      window.clearTimeout(navigationTimer)
      navigationTimer = undefined
      navigating = false
      section.dataset.diving = 'false'
    }
    const pageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      resetDive()
      const returnProject = projectFromReturnHash(window.location.hash)
      if (returnProject !== null) {
        clearInteraction()
        restoreReturn(returnProject)
        clearReturnMarker(returnProject)
      }
      schedule()
    }
    causticsCanvas.addEventListener('webglcontextlost', causticsLost)
    causticsCanvas.addEventListener('webglcontextrestored', causticsRestored)
    host.addEventListener('webglcontextlost', contextLost, true)
    stage.addEventListener('pointermove', pointerMove); stage.addEventListener('pointerleave', pointerLeave)
    stage.addEventListener('pointerdown', pointerDown); stage.addEventListener('click', click)
    document.addEventListener('focusin', focusIn); stage.addEventListener('focusout', focusOut)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('keydown', keyDown); window.addEventListener('blur', windowBlur)
    window.addEventListener('pointermove', dragMove, { passive: false })
    window.addEventListener('pointerup', pointerEnd); window.addEventListener('pointercancel', pointerEnd)
    stage.addEventListener('lostpointercapture', pointerEnd); stage.addEventListener('dragstart', preventNativeDrag)
    stage.addEventListener('auxclick', click)
    window.addEventListener('pageshow', pageShow)
    shell.addEventListener('wheel', wheel, { passive: false })
    configure()
    const returnProject = projectFromReturnHash(window.location.hash)
    if (returnProject !== null) restoreReturn(returnProject)
    const syncReadingVisibility = () => {
      paintEditorial(motion?.matches ?? false)
      syncCaustics()
    }
    shell.addEventListener('readingvisibilitychange', syncReadingVisibility)
    shell.addEventListener('readinggeometrychange', measure)
    shell.addEventListener('scroll', scroll, { passive: true }); window.addEventListener('resize', measure)
    motion?.addEventListener('change', configure); hoverMedia?.addEventListener('change', clearInteraction)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(section)
    const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      intersecting = entries[0]?.isIntersecting ?? true
      syncCaustics()
      syncOffscreen()
      if (!intersecting) { cancelAnimationFrame(frame); frame = 0; lastTime = 0 }
      else schedule()
    }, { root: shell })
    intersection?.observe(section)
    return () => {
      disposed = true; releaseCaustics(); finishDrag(); cancelAnimationFrame(frame); observer?.disconnect(); intersection?.disconnect(); scene?.destroy(); fallback.destroy()
      resetDive()
      window.removeEventListener('pageshow', pageShow)
      stage.removeEventListener('auxclick', click)
      shell.removeEventListener('readingvisibilitychange', syncReadingVisibility)
      shell.removeEventListener('readinggeometrychange', measure)
      shell.removeEventListener('scroll', scroll); window.removeEventListener('resize', measure)
      window.removeEventListener('keydown', keyDown); window.removeEventListener('blur', windowBlur)
      window.removeEventListener('pointermove', dragMove); window.removeEventListener('pointerup', pointerEnd); window.removeEventListener('pointercancel', pointerEnd)
      stage.removeEventListener('lostpointercapture', pointerEnd); stage.removeEventListener('dragstart', preventNativeDrag)
      shell.removeEventListener('wheel', wheel)
      document.removeEventListener('focusin', focusIn); document.removeEventListener('visibilitychange', visibility)
      motion?.removeEventListener('change', configure); hoverMedia?.removeEventListener('change', clearInteraction)
      causticsCanvas.removeEventListener('webglcontextlost', causticsLost)
      causticsCanvas.removeEventListener('webglcontextrestored', causticsRestored)
      host.removeEventListener('webglcontextlost', contextLost, true)
      stage.removeEventListener('pointermove', pointerMove); stage.removeEventListener('pointerleave', pointerLeave)
      stage.removeEventListener('pointerdown', pointerDown); stage.removeEventListener('click', click); stage.removeEventListener('focusout', focusOut)
    }
  }, [])

  const hideEditorial = !copyReady
  return (
    <section id="projects" ref={sectionRef} className="paper-gallery" aria-label="Selected project gallery">
      <div className="paper-gallery__stage" tabIndex={-1} aria-hidden={!copyReady || !entryReady} inert={!copyReady || !entryReady}>
        <canvas ref={causticsRef} className="paper-gallery__caustics" width={1} height={1} aria-hidden="true" />
        <aside className="paper-gallery__index" aria-hidden={hideEditorial} inert={hideEditorial}>
          <div className="paper-gallery__index-content">
            <h2>Selected works</h2>
            <p className="paper-gallery__subtitle" lang="zh-CN">影视与内容平台 · 内容生产及消费两端设计</p>
          </div>
        </aside>
        <div className="paper-gallery__chapter" aria-hidden={hideEditorial} inert={hideEditorial}>
          {labels.map(({ index, key }, position) => {
            const project = projects[index]
            const outgoing = position < labels.length - 1
            return (
              <div className="paper-gallery__label" key={key} data-animated={key > 0}
                aria-hidden={outgoing || undefined}
                onAnimationEnd={outgoing ? event => {
                  if (event.target === event.currentTarget) setLabels(layers => layers.filter(layer => layer.key !== key))
                } : undefined}>
                <span className="paper-gallery__watermark" aria-hidden="true">
                  <span className="paper-gallery__watermark-number">{project.id}</span>
                </span>
                <div className="paper-gallery__label-copy">
                  <h3 className="paper-gallery__label-title" lang="zh-CN">{project.title}</h3>
                  <p className="paper-gallery__label-type" lang="en">{project.type}</p>
                  <p className="paper-gallery__label-summary" lang="zh-CN">
                    <span className="paper-gallery__summary-full">{project.summary}</span>
                    <span className="paper-gallery__summary-compact">{project.compactSummary}</span>
                  </p>
                </div>
              </div>
            )
          })}
        </div>
        <div className="paper-gallery__entrance">
        <div className="paper-gallery__canvas" ref={canvasRef} />
        <div className="paper-gallery__papers">
          {paperPool.map(entry => entry.projectIndex === null ? (
            <div className="paper-gallery__paper paper-gallery__paper--blank" data-sheet data-decoration aria-hidden="true" key={`blank-${entry.slot}`} />
          ) : (
            <figure className="paper-gallery__paper" data-sheet data-paper data-project-index={entry.projectIndex} data-card-index={entry.cardIndex} tabIndex={0} role="button" aria-label={`${projects[entry.projectIndex].title} — ${projects[entry.projectIndex].type}`} key={`project-${entry.cardIndex}`}>
              <img src={projects[entry.projectIndex].image} alt={`${projects[entry.projectIndex].title} — ${projects[entry.projectIndex].type}`} width={entry.projectIndex === 1 || entry.projectIndex === 2 ? 1672 : 1920} height={entry.projectIndex === 1 || entry.projectIndex === 2 ? 941 : 1080} />
              <figcaption className="paper-gallery__static-caption"><strong>{projects[entry.projectIndex].title}</strong><span><span className="paper-gallery__static-type">{projects[entry.projectIndex].type}</span> · {projects[entry.projectIndex].id} / 04</span></figcaption>
            </figure>
          ))}
        </div>
        </div>
        <div className="paper-gallery__progress" role="img" aria-label={`Project ${centralProject + 1} of ${projects.length}`} aria-hidden={!copyReady || reducedMode}>
          <span className="paper-gallery__progress-track" aria-hidden="true">
            <span className="paper-gallery__progress-fill" />
          </span>
          <span aria-hidden="true">{projects[centralProject].id} / 04</span>
        </div>
        <div className="paper-gallery__dive" aria-hidden="true" />
      </div>
    </section>
  )
}
