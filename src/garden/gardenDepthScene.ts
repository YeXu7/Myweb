import * as THREE from 'three'
import { depthAssets, gardenCanopyLayout, gardenDepthCamera, gardenDepthLayout, gardenLightDepth } from './gardenDepthLayout'
import { applyGardenScroll, pixelsToWorld, viewportStrength, type DepthPointer, type DepthProgress } from './gardenDepthMotion'

const spritePad = 1.28 // Preserve the transparent margin for the wider warp and shadow taps.
const breezeFrequency = .67
const canopyBleed = .055
const canopyEdgeExtension = .20
const lightOverscan = 2
const warpLimit = 0.055

type WaterUniforms = {
  uTime: THREE.IUniform<number>
  uPointer: THREE.IUniform<THREE.Vector2>
  uPointerTarget?: THREE.IUniform<THREE.Vector2>
  uPointerPower: THREE.IUniform<number>
  uTrailField: THREE.IUniform<THREE.Texture | null>
  uTrailDisplacement: THREE.IUniform<number>
  uReducedMotion: THREE.IUniform<number>
}

const vertexShader = `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const flowerVertexShader = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vUv = uv;
    vNormal = normalMatrix * normal;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`

const flowerFragmentShader = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  uniform sampler2D uTexture;
  uniform vec2 uResolution;
  uniform float uOpacity;
  uniform float uBrightness;
  uniform float uTintStrength;
  uniform float uBaseAlpha;
  uniform float uShadowStrength;
  uniform float uGhostStrength;
  uniform float uRippleCoupling;
  uniform float uPad;
  uniform float uWarpLimit;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform vec2 uPointerTarget;
  uniform float uPointerPower;
  uniform sampler2D uTrailField;
  uniform float uTrailDisplacement;
  uniform float uReducedMotion;

  vec4 safeSample(vec2 uv) {
    // Sample before the bounds check so mip gradients stay defined at the texture edge.
    vec4 texel = texture2D(uTexture, uv);
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
    vec2 edge = min(uv, 1.0 - uv);
    texel.a *= smoothstep(0.0, 0.012, min(edge.x, edge.y));
    return texel;
  }

  // Match the wave phases, hover field and trail decoding in shaders.ts.
  vec2 waterDisplacement(vec2 uv, float sideWeight) {
    float slowWave = sin(uv.y * 15.0 + uTime * 0.36) * 0.0074;
    float crossWave = cos(uv.x * 12.0 - uv.y * 6.0 - uTime * 0.27) * 0.0052;
    float driftWave = sin((uv.x + uv.y) * 8.0 + uTime * 0.17) * 0.0044;
    vec2 waterDrift = vec2(slowWave + crossWave, crossWave * 0.72 + driftWave) * mix(0.5, 1.0, sideWeight);
    float safe = mix(0.85, 1.0, smoothstep(0.40, 1.20, length((uv - vec2(0.25, 0.50)) / vec2(0.40, 0.30))));
    float aspect = max(uResolution.x, 1.0) / max(uResolution.y, 1.0);
    vec2 pointerDelta = (uv - uPointer) * vec2(aspect, 1.0);
    float distanceToPointer = length(pointerDelta);
    float field = 1.0 - smoothstep(0.016, 0.108, distanceToPointer);
    vec2 direction = pointerDelta + vec2(0.0001);
    direction /= max(length(direction), 0.0001);
    vec2 warp = direction * (-0.020 * field * uPointerPower * safe);
    warp += waterDrift * field * 0.6;
    warp += (uPointerTarget - uPointer) * (field * 0.045 * safe);
    if (uTrailDisplacement > 0.0) {
      vec2 trailWarp = (texture2D(uTrailField, uv).rg * 255.0 - 128.0) / 127.0;
      float protection = mix(1.0, smoothstep(0.06, 0.15, distanceToPointer), uPointerPower);
      warp += trailWarp * vec2(1.0 / aspect, 1.0) * (uTrailDisplacement * protection * safe);
    }
    return waterDrift + warp;
  }

  float shadowCoverage(vec2 uv) {
    // Sampling left and up projects the shadow right and down on screen.
    vec2 center = uv + vec2(-0.043, 0.055);
    vec2 horizontal = vec2(0.016, 0.0);
    vec2 vertical = vec2(0.0, 0.018);
    return safeSample(center).a * 0.36 + 0.16 * (
      safeSample(center - horizontal).a + safeSample(center + horizontal).a
      + safeSample(center - vertical).a + safeSample(center + vertical).a
    );
  }

  void main() {
    vec2 resolution = max(uResolution, vec2(1.0));
    vec2 screenUv = gl_FragCoord.xy / resolution;
    float sideWeight = smoothstep(0.30, 0.62, screenUv.x);
    vec2 baseUv = (vUv - 0.5) * uPad + 0.5;
    vec2 uv = baseUv;
    float motion = 1.0 - uReducedMotion;
    vec2 ghostOffsetA = vec2(0.038, -0.017);
    vec2 ghostOffsetB = vec2(-0.046, 0.027);
    if (motion > 0.0) {
      // Derivatives convert a framebuffer-pixel shift to the rotated sprite's UV basis.
      vec2 pixels = waterDisplacement(screenUv, sideWeight) * resolution;
      vec2 shift = (dFdx(baseUv) * pixels.x + dFdy(baseUv) * pixels.y) * (uRippleCoupling * motion);
      // Ease into the displacement limit. The remaining margin fits all shadow taps.
      uv += shift / (1.0 + length(shift) / uWarpLimit);
      vec2 shimmer = vec2(sin(uTime * 0.36), cos(uTime * 0.27)) * 0.004;
      ghostOffsetA += shimmer;
      ghostOffsetB -= shimmer;
    }

    float shadowAlpha = shadowCoverage(uv) * uShadowStrength;
    vec4 ghostA = safeSample(uv + ghostOffsetA);
    vec4 ghostB = safeSample(uv + ghostOffsetB);
    float ghostAlpha = (ghostA.a * 0.58 + ghostB.a * 0.42) * uGhostStrength;
    vec3 ghostAColor = linearToOutputTexel(ghostA).rgb;
    vec3 ghostBColor = linearToOutputTexel(ghostB).rgb;
    vec3 ghostColor = mix(ghostAColor * 0.58 + ghostBColor * 0.42, vec3(0.16, 0.48, 0.46), 0.76);
    vec4 texel = safeSample(uv);

    float radius = length((screenUv - 0.5) * vec2(0.92, 0.72));
    float vignette = 1.0 - smoothstep(0.18, 0.92, radius);
    vec3 waterTint = mix(vec3(0.04, 0.18, 0.14), vec3(0.10, 0.31, 0.33), sideWeight);

    // Grade in output space to match the water shader's direct canvas colors.
    vec3 source = linearToOutputTexel(texel).rgb;
    float highlight = smoothstep(0.56, 0.94, dot(source, vec3(0.2126, 0.7152, 0.0722)));
    float rim = highlight * (1.0 - min(ghostA.a, ghostB.a));
    vec3 color = source * uBrightness;
    color = mix(color, waterTint, uTintStrength);
    color *= mix(0.68, 1.0, sideWeight) * mix(0.93, 1.04, vignette);
    vec3 surfaceNormal = normalize(vNormal);
    vec3 lightDirection = normalize(vec3(-0.32, 0.64, 0.70));
    vec3 halfVector = normalize(lightDirection + normalize(-vViewPosition));
    float diffuse = max(dot(surfaceNormal, lightDirection), 0.0);
    float sheen = pow(max(dot(surfaceNormal, halfVector), 0.0), 12.0);
    color *= mix(0.84, 1.07, diffuse);
    color += vec3(0.52, 0.91, 0.88) * uBrightness * (rim * 0.19 + sheen * (0.045 + 0.08 * rim));
    // Source-over weights from top to bottom, then return straight alpha to Three.
    float ghostHighlight = max(ghostA.a * ghostAColor.g, ghostB.a * ghostBColor.g);
    ghostColor += vec3(0.31, 0.63, 0.61) * smoothstep(0.55, 0.95, ghostHighlight) * uBrightness * 0.16;
    float ghostWeight = ghostAlpha * (1.0 - texel.a);
    float shadowWeight = shadowAlpha * (1.0 - ghostAlpha) * (1.0 - texel.a);
    float coverage = texel.a + ghostWeight + shadowWeight;
    float alpha = coverage * uOpacity * uBaseAlpha;
    if (alpha < 0.015) discard;
    vec3 rgb = color * texel.a + ghostColor * ghostWeight + vec3(0.01, 0.05, 0.04) * shadowWeight;
    gl_FragColor = vec4(rgb / coverage, alpha);
  }
`

const breezeShader = `
  float gardenBreeze(float time, float phase) {
    return sin(time * ${breezeFrequency} + phase);
  }
`

const lightFragmentShader = `
  varying vec2 vUv;
  uniform vec2 uResolution;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uReducedMotion;
  uniform float uTopPhase;
  uniform float uBottomPhase;

  ${breezeShader}

  vec2 lightSeed(vec2 cell) {
    vec2 dots = vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)));
    return fract(sin(dots) * 43758.5453);
  }

  float lightPatch(vec2 field, float size, float phase) {
    vec2 item = floor(field);
    vec2 seed = lightSeed(item);
    vec2 center = mix(vec2(0.34), vec2(0.66), seed);
    vec2 point = fract(field) - center;
    point.x += point.y * (seed.y - 0.5);
    float radius = length(point * vec2(1.0, 1.14 + seed.x * 0.55));
    float patch = 1.0 - smoothstep(size * 0.14, size, radius);
    return patch * mix(0.24, 1.0, seed.x) * (0.79 + 0.21 * sin(phase + seed.y * 6.2831));
  }

  void main() {
    vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    float rightWater = smoothstep(0.35, 0.72, screenUv.x) * smoothstep(0.46, 0.57, screenUv.x);
    if (rightWater <= 0.0) discard;
    float time = uTime * (1.0 - uReducedMotion);
    float wind = mix(gardenBreeze(time, uBottomPhase), gardenBreeze(time, uTopPhase), screenUv.y);
    vec2 field = (vUv - 0.5) * ${lightOverscan / 1.5} + 0.5;
    field += vec2(wind * 0.012, cos(time * 0.25) * 0.008);
    float dapple = lightPatch(field * vec2(17.0, 12.0), 0.32, time * 0.55 + wind);
    float bokeh = lightPatch(field * vec2(28.0, 20.0) + 8.4, 0.25, time * 0.39 + wind);
    vec3 color = mix(vec3(0.26, 0.62, 0.80), vec3(0.56, 0.92, 0.90), dapple);
    gl_FragColor = vec4(color, (dapple * 0.23 + bokeh * 0.11) * rightWater * uOpacity);
  }
`

function curvedSurface(depthAt: (x: number, y: number) => number) {
  const geometry = new THREE.PlaneGeometry(1, 1, 14, 14)
  const positions = geometry.attributes.position
  for (let index = 0; index < positions.count; index++) {
    positions.setZ(index, depthAt(positions.getX(index), positions.getY(index)))
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Adds midground sprites and dappled light to the existing renderer. */
export function createGardenDepthLayer(scene: THREE.Scene, invalidate: () => void, water?: WaterUniforms) {
  let destroyed = false
  type MidgroundAsset = (typeof gardenDepthLayout)[number]['asset']
  const ready = new Set<MidgroundAsset>()
  const textures = new Map<MidgroundAsset, THREE.Texture>()
  const loader = new THREE.TextureLoader()
  for (const asset of new Set(gardenDepthLayout.map(item => item.asset))) {
    const texture = loader.load(depthAssets[asset].url, () => {
      if (destroyed) return
      ready.add(asset)
      invalidate()
    }, undefined, () => { /* Failed sprites remain hidden. */ })
    texture.colorSpace = THREE.SRGBColorSpace
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.magFilter = THREE.LinearFilter
    textures.set(asset, texture)
  }
  const plane = new THREE.PlaneGeometry(1, 1)
  const cup = curvedSurface((x, y) => .42 * (x * x + .85 * y * y))
  const leaf = curvedSurface((x, y) => .36 * (.65 * Math.sin(x * Math.PI) * x * x - y * y + .60 * x * y))
  const resolution = new THREE.Vector2(1, 1)
  const waterUniforms = water ?? {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(.5, .5) },
    uPointerPower: { value: 0 },
    uTrailField: { value: null },
    uTrailDisplacement: { value: 0 },
    uReducedMotion: { value: 0 },
  }
  const common = {
    uResolution: { value: resolution },
    uTime: waterUniforms.uTime,
    uReducedMotion: waterUniforms.uReducedMotion,
  }
  const meshes: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = []
  const addPlane = (geometry: THREE.PlaneGeometry, renderOrder: number, fragmentShader: string,
    uniforms: Record<string, THREE.IUniform>, surfaceVertexShader = vertexShader) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: surfaceVertexShader,
      fragmentShader,
      uniforms: { ...common, uOpacity: { value: 0 }, ...uniforms },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.renderOrder = renderOrder
    mesh.visible = false
    meshes.push(mesh)
    scene.add(mesh)
    return mesh
  }

  const flowers = gardenDepthLayout.map((item, index) => addPlane(
    item.asset.startsWith('flower') ? cup : leaf, index + 1, flowerFragmentShader, {
      uTexture: { value: textures.get(item.asset) },
      uBrightness: { value: item.brightness },
      uTintStrength: { value: item.tintStrength },
      uBaseAlpha: { value: item.baseAlpha },
      uShadowStrength: { value: item.shadowStrength },
      uGhostStrength: { value: item.ghostStrength },
      uRippleCoupling: { value: item.rippleCoupling },
      uPad: { value: spritePad },
      uWarpLimit: { value: warpLimit },
      uPointer: waterUniforms.uPointer,
      uPointerTarget: waterUniforms.uPointerTarget ?? waterUniforms.uPointer,
      uPointerPower: waterUniforms.uPointerPower,
      uTrailField: waterUniforms.uTrailField,
      uTrailDisplacement: waterUniforms.uTrailDisplacement,
    }, flowerVertexShader))
  const lights = addPlane(plane, 15, lightFragmentShader, {
    uTopPhase: { value: gardenCanopyLayout[0].breezePhase },
    uBottomPhase: { value: gardenCanopyLayout[1].breezePhase },
  })
  const update = (width: number, height: number, depth: DepthProgress, pointer: DepthPointer, pixelRatio = 1, waterPan = 0) => {
    const { foregroundOpacity: opacity, dolly, pointerStrength } = depth
    resolution.set(Math.floor(width * pixelRatio), Math.floor(height * pixelRatio))
    const small = width < 700
    const motion = waterUniforms.uReducedMotion.value === 0
    const time = waterUniforms.uTime.value
    const { z: homeZ, fov } = gardenDepthCamera
    const pixelToWorld = pixelsToWorld(1, 1, fov, height)
    const worldAt = (z: number) => (homeZ - z) * pixelToWorld
    const hoverTilt = (.64 - .46 * dolly) * viewportStrength(width, height) * pointerStrength
    for (const mesh of meshes) {
      mesh.visible = opacity > 0
      mesh.material.uniforms.uOpacity.value = opacity
    }
    if (opacity <= 0) return

    const scroll = motion ? dolly : 0
    const arc = Math.sin(Math.PI * scroll)
    flowers.forEach((mesh, index) => {
      const item = gardenDepthLayout[index], asset = depthAssets[item.asset]
      mesh.visible = ready.has(item.asset) && (!small || !!item.mobile)
      const { x, y } = small && item.mobile ? item.mobile : item
      const scale = worldAt(item.z)
      const phase = time * 2 * Math.PI / item.floatPeriod + item.floatPhase
      const floatY = motion ? Math.sin(phase) * item.floatAmplitude : 0
      const driftStrength = .72 + .40 * (item.z - 1.6) / (3.2 - 1.6)
      // A positive crop pan moves the water artwork left. Follow a fraction of
      // that travel, with a shallower rising arc that varies by depth.
      const driftX = motion ? -width * (.20 * waterPan + .012 * arc) * driftStrength : 0
      const driftY = height * (.052 * scroll + .014 * arc) * driftStrength
      mesh.position.set(((x - .5) * width + driftX) * scale, ((.5 - y) * height + floatY + driftY) * scale, item.z)
      const tiltX = motion ? pointer.y * hoverTilt - .11 * scroll : 0
      const tiltY = motion ? -pointer.x * hoverTilt + .13 * scroll : 0
      const currentPhase = .50 * time + item.floatPhase + Math.PI * scroll
      const roll = motion ? Math.cos(phase) * item.floatRotation + .18 * scroll * Math.sin(currentPhase) : 0
      mesh.rotation.set(tiltX, tiltY, item.rotation + roll)
      const breathing = 1 + .06 * scroll * Math.cos(currentPhase)
      const pixels = item.width * Math.min(1, width / 1000) * spritePad * breathing
      mesh.scale.set(pixels * scale, pixels * asset.height / asset.width * scale, pixels * scale)
    })

    const lightScale = worldAt(gardenLightDepth)
    lights.position.z = gardenLightDepth
    lights.scale.set(width * lightScale * lightOverscan, height * lightScale * lightOverscan, 1)
  }

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    meshes.forEach(mesh => { scene.remove(mesh); mesh.material.dispose() })
    plane.dispose()
    cup.dispose()
    leaf.dispose()
    textures.forEach(texture => texture.dispose())
  }
  return { update, destroy }
}

/** Composites three transparent canopy images above the reading content. */
export function createGardenCanopyLayer(host: HTMLElement) {
  const overlay = host.ownerDocument.createElement('div')
  overlay.className = 'garden-canopy'
  overlay.setAttribute('aria-hidden', 'true')
  const canopies = gardenCanopyLayout.map(item => {
    const element = host.ownerDocument.createElement('div')
    element.className = 'garden-canopy__artwork'
    element.dataset.canopy = item.asset
    element.style.setProperty('--canopy-artwork', `url("${depthAssets[item.asset].url}")`)
    element.style.opacity = String(item.opacity)
    // Mirror the root-side edges to keep the original corner crop covered.
    for (const [x, y] of [[0, 0], [item.corner, 0], [0, -item.corner], [item.corner, -item.corner]]) {
      const tile = host.ownerDocument.createElement('div')
      tile.className = 'garden-canopy__tile'
      if (x || y) tile.style.transform = `translate(${x * 100}%, ${y * 100}%) scale(${x ? -1 : 1}, ${y ? -1 : 1})`
      element.appendChild(tile)
    }
    overlay.appendChild(element)
    return { item, element, width: 0, height: 0 }
  })
  host.appendChild(overlay)

  const pose = new THREE.Object3D()
  const cornerOffset = new THREE.Vector3()
  const toViewport = new THREE.Matrix4()
  const viewProjection = new THREE.Matrix4()
  const transform = new THREE.Matrix4()
  const screenOffset = new THREE.Matrix4()
  let lastWidth = 0, lastHeight = 0

  const update = (camera: THREE.PerspectiveCamera, width: number, height: number, depth: DepthProgress, time: number, reduced: boolean) => {
    const opacity = String(depth.foregroundOpacity)
    if (overlay.style.opacity !== opacity) overlay.style.opacity = opacity
    if (depth.foregroundOpacity <= 0) return

    if (width !== lastWidth || height !== lastHeight) {
      lastWidth = width
      lastHeight = height
      // Convert clip coordinates to viewport pixels and discard clip-space Z.
      toViewport.set(
        width / 2, 0, 0, width / 2,
        0, -height / 2, 0, height / 2,
        0, 0, 0, 0,
        0, 0, 0, 1,
      )
      for (const canopy of canopies) {
        const { item, element } = canopy
        const { width: imageWidth, height: imageHeight } = depthAssets[item.asset]
        const aspect = imageWidth / imageHeight
        canopy.width = Math.min(width * (width < 700 ? item.mobileWidth : item.width), height * item.maxHeight * aspect)
        canopy.height = canopy.width / aspect
        element.style.width = `${canopy.width}px`
        element.style.height = `${canopy.height}px`
        const extendX = Math.min(width * canopyEdgeExtension, canopy.width)
        const extendY = Math.min(height * canopyEdgeExtension, canopy.height)
        element.style.clipPath = item.corner > 0
          ? `inset(${-extendY}px ${-extendX}px 0 0)`
          : `inset(0 0 ${-extendY}px ${-extendX}px)`
      }
    }

    viewProjection.copy(toViewport).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
    for (const { item, element, width: artworkWidth, height: artworkHeight } of canopies) {
      const scale = pixelsToWorld(1, gardenDepthCamera.z - item.z, camera.fov, height)
      const bleedX = Math.min(width * canopyBleed, artworkWidth / 2)
      const bleedY = Math.min(height * canopyBleed, artworkHeight / 2)
      const sign = item.corner
      const rotation = reduced ? 0 : Math.sin(time * breezeFrequency + item.breezePhase) * item.sway
      pose.rotation.set(0, 0, rotation)
      pose.scale.set(scale, -scale, 1)
      pose.position.set(sign * (width / 2 + bleedX) * scale, sign * (height / 2 + bleedY) * scale, item.z)
      if (sign > 0) pose.position.add(cornerOffset.set(-artworkWidth * scale, 0, 0).applyQuaternion(pose.quaternion))
      else pose.position.add(cornerOffset.set(0, artworkHeight * scale, 0).applyQuaternion(pose.quaternion))
      // Match the camera's scroll transform so only the orbit and breeze move the canopy on screen.
      applyGardenScroll(pose, depth.dolly)
      pose.updateMatrix()
      transform.multiplyMatrices(viewProjection, pose.matrix)
      screenOffset.makeTranslation(item.offsetX ?? 0, item.offsetY ?? 0, 0)
      transform.premultiply(screenOffset)
      transform.elements[10] = 1 // Keep the CSS matrix invertible while rendering the artwork at local Z=0.
      const css = `matrix3d(${transform.elements.join(',')})`
      if (element.style.transform !== css) element.style.transform = css
    }
  }

  return { update, hide: () => { overlay.hidden = true }, destroy: () => overlay.remove() }
}
