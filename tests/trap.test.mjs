import test from 'node:test'
import assert from 'node:assert/strict'
import { TRAP_TRIGGER_RADIUS, trapTriggered } from '../src/game/trap.ts'

test('Chimney Trap triggers inside its smaller proximity ring', () => {
  const trap = { x: 0, z: 0, ownerClear: false }
  assert.ok(TRAP_TRIGGER_RADIUS < 21)
  assert.equal(trapTriggered(trap, { x: 8, z: 0 }, { x: 20, z: 0 }, []), true)
  assert.equal(trapTriggered(trap, { x: 8.1, z: 0 }, { x: 20, z: 0 }, []), false)
  assert.equal(trapTriggered(trap, { x: 20, z: 0 }, { x: 20, z: 0 }, [{ x: 0, z: 7 }]), true)
})

test('placing Grinch does not set off his own trap until he leaves and returns', () => {
  const trap = { x: 0, z: 0, ownerClear: false }
  const farSanta = { x: 20, z: 0 }
  assert.equal(trapTriggered(trap, farSanta, { x: 4, z: 0 }, []), false)
  trap.ownerClear = true
  assert.equal(trapTriggered(trap, farSanta, { x: 4, z: 0 }, []), true)
})
