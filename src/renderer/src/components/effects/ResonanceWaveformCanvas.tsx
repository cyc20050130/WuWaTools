import { useEffect, useRef } from 'react'
import type { MotionQuality } from '@shared/types/domain'

interface ResonanceWaveformCanvasProps {
  quality: MotionQuality
}

/**
 * 60fps Canvas 2D 频率波纹背景层（独立合成层，失焦/最小化自动暂停 rAF，零 DOM 重排）
 * 后续可直接无缝替换为 WebGL Shader 渲染器。
 */
export function ResonanceWaveformCanvas({ quality }: ResonanceWaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return

    let rafId = 0
    let paused = document.hidden
    let phase = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, quality === 'ultra' ? 2 : 1.25)
      canvas.width = Math.floor(window.innerWidth * dpr)
      canvas.height = Math.floor(window.innerHeight * dpr)
      canvas.style.width = `${window.innerWidth}px`
      canvas.style.height = `${window.innerHeight}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize)

    const onVisibility = () => {
      paused = document.hidden
      if (!paused && quality !== 'reduced' && !rafId) {
        rafId = requestAnimationFrame(render)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    const drawStaticOrFrame = (t: number) => {
      const w = window.innerWidth
      const h = window.innerHeight
      ctx.clearRect(0, 0, w, h)

      const styles = getComputedStyle(document.documentElement)
      const accent = styles.getPropertyValue('--solis-accent').trim() || '#eab308'
      const secondary = styles.getPropertyValue('--solis-secondary').trim() || '#2dd4bf'

      const waveCount = quality === 'ultra' ? 3 : 2
      const baseY = h * 0.78

      for (let layer = 0; layer < waveCount; layer++) {
        ctx.beginPath()
        const amp = 18 + layer * 11
        const freq = 0.0026 + layer * 0.0012
        const speed = (layer % 2 === 0 ? 1 : -0.75) * (0.012 + layer * 0.005)
        ctx.strokeStyle = layer === 0 ? accent : secondary
        ctx.globalAlpha = layer === 0 ? 0.16 : 0.09
        ctx.lineWidth = layer === 0 ? 1.5 : 1

        const step = quality === 'ultra' ? 14 : 24
        for (let x = 0; x <= w; x += step) {
          const y =
            baseY +
            Math.sin(x * freq + t * speed * 60 + layer * 1.4) * amp +
            Math.cos(x * freq * 0.45 - t * speed * 35) * (amp * 0.45)
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }

      // 频谱微光节点 (ultra 模式)
      if (quality === 'ultra') {
        ctx.globalAlpha = 0.22
        ctx.fillStyle = accent
        for (let i = 0; i < 14; i++) {
          const px = ((i * 173 + t * 18) % (w + 80)) - 40
          const py = baseY + Math.sin(px * 0.004 + i) * 65 - 30
          const r = 1.2 + (i % 3) * 0.6
          ctx.beginPath()
          ctx.arc(px, py, r, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      ctx.globalAlpha = 1
    }

    const render = () => {
      if (paused) {
        rafId = 0
        return
      }
      phase += 0.016
      drawStaticOrFrame(phase)
      rafId = requestAnimationFrame(render)
    }

    if (quality === 'reduced') {
      drawStaticOrFrame(0)
    } else {
      rafId = requestAnimationFrame(render)
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [quality])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0"
      aria-hidden="true"
    />
  )
}
