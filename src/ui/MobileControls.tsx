import { useRef, type PointerEvent } from 'react'

interface MobileControlsProps {
  onJoystick: (x: number, y: number) => void
  onBoost: (on: boolean) => void
  boost: boolean
}

export function MobileControls({ onJoystick, onBoost, boost }: MobileControlsProps) {
  const knobRef = useRef<HTMLDivElement>(null)
  const active = useRef(false)

  const setKnob = (x: number, y: number) => {
    const knob = knobRef.current
    if (!knob) return
    knob.style.transform = `translate(${x * 28}px, ${-y * 28}px)`
  }

  const updateFromEvent = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const cx = rect.left + rect.width * 0.5
    const cy = rect.top + rect.height * 0.5
    let x = (event.clientX - cx) / (rect.width * 0.42)
    let y = -(event.clientY - cy) / (rect.height * 0.42)
    const mag = Math.hypot(x, y)
    if (mag > 1) {
      x /= mag
      y /= mag
    }
    setKnob(x, y)
    onJoystick(x, y)
  }

  return (
    <div className="mobile-controls">
      <div
        className="joystick"
        aria-label="Drive joystick"
        onPointerDown={(event) => {
          active.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          updateFromEvent(event)
        }}
        onPointerMove={(event) => {
          if (!active.current) return
          updateFromEvent(event)
        }}
        onPointerUp={() => {
          active.current = false
          setKnob(0, 0)
          onJoystick(0, 0)
        }}
        onPointerCancel={() => {
          active.current = false
          setKnob(0, 0)
          onJoystick(0, 0)
        }}
      >
        <div className="joystick-knob" ref={knobRef} />
      </div>
      <button
        className={`boost-btn ${boost ? 'active' : ''}`}
        aria-label="Boost"
        onPointerDown={(event) => {
          event.preventDefault()
          onBoost(true)
        }}
        onPointerUp={() => onBoost(false)}
        onPointerLeave={() => onBoost(false)}
        onPointerCancel={() => onBoost(false)}
      >
        BOOST
      </button>
    </div>
  )
}
