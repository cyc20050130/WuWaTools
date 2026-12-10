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

vec2 hash2(vec2 p) {
  return vec2(
    fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123),
    fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453123)
  );
}

float waveCurve(float x, float freq, float speed, float amp, float yOffset, float phase) {
  return yOffset
    + sin(x * freq + u_time * speed + phase) * amp
    + cos(x * (freq * 0.54) - u_time * (speed * 0.68) + phase * 0.7) * (amp * 0.42);
}

float silkRibbon(vec2 uv, float freq, float speed, float amp, float yOffset, float width, float phase) {
  float y = waveCurve(uv.x, freq, speed, amp, yOffset, phase);
  float d = abs(uv.y - y);
  return width / (d + width * 1.48);
}

float starLayer(vec2 aspectUv, float scale, vec2 drift, float threshold, float size) {
  vec2 p = aspectUv * scale + drift * u_time;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 rnd = hash2(cell);
  float active = step(threshold, rnd.x);
  vec2 center = 0.22 + 0.56 * rnd;
  center.x += sin(u_time * (0.45 + rnd.y * 0.6) + rnd.x * 6.2831) * 0.08;
  center.y += cos(u_time * (0.35 + rnd.x * 0.5) + rnd.y * 6.2831) * 0.08;
  float d = length(f - center);
  float twinkle = 0.42 + 0.58 * sin(u_time * (1.1 + rnd.y * 1.9) + rnd.x * 6.2831);
  float core = smoothstep(size, 0.0, d);
  float halo = exp(-d * 18.0) * 0.28;
  return (core + halo) * active * twinkle;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 aspectUv = vec2(uv.x * aspect, uv.y);

  // 三层丝绸频率波（带极轻微色散层次，如透过磨砂玻璃的折射光带）
  float b1Core = silkRibbon(uv, 4.9, 0.38, 0.046, 0.23, 0.0038, 0.0);
  float b1Split = silkRibbon(uv, 4.9, 0.38, 0.046, 0.23 + 0.008, 0.0044, 0.14);

  float b2Core = silkRibbon(uv, 7.2, -0.31, 0.034, 0.27, 0.0030, 1.1);
  float b2Split = silkRibbon(uv, 7.2, -0.31, 0.034, 0.27 - 0.007, 0.0036, 1.26);

  float b3 = silkRibbon(uv, 3.3, 0.22, 0.056, 0.17, 0.0056, 2.4);

  // 极柔和的鼠标漫射氛围微光（无同心圆环）
  vec2 mAspect = vec2(u_mouse.x * aspect, u_mouse.y);
  float md = length(aspectUv - mAspect);
  float softGlow = exp(-md * 2.4) * 0.085;

  // 底部柔光呼吸场
  float floorGlow = smoothstep(0.60, 0.0, uv.y) * 0.11;

  // 两层视差漂浮星尘微粒（随主题主色与辅色柔和呼吸）
  float starNear = starLayer(aspectUv, 13.0, vec2(-0.045, -0.075), 0.90, 0.052);
  float starFar = starLayer(aspectUv, 21.0, vec2(0.025, -0.040), 0.92, 0.046);
  float stars = starNear * 0.58 + starFar * 0.42;

  vec3 pearl = mix(u_accent, vec3(1.0, 0.98, 0.92), 0.45);
  vec3 prism = mix(u_accent, u_secondary, 0.52);

  vec3 col = vec3(0.0);
  col += u_accent * (b1Core * 0.34 + b3 * 0.18 + floorGlow * 1.05 + softGlow * 0.62 + starNear * 0.55);
  col += u_secondary * (b2Core * 0.28 + b1Split * 0.12 + softGlow * 0.42 + starFar * 0.52);
  col += prism * (b2Split * 0.11 + b3 * 0.06);
  col += pearl * (pow(clamp(b1Core, 0.0, 1.0), 2.2) * 0.16 + stars * 0.22);

  float alpha = clamp(
    b1Core * 0.22 + b1Split * 0.07 + b2Core * 0.18 + b2Split * 0.06 + b3 * 0.14 + softGlow + floorGlow + stars * 0.42,
    0.0,
    0.58
  );
  if (u_lightMode > 0.5) {
    alpha *= 0.42;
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
      const acc = styles.getPropertyValue('--solis-accent').trim() || '#e8c77b'
      const sec = styles.getPropertyValue('--solis-secondary').trim() || '#5eead4'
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
