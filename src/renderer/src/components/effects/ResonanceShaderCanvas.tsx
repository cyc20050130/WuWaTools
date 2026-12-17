import { useEffect, useRef, useState } from 'react'
import type { MotionQuality, ThemeId } from '@shared/types/domain'

interface ResonanceShaderCanvasProps {
  quality: MotionQuality
  enabled: boolean
  themeId: ThemeId
  customAccent: string | null
}

const VS = `attribute vec2 a_pos;void main(){gl_Position=vec4(a_pos,0.0,1.0);}`

const FS = `precision mediump float;
uniform vec2 u_res, u_mouse;
uniform float u_time, u_lightMode;
uniform vec3 u_element, u_jade;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 hash2(vec2 p) {
  return vec2(
    fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453),
    fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453)
  );
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float freqBand(vec2 uv, float y0, float freq, float speed, float amp, float width, float phase) {
  float env = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x);
  float carrier = sin(uv.x * freq + u_time * speed + phase) * amp;
  float harmonic = sin(uv.x * freq * 2.35 - u_time * speed * 1.45 + phase * 1.3) * amp * 0.34;
  float ripple = cos(uv.x * freq * 5.2 + u_time * speed * 2.1) * amp * 0.11 * env;
  float y = y0 + (carrier + harmonic + ripple) * (0.45 + 0.55 * env);
  float dist = abs(uv.y - y);
  return (width / (dist + width * 1.35)) * (0.35 + 0.65 * env);
}

float inkMotes(vec2 auv, float sc, vec2 drift, float thresh, float sz) {
  vec2 p = auv * sc + drift * u_time;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 r = hash2(cell);
  vec2 c = 0.22 + 0.56 * r + vec2(sin(u_time * 0.35 + r.x * 6.2831), cos(u_time * 0.28 + r.y * 6.2831)) * 0.07;
  float d = length(f - c);
  float tw = 0.4 + 0.6 * sin(u_time * (0.9 + r.y * 1.4) + r.x * 6.2831);
  return smoothstep(sz, 0.0, d) * step(thresh, r.x) * tw;
}

void main() {
  vec2 safeRes = max(u_res, vec2(1.0));
  vec2 uv = gl_FragCoord.xy / safeRes;
  float asp = safeRes.x / safeRes.y;
  vec2 auv = vec2(uv.x * asp, uv.y);

  // Subtle parallax drift for ink-wash clouds
  vec2 par = (u_mouse - 0.5) * 0.04;
  float t = u_time * 0.055;

  // Domain-warped ink-wash diffusion clouds
  vec2 q = vec2(
    fbm(auv * 1.15 + vec2(t * 0.9, -t * 0.35) + par),
    fbm(auv * 1.15 + vec2(-t * 0.55, t * 0.42) + vec2(4.2, 1.8))
  );
  float cloud = fbm(auv * 1.45 + q * 1.35 + vec2(t * 0.4, 0.0));
  float mist = smoothstep(0.32, 0.82, cloud);
  float ridge = smoothstep(0.48, 0.72, cloud) * (1.0 - smoothstep(0.72, 0.94, cloud));

  // Soft ink-wash vignette & bottom atmospheric settle
  float inkWash = mist * (0.34 + 0.38 * smoothstep(0.88, 0.12, uv.y));
  float floorVeil = smoothstep(0.46, 0.0, uv.y) * 0.14;

  // Thin glowing frequency / Tacet waveform band
  float wMain = freqBand(uv, 0.21, 5.4, 0.42, 0.036, 0.0024, 0.0);
  float wGhost = freqBand(uv, 0.228, 7.6, -0.34, 0.024, 0.0020, 1.45);
  float wSub = freqBand(uv, 0.182, 3.6, 0.24, 0.044, 0.0038, 2.7);
  float axisLine = (0.00055 / (abs(uv.y - 0.21) + 0.0018)) * smoothstep(0.0, 0.22, uv.x) * smoothstep(1.0, 0.78, uv.x) * 0.36;

  // Sparse mineral ink motes
  float motes = inkMotes(auv, 14.0, vec2(-0.032, -0.052), 0.925, 0.044) * 0.55;

  vec3 inkMistCol = mix(vec3(0.09, 0.13, 0.18), u_element * 0.62, 0.34);
  vec3 paperWarm = vec3(0.95, 0.92, 0.85);

  vec3 col =
    inkMistCol * (inkWash * 0.46 + floorVeil * 0.85)
    + u_element * (ridge * 0.18 + wMain * 0.42 + wSub * 0.16 + axisLine * 0.45 + motes * 0.55)
    + u_jade * (wGhost * 0.24 + ridge * 0.08 + motes * 0.25)
    + mix(u_element, paperWarm, 0.55) * (pow(clamp(wMain, 0.0, 1.0), 2.4) * 0.24);

  float alpha = clamp(
    inkWash * 0.26 + ridge * 0.12 + floorVeil + wMain * 0.28 + wGhost * 0.14 + wSub * 0.10 + axisLine * 0.14 + motes * 0.28,
    0.0,
    0.54
  );

  if (u_lightMode > 0.5) {
    float la = alpha * 0.34;
    gl_FragColor = vec4(col * 0.38, la);
  } else {
    gl_FragColor = vec4(col, alpha);
  }
}`

function parseCssColorToRgb(raw: string): [number, number, number] {
  const s = raw.trim()
  if (s.startsWith('#')) {
    const c = s.slice(1)
    if (c.length === 3) {
      return [
        parseInt(c[0] + c[0], 16) / 255,
        parseInt(c[1] + c[1], 16) / 255,
        parseInt(c[2] + c[2], 16) / 255
      ]
    }
    if (c.length === 6) {
      return [
        parseInt(c.slice(0, 2), 16) / 255,
        parseInt(c.slice(2, 4), 16) / 255,
        parseInt(c.slice(4, 6), 16) / 255
      ]
    }
  }
  const m = s.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (m) {
    return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255]
  }
  return [0.91, 0.78, 0.48]
}

function readThemeColors(customAccent: string | null) {
  const st = getComputedStyle(document.documentElement)
  const elHex =
    (customAccent && customAccent.trim()) ||
    st.getPropertyValue('--ww-element').trim() ||
    st.getPropertyValue('--solis-accent').trim() ||
    '#e8c77b'
  const jadeHex = st.getPropertyValue('--ww-jade').trim() || '#5eead4'
  const isLight = document.documentElement.getAttribute('data-theme') === 'daybreak-light'
  return {
    elHex,
    jadeHex,
    elRgb: parseCssColorToRgb(elHex),
    jadeRgb: parseCssColorToRgb(jadeHex),
    isLight
  }
}

function useSystemReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    typeof window !== 'undefined' ? (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) : false
  )

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches)
    setReduced(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  return reduced
}

function FallbackInkWaveCanvas({
  quality,
  themeId,
  customAccent,
  systemReduced
}: {
  quality: MotionQuality
  themeId: ThemeId
  customAccent: string | null
  systemReduced: boolean
}) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const accentRef = useRef<string | null>(customAccent)
  accentRef.current = customAccent

  useEffect(() => {
    const c = ref.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return

    let colors = readThemeColors(accentRef.current)
    const staticOnly = quality === 'reduced' || systemReduced
    let t = 0
    let raf = 0
    let paused = document.hidden

    const draw = () => {
      const w = Math.max(1, window.innerWidth)
      const h = Math.max(1, window.innerHeight)
      const alphaScale = colors.isLight ? 0.34 : 1
      ctx.clearRect(0, 0, w, h)

      // Drifting ink-wash clouds
      const drift1 = Math.sin(t * 0.004) * w * 0.06
      const drift2 = Math.cos(t * 0.0032) * w * 0.05
      const [er, eg, eb] = colors.elRgb.map((v) => Math.round(v * 255))

      const g1 = ctx.createRadialGradient(w * 0.24 + drift1, h * 0.28, 10, w * 0.24 + drift1, h * 0.28, w * 0.44)
      g1.addColorStop(0, `rgba(${er}, ${eg}, ${eb}, ${0.095 * alphaScale})`)
      g1.addColorStop(0.55, `rgba(22, 32, 46, ${0.14 * alphaScale})`)
      g1.addColorStop(1, 'rgba(7, 9, 12, 0)')
      ctx.fillStyle = g1
      ctx.fillRect(0, 0, w, h)

      const g2 = ctx.createRadialGradient(w * 0.78 + drift2, h * 0.72, 10, w * 0.78 + drift2, h * 0.72, w * 0.42)
      g2.addColorStop(0, `rgba(${er}, ${eg}, ${eb}, ${0.075 * alphaScale})`)
      g2.addColorStop(0.6, `rgba(94, 234, 212, ${0.032 * alphaScale})`)
      g2.addColorStop(1, 'rgba(7, 9, 12, 0)')
      ctx.fillStyle = g2
      ctx.fillRect(0, 0, w, h)

      // Hairline frequency axis
      const baseY = h * 0.79
      const axisGrad = ctx.createLinearGradient(0, baseY, w, baseY)
      axisGrad.addColorStop(0, 'rgba(236, 230, 216, 0)')
      axisGrad.addColorStop(0.5, `rgba(${er}, ${eg}, ${eb}, ${0.18 * alphaScale})`)
      axisGrad.addColorStop(1, 'rgba(236, 230, 216, 0)')
      ctx.beginPath()
      ctx.strokeStyle = axisGrad
      ctx.lineWidth = 1
      ctx.moveTo(0, baseY)
      ctx.lineTo(w, baseY)
      ctx.stroke()

      // Thin glowing frequency waveform bands
      const bands = [
        { col: colors.elHex, amp: 16, f: 0.0052, sp: 0.011, y: baseY, a: 0.22 * alphaScale, lw: 1.45 },
        { col: colors.jadeHex, amp: 11, f: 0.0074, sp: -0.009, y: baseY - 12, a: 0.13 * alphaScale, lw: 1.05 }
      ]
      for (const b of bands) {
        ctx.beginPath()
        ctx.strokeStyle = b.col
        ctx.globalAlpha = b.a
        ctx.lineWidth = b.lw
        for (let x = 0; x <= w; x += 20) {
          const env = Math.sin((x / w) * Math.PI)
          const wave =
            Math.sin(x * b.f + t * b.sp) * b.amp +
            Math.sin(x * b.f * 2.2 - t * b.sp * 1.4) * b.amp * 0.3
          const y = b.y + wave * (0.4 + 0.6 * env)
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      ctx.globalAlpha = 1

      if (staticOnly || paused) {
        raf = 0
        return
      }
      t += 1
      raf = requestAnimationFrame(draw)
    }

    const resize = (redrawIfStatic = false) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const w = Math.max(1, window.innerWidth)
      const h = Math.max(1, window.innerHeight)
      c.width = Math.max(1, Math.floor(w * dpr))
      c.height = Math.max(1, Math.floor(h * dpr))
      c.style.width = `${w}px`
      c.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (redrawIfStatic && staticOnly) draw()
    }
    resize(false)

    const onResize = () => resize(true)
    const onVis = () => {
      paused = document.hidden
      if (!paused && !raf && !staticOnly) raf = requestAnimationFrame(draw)
    }

    const observer = new MutationObserver(() => {
      colors = readThemeColors(accentRef.current)
      if (staticOnly) draw()
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-element', 'data-theme', 'style']
    })

    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVis)
    raf = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [quality, themeId, customAccent, systemReduced])

  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
}

interface GlHandles {
  vs: WebGLShader
  fs: WebGLShader
  prog: WebGLProgram
  buf: WebGLBuffer
  u: {
    res: WebGLUniformLocation | null
    time: WebGLUniformLocation | null
    mouse: WebGLUniformLocation | null
    element: WebGLUniformLocation | null
    jade: WebGLUniformLocation | null
    light: WebGLUniformLocation | null
  }
}

export function ResonanceShaderCanvas({ quality, enabled, themeId, customAccent }: ResonanceShaderCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const [failed, setFailed] = useState(false)
  const systemReduced = useSystemReducedMotion()
  const reduced = quality === 'reduced' || systemReduced
  const useGL = enabled && quality === 'ultra' && !reduced && !failed

  const accentRef = useRef<string | null>(customAccent)
  accentRef.current = customAccent
  const syncThemeRef = useRef<(() => void) | null>(null)

  // Smoothly update WebGL uniforms when themeId / customAccent changes without recreating the context
  useEffect(() => {
    syncThemeRef.current?.()
  }, [themeId, customAccent])

  useEffect(() => {
    if (!useGL) return
    const c = ref.current
    const gl = c?.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    })
    if (!c || !gl) {
      setFailed(true)
      return
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)
      if (!s) return null
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s)
        return null
      }
      return s
    }

    const destroyHandles = (h: GlHandles | null) => {
      if (!h || gl.isContextLost()) return
      gl.deleteBuffer(h.buf)
      gl.deleteProgram(h.prog)
      gl.deleteShader(h.vs)
      gl.deleteShader(h.fs)
    }

    const initHandles = (): GlHandles | null => {
      const vs = compile(gl.VERTEX_SHADER, VS)
      const fs = compile(gl.FRAGMENT_SHADER, FS)
      const prog = gl.createProgram()
      if (!vs || !fs || !prog) {
        if (vs) gl.deleteShader(vs)
        if (fs) gl.deleteShader(fs)
        if (prog) gl.deleteProgram(prog)
        return null
      }
      gl.attachShader(prog, vs)
      gl.attachShader(prog, fs)
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog)
        gl.deleteShader(vs)
        gl.deleteShader(fs)
        return null
      }
      gl.useProgram(prog)

      const buf = gl.createBuffer()
      if (!buf) {
        gl.deleteProgram(prog)
        gl.deleteShader(vs)
        gl.deleteShader(fs)
        return null
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      const loc = gl.getAttribLocation(prog, 'a_pos')
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
      }

      return {
        vs,
        fs,
        prog,
        buf,
        u: {
          res: gl.getUniformLocation(prog, 'u_res'),
          time: gl.getUniformLocation(prog, 'u_time'),
          mouse: gl.getUniformLocation(prog, 'u_mouse'),
          element: gl.getUniformLocation(prog, 'u_element'),
          jade: gl.getUniformLocation(prog, 'u_jade'),
          light: gl.getUniformLocation(prog, 'u_lightMode')
        }
      }
    }

    let handles = initHandles()
    if (!handles) {
      setFailed(true)
      return
    }

    const initial = readThemeColors(accentRef.current)
    const targetEl: [number, number, number] = [...initial.elRgb]
    const curEl: [number, number, number] = [...initial.elRgb]
    let jadeRgb: [number, number, number] = [...initial.jadeRgb]
    let lightMode = initial.isLight ? 1 : 0

    const syncTheme = () => {
      const next = readThemeColors(accentRef.current)
      targetEl[0] = next.elRgb[0]
      targetEl[1] = next.elRgb[1]
      targetEl[2] = next.elRgb[2]
      jadeRgb = [...next.jadeRgb]
      lightMode = next.isLight ? 1 : 0
    }
    syncThemeRef.current = syncTheme

    const observer = new MutationObserver(syncTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-element', 'data-theme', 'style']
    })

    const tm = { x: 0.5, y: 0.5 }
    const sm = { x: 0.5, y: 0.5 }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const w = Math.max(1, window.innerWidth)
      const h = Math.max(1, window.innerHeight)
      c.width = Math.max(1, Math.floor(w * dpr))
      c.height = Math.max(1, Math.floor(h * dpr))
      c.style.width = `${w}px`
      c.style.height = `${h}px`
      if (!gl.isContextLost()) {
        gl.viewport(0, 0, c.width, c.height)
      }
    }
    const onMove = (e: MouseEvent) => {
      tm.x = e.clientX / Math.max(window.innerWidth, 1)
      tm.y = 1 - e.clientY / Math.max(window.innerHeight, 1)
    }
    resize()

    let raf = 0
    let paused = document.hidden
    let contextLost = false
    const t0 = performance.now()

    const render = (now: number) => {
      if (paused || contextLost || !handles || gl.isContextLost()) {
        raf = 0
        return
      }
      sm.x += (tm.x - sm.x) * 0.04
      sm.y += (tm.y - sm.y) * 0.04
      curEl[0] += (targetEl[0] - curEl[0]) * 0.06
      curEl[1] += (targetEl[1] - curEl[1]) * 0.06
      curEl[2] += (targetEl[2] - curEl[2]) * 0.06

      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(handles.u.res, c.width, c.height)
      gl.uniform1f(handles.u.time, (now - t0) * 0.001)
      gl.uniform2f(handles.u.mouse, sm.x, sm.y)
      gl.uniform3f(handles.u.element, curEl[0], curEl[1], curEl[2])
      gl.uniform3f(handles.u.jade, jadeRgb[0], jadeRgb[1], jadeRgb[2])
      gl.uniform1f(handles.u.light, lightMode)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      raf = requestAnimationFrame(render)
    }

    const onVis = () => {
      paused = document.hidden
      if (!paused && !contextLost && handles && !raf) {
        raf = requestAnimationFrame(render)
      }
    }

    const onContextLost = (e: Event) => {
      e.preventDefault()
      contextLost = true
      handles = null
      cancelAnimationFrame(raf)
      raf = 0
    }

    const onContextRestored = () => {
      contextLost = false
      handles = initHandles()
      if (!handles) {
        setFailed(true)
        return
      }
      resize()
      syncTheme()
      if (!paused && !raf) {
        raf = requestAnimationFrame(render)
      }
    }

    c.addEventListener('webglcontextlost', onContextLost, false)
    c.addEventListener('webglcontextrestored', onContextRestored, false)
    window.addEventListener('resize', resize)
    window.addEventListener('mousemove', onMove, { passive: true })
    document.addEventListener('visibilitychange', onVis)
    raf = requestAnimationFrame(render)

    return () => {
      syncThemeRef.current = null
      cancelAnimationFrame(raf)
      observer.disconnect()
      c.removeEventListener('webglcontextlost', onContextLost)
      c.removeEventListener('webglcontextrestored', onContextRestored)
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', onMove)
      document.removeEventListener('visibilitychange', onVis)
      destroyHandles(handles)
      handles = null
    }
  }, [useGL])

  return useGL ? (
    <canvas ref={ref} className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
  ) : (
    <FallbackInkWaveCanvas
      quality={quality}
      themeId={themeId}
      customAccent={customAccent}
      systemReduced={systemReduced}
    />
  )
}
