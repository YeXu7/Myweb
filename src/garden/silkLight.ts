import { silkBackgroundFragment } from './paperGalleryShaders'

const vertexSource = /* glsl */ `
  attribute vec2 aPosition;
  void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }
`

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
  gl.deleteShader(shader)
  return null
}

export function createSilkLight(canvas: HTMLCanvasElement) {
  if (typeof WebGLRenderingContext === 'undefined') return null
  let gl: WebGLRenderingContext | null
  try {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false })
  } catch {
    return null
  }
  if (!gl || gl.isContextLost()) return null

  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, silkBackgroundFragment)
  const program = vertex && fragment ? gl.createProgram() : null
  if (program && vertex && fragment) {
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    gl.detachShader(program, vertex)
    gl.detachShader(program, fragment)
  }
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!program) return null
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }

  const triangle = gl.createBuffer()
  if (!triangle) {
    gl.deleteProgram(program)
    return null
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'aPosition')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
  const resolution = gl.getUniformLocation(program, 'uResolution')
  const time = gl.getUniformLocation(program, 'uTime')

  return {
    draw(seconds: number, width: number, height: number) {
      // The broad, soft bands do not need a full-device-pixel backing buffer.
      const scale = Math.min(1, 640 / Math.max(width, height))
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      gl.viewport(0, 0, w, h)
      gl.uniform2f(resolution, w, h)
      gl.uniform1f(time, seconds)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    destroy() {
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.disableVertexAttribArray(position)
      gl.bindBuffer(gl.ARRAY_BUFFER, null)
      gl.useProgram(null)
      gl.deleteBuffer(triangle)
      gl.deleteProgram(program)
      // Drop the backing buffer as well, while allowing the same canvas to resume.
      canvas.width = canvas.height = 1
    },
  }
}

export function observeSilkLight(canvas: HTMLCanvasElement, {
  target = canvas, root = null,
}: { target?: HTMLElement; root?: HTMLElement | null } = {}) {
  if (typeof WebGLRenderingContext === 'undefined') return
  const canObserve = typeof IntersectionObserver !== 'undefined'
  if (!canObserve && target !== canvas) return

  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  let visible = !canObserve
  let light: ReturnType<typeof createSilkLight> | undefined
  let frame = 0
  let elapsed = 0
  let lastFrame: number | undefined
  let stillSize: string | undefined
  let disposed = false

  const canPaint = () => !disposed && visible && !document.hidden && !target.hasAttribute('data-scroll-hidden')
  const stop = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    lastFrame = undefined
  }
  const step = (now: number) => {
    frame = 0
    if (!light || !canPaint() || motion?.matches) {
      stop()
      return
    }
    if (lastFrame !== undefined) elapsed += now - lastFrame
    lastFrame = now
    light.draw(elapsed / 1000, canvas.clientWidth, canvas.clientHeight)
    frame = requestAnimationFrame(step)
  }
  const sync = () => {
    if (!canPaint()) {
      stop()
      return
    }
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    if (light === undefined) light = createSilkLight(canvas)
    if (!light) return
    if (motion?.matches) {
      stop()
      const size = `${width}x${height}`
      if (stillSize !== size) {
        light.draw(0, width, height)
        stillSize = size
      }
    } else if (!frame) {
      stillSize = undefined
      frame = requestAnimationFrame(step)
    }
  }
  const lost = (event: Event) => {
    event.preventDefault()
    stop()
    light = null
    stillSize = undefined
  }
  const restored = () => {
    light = undefined
    sync()
  }
  const intersection = canObserve ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  }, { root }) : undefined
  const changes = target !== canvas ? new MutationObserver(sync) : undefined
  const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(sync)
  intersection?.observe(target)
  changes?.observe(target, { attributes: true, attributeFilter: ['data-scroll-hidden'] })
  resize?.observe(canvas)
  if (!resize) window.addEventListener('resize', sync)
  document.addEventListener('visibilitychange', sync)
  motion?.addEventListener('change', sync)
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)
  sync()

  return () => {
    disposed = true
    stop()
    intersection?.disconnect()
    changes?.disconnect()
    resize?.disconnect()
    if (!resize) window.removeEventListener('resize', sync)
    document.removeEventListener('visibilitychange', sync)
    motion?.removeEventListener('change', sync)
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', restored)
    light?.destroy()
  }
}
