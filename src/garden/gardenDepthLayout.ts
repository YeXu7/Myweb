import leaf2 from '../assets/garden-depth/leaf-2.webp'
import leaf3 from '../assets/garden-depth/leaf-3.webp'
import leaf4 from '../assets/garden-depth/leaf-4.webp'
import flower1 from '../assets/garden-depth/flower-1.webp'
import flower5 from '../assets/garden-depth/flower-5.webp'
import topRight from '../assets/garden-depth/canopy-top-right.webp'
import topRightDeep from '../assets/garden-depth/canopy-top-right-deep.webp'
import bottomLeft from '../assets/garden-depth/canopy-bottom-left.webp'

export const depthAssets = {
  leaf2: { url: leaf2, width: 815, height: 345 },
  leaf3: { url: leaf3, width: 864, height: 296 },
  leaf4: { url: leaf4, width: 744, height: 723 },
  flower1: { url: flower1, width: 684, height: 601 },
  flower5: { url: flower5, width: 894, height: 527 },
  topRightDeep: { url: topRightDeep, width: 1012, height: 620 },
  topRight: { url: topRight, width: 1024, height: 656 },
  bottomLeft: { url: bottomLeft, width: 697, height: 558 },
} as const

export type DepthAsset = keyof typeof depthAssets
type DepthItem = {
  asset: Exclude<DepthAsset, 'topRight' | 'topRightDeep' | 'bottomLeft'>
  x: number; y: number; z: number; width: number; rotation: number; mobile?: { x: number; y: number }
  floatPhase: number; floatPeriod: number; floatAmplitude: number; floatRotation: number
  brightness: number; tintStrength: number; baseAlpha: number
  shadowStrength: number; ghostStrength: number; rippleCoupling: number
}

// Positions are measured at the neutral camera, from the viewport's top left.
export const gardenDepthLayout: readonly DepthItem[] = [
  { asset: 'leaf3', x: .48, y: .20, z: 1.6, width: 152, rotation: -.18,
    floatPhase: .35, floatPeriod: 8.8, floatAmplitude: 2.5, floatRotation: .018,
    brightness: .38, tintStrength: .44, baseAlpha: .54, shadowStrength: .30, ghostStrength: .48, rippleCoupling: .81 },
  { asset: 'flower5', x: .63, y: .32, z: 1.96, width: 94, rotation: .12, mobile: { x: .62, y: .33 },
    floatPhase: 2.1, floatPeriod: 6.7, floatAmplitude: 3.8, floatRotation: .024,
    brightness: .92, tintStrength: .12, baseAlpha: .95, shadowStrength: .65, ghostStrength: .40, rippleCoupling: .55 },
  { asset: 'leaf2', x: .71, y: .50, z: 2.2, width: 166, rotation: .16, mobile: { x: .85, y: .69 },
    floatPhase: 4.8, floatPeriod: 8.1, floatAmplitude: 3.2, floatRotation: .022,
    brightness: .62, tintStrength: .29, baseAlpha: .76, shadowStrength: .46, ghostStrength: .42, rippleCoupling: .62 },
  { asset: 'flower1', x: .59, y: .67, z: 2.5, width: 102, rotation: -.12, mobile: { x: .60, y: .75 },
    floatPhase: 1.25, floatPeriod: 7.4, floatAmplitude: 4.5, floatRotation: .03,
    brightness: .88, tintStrength: .15, baseAlpha: .92, shadowStrength: .61, ghostStrength: .38, rippleCoupling: .58 },
  { asset: 'leaf3', x: .48, y: .75, z: 2.85, width: 126, rotation: -.21,
    floatPhase: 5.5, floatPeriod: 9, floatAmplitude: 2.7, floatRotation: .019,
    brightness: .34, tintStrength: .47, baseAlpha: .49, shadowStrength: .32, ghostStrength: .50, rippleCoupling: .84 },
  { asset: 'leaf4', x: .13, y: .14, z: 3.2, width: 124, rotation: -.07, mobile: { x: .15, y: .14 },
    floatPhase: 3.4, floatPeriod: 8.4, floatAmplitude: 3.5, floatRotation: .026,
    brightness: .36, tintStrength: .31, baseAlpha: .52, shadowStrength: .44, ghostStrength: .44, rippleCoupling: .68 },
]

type GardenCanopyItem = {
  asset: 'topRightDeep' | 'topRight' | 'bottomLeft'
  corner: -1 | 1
  z: number
  width: number
  mobileWidth: number
  maxHeight: number
  opacity: number
  breezePhase: number
  sway: number
  offsetX?: number
  offsetY?: number
}

export const gardenCanopyLayout: readonly GardenCanopyItem[] = [
  { asset: 'topRightDeep', corner: 1, z: 4.1, width: .44, mobileWidth: .26, maxHeight: .50,
    opacity: .76, breezePhase: 2.35, sway: .012 },
  { asset: 'topRight', corner: 1, z: 4.6, width: .54, mobileWidth: .32, maxHeight: .64,
    opacity: .96, breezePhase: 0, sway: .016, offsetX: 10, offsetY: -10 },
  { asset: 'bottomLeft', corner: -1, z: 4.8, width: .40, mobileWidth: .23, maxHeight: .50,
    opacity: .82, breezePhase: 1.7, sway: .014 },
] as const

export const gardenLightDepth = 4.2
export const gardenDepthCamera = { fov: 58, z: 10, hoverAngle: 8.5 * Math.PI / 180, scrollPitch: -8 * Math.PI / 180, scrollY: .85 }
