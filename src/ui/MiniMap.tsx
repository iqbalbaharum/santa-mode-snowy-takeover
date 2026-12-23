import { useEffect, useRef } from 'react'
import type { GameEngine } from '../game/engine'
import type { MapSnapshot } from '../game/types'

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
        if (ctx) paint(ctx, canvas, engine.getMap())
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [engine])

  return <div className="minimap" aria-label="Mini map"><canvas ref={canvasRef} width={296} height={296} /></div>
}

function paint(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, map: MapSnapshot): void {
  const size = canvas.width
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = '#111d30'
  ctx.fillRect(0, 0, size, size)
  const pad = 18
  const scale = (size - pad * 2) / Math.max(1, map.extent)
  const toX = (x: number) => pad + (x + map.extent * 0.5) * scale
  const toY = (z: number) => pad + (z + map.extent * 0.5) * scale
  const blockSize = Math.max(6, 18 * (map.extent > 280 ? 0.75 : 1))
  for (const block of map.blocks) {
    ctx.fillStyle = block.santa > block.grinch && block.santa > 0.35 ? '#bceeff' : block.grinch > block.santa && block.grinch > 0.35 ? '#8fd560' : block.park ? '#6e8492' : '#506174'
    ctx.fillRect(toX(block.x) - blockSize * 0.5, toY(block.z) - blockSize * 0.5, blockSize, blockSize)
  }
  const marker = (x: number, z: number, heading: number, color: string, label: string) => {
    ctx.save()
    ctx.translate(toX(x), toY(z))
    ctx.rotate(-heading)
    ctx.fillStyle = color
    ctx.strokeStyle = '#f9edce'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(0, 8)
    ctx.lineTo(-6, -6)
    ctx.lineTo(6, -6)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
    ctx.fillStyle = '#f9edce'
    ctx.font = 'bold 15px sans-serif'
    ctx.fillText(label, toX(x) + 8, toY(z) - 6)
  }
  marker(map.playerX, map.playerZ, map.playerHeading, map.playerCharacter === 'santa' ? '#e12632' : '#5e9d37', 'YOU')
  marker(map.computerX, map.computerZ, map.computerHeading, map.playerCharacter === 'santa' ? '#5e9d37' : '#e12632', 'CPU')
  ctx.fillStyle = '#f1d88d'
  ctx.font = '16px sans-serif'
  ctx.fillText('N', size - 22, 18)
}
