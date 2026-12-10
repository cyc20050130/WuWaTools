import { useEffect, useRef, useState } from 'react'
import type { MotionQuality, ThemeId } from '@shared/types/domain'
import { ResonanceWaveformCanvas } from './ResonanceWaveformCanvas'

interface ResonanceShaderCanvasProps {
  quality: MotionQuality
  enabled: boolean
  themeId: ThemeId
  customAccent: string | null
}

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

const FRAGMENT_SHADER_SRC = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec3 u_accent;
uniform vec3 u_secondary;
uniform float u_lightMode;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float waveBand(vec2 uv, float freq, float speed, float amp, float yOffset, float width) {
  float y = yOffset
    + sin(uv.x * freq + u_time * speed) * amp
    + cos(uv.x * (freq * 0.52) - u_time * (speed * 0.7)) * (amp * 0.45);
  float d = abs(uv.y - y);
  return width / (d + width * 1.45);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  vec2 aspectUv = vec2(uv.x * (u_res.x / max(u_res.y, 1.0)), uv.y);

  // 三层柔和 Solis 频率丝带（无刺眼波纹）
  float b1 = waveBand(uv, 5.2, 0.45, 0.048, 0.22, 0.0042);
  float b2 = waveBand(uv, 7.6, -0.36, 0.036, 0.26, 0.0032);
  float b3 = waveBand(uv, 3.6, 0.26, 0.058, 0.18, 0.0055);

  // 极柔和的鼠标漫射氛围微光（无同心圆环）
  vec2 mAspect = vec2(u_mouse.x * (u_res.x / max(u_res.y, 1.0)), u_mouse.y);
  float md = length(aspectUv - mAspect);
  float softGlow = exp(-md * 2.6) * 0.09;

  // 底部柔光呼吸场
  float floorGlow = smoothstep(0.58, 0.0, uv.y) * 0.12;

  // 极细微星尘点缀
  vec2 cell = floor(aspectUv * 18.0);
  vec2 f = fract(aspectUv * 18.0) - 0.5;
  float rnd = hash(cell);
  float twinkle = 0.5 + 0.5 * sin(u_time * (1.0 + rnd * 2.0) + rnd * 6.283);
  float star = smoothstep(0.055, 0.0, length(f)) * step(0.93, rnd) * twinkle * 0.45;

  vec3 col = vec3(0.0);
  col += u_accent * (b1 * 0.36 + b3 * 0.18 + floorGlow * 1.1 + softGlow * 0.65 + star * 0.65);
  col += u_secondary * (b2 * 0.30 + softGlow * 0.45 + star * 0.45);

  float alpha = clamp((b1 * 0.24 + b2 * 0.20 + b3 * 0.15 + softGlow + floorGlow + star * 0.45), 0.0, 0.58);
  if (u_lightMode > 0.5) {
    alpha *= 0.45;
  }

  gl_FragColor = vec4(col, alpha);
}
`

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '')
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255
    const g = parseInt(clean[1] + clean[1], 16) / 255
    const b = parseInt(clean[2] + clean[2], 16) / 255
    return [r || 0.92, g || 0.7, b || 0.03]
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255
    const g = parseInt(clean.slice(2, 4), 16) / 255
    const b = parseInt(clean.slice(4, 6), 16) / 255
    return [r, g, b]
  }
  return [0.92, 0.7, 0.03]
}

/**
 * WebGL GLSL 频率共振着色器背景层
 * - 100% GPU 片元渲染，单全屏三角形零顶点开销
 * - 支持鼠标磁性频谱涟漪、7 套皮肤/自定义强调色实时响应、后台休眠零耗电
 * - 在 WebGL 不可用或非「极致」模式时自动无缝回退至 Canvas 2D
 */
export function ResonanceShaderCanvas({
  quality,
  enabled,
  themeId,
  customAccent
}: ResonanceShaderCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)

  const shouldUseWebGL = enabled && quality === 'ultra' && !webglFailed

  useEffect(() => {
    if (!shouldUseWebGL) return
    const canvas = canvasRef.current
    if (!canvas) return

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    })

    if (!gl) {
      setWebglFailed(true)
      return
    }

    const compile = (type: number, source: string) => {
      const sh = gl.createShader(type)
      if (!sh) return null
      gl.shaderSource(sh, source)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh)
        return null
      }
      return sh
    }

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER_SRC)
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC)
    if (!vs || !fs) {
      setWebglFailed(true)
      return
    }

    const program = gl.createProgram()
    if (!program) {
      setWebglFailed(true)
      return
    }
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setWebglFailed(true)
      return
    }

    gl.useProgram(program)

    // 单个覆盖 NDC 的全屏三角形（仅 3 顶点，极致性能）
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const posLoc = gl.getAttribLocation(program, 'a_pos')
    gl.enableVertexAttribArray(posLoc)
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

    const uRes = gl.getUniformLocation(program, 'u_res')
    const uTime = gl.getUniformLocation(program, 'u_time')
    const uMouse = gl.getUniformLocation(program, 'u_mouse')
    const uAccent = gl.getUniformLocation(program, 'u_accent')
    const uSecondary = gl.getUniformLocation(program, 'u_secondary')
    const uLightMode = gl.getUniformLocation(program, 'u_lightMode')

    const readThemeColors = () => {
      const styles = getComputedStyle(document.documentElement)
      const acc = styles.getPropertyValue('--solis-accent').trim() || '#eab308'
      const sec = styles.getPropertyValue('--solis-secondary').trim() || '#2dd4bf'
      return {
        accent: hexToRgbNorm(acc),
        secondary: hexToRgbNorm(sec),
        light: document.documentElement.getAttribute('data-theme') === 'daybreak-light' ? 1 : 0
      }
    }

    let colors = readThemeColors()
    const targetMouse = { x: 0.5, y: 0.25 }
    const smoothMouse = { x: 0.5, y: 0.25 }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.floor(window.innerWidth * dpr)
      canvas.height = Math.floor(window.innerHeight * dpr)
      canvas.style.width = `${window.innerWidth}px`
      canvas.style.height = `${window.innerHeight}px`
      gl.viewport(0, 0, canvas.width, canvas.height)
    }

    const onMouseMove = (e: MouseEvent) => {
      targetMouse.x = e.clientX / Math.max(window.innerWidth, 1)
      targetMouse.y = 1 - e.clientY / Math.max(window.innerHeight, 1)
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('mousemove', onMouseMove, { passive: true })

    let rafId = 0
    let paused = document.hidden
    const startMs = performance.now()

    const onVisibility = () => {
      paused = document.hidden
      if (!paused && !rafId) {
        rafId = requestAnimationFrame(render)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    // 每次主题变量变化时同步一次色值
    colors = readThemeColors()

    const render = (now: number) => {
      if (paused) {
        rafId = 0
        return
      }
      smoothMouse.x += (targetMouse.x - smoothMouse.x) * 0.08
      smoothMouse.y += (targetMouse.y - smoothMouse.y) * 0.08

      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)

      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uTime, (now - startMs) * 0.001)
      gl.uniform2f(uMouse, smoothMouse.x, smoothMouse.y)
      gl.uniform3f(uAccent, colors.accent[0], colors.accent[1], colors.accent[2])
      gl.uniform3f(uSecondary, colors.secondary[0], colors.secondary[1], colors.secondary[2])
      gl.uniform1f(uLightMode, colors.light)

      gl.drawArrays(gl.TRIANGLES, 0, 3)
      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('visibilitychange', onVisibility)
      gl.deleteBuffer(buf)
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    }
  }, [shouldUseWebGL, themeId, customAccent])

  if (!shouldUseWebGL) {
    return <ResonanceWaveformCanvas quality={quality} />
  }

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0"
      aria-hidden="true"
    />
  )
}
