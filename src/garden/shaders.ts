export const vertexShader = /* glsl */ `
  varying vec2 vUv;
  uniform float uOverscan;

  void main() {
    vUv = (uv - 0.5) * uOverscan + 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const scanFieldShader = /* glsl */ `
  float gardenScanField(vec2 uv, vec2 resolution, float time) {
    float scanT = time * 0.081;
    vec2 spot = vec2(0.60 + 0.30 * sin(scanT), 0.50 + 0.32 * cos(scanT * 0.8));
    vec2 delta = (uv - spot) * vec2(resolution.x / max(resolution.y, 1.0), 1.0);
    float glow = 1.0 - smoothstep(0.0, 0.18, length(delta));
    float breathe = 0.5 + 0.5 * sin(time * 0.81);
    return clamp(glow * breathe, 0.0, 1.0);
  }
`

const waterFieldShader = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform vec2 uResolution;
  uniform vec4 uCrop;
  uniform vec2 uPointer;
  uniform vec2 uPointerTarget;
  uniform sampler2D uTrailField;
  uniform float uTrailDisplacement;
  uniform float uTime;
  uniform float uPointerPower;
  uniform float uVelocity;
  uniform float uReducedMotion;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec3 sampleGarden(vec2 uv) {
    return texture2D(uTexture, clamp(uCrop.xy + uv * uCrop.zw, 0.0, 1.0)).rgb;
  }

  float safeZone(vec2 uv) {
    vec2 d = (uv - vec2(0.25, 0.50)) / vec2(0.40, 0.30);
    float ellipse = length(d);
    return mix(0.85, 1.0, smoothstep(0.40, 1.20, ellipse));
  }

  vec2 gardenWarp(vec2 uv, vec2 screenUv, float motion, float safe, float sideWeight,
                  out vec2 waterDrift, out float pointerDistance, out float magnetic) {
    float slowWave = sin(uv.y * 15.0 + uTime * 0.36) * 0.0074;
    float crossWave = cos(uv.x * 12.0 - uv.y * 6.0 - uTime * 0.27) * 0.0052;
    float driftWave = sin((uv.x + uv.y) * 8.0 + uTime * 0.17) * 0.0044;
    // 右侧视觉区波动更明显、左侧文字区弱一些
    waterDrift = vec2(slowWave + crossWave, crossWave * 0.72 + driftWave)
      * motion * mix(0.5, 1.0, sideWeight);

    vec2 pointerDelta = screenUv - uPointer;
    pointerDelta.x *= uResolution.x / max(uResolution.y, 1.0);
    pointerDistance = length(pointerDelta);
    // 第三层（hover）：范围缩到约 45%，去掉旋涡，只保留柔和凹陷 + 轻微折射
    float field = 1.0 - smoothstep(0.016, 0.108, pointerDistance);
    magnetic = field * uPointerPower * safe * motion;
    vec2 direction = normalize(pointerDelta + vec2(0.0001));
    // 向指针轻微下陷（凹陷），不做切向旋转
    vec2 magneticWarp = direction * -0.020 * magnetic;

    vec2 targetDelta = uPointerTarget - uPointer;
    magneticWarp += targetDelta * field * 0.045 * safe * motion;

    // One filtered lookup replaces the per-pixel segment loop. The persistent
    // wake moves the image, mosaic and film together.
    vec2 trailWarp = (texture2D(uTrailField, screenUv).rg * 255.0 - 128.0) / 127.0;
    trailWarp *= uTrailDisplacement;
    trailWarp.x /= uResolution.x / max(uResolution.y, 1.0);
    // Preserve the current pointer's field exactly at its centre.
    float centreProtection = mix(1.0, smoothstep(0.06, 0.15, pointerDistance), uPointerPower);
    magneticWarp += trailWarp * centreProtection * safe * motion;

    // The pointer and trail live in screen space. Convert their displacement
    // into surface UVs so both 3D planes still warp under the cursor.
    vec2 pixels = magneticWarp * uResolution;
    return dFdx(uv) * pixels.x + dFdy(uv) * pixels.y + waterDrift * field * 0.6 * motion;
  }

  vec2 gardenGrid(vec2 gridUv, out float rowBand) {
    rowBand = floor(gridUv.y * 11.0);
    return vec2(mix(18.0, 24.0, hash21(vec2(rowBand, 8.3))), 11.0);
  }
`

const waterFieldSetup = /* glsl */ `
    vec2 uv = vUv;
    vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    float motion = 1.0 - uReducedMotion;
    float safe = safeZone(uv);
    float sideWeight = smoothstep(0.30, 0.62, uv.x);
    vec2 waterDrift;
    float pointerDistance;
    float magnetic;
    vec2 magneticWarp = gardenWarp(uv, screenUv, motion, safe, sideWeight, waterDrift, pointerDistance, magnetic);
    vec2 gridUv = uv + magneticWarp;
    float rowBand;
    vec2 grid = gardenGrid(gridUv, rowBand);
    vec2 cell = floor(gridUv * grid);
`

export const fragmentShader = /* glsl */ `
  ${waterFieldShader}

  void main() {
    ${waterFieldSetup}
    vec2 warpedUv = uv + waterDrift + magneticWarp;
    float cellSeed = hash21(cell + rowBand);

    vec2 cellCenter = (cell + 0.5) / grid;
    float cellScale = mix(0.72, 0.92, hash21(cell + 3.4));
    vec2 mosaicUv = mix(warpedUv, cellCenter + (gridUv - cellCenter) * cellScale, 0.74);
    // 降低马赛克占比，让背景图成为主角，数字膜退为第二层
    float mosaicAmount = mix(0.34, 0.50, hash21(cell + 9.1));
    mosaicAmount += magnetic * 0.12;
    mosaicAmount *= mix(0.42, 1.0, safe);

    vec3 base = sampleGarden(warpedUv);
    vec3 tile = sampleGarden(mosaicUv);

    float exposure = mix(0.94, 1.06, hash21(cell + 21.7));
    tile *= exposure;
    tile.b += (cellSeed - 0.5) * 0.06;
    tile.g += (0.5 - cellSeed) * 0.035;

    vec3 color = mix(base, tile, mosaicAmount);

    float vignette = 1.0 - smoothstep(0.18, 0.92, length((uv - 0.5) * vec2(0.92, 0.72)));
    color *= mix(0.93, 1.04, vignette);

    // 亮度呼吸：右侧更明显、左侧文字区更弱，慢而柔
    color *= 1.0 + (0.03 + 0.05 * sideWeight) * sin(uTime * 0.32) * motion;

    // 左侧只做极轻压暗（避免死黑）；标题背后的更暗交给 CSS 径向暗场，边角/底部保留原背景
    color *= mix(0.91, 1.0, sideWeight);

    // Preserve the water texture in the lower-left shadows before adding cyan backlight.
    float revealLowerLeft = (1.0 - smoothstep(0.04, 0.46, uv.y)) * (1.0 - smoothstep(0.26, 0.58, uv.x));
    color = mix(color, pow(max(color, 0.0), vec3(0.55)), revealLowerLeft * 0.82);

    float cornerLight = (1.0 - smoothstep(0.06, 0.34, uv.x))
      * (1.0 - smoothstep(0.025, 0.30, uv.y));
    color += vec3(0.05, 0.19, 0.16) * cornerLight * 0.26;

    float grain = hash21(gl_FragCoord.xy + floor(uTime * 12.0)) - 0.5;
    color += grain * 0.018;

    gl_FragColor = vec4(color, 1.0);
  }
`

export const gridOverlayFragmentShader = /* glsl */ `
  ${waterFieldShader}
  ${scanFieldShader}

  void main() {
    ${waterFieldSetup}
    // 第二层：网格线（与马赛克 cell 对齐，细、低对比，左弱右中、hover 略增）
    vec2 within = fract(gridUv * grid);
    float edgeDistance = min(min(within.x, 1.0 - within.x), min(within.y, 1.0 - within.y));
    float lineWidth = 0.013 + magnetic * 0.02;
    float gridLine = 1.0 - smoothstep(0.0, lineWidth, edgeDistance);
    // 让部分 cell 的线缺失/减弱，打破均匀坐标纸感
    float lineVar = smoothstep(0.18, 0.85, hash21(cell + 2.3));
    float halo = 1.0 - smoothstep(0.036, 0.153, pointerDistance);
    float highlight = halo * uPointerPower * motion;
    vec3 lineColor = mix(vec3(0.50, 0.68, 0.62), vec3(0.70, 0.88, 0.80), highlight);
    float lineSide = mix(0.40, 0.85, sideWeight) + highlight * 0.4;
    float lineStrength = mix(0.20, 0.42, highlight) * lineSide;
    float lineAlpha = gridLine * lineStrength * lineVar * mix(0.5, 1.0, safe);

    // 点缀：湿润玻璃 / 数据遮罩块（贴合单个 cell、约 7%、冷青绿偏白为主少量黑、留出边线不漂浮、左侧基本不出现、不闪烁）
    float maskOn = step(0.93, hash21(cell + 17.3));
    float maskBreath = 0.85 + 0.15 * sin(uTime * 0.25 + hash21(cell + 41.9) * 6.2831);
    float isWhite = step(0.22, hash21(cell + 4.4));
    float maskA = mix(mix(0.07, 0.15, hash21(cell + 8.8)), mix(0.08, 0.2, hash21(cell + 5.5)), isWhite);
    vec3 maskColor = mix(vec3(0.02, 0.10, 0.08), vec3(0.78, 0.97, 0.90), isWhite);
    // 乘 (1 - gridLine) 让遮罩落在 cell 内部、保留四周网格边，不再像漂浮方块
    float maskAlpha = maskA * maskOn * maskBreath * sideWeight * mix(0.16, 1.0, safe) * (1.0 - gridLine * 0.7);


    // 区域扫光：柔和椭圆光斑缓慢游走，照亮其覆盖内的线条（中心亮、边缘渐隐），像光掠过湿润数字膜
    // 任意时刻只出现一块扫光：单个柔和椭圆光斑缓慢游走 + 明灭（速度再 ×1.5）
    float scanField = gardenScanField(gridUv, uResolution, uTime);
    float scanSide = mix(0.3, 1.0, sideWeight) + halo * uPointerPower * 0.4;
    vec3 scanColor = vec3(0.70, 1.0, 0.90);
    float scanLight = scanField * (gridLine * 0.7 + 0.02) * scanSide * motion;

    // Composite line and glass, then carry the scan's added light in straight alpha.
    float lineWeight = lineAlpha * (1.0 - maskAlpha);
    vec3 premultiplied = lineColor * lineWeight + maskColor * maskAlpha + scanColor * scanLight;
    float alpha = min(1.0, max(lineWeight + maskAlpha, max(premultiplied.r, max(premultiplied.g, premultiplied.b))));
    gl_FragColor = vec4(premultiplied / max(alpha, 0.0001), alpha);
  }
`
