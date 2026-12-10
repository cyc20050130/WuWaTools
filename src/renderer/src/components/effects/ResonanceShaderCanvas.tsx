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
uniform vec2 u_res,u_mouse;
uniform float u_time,u_lightMode;
uniform vec3 u_accent,u_secondary;

vec2 hash2(vec2 p){return vec2(fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453),fract(sin(dot(p,vec2(269.5,183.3)))*43758.5453));}

float silk(vec2 uv,float f,float sp,float amp,float y0,float w,float ph){
  float y=y0+sin(uv.x*f+u_time*sp+ph)*amp+cos(uv.x*f*0.54-u_time*sp*0.68+ph*0.7)*amp*0.42;
  return w/(abs(uv.y-y)+w*1.48);
}

float starLayer(vec2 auv,float sc,vec2 drift,float th,float sz){
  vec2 p=auv*sc+drift*u_time,cell=floor(p),f=fract(p),r=hash2(cell);
  vec2 c=0.22+0.56*r+vec2(sin(u_time*(0.45+r.y*0.6)+r.x*6.2831),cos(u_time*(0.35+r.x*0.5)+r.y*6.2831))*0.08;
  float d=length(f-c),tw=0.42+0.58*sin(u_time*(1.1+r.y*1.9)+r.x*6.2831);
  return (smoothstep(sz,0.0,d)+exp(-d*18.0)*0.28)*step(th,r.x)*tw;
}

void main(){
  vec2 uv=gl_FragCoord.xy/u_res.xy;
  float asp=u_res.x/max(u_res.y,1.0);
  vec2 auv=vec2(uv.x*asp,uv.y);

  // 三层色散频率丝带 + 极柔和鼠标漫射微光（无同心圆环）
  float b1=silk(uv,4.9,0.38,0.046,0.23,0.0038,0.0),b1s=silk(uv,4.9,0.38,0.046,0.238,0.0044,0.14);
  float b2=silk(uv,7.2,-0.31,0.034,0.27,0.0030,1.1),b2s=silk(uv,7.2,-0.31,0.034,0.263,0.0036,1.26);
  float b3=silk(uv,3.3,0.22,0.056,0.17,0.0056,2.4);
  float softGlow=exp(-length(auv-vec2(u_mouse.x*asp,u_mouse.y))*2.4)*0.085;
  float floorGlow=smoothstep(0.60,0.0,uv.y)*0.11;
  float s1=starLayer(auv,13.0,vec2(-0.045,-0.075),0.90,0.052),s2=starLayer(auv,21.0,vec2(0.025,-0.040),0.92,0.046);
  float stars=s1*0.58+s2*0.42;

  vec3 col=u_accent*(b1*0.34+b3*0.18+floorGlow*1.05+softGlow*0.62+s1*0.55)
    +u_secondary*(b2*0.28+b1s*0.12+softGlow*0.42+s2*0.52)
    +mix(u_accent,u_secondary,0.52)*(b2s*0.11+b3*0.06)
    +mix(u_accent,vec3(1.0,0.98,0.92),0.45)*(pow(clamp(b1,0.0,1.0),2.2)*0.16+stars*0.22);
  float a=clamp(b1*0.22+b1s*0.07+b2*0.18+b2s*0.06+b3*0.14+softGlow+floorGlow+stars*0.42,0.0,0.58);
  gl_FragColor=vec4(col,u_lightMode>0.5?a*0.42:a);
}`

function hexToRgb(hex: string): [number, number, number] {
  const c = hex.trim().replace('#', '')
  if (c.length === 3) return [parseInt(c[0] + c[0], 16) / 255, parseInt(c[1] + c[1], 16) / 255, parseInt(c[2] + c[2], 16) / 255]
  if (c.length === 6) return [parseInt(c.slice(0, 2), 16) / 255, parseInt(c.slice(2, 4), 16) / 255, parseInt(c.slice(4, 6), 16) / 255]
  return [0.91, 0.78, 0.48]
}

function FallbackWaveCanvas({ quality }: { quality: MotionQuality }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      c.width = Math.floor(window.innerWidth * dpr); c.height = Math.floor(window.innerHeight * dpr)
      c.style.width = `${window.innerWidth}px`; c.style.height = `${window.innerHeight}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    let t = 0, raf = 0, paused = document.hidden
    const draw = () => {
      const w = window.innerWidth, h = window.innerHeight
      const st = getComputedStyle(document.documentElement)
      const acc = st.getPropertyValue('--solis-accent').trim() || '#e8c77b'
      const sec = st.getPropertyValue('--solis-secondary').trim() || '#5eead4'
      ctx.clearRect(0, 0, w, h)
      ;[
        { col: acc, amp: 20, f: 0.0045, sp: 0.012, y: h * 0.78, a: 0.14 },
        { col: sec, amp: 14, f: 0.0065, sp: -0.01, y: h * 0.83, a: 0.1 }
      ].forEach((b) => {
        ctx.beginPath(); ctx.strokeStyle = b.col; ctx.globalAlpha = b.a; ctx.lineWidth = 1.4
        for (let x = 0; x <= w; x += 28) {
          const y = b.y + Math.sin(x * b.f + t * b.sp) * b.amp
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
        }
        ctx.stroke()
      })
      ctx.globalAlpha = 1
      if (quality === 'reduced' || paused) { raf = 0; return }
      t += 1; raf = requestAnimationFrame(draw)
    }
    const onVis = () => { paused = document.hidden; if (!paused && !raf && quality !== 'reduced') raf = requestAnimationFrame(draw) }
    window.addEventListener('resize', resize); document.addEventListener('visibilitychange', onVis)
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', onVis) }
  }, [quality])
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
}

export function ResonanceShaderCanvas({ quality, enabled, themeId, customAccent }: ResonanceShaderCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const [failed, setFailed] = useState(false)
  const useGL = enabled && quality === 'ultra' && !failed

  useEffect(() => {
    if (!useGL) return
    const c = ref.current, gl = c?.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    if (!c || !gl) { setFailed(true); return }

    const sh = (t: number, src: string) => {
      const s = gl.createShader(t); if (!s) return null
      gl.shaderSource(s, src); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null }
      return s
    }
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS), prog = gl.createProgram()
    if (!vs || !fs || !prog) { setFailed(true); return }
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { setFailed(true); return }
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const u = {
      res: gl.getUniformLocation(prog, 'u_res'), time: gl.getUniformLocation(prog, 'u_time'),
      mouse: gl.getUniformLocation(prog, 'u_mouse'), acc: gl.getUniformLocation(prog, 'u_accent'),
      sec: gl.getUniformLocation(prog, 'u_secondary'), light: gl.getUniformLocation(prog, 'u_lightMode')
    }
    const st = getComputedStyle(document.documentElement)
    const acc = hexToRgb(st.getPropertyValue('--solis-accent') || '#e8c77b')
    const sec = hexToRgb(st.getPropertyValue('--solis-secondary') || '#5eead4')
    const light = document.documentElement.getAttribute('data-theme') === 'daybreak-light' ? 1 : 0
    const tm = { x: 0.5, y: 0.25 }, sm = { x: 0.5, y: 0.25 }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      c.width = Math.floor(window.innerWidth * dpr); c.height = Math.floor(window.innerHeight * dpr)
      c.style.width = `${window.innerWidth}px`; c.style.height = `${window.innerHeight}px`
      gl.viewport(0, 0, c.width, c.height)
    }
    const onMove = (e: MouseEvent) => { tm.x = e.clientX / Math.max(window.innerWidth, 1); tm.y = 1 - e.clientY / Math.max(window.innerHeight, 1) }
    resize()

    let raf = 0, paused = document.hidden
    const t0 = performance.now()
    const render = (now: number) => {
      if (paused) { raf = 0; return }
      sm.x += (tm.x - sm.x) * 0.08; sm.y += (tm.y - sm.y) * 0.08
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(u.res, c.width, c.height); gl.uniform1f(u.time, (now - t0) * 0.001)
      gl.uniform2f(u.mouse, sm.x, sm.y); gl.uniform3f(u.acc, acc[0], acc[1], acc[2])
      gl.uniform3f(u.sec, sec[0], sec[1], sec[2]); gl.uniform1f(u.light, light)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      raf = requestAnimationFrame(render)
    }
    const onVis = () => { paused = document.hidden; if (!paused && !raf) raf = requestAnimationFrame(render) }

    window.addEventListener('resize', resize); window.addEventListener('mousemove', onMove, { passive: true }); document.addEventListener('visibilitychange', onVis)
    raf = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize); window.removeEventListener('mousemove', onMove); document.removeEventListener('visibilitychange', onVis)
      gl.deleteBuffer(buf); gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs)
    }
  }, [useGL, themeId, customAccent])

  return useGL ? <canvas ref={ref} className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" /> : <FallbackWaveCanvas quality={quality} />
}
