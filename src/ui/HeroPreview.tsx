import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { animateReindeer, createSleigh, disposeObject } from '../game/models'
import type { GameEngine } from '../game/engine'
import type { Character } from '../game/types'

export function HeroPreview({ character, engine }: { character: Character; engine: GameEngine | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || !engine) return

    const scene = new THREE.Scene()
    scene.add(new THREE.AmbientLight(0xcfe3ff, 2.1))
    const key = new THREE.DirectionalLight(0xffe7b6, 3.2)
    key.position.set(-5, 9, 8)
    scene.add(key)
    const rim = new THREE.DirectionalLight(character === 'santa' ? 0xff6b73 : 0x9bff73, 2.4)
    rim.position.set(5, 5, -6)
    scene.add(rim)

    const rig = createSleigh(character)
    const turntable = new THREE.Group()
    scene.add(turntable)
    turntable.add(rig.group)
    const bounds = new THREE.Box3().setFromObject(rig.group)
    const center = bounds.getCenter(new THREE.Vector3())
    rig.group.position.sub(center)
    if (character === 'grinch') rig.group.position.y += 0.2

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
    const size = bounds.getSize(new THREE.Vector3())
    const maxSize = Math.max(size.x, size.y, size.z)
    const baseDistance = maxSize / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * (character === 'santa' ? 0.73 : 0.82)
    turntable.rotation.y = -0.55

    const target = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGBAFormat })
    let pixels = new Uint8Array(4)
    let imageData = context.createImageData(1, 1)

    const resize = () => {
      const width = Math.min(640, Math.round(canvas.clientWidth))
      const height = Math.min(500, Math.round(canvas.clientHeight))
      if (!width || !height) return
      canvas.width = width
      canvas.height = height
      target.setSize(width, height)
      pixels = new Uint8Array(width * height * 4)
      imageData = context.createImageData(width, height)
      camera.aspect = width / height
      const distance = baseDistance * Math.max(1, 1 / camera.aspect)
      camera.position.set(distance * 0.32, distance * 0.2, distance)
      camera.lookAt(0, 0, 0)
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let lastFrame = 0
    let lastPaint = 0
    const render = (now: number) => {
      frame = requestAnimationFrame(render)
      if (document.hidden || now - lastPaint < 50 || !canvas.width) return
      const delta = Math.min((now - (lastFrame || now)) / 1000, 0.05)
      lastFrame = now
      lastPaint = now
      if (!document.hidden && !reduceMotion.matches) {
        turntable.rotation.y += delta * 0.27
        const time = now / 1000
        rig.reindeer.forEach((reindeer, index) => animateReindeer(reindeer, time, 3, index * 0.7))
      }
      engine.renderHeroPreview(scene, camera, target, pixels)
      const output = imageData.data
      const stride = target.width * 4
      for (let row = 0; row < target.height; row += 1) {
        output.set(pixels.subarray(row * stride, (row + 1) * stride), (target.height - row - 1) * stride)
      }
      context.putImageData(imageData, 0, 0)
    }
    frame = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      disposeObject(rig.group)
      target.dispose()
    }
  }, [character, engine])

  return <canvas ref={canvasRef} className="hero-preview-canvas" role="img" aria-label={`Rotating 3D preview of ${character === 'santa' ? 'Santa in his sleigh' : 'Grinch in his pull cart'}`} />
}
