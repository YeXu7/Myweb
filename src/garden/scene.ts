import * as THREE from 'three'
import { createGardenCanopyLayer, createGardenDepthLayer } from './gardenDepthScene'
import { gardenDepthCamera } from './gardenDepthLayout'
import { aimGardenCamera, dampPointer, depthPointer, depthProgress, pixelsToWorld, type DepthProgress } from './gardenDepthMotion'
import gardenTextureUrl from '../assets/digital-garden-panorama.png'
import { calculatePointerVelocity, normalizePointer } from './interaction'
import type { BackgroundCrop } from './backgroundFrame'
import { createPointerTrail, POINTER_TRAIL_DISPLACEMENT } from './pointerTrail'
import { fragmentShader, gridOverlayFragmentShader, vertexShader } from './shaders'

export type GardenSceneController = {
  destroy: () => void
  resize: () => void
  setPointer: (clientX: number, clientY: number, active?: boolean) => void
  setReducedMotion: (reduced: boolean) => void
  setFraming: (crop: BackgroundCrop) => void
  setDepth: (progress: DepthProgress, crop: BackgroundCrop, waterPan?: number) => void
}

export function createGardenScene(container: HTMLElement, canopyHost?: HTMLElement): GardenSceneController {
  container.dataset.webglReady = 'false'
  delete container.dataset.webglFailed
  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false
  const renderer = new THREE.WebGLRenderer({
    alpha: false,
    antialias: false,
    powerPreference: isCoarsePointer ? 'low-power' : 'high-performance',
  })
  const pixelRatio = Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.25 : 2)
  renderer.setPixelRatio(pixelRatio)
  renderer.setClearColor(0x051916, 1)
  renderer.domElement.className = 'garden-canvas'
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(gardenDepthCamera.fov, 1, .1, 100)
  camera.position.z = gardenDepthCamera.z
  let oldReady = false, baseFailed = false
  let depthState = depthProgress(0, 1, 2, 3, false)
  let waterPan = 0
  const canopyLayer = canopyHost && createGardenCanopyLayer(canopyHost)
  let depthLayer: ReturnType<typeof createGardenDepthLayer> | undefined
  let pointerTarget = { x: 0, y: 0 }, pointer = { x: 0, y: 0 }
  let lastRenderTime = performance.now()
  const refreshReadiness = () => {
    container.dataset.webglReady = String(!baseFailed && oldReady)
  }
  let destroyed = false
  const texture = new THREE.TextureLoader().load(gardenTextureUrl, (loaded) => {
    if (destroyed) return
    loaded.colorSpace = THREE.SRGBColorSpace
    oldReady = true
    refreshReadiness()
    renderFrame()
  }, undefined, () => {
    markFailed()
  })
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter

  const trail = createPointerTrail()
  const trailTexture = new THREE.DataTexture(trail.data, trail.width, trail.height, THREE.RGBAFormat, THREE.UnsignedByteType)
  trailTexture.minFilter = THREE.LinearFilter
  trailTexture.magFilter = THREE.LinearFilter
  trailTexture.generateMipmaps = false
  trailTexture.needsUpdate = true
  let trailVersion = trail.version
  const viewport = new THREE.Vector2(1, 1)
  const uniforms = {
    uTrailField: { value: trailTexture },
    uTrailDisplacement: { value: POINTER_TRAIL_DISPLACEMENT },
    uTexture: { value: texture },
    uOverscan: { value: 1.48 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uCrop: { value: new THREE.Vector4(0, 0, 1, 1) },
    uPointer: { value: new THREE.Vector2(0.72, 0.45) },
    uPointerTarget: { value: new THREE.Vector2(0.72, 0.45) },
    uTime: { value: 0 },
    uPointerPower: { value: 0 },
    uVelocity: { value: 0 },
    uReducedMotion: { value: 0 },
  }

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1000
  scene.add(mesh)

  const gridOverlayMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: gridOverlayFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  })
  const gridOverlayMesh = new THREE.Mesh(mesh.geometry, gridOverlayMaterial)
  gridOverlayMesh.frustumCulled = false
  gridOverlayMesh.renderOrder = 10
  scene.add(gridOverlayMesh)

  let frame = 0
  let pointerActive = false
  let reducedMotion = false
  const startedAt = performance.now()
  let previousPointer = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 }
  let previousTime = performance.now()

  const resize = () => {
    const width = Math.max(container.clientWidth || window.innerWidth, 1)
    const height = Math.max(container.clientHeight || window.innerHeight, 1)
    renderer.setSize(width, height, false)
    viewport.set(width, height)
    uniforms.uResolution.value.set(Math.floor(width * pixelRatio), Math.floor(height * pixelRatio))
    trail.setAspect(width / height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    const scale = pixelsToWorld(1, gardenDepthCamera.z, camera.fov, height) * uniforms.uOverscan.value
    mesh.scale.set(width * scale, height * scale, 1)
    gridOverlayMesh.scale.copy(mesh.scale)
  }

  const renderFrame = () => {
    if (destroyed || document.hidden || baseFailed) return
    const now = performance.now()
    const dt = now - lastRenderTime
    lastRenderTime = now
    pointer = reducedMotion || isCoarsePointer ? { x: 0, y: 0 } : dampPointer(pointer, pointerTarget, dt)
    const { x: width, y: height } = viewport
    const effectiveDepth = reducedMotion
      ? { ...depthState, pointerStrength: 0, backgroundPointerStrength: 0, dolly: 0 }
      : depthState
    aimGardenCamera(camera, pointer, width, height, effectiveDepth)

    const damping = reducedMotion ? 0.03 : 0.2
    uniforms.uPointer.value.lerp(uniforms.uPointerTarget.value, damping)
    // 进入即时（快速上升），离开缓慢消退
    const targetPower = pointerActive && !reducedMotion ? 1 : 0
    const powerEase = targetPower > uniforms.uPointerPower.value ? 0.34 : 0.06
    uniforms.uPointerPower.value +=
      (targetPower - uniforms.uPointerPower.value) * powerEase
    uniforms.uVelocity.value *= 0.93
    uniforms.uTime.value = reducedMotion ? 0 : (now - startedAt) / 1000
    depthLayer?.update(width, height, effectiveDepth, pointer, pixelRatio, waterPan)
    canopyLayer?.update(camera, width, height, effectiveDepth, uniforms.uTime.value, reducedMotion)
    trail.sample(now)
    if (trail.version !== trailVersion) {
      trailTexture.needsUpdate = true
      trailVersion = trail.version
    }
    renderer.render(scene, camera)
  }

  const startLoop = () => {
    if (destroyed || document.hidden || baseFailed || reducedMotion || frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      renderFrame()
      startLoop()
    })
  }

  const renderStaticFrame = () => {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    renderFrame()
  }

  const setPointer = (clientX: number, clientY: number, active = true) => {
    const rect = container.getBoundingClientRect()
    pointerTarget = active && !isCoarsePointer && !reducedMotion
      ? depthPointer(clientX - rect.left, clientY - rect.top,
        container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight)
      : { x: 0, y: 0 }
    const normalized = normalizePointer(
      clientX - rect.left,
      clientY - rect.top,
      rect.width,
      rect.height,
    )
    const uvX = normalized.x * 0.5 + 0.5
    const uvY = normalized.y * 0.5 + 0.5
    uniforms.uPointerTarget.value.set(uvX, uvY)

    // 左侧文字 / 导航 / 底部信息区进入 quiet mode：不触发强磁场扭曲
    const inQuietZone = uvX < 0.46 && uvY > 0.16 && uvY < 0.84

    const now = performance.now()
    uniforms.uVelocity.value = calculatePointerVelocity(
      previousPointer.x,
      previousPointer.y,
      clientX,
      clientY,
      now - previousTime,
    )
    previousPointer = { x: clientX, y: clientY }
    previousTime = now
    pointerActive = active && !inQuietZone && !isCoarsePointer
    if (pointerActive && !reducedMotion && !document.hidden) trail.move(uvX, uvY, now)
    else trail.breakPath()
    if (reducedMotion) renderStaticFrame()
  }

  const setReducedMotion = (reduced: boolean) => {
    reducedMotion = reduced
    uniforms.uReducedMotion.value = reduced ? 1 : 0
    if (reduced) {
      trail.clear()
      pointer = pointerTarget = { x: 0, y: 0 }
      pointerActive = false
      uniforms.uPointerPower.value = 0
      renderStaticFrame()
    } else {
      startLoop()
    }
  }

  const setFraming = (crop: BackgroundCrop) => {
    uniforms.uCrop.value.set(crop.x, crop.y, crop.width, crop.height)
    if (reducedMotion && !document.hidden) renderStaticFrame()
  }

  const setDepth = (progress: DepthProgress, crop: BackgroundCrop, pan = 0) => {
    depthState = progress
    waterPan = pan
    setFraming(crop)
  }

  const handleVisibility = () => {
    lastRenderTime = performance.now()
    if (document.hidden) {
      trail.clear()
      pointer = pointerTarget = { x: 0, y: 0 }
      pointerActive = false
      uniforms.uPointerPower.value = 0
      cancelAnimationFrame(frame)
      frame = 0
    } else if (reducedMotion) {
      renderStaticFrame()
    } else {
      startLoop()
    }
  }

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', handleVisibility)
    renderer.domElement.removeEventListener('webglcontextlost', markFailed)
    depthLayer?.destroy()
    canopyLayer?.destroy()
    texture.dispose()
    trailTexture.dispose()
    scene.remove(mesh, gridOverlayMesh)
    gridOverlayMaterial.dispose()
    material.dispose()
    mesh.geometry.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  function markFailed() {
    if (destroyed) return
    baseFailed = true
    canopyLayer?.hide()
    container.dataset.webglFailed = 'true'
    refreshReadiness()
    cancelAnimationFrame(frame)
    frame = 0
  }
  renderer.domElement.addEventListener('webglcontextlost', markFailed)
  depthLayer = createGardenDepthLayer(scene, () => renderFrame(), uniforms)
  document.addEventListener('visibilitychange', handleVisibility)
  resize()
  renderFrame()
  startLoop()

  return { destroy, resize, setPointer, setReducedMotion, setFraming, setDepth }
}
