import { useEffect, useRef } from 'react'
import type { GameEngine } from '../game/engine'

interface MiniMapProps {
  engine: GameEngine | null
}

export function MiniMap({ engine }: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let raf = 0
    const draw = () => {
      const canvas = canvasRef.current
      if (canvas && engine) {
        const ctx = canvas.getContext('2d')
        if (ctx) paint(ctx, canvas, engine)
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [engine])

  return (
    <div className="minimap glass" aria-label="Mini map">
      <canvas ref={canvasRef} width={296} height={296} />
    </div>
  )
}

function paint(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, engine: GameEngine): void {
  const map = engine.getMap()
  const size = canvas.width
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = 'rgba(232, 240, 245, 0.35)'
  ctx.fillRect(0, 0, size, size)

  const pad = 18
  const scale = (size - pad * 2) / Math.max(1, map.extent)
  const toX = (x: number) => pad + (x + map.extent * 0.5) * scale
  const toY = (z: number) => pad + (z + map.extent * 0.5) * scale

  for (const block of map.blocks) {
    const converted = block.converted
    ctx.fillStyle = converted > 0.55 ? '#d7eef8' : block.park ? '#c5d0d6' : '#8b959d'
    const s = Math.max(6, 18 * (map.extent > 280 ? 0.75 : 1))
    ctx.fillRect(toX(block.x) - s * 0.5, toY(block.z) - s * 0.5, s, s)
  }

  for (const charger of map.chargers) {
    ctx.fillStyle = '#e12632'
    ctx.beginPath()
    ctx.arc(toX(charger.x), toY(charger.z), 4.5, 0, Math.PI * 2)
    ctx.fill()
  }

  const px = toX(map.playerX)
  const py = toY(map.playerZ)
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(map.heading)
  ctx.fillStyle = '#1d3344'
  ctx.beginPath()
  ctx.moveTo(0, -7)
  ctx.lineTo(5, 6)
  ctx.lineTo(-5, 6)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.fillStyle = '#5d7382'
  ctx.font = '16px sans-serif'
  ctx.fillText('N', size - 22, 18)
}
