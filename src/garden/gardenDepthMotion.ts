import { Vector3, type Object3D, type PerspectiveCamera } from 'three'
import { gardenDepthCamera } from './gardenDepthLayout'

export type DepthPointer = { x: number; y: number }
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }

export const depthPointer = (x: number, y: number, width: number, height: number): DepthPointer => ({
  x: clamp(x / Math.max(1, width)) * 2 - 1,
  y: 1 - clamp(y / Math.max(1, height)) * 2,
})

export function dampPointer(pointer: DepthPointer, target: DepthPointer, dt: number): DepthPointer {
  const alpha = 1 - Math.exp(-Math.min(64, Math.max(0, dt)) / 240)
  return { x: pointer.x + (target.x - pointer.x) * alpha, y: pointer.y + (target.y - pointer.y) * alpha }
}

export const pixelsToWorld = (pixels: number, distance: number, fov: number, height: number) =>
  pixels * (2 * distance * Math.tan(fov * Math.PI / 360)) / Math.max(1, height)

export const viewportStrength = (width: number, height: number) =>
  Math.min(1, width / 1440, height / 900, 1.6 * height / width, 2 * width / height)

const pitchAxis = new Vector3(1, 0, 0)

// The camera and the corner canopies share this transform. Applying it to
// both keeps the scroll pose out of their relative projection.
export function applyGardenScroll(object: Object3D, progress: number) {
  if (progress === 0) return
  const { z, scrollPitch, scrollY } = gardenDepthCamera
  const pitch = scrollPitch * progress
  object.position.z -= z
  object.position.applyAxisAngle(pitchAxis, pitch)
  object.position.z += z
  object.position.y += scrollY * progress
  object.rotateOnWorldAxis(pitchAxis, pitch)
}

export function aimGardenCamera(camera: PerspectiveCamera, pointer: DepthPointer, width: number, height: number, depth: DepthProgress) {
  const { z, hoverAngle } = gardenDepthCamera
  const angle = hoverAngle * viewportStrength(width, height) * depth.backgroundPointerStrength
  const yaw = -pointer.x * angle || 0
  const pitch = pointer.y * angle || 0
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.position.set(0, 0, z).applyQuaternion(camera.quaternion)
  applyGardenScroll(camera, depth.dolly)
  camera.updateMatrixWorld()
}

/** The reading end is a scroll position (content bottom minus viewport/3). */
export function depthProgress(scroll: number, homeEnd: number, readingEnd: number, projectsTop: number, reduced: boolean, minimumFadeDistance = 1) {
  const dolly = smooth(scroll / Math.max(1, homeEnd))
  const start = Math.min(projectsTop - Math.max(1, minimumFadeDistance), Math.max(homeEnd, readingEnd))
  const handoff = smooth((scroll - start) / (projectsTop - start))
  const aboutStrength = 1 - .4 * dolly
  return {
    dolly: reduced ? 0 : dolly,
    pointerStrength: reduced ? 0 : aboutStrength * (1 - handoff),
    backgroundPointerStrength: reduced ? 0 : aboutStrength + (.45 - aboutStrength) * handoff,
    foregroundOpacity: 1 - handoff,
  }
}
export type DepthProgress = ReturnType<typeof depthProgress>
