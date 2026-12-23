import * as THREE from 'three'
import type { Character } from './types'

const cache = new Map<string, THREE.Material>()

export function mat(
  color: number,
  opts: {
    roughness?: number
    metalness?: number
    emissive?: number
    emissiveIntensity?: number
    flat?: boolean
    transparent?: boolean
    opacity?: number
  } = {},
): THREE.MeshStandardMaterial {
  const key = JSON.stringify([color, opts])
  const hit = cache.get(key)
  if (hit) return hit as THREE.MeshStandardMaterial
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.04,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    flatShading: opts.flat ?? true,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  })
  cache.set(key, material)
  return material
}

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const item = new THREE.Mesh(geometry, material)
  item.position.set(x, y, z)
  item.castShadow = true
  item.receiveShadow = true
  return item
}

export interface ReindeerRig {
  group: THREE.Group
  legs: THREE.Object3D[]
  nose: THREE.Mesh | null
  baseY: number
}

export interface SleighRig {
  group: THREE.Group
  reindeer: ReindeerRig[]
}

export interface BuildingRig {
  group: THREE.Group
  grey: THREE.Object3D[]
  festive: THREE.Object3D[]
  windows: THREE.MeshStandardMaterial[]
}

export interface TreeRig {
  group: THREE.Group
  bare: THREE.Object3D
  festive: THREE.Object3D
}

export function createSleigh(character: Character = 'santa'): SleighRig {
  if (character === 'grinch') return createGrinchCart()
  const group = new THREE.Group()
  const red = mat(character === 'santa' ? 0xd21f2c : 0x569b32, { roughness: 0.38, metalness: 0.18 })
  const redDeep = mat(character === 'santa' ? 0x9d1420 : 0x285c35, { roughness: 0.46, metalness: 0.12 })
  const gold = mat(0xd4af57, { roughness: 0.32, metalness: 0.72, flat: false })
  const dark = mat(0x3a2418, { roughness: 0.7 })
  const sack = mat(character === 'santa' ? 0xc41828 : 0x54315f, { roughness: 0.55 })

  const hull = mesh(new THREE.BoxGeometry(1.85, 0.62, 2.35), red, 0, 0.72, 0.05)
  const nose = mesh(new THREE.BoxGeometry(1.45, 0.42, 0.85), red, 0, 0.62, 1.42)
  nose.rotation.x = -0.42
  const sideL = mesh(new THREE.BoxGeometry(0.12, 0.7, 2.2), redDeep, -0.92, 1.05, -0.05)
  const sideR = mesh(new THREE.BoxGeometry(0.12, 0.7, 2.2), redDeep, 0.92, 1.05, -0.05)
  const back = mesh(new THREE.BoxGeometry(1.85, 0.72, 0.18), redDeep, 0, 1.02, -1.18)
  group.add(sideL, sideR)
  const seat = mesh(new THREE.BoxGeometry(1.35, 0.18, 1.1), dark, 0, 1.12, -0.15)
  const railL = mesh(new THREE.BoxGeometry(0.08, 0.08, 2.3), gold, -0.82, 1.22, 0.05)
  const railR = mesh(new THREE.BoxGeometry(0.08, 0.08, 2.3), gold, 0.82, 1.22, 0.05)
  const sackMesh = mesh(new THREE.IcosahedronGeometry(0.48, 0), sack, 0, 1.42, -0.55)
  sackMesh.scale.set(1.15, 0.9, 1)

  const runnerGeo = new THREE.TorusGeometry(1.15, 0.055, 6, 10, Math.PI)
  const runnerL = mesh(runnerGeo, gold, -0.72, 0.42, 0.15)
  runnerL.rotation.y = Math.PI * 0.5
  runnerL.rotation.z = Math.PI
  const runnerR = mesh(runnerGeo, gold, 0.72, 0.42, 0.15)
  runnerR.rotation.y = Math.PI * 0.5
  runnerR.rotation.z = Math.PI
  const skidL = mesh(new THREE.BoxGeometry(0.08, 0.08, 2.7), gold, -0.72, 0.12, 0.1)
  const skidR = mesh(new THREE.BoxGeometry(0.08, 0.08, 2.7), gold, 0.72, 0.12, 0.1)
  const curlL = mesh(new THREE.TorusGeometry(0.22, 0.045, 6, 8, Math.PI), gold, -0.72, 0.28, 1.45)
  curlL.rotation.y = Math.PI * 0.5
  const curlR = mesh(new THREE.TorusGeometry(0.22, 0.045, 6, 8, Math.PI), gold, 0.72, 0.28, 1.45)
  curlR.rotation.y = Math.PI * 0.5

  group.add(hull, nose, back, seat, railL, railR, sackMesh, runnerL, runnerR, skidL, skidR, curlL, curlR)

  addSantaDriver(group)

  const hitch = mesh(new THREE.BoxGeometry(0.08, 0.08, 1.6), gold, 0, 0.7, 2.3)
  group.add(hitch)

  const reindeer: ReindeerRig[] = []
  const spots: Array<[number, number, boolean]> = [
    [-0.55, 3.5, false],
    [0.55, 3.5, false],
    [-0.55, 5.15, false],
    [0.55, 5.15, true],
  ]
  for (const [x, z, rudolph] of spots) {
    const rig = createReindeer(rudolph)
    rig.group.position.set(x, 0, z)
    group.add(rig.group)
    reindeer.push(rig)
  }

  return { group, reindeer }
}

function createGrinchCart(): SleighRig {
  const group = new THREE.Group()
  const green = mat(0x174c35, { roughness: 0.55 })
  const greenLight = mat(0x427d2f, { roughness: 0.68 })
  const red = mat(0xb9202b, { roughness: 0.56 })
  const gold = mat(0xe2b548, { roughness: 0.37, metalness: 0.55 })
  const cream = mat(0xf3dfb6, { roughness: 0.9 })
  const skin = mat(0x91c934, { roughness: 0.83 })
  const skinShade = mat(0x6ca72b, { roughness: 0.86 })
  const hair = mat(0x1d4b27, { roughness: 0.9 })
  const dark = mat(0x28252b, { roughness: 0.85 })
  const brown = mat(0x482d25, { roughness: 0.85 })
  const amber = mat(0xf4b344, { roughness: 0.4 })

  // An open wagon, with wheels and a pull handle instead of sleigh runners.
  group.add(mesh(new THREE.BoxGeometry(1.95, 0.18, 2.35), red, 0, 0.48, 0))
  group.add(mesh(new THREE.BoxGeometry(1.72, 0.11, 2.08), green, 0, 0.59, 0))
  for (const side of [-1, 1]) {
    group.add(mesh(new THREE.BoxGeometry(0.16, 0.43, 2.35), green, side * 0.91, 0.76, 0))
    group.add(mesh(new THREE.BoxGeometry(0.12, 0.07, 2.43), gold, side * 0.92, 1.01, 0))
    group.add(mesh(new THREE.BoxGeometry(0.075, 0.12, 2.38), red, side * 0.99, 0.61, 0))
  }
  for (const z of [-1.12, 1.12]) {
    group.add(mesh(new THREE.BoxGeometry(1.9, 0.43, 0.16), green, 0, 0.76, z))
    group.add(mesh(new THREE.BoxGeometry(2, 0.07, 0.12), gold, 0, 1.01, z))
  }
  group.add(mesh(new THREE.BoxGeometry(1.45, 0.07, 0.07), gold, 0, 0.65, 1.22))
  group.add(mesh(new THREE.IcosahedronGeometry(0.15, 0), gold, 0, 0.77, 1.22))

  for (const x of [-1.01, 1.01]) {
    for (const z of [-0.78, 0.78]) {
      const wheel = mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.17, 10), dark, x, 0.34, z)
      wheel.rotation.z = Math.PI / 2
      group.add(wheel)
      const hub = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 10), cream, x * 1.045, 0.34, z)
      hub.rotation.z = Math.PI / 2
      group.add(hub)
      const pin = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8), red, x * 1.055, 0.34, z)
      pin.rotation.z = Math.PI / 2
      group.add(pin)
    }
  }
  // The handle arches up ahead of the cart so it reads from the chase camera.
  const handleStem = mesh(new THREE.BoxGeometry(0.09, 0.09, 1.2), dark, 0, 1.11, 1.67)
  handleStem.rotation.x = -0.44
  group.add(handleStem)
  group.add(mesh(new THREE.BoxGeometry(0.72, 0.1, 0.1), dark, 0, 1.36, 2.12))
  for (const x of [-0.35, 0.35]) group.add(mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), dark, x, 1.25, 2.12))

  const grinch = new THREE.Group()
  grinch.position.z = -0.16
  group.add(grinch)
  const coat = mesh(new THREE.IcosahedronGeometry(0.43, 1), green, 0, 1.47, 0)
  coat.scale.set(1.04, 1.12, 0.8)
  grinch.add(coat)
  grinch.add(mesh(new THREE.BoxGeometry(0.59, 0.1, 0.57), brown, 0, 1.22, 0.02))
  grinch.add(mesh(new THREE.BoxGeometry(0.16, 0.17, 0.06), gold, 0, 1.22, 0.32))
  for (const side of [-1, 1]) {
    const boot = mesh(new THREE.IcosahedronGeometry(0.19, 1), red, side * 0.23, 0.76, 0.23)
    boot.scale.set(1, 0.72, 1.5)
    grinch.add(boot)
    grinch.add(mesh(new THREE.IcosahedronGeometry(0.16, 1), cream, side * 0.23, 0.91, 0.12))
    const arm = mesh(new THREE.IcosahedronGeometry(0.2, 1), greenLight, side * 0.43, 1.52, 0.25)
    arm.scale.set(0.82, 1.2, 0.85)
    arm.rotation.z = side * 0.53
    grinch.add(arm)
    grinch.add(mesh(new THREE.IcosahedronGeometry(0.13, 1), cream, side * 0.53, 1.34, 0.44))
    grinch.add(mesh(new THREE.IcosahedronGeometry(0.11, 1), brown, side * 0.52, 1.27, 0.52))
  }
  const collar = mesh(new THREE.IcosahedronGeometry(0.36, 1), cream, 0, 1.76, 0.03)
  collar.scale.set(1.26, 0.44, 0.9)
  grinch.add(collar)
  grinch.add(mesh(new THREE.IcosahedronGeometry(0.14, 1), gold, 0, 1.72, 0.31))

  const head = mesh(new THREE.IcosahedronGeometry(0.3, 1), skin, 0, 2.09, 0.12)
  head.scale.set(1.04, 1.18, 0.91)
  grinch.add(head)
  const chin = mesh(new THREE.IcosahedronGeometry(0.13, 1), skinShade, 0, 1.9, 0.31)
  chin.scale.set(0.8, 1.2, 0.9)
  grinch.add(chin)
  for (const side of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.13, 0.42, 5), skin, side * 0.38, 2.11, 0.08)
    ear.rotation.z = -side * Math.PI / 2
    grinch.add(ear)
    const eye = mesh(new THREE.IcosahedronGeometry(0.067, 1), amber, side * 0.125, 2.16, 0.385)
    eye.scale.set(1.12, 0.56, 0.5)
    grinch.add(eye)
    grinch.add(mesh(new THREE.IcosahedronGeometry(0.022, 1), dark, side * 0.12, 2.16, 0.42))
    const brow = mesh(new THREE.IcosahedronGeometry(0.11, 1), hair, side * 0.14, 2.26, 0.36)
    brow.scale.set(1.1, 0.37, 0.5)
    brow.rotation.z = -side * 0.3
    grinch.add(brow)
    const lock = mesh(new THREE.ConeGeometry(0.13, 0.37, 5), hair, side * 0.26, 2.4, 0.18)
    lock.rotation.z = side * 0.55
    grinch.add(lock)
  }
  grinch.add(mesh(new THREE.IcosahedronGeometry(0.087, 1), skinShade, 0, 2.05, 0.4))
  const grin = mesh(new THREE.BoxGeometry(0.25, 0.035, 0.035), dark, 0.02, 1.98, 0.38)
  grin.rotation.z = -0.12
  grinch.add(grin)
  const hatBrim = mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.11, 9), cream, 0, 2.39, 0.08)
  grinch.add(hatBrim)
  const cap = mesh(new THREE.ConeGeometry(0.29, 0.55, 7), greenLight, -0.08, 2.67, 0.03)
  cap.rotation.z = 0.45
  grinch.add(cap)
  grinch.add(mesh(new THREE.IcosahedronGeometry(0.1, 1), cream, -0.24, 2.87, 0.03))

  return { group, reindeer: [] }
}

function addSantaDriver(sleigh: THREE.Group): void {
  const santa = new THREE.Group()
  santa.position.set(0, 0, -0.22)
  sleigh.add(santa)

  const red = mat(0xc9192c, { roughness: 0.77 })
  const redLight = mat(0xe12d35, { roughness: 0.7 })
  const white = mat(0xfff3de, { roughness: 0.95 })
  const beardShade = mat(0xdedbd4, { roughness: 0.96 })
  const skin = mat(0xf3b690, { roughness: 0.88 })
  const blush = mat(0xe88479, { roughness: 0.9 })
  const brown = mat(0x40271e, { roughness: 0.83 })
  const blue = mat(0x368ac1, { roughness: 0.35 })
  const black = mat(0x131b25, { roughness: 0.55 })
  const gold = mat(0xe6b948, { metalness: 0.55, roughness: 0.4 })

  const body = mesh(new THREE.IcosahedronGeometry(0.49, 1), red, 0, 1.56, 0)
  body.scale.set(1.14, 0.88, 0.9)
  santa.add(body)
  const chestFur = mesh(new THREE.IcosahedronGeometry(0.24, 1), white, 0, 1.53, 0.36)
  chestFur.scale.set(0.8, 1.15, 0.43)
  santa.add(chestFur)
  santa.add(mesh(new THREE.BoxGeometry(0.76, 0.11, 0.58), brown, 0, 1.28, 0.03))
  santa.add(mesh(new THREE.BoxGeometry(0.21, 0.17, 0.07), gold, 0, 1.28, 0.36))

  const head = mesh(new THREE.IcosahedronGeometry(0.32, 1), skin, 0, 2.08, 0.14)
  head.scale.set(1.1, 1.08, 0.93)
  santa.add(head)
  const backHair = mesh(new THREE.IcosahedronGeometry(0.33, 1), white, 0, 2.07, -0.08)
  backHair.scale.set(1.12, 1.04, 0.58)
  santa.add(backHair)
  for (const side of [-1, 1]) {
    const cheek = mesh(new THREE.IcosahedronGeometry(0.115, 1), blush, side * 0.235, 2.01, 0.36)
    cheek.scale.set(1.1, 0.8, 0.62)
    santa.add(cheek)
    santa.add(mesh(new THREE.IcosahedronGeometry(0.075, 1), white, side * 0.13, 2.17, 0.407))
    santa.add(mesh(new THREE.IcosahedronGeometry(0.046, 1), blue, side * 0.13, 2.17, 0.465))
    santa.add(mesh(new THREE.IcosahedronGeometry(0.021, 1), black, side * 0.13, 2.17, 0.498))
    const brow = mesh(new THREE.IcosahedronGeometry(0.105, 1), white, side * 0.13, 2.285, 0.42)
    brow.scale.set(1.1, 0.32, 0.42)
    brow.rotation.z = side * 0.2
    santa.add(brow)
  }
  santa.add(mesh(new THREE.IcosahedronGeometry(0.104, 1), blush, 0, 2.05, 0.48))

  const beard = mesh(new THREE.IcosahedronGeometry(0.34, 1), white, 0, 1.76, 0.32)
  beard.scale.set(1.1, 0.93, 0.72)
  santa.add(beard)
  for (const side of [-1, 0, 1]) {
    const tuft = mesh(new THREE.ConeGeometry(0.135, 0.34, 5), side === 0 ? white : beardShade, side * 0.2, 1.48, 0.39)
    tuft.rotation.z = Math.PI + side * 0.16
    santa.add(tuft)
  }
  for (const side of [-1, 1]) {
    const moustache = mesh(new THREE.IcosahedronGeometry(0.14, 1), white, side * 0.125, 1.995, 0.46)
    moustache.scale.set(1.15, 0.52, 0.7)
    moustache.rotation.z = side * 0.25
    santa.add(moustache)
    const sideburn = mesh(new THREE.IcosahedronGeometry(0.12, 1), beardShade, side * 0.29, 1.91, 0.24)
    sideburn.scale.set(0.7, 1.5, 0.8)
    santa.add(sideburn)
  }

  const brim = mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 10), white, 0, 2.38, 0.13)
  brim.scale.z = 0.9
  santa.add(brim)
  const cap = mesh(new THREE.ConeGeometry(0.33, 0.55, 8), redLight, -0.08, 2.67, 0.06)
  cap.rotation.z = 0.43
  santa.add(cap)
  santa.add(mesh(new THREE.IcosahedronGeometry(0.115, 1), white, -0.24, 2.89, 0.05))

  for (const side of [-1, 1]) {
    const arm = mesh(new THREE.IcosahedronGeometry(0.22, 1), red, side * 0.43, 1.59, 0.27)
    arm.scale.set(0.82, 1.27, 0.82)
    arm.rotation.z = side * 0.56
    santa.add(arm)
    santa.add(mesh(new THREE.IcosahedronGeometry(0.13, 1), white, side * 0.52, 1.42, 0.43))
    santa.add(mesh(new THREE.IcosahedronGeometry(0.115, 1), brown, side * 0.52, 1.34, 0.5))
  }
}

export function createReindeer(rudolph: boolean): ReindeerRig {
  const group = new THREE.Group()
  const fur = mat(rudolph ? 0x8a4b2a : 0x7a4a2c, { roughness: 0.78 })
  const furDark = mat(0x5c3420, { roughness: 0.8 })
  const antler = mat(0xcbb48a, { roughness: 0.6 })
  const hoof = mat(0x2b211c, { roughness: 0.7 })

  const body = mesh(new THREE.BoxGeometry(0.62, 0.58, 1.15), fur, 0, 0.92, 0)
  const chest = mesh(new THREE.BoxGeometry(0.5, 0.46, 0.4), fur, 0, 0.95, 0.62)
  const neck = mesh(new THREE.BoxGeometry(0.28, 0.5, 0.28), fur, 0, 1.22, 0.78)
  neck.rotation.x = -0.4
  const head = mesh(new THREE.BoxGeometry(0.34, 0.32, 0.46), fur, 0, 1.42, 1.02)
  const snout = mesh(new THREE.BoxGeometry(0.22, 0.18, 0.24), furDark, 0, 1.34, 1.3)
  const earL = mesh(new THREE.BoxGeometry(0.08, 0.18, 0.1), furDark, -0.16, 1.62, 0.96)
  const earR = mesh(new THREE.BoxGeometry(0.08, 0.18, 0.1), furDark, 0.16, 1.62, 0.96)
  const tail = mesh(new THREE.BoxGeometry(0.12, 0.12, 0.22), furDark, 0, 1.05, -0.64)

  group.add(body, chest, neck, head, snout, earL, earR, tail)

  const antlerL = new THREE.Group()
  antlerL.position.set(-0.1, 1.58, 0.98)
  antlerL.add(mesh(new THREE.BoxGeometry(0.06, 0.42, 0.06), antler, 0, 0.2, 0))
  antlerL.add(mesh(new THREE.BoxGeometry(0.22, 0.05, 0.05), antler, -0.1, 0.32, 0.02))
  antlerL.add(mesh(new THREE.BoxGeometry(0.05, 0.18, 0.05), antler, -0.18, 0.42, 0.02))
  const antlerR = antlerL.clone()
  antlerR.position.x = 0.1
  antlerR.scale.x = -1
  group.add(antlerL, antlerR)

  const legs: THREE.Object3D[] = []
  const legPos: Array<[number, number]> = [
    [-0.2, 0.38],
    [0.2, 0.38],
    [-0.2, -0.38],
    [0.2, -0.38],
  ]
  for (const [x, z] of legPos) {
    const leg = new THREE.Group()
    leg.position.set(x, 0.72, z)
    leg.add(mesh(new THREE.BoxGeometry(0.12, 0.62, 0.12), furDark, 0, -0.31, 0))
    leg.add(mesh(new THREE.BoxGeometry(0.14, 0.1, 0.18), hoof, 0, -0.64, 0.02))
    group.add(leg)
    legs.push(leg)
  }

  let nose: THREE.Mesh | null = null
  if (rudolph) {
    nose = mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      mat(0xff2a2a, { emissive: 0xff1a1a, emissiveIntensity: 2.4, roughness: 0.3, flat: false }),
      0,
      1.36,
      1.44,
    )
    group.add(nose)
    const glow = new THREE.PointLight(0xff3b3b, 1.4, 6, 2)
    glow.position.set(0, 1.36, 1.5)
    group.add(glow)
  }

  return { group, legs, nose, baseY: 0 }
}

export function animateReindeer(rig: ReindeerRig, time: number, speed: number, phase: number): void {
  const gait = time * (5.5 + Math.min(speed, 18) * 0.35) + phase
  const swing = 0.35 + Math.min(speed, 16) * 0.025
  rig.legs.forEach((leg, i) => {
    const dir = i % 2 === 0 ? 1 : -1
    const pair = i < 2 ? 0 : Math.PI
    leg.rotation.x = Math.sin(gait + pair) * swing * dir
  })
  rig.group.position.y = rig.baseY + Math.abs(Math.sin(gait)) * 0.06
  if (rig.nose) {
    const pulse = 1.8 + Math.sin(time * 6) * 0.7
    const material = rig.nose.material as THREE.MeshStandardMaterial
    material.emissiveIntensity = pulse
  }
}

const WALL_COLORS = [0xf3e6d4, 0xe4c7a4, 0xc98468, 0xd9c3a4, 0xb7c0c6, 0xc9a27a]
const SNOW_CAP = new THREE.MeshBasicMaterial({ color: 0xf8fcff })

export function createBuilding(kind: BuildingSpecKind, w: number, d: number, h: number): BuildingRig {
  const group = new THREE.Group()
  const grey: THREE.Object3D[] = []
  const festive: THREE.Object3D[] = []
  const windows: THREE.MeshStandardMaterial[] = []

  const greyBody = mat(kind === 'tower' ? 0x8b939c : 0x9aa3ab, { roughness: 0.86 })
  const greyRoof = mat(0x5a636c, { roughness: 0.82 })
  const wallIndex = Math.abs(Math.round(w * 10 + d * 7 + h * 3)) % WALL_COLORS.length
  const wallColor = kind === 'hq' ? 0xc98468 : kind === 'shop' ? 0xf0e2cc : kind === 'tower' ? 0xb7c0c6 : WALL_COLORS[wallIndex]
  const warmBody = mat(wallColor ?? 0xf3e6d4, { roughness: 0.68 })
  const snow = mat(0xf7fbfe, { roughness: 0.92 })
  const snowCap = SNOW_CAP
  const trim = mat(0xb4232c, { roughness: 0.55 })

  const bodyGrey = mesh(new THREE.BoxGeometry(w, h, d), greyBody, 0, h * 0.5, 0)
  const bodyWarm = mesh(new THREE.BoxGeometry(w, h, d), warmBody, 0, h * 0.5, 0)
  bodyWarm.visible = false
  group.add(bodyGrey, bodyWarm)
  grey.push(bodyGrey)
  festive.push(bodyWarm)

  const roofHeight = kind === 'hq' ? 2.7 : 2.15
  if (kind === 'tower') {
    const roofG = mesh(new THREE.BoxGeometry(w + 0.3, 0.35, d + 0.3), greyRoof, 0, h + 0.15, 0)
    const roofS = mesh(new THREE.BoxGeometry(w + 0.7, 0.55, d + 0.7), snowCap, 0, h + 0.32, 0)
    roofS.visible = false
    group.add(roofG, roofS)
    grey.push(roofG)
    festive.push(roofS)
  } else {
    const roofG = makeRoof(w + 0.5, d + 0.4, roofHeight, greyRoof)
    const roofS = makeRoof(w + 1.15, d + 0.95, roofHeight + 0.35, snowCap)
    roofG.position.y = h
    roofS.position.y = h + 0.12
    roofS.visible = false
    group.add(roofG, roofS)
    grey.push(roofG)
    festive.push(roofS)
    const chimney = mesh(new THREE.BoxGeometry(0.5, 1.25, 0.5), mat(0x8a5a48, { roughness: 0.8 }), w * 0.22, h + 1.45, -d * 0.12)
    const chimneySnow = mesh(new THREE.BoxGeometry(0.62, 0.18, 0.62), snow, w * 0.22, h + 2.12, -d * 0.12)
    chimney.visible = false
    chimneySnow.visible = false
    group.add(chimney, chimneySnow)
    festive.push(chimney, chimneySnow)
  }

  const windowMatGrey = new THREE.MeshStandardMaterial({
    color: 0x4d565e,
    roughness: 0.4,
    metalness: 0.1,
    emissive: 0x1a1e22,
    flatShading: true,
  })
  const windowMatWarm = new THREE.MeshStandardMaterial({
    color: 0xffe2a0,
    roughness: 0.28,
    emissive: 0xffb43a,
    emissiveIntensity: 2.2,
    flatShading: true,
  })
  windows.push(windowMatWarm)

  const rows = kind === 'tower' ? Math.max(2, Math.floor(h / 3.2)) : 1
  const faces: Array<{ x: number; z: number; yaw: number; span: number }> = [
    { x: 0, z: d * 0.5, yaw: 0, span: w },
    { x: 0, z: -d * 0.5, yaw: Math.PI, span: w },
    { x: w * 0.5, z: 0, yaw: Math.PI * 0.5, span: d },
    { x: -w * 0.5, z: 0, yaw: -Math.PI * 0.5, span: d },
  ]
  for (const face of faces) {
    for (let row = 0; row < rows; row += 1) {
      for (const side of [-1, 1]) {
        const along = side * face.span * 0.22
        const wy = kind === 'tower' ? 2.2 + row * 3 : h * 0.58
        const paneG = mesh(new THREE.BoxGeometry(0.92, 1.08, 0.1), windowMatGrey)
        const paneW = mesh(new THREE.BoxGeometry(0.98, 1.14, 0.12), windowMatWarm)
        placeOnFace(paneG, face, along, wy, 0.06)
        placeOnFace(paneW, face, along, wy, 0.08)
        paneW.visible = false
        group.add(paneG, paneW)
        grey.push(paneG)
        festive.push(paneW)
      }
    }
    const doorG = mesh(new THREE.BoxGeometry(0.92, 1.62, 0.1), mat(0x5c656d))
    const doorW = mesh(new THREE.BoxGeometry(0.98, 1.68, 0.12), mat(0x6b3a22, { roughness: 0.6 }))
    placeOnFace(doorG, face, 0, 0.82, 0.06)
    placeOnFace(doorW, face, 0, 0.84, 0.08)
    doorW.visible = false
    group.add(doorG, doorW)
    grey.push(doorG)
    festive.push(doorW)
  }

  addFestiveDecor(group, festive, kind, w, d, h, roofHeight, trim, snow, faces)

  return { group, grey, festive, windows }
}

function placeOnFace(
  item: THREE.Object3D,
  face: { x: number; z: number; yaw: number },
  along: number,
  y: number,
  outward: number,
): void {
  const nx = Math.sin(face.yaw)
  const nz = Math.cos(face.yaw)
  const tx = Math.cos(face.yaw)
  const tz = -Math.sin(face.yaw)
  item.position.set(face.x + tx * along + nx * outward, y, face.z + tz * along + nz * outward)
  item.rotation.y = face.yaw
}

function addFestiveDecor(
  group: THREE.Group,
  festive: THREE.Object3D[],
  kind: BuildingSpecKind,
  w: number,
  d: number,
  h: number,
  roofHeight: number,
  trim: THREE.Material,
  snow: THREE.Material,
  faces: Array<{ x: number; z: number; yaw: number; span: number }>,
): void {
  const bulbColors = [0xffd36a, 0xff4d5a, 0x3dce72, 0x5ad7ff]
  const eavesY = kind === 'tower' ? h + 0.48 : h + 0.22
  const glow = mat(0xffe08a, { emissive: 0xffc14d, emissiveIntensity: 1.6, roughness: 0.35 })

  for (const face of faces) {
    const strip = mesh(new THREE.BoxGeometry(face.span * 0.92, 0.08, 0.08), glow)
    placeOnFace(strip, face, 0, eavesY, 0.16)
    strip.visible = false
    group.add(strip)
    festive.push(strip)

    const bulbs = Math.max(5, Math.round(face.span / 0.85))
    for (let i = 0; i < bulbs; i += 1) {
      const along = -face.span * 0.42 + (i / Math.max(1, bulbs - 1)) * face.span * 0.84
      const color = bulbColors[i % bulbColors.length] as number
      const bulb = mesh(
        new THREE.SphereGeometry(0.16, 8, 8),
        mat(color, { emissive: color, emissiveIntensity: 2.8, roughness: 0.28, flat: false }),
      )
      placeOnFace(bulb, face, along, eavesY - 0.16, 0.2)
      bulb.visible = false
      group.add(bulb)
      festive.push(bulb)
    }

    const wreath = mesh(new THREE.TorusGeometry(0.38, 0.09, 8, 14), mat(0x1f7a3a, { roughness: 0.5 }))
    const bow = mesh(new THREE.BoxGeometry(0.28, 0.16, 0.1), trim)
    placeOnFace(wreath, face, 0, 1.72, 0.16)
    placeOnFace(bow, face, 0, 1.42, 0.2)
    wreath.visible = false
    bow.visible = false
    group.add(wreath, bow)
    festive.push(wreath, bow)

    if (kind === 'shop' || kind === 'hq') {
      const garland = mesh(
        new THREE.TorusGeometry(Math.min(1.5, face.span * 0.28), 0.07, 6, 14, Math.PI),
        mat(0x1f7a3a, { roughness: 0.5 }),
      )
      placeOnFace(garland, face, 0, h * 0.8, 0.14)
      garland.rotation.z = Math.PI
      garland.visible = false
      group.add(garland)
      festive.push(garland)
      for (const side of [-1, 1]) {
        const cane = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.45, 6), mat(0xf7f4ef, { roughness: 0.4 }))
        const stripe = mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.2, 6), trim)
        placeOnFace(cane, face, side * face.span * 0.36, 0.72, 0.28)
        placeOnFace(stripe, face, side * face.span * 0.36, 1.05, 0.28)
        cane.visible = false
        stripe.visible = false
        group.add(cane, stripe)
        festive.push(cane, stripe)
      }
    }
  }

  if (kind === 'hq') {
    const sign = mesh(new THREE.BoxGeometry(3.6, 0.72, 0.12), trim)
    placeOnFace(sign, faces[0] as { x: number; z: number; yaw: number; span: number }, 0, h * 0.78, 0.16)
    sign.visible = false
    group.add(sign)
    festive.push(sign)
  }

  const tree = createTree()
  setTreeConverted(tree, true)
  tree.group.position.set(w * 0.72 + 0.8, 0, d * 0.55 + 0.6)
  tree.group.scale.setScalar(1.05)
  tree.group.name = 'festiveTree'
  tree.group.visible = false
  group.add(tree.group)
  festive.push(tree.group)

  const porchSnow = mesh(new THREE.BoxGeometry(1.6, 0.1, 0.8), snow, 0, 0.08, d * 0.5 + 0.45)
  porchSnow.visible = false
  group.add(porchSnow)
  festive.push(porchSnow)
  void roofHeight
}

type BuildingSpecKind = 'house' | 'shop' | 'tower' | 'hq'

function makeRoof(w: number, d: number, h: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape()
  shape.moveTo(-w * 0.5, 0)
  shape.lineTo(w * 0.5, 0)
  shape.lineTo(0, h)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false })
  geo.translate(0, 0, -d * 0.5)
  const roof = mesh(geo, material)
  return roof
}

export function setBuildingConverted(rig: BuildingRig, converted: boolean): void {
  for (const item of rig.grey) item.visible = !converted
  for (const item of rig.festive) item.visible = converted
}

export function createTree(): TreeRig {
  const group = new THREE.Group()
  const bare = new THREE.Group()
  const festive = new THREE.Group()
  const trunk = mat(0x6a5648, { roughness: 0.86 })
  const branch = mat(0x7d746c, { roughness: 0.84 })
  const pine = mat(0x1f7a3c, { roughness: 0.7 })
  const pineDark = mat(0x176433, { roughness: 0.72 })
  const starMat = mat(0xffe27a, { emissive: 0xffd15a, emissiveIntensity: 1.8, roughness: 0.35 })

  bare.add(mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 5), trunk, 0, 0.8, 0))
  bare.add(mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), branch, 0, 1.5, 0))
  bare.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 1.1), branch, 0.1, 1.9, 0))
  bare.add(mesh(new THREE.BoxGeometry(0.9, 0.07, 0.07), branch, -0.15, 2.2, 0.1))

  festive.add(mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.7, 6), mat(0x6b4228, { roughness: 0.8 }), 0, 0.35, 0))
  festive.add(mesh(new THREE.ConeGeometry(1.35, 1.5, 7), pineDark, 0, 1.25, 0))
  festive.add(mesh(new THREE.ConeGeometry(1.05, 1.35, 7), pine, 0, 2.05, 0))
  festive.add(mesh(new THREE.ConeGeometry(0.7, 1.15, 7), pine, 0, 2.8, 0))
  const star = mesh(new THREE.OctahedronGeometry(0.18, 0), starMat, 0, 3.5, 0)
  festive.add(star)
  festive.visible = false

  group.add(bare, festive)
  return { group, bare, festive }
}

export function setTreeConverted(rig: TreeRig, converted: boolean): void {
  rig.bare.visible = !converted
  rig.festive.visible = converted
}

export function createCar(): THREE.Group {
  const group = new THREE.Group()
  const body = mat(0x8d959c, { roughness: 0.55, metalness: 0.2 })
  const cabin = mat(0x6f787f, { roughness: 0.4, metalness: 0.25 })
  const wheel = mat(0x2c3136, { roughness: 0.7 })
  group.add(mesh(new THREE.BoxGeometry(1.5, 0.5, 3.1), body, 0, 0.48, 0))
  group.add(mesh(new THREE.BoxGeometry(1.35, 0.48, 1.5), cabin, 0, 0.92, -0.15))
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8)
  const positions: Array<[number, number]> = [
    [-0.78, 0.95],
    [0.78, 0.95],
    [-0.78, -0.95],
    [0.78, -0.95],
  ]
  for (const [x, z] of positions) {
    const w = mesh(wheelGeo, wheel, x, 0.28, z)
    w.rotation.z = Math.PI * 0.5
    group.add(w)
  }
  return group
}

export function createPedestrian(): THREE.Group {
  const group = new THREE.Group()
  const grey = mat(0x8b939a, { roughness: 0.8 })
  group.add(mesh(new THREE.BoxGeometry(0.38, 0.7, 0.24), grey, 0, 0.85, 0))
  group.add(mesh(new THREE.SphereGeometry(0.16, 6, 6), grey, 0, 1.32, 0))
  group.add(mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), grey, -0.12, 0.28, 0))
  group.add(mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), grey, 0.12, 0.28, 0))
  return group
}

export function createElf(): THREE.Group {
  const group = new THREE.Group()
  const green = mat(0x1f8a45, { roughness: 0.62 })
  const red = mat(0xd12632, { roughness: 0.55 })
  const skin = mat(0xf0c7a4, { roughness: 0.7, flat: false })
  const boot = mat(0x3a2418, { roughness: 0.7 })
  group.add(mesh(new THREE.BoxGeometry(0.42, 0.62, 0.28), green, 0, 0.78, 0))
  group.add(mesh(new THREE.SphereGeometry(0.17, 7, 7), skin, 0, 1.24, 0))
  const hat = mesh(new THREE.ConeGeometry(0.2, 0.38, 6), red, 0, 1.5, 0)
  group.add(hat)
  group.add(mesh(new THREE.BoxGeometry(0.13, 0.42, 0.13), green, -0.12, 0.28, 0))
  group.add(mesh(new THREE.BoxGeometry(0.13, 0.42, 0.13), green, 0.12, 0.28, 0))
  group.add(mesh(new THREE.BoxGeometry(0.16, 0.1, 0.22), boot, -0.12, 0.06, 0.03))
  group.add(mesh(new THREE.BoxGeometry(0.16, 0.1, 0.22), boot, 0.12, 0.06, 0.03))
  const armL = mesh(new THREE.BoxGeometry(0.1, 0.42, 0.1), green, -0.28, 0.86, 0)
  const armR = mesh(new THREE.BoxGeometry(0.1, 0.42, 0.1), green, 0.28, 0.86, 0)
  armL.name = 'armL'
  armR.name = 'armR'
  group.add(armL, armR)
  return group
}

export function createStreetLamp(): THREE.Group {
  const group = new THREE.Group()
  const pole = mat(0x4d565e, { roughness: 0.55, metalness: 0.25 })
  const lamp = mat(0xfff1c2, { emissive: 0xffd27a, emissiveIntensity: 2.6, roughness: 0.28, flat: false })
  group.add(mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.2, 6), pole, 0, 2.1, 0))
  group.add(mesh(new THREE.BoxGeometry(0.7, 0.08, 0.08), pole, 0.28, 4.15, 0))
  const head = mesh(new THREE.SphereGeometry(0.18, 8, 8), lamp, 0.58, 4.02, 0)
  head.name = 'lampHead'
  group.add(head)
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 18),
    new THREE.MeshBasicMaterial({
      color: 0xffe2a8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  )
  pool.rotation.x = -Math.PI * 0.5
  pool.position.set(0.4, 0.21, 0)
  pool.name = 'lampPool'
  group.add(pool)
  return group
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const item = obj as THREE.Mesh
    if (item.geometry) item.geometry.dispose()
  })
}
