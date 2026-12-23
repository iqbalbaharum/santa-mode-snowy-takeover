import { useRef, type PointerEvent } from 'react'

interface MobileControlsProps {
  onJoystick: (x: number, y: number) => void
}

export function MobileControls({ onJoystick }: MobileControlsProps) {
  const knobRef = useRef<HTMLDivElement>(null)
  const active = useRef(false)

  const updateFromEvent = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const cx = rect.left + rect.width * 0.5
    const cy = rect.top + rect.height * 0.5
    let x = (event.clientX - cx) / (rect.width * 0.42)
    let y = -(event.clientY - cy) / (rect.height * 0.42)
    const mag = Math.hypot(x, y)
    if (mag > 1) { x /= mag; y /= mag }
    if (knobRef.current) knobRef.current.style.transform = `translate(${x * 28}px, ${-y * 28}px)`
    onJoystick(x, y)
  }

  const release = () => {
    active.current = false
    if (knobRef.current) knobRef.current.style.transform = 'translate(0, 0)'
    onJoystick(0, 0)
  }

  return (
    <div className="mobile-controls">
      <div className="joystick" aria-label="Drive joystick"
        onPointerDown={(event) => { active.current = true; event.currentTarget.setPointerCapture(event.pointerId); updateFromEvent(event) }}
        onPointerMove={(event) => { if (active.current) updateFromEvent(event) }}
        onPointerUp={release} onPointerCancel={release}>
        <div className="joystick-knob" ref={knobRef} />
      </div>
    </div>
  )
}
