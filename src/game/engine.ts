import * as THREE from 'three'
import { GameAudio } from './audio'
import {
  BLOCK,
  ROAD,
  generateCity,
  isRoadCoord,
  roadCenter,
  type CityData,
} from './city'
import {
  animateReindeer,
  createBuilding,
  createCar,
  createElf,
  createPedestrian,
  createSleigh,
  createStreetLamp,
  createTree,
  disposeObject,
  setBuildingConverted,
  setTreeConverted,
  type BuildingRig,
  type SleighRig,
  type TreeRig,
} from './models'
import { randomSeed } from './rng'
import { matchWinner, resolveOwner } from './territory'
import { TRAP_TRIGGER_RADIUS, trapTriggered } from './trap'
import {
  TIERS,
  otherCharacter,
  ownerFor,
  type Character,
  type HudSnapshot,
  type MapSnapshot,
  type Owner,
  type RunStats,
  type TierId,
} from './types'

const CELL = 4
const BASE_RADIUS = 11.2
const ELF_RADIUS = 16
const JINGLE_RADIUS = 21
const TURF_SPEED = 1.75
const GRINCH_CAPTURE_SPEED = 1.3
const GRINCH_SLED_SPEED = 38
const TRAP_RADIUS = 18
const STEAL_RADIUS = 38
type SantaPower = 'elves' | 'jingle' | 'express'
type GrinchPower = 'sled' | 'trap' | 'steal'
interface ElfScout { group: THREE.Group; angle: number; orbit: number; life: number }
interface GiftTrap { group: THREE.Group; x: number; z: number; fuse: number; ownerClear: boolean }
interface TrapExplosion {
  group: THREE.Group
  shards: THREE.InstancedMesh
  flash: THREE.Mesh
  cloud: THREE.Mesh
  particles: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; size: number }[]
  life: number
}
const GRINCH_BUILDING_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x7ba85c, roughness: 0.82 })
const GRINCH_TREE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x50873e, roughness: 0.86 })
const SANTA_ACTOR_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xd5f0fb, roughness: 0.7 })
const GRINCH_ACTOR_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x69a94a, roughness: 0.7 })

interface BuildingActor {
  rig: BuildingRig
  x: number
  z: number
  hw: number
  hd: number
  h: number
  converted: boolean
  pop: number
  treePop: number
}

interface TreeActor {
  rig: TreeRig
  x: number
  z: number
  converted: boolean
  pop: number
  baseScale: number
}

interface FestiveBit {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  spin: number
  scale: number
  star: boolean
  slot: number
}

interface BurstRing {
  mesh: THREE.Mesh
  flash: THREE.Mesh
  life: number
}

interface CarActor {
  group: THREE.Group
  x: number
  z: number
  axis: 'x' | 'z'
  dir: number
  speed: number
  lane: number
}

interface PedActor {
  group: THREE.Group
  x: number
  z: number
  angle: number
  radiusX: number
  radiusZ: number
  cx: number
  cz: number
  speed: number
}

interface Spark {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
}

export interface EngineHandlers {
  onHud: (hud: HudSnapshot) => void
  onResult: (stats: RunStats) => void
}

declare global {
  interface Window {
    __santaGame?: {
      getHud: () => HudSnapshot
      getMap: () => MapSnapshot
      setTimeLeft: (seconds: number) => void
      setPositions: (player: { x: number; z: number }, computer: { x: number; z: number }) => void
      claimAt: (x: number, z: number, character: Character) => void
    }
  }
}

export class GameEngine {
  private canvas: HTMLCanvasElement
  private handlers: EngineHandlers
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private clock = new THREE.Timer()
  private audio = new GameAudio()
  private raf = 0
  private running = true

  private world = new THREE.Group()
  private sleigh: SleighRig | null = null
  private computerSleigh: SleighRig | null = null
  private city: CityData | null = null
  private tierId: TierId = 'suburbs'
  private playerCharacter: Character = 'santa'
  private seed = 1

  private snowTiles: THREE.InstancedMesh | null = null
  private roadTiles: THREE.InstancedMesh | null = null
  private grinchTiles: THREE.InstancedMesh | null = null
  private grinchRoadTiles: THREE.InstancedMesh | null = null
  private bankTiles: THREE.InstancedMesh | null = null
  private bankCount = 0
  private dashes: THREE.InstancedMesh | null = null
  private icePatches: { x: number; z: number; radius: number; mesh: THREE.Mesh }[] = []
  private crashTimer = 0
  private slushTimer = 0
  private alert = ''
  private alertTimer = 0
  private cellConverted: Uint8Array = new Uint8Array(0)
  private cellRoad: Uint8Array = new Uint8Array(0)
  private cols = 0
  private rows = 0
  private convertedCount = 0
  private grinchCount = 0
  private trackMesh: THREE.InstancedMesh | null = null
  private trackIndex = 0
  private lastTrackX = 0
  private lastTrackZ = 0

  private buildings: BuildingActor[] = []
  private trees: TreeActor[] = []
  private cars: CarActor[] = []
  private peds: PedActor[] = []
  private sparks: Spark[] = []
  private sparkPoints: THREE.Points | null = null
  private confetti: THREE.InstancedMesh | null = null
  private stars: THREE.InstancedMesh | null = null
  private festiveBits: FestiveBit[] = []
  private burstRings: BurstRing[] = []
  private burstCount = 0

  private ribbon: THREE.Mesh | null = null
  private ribbonCore: THREE.Mesh | null = null
  private frost: THREE.Mesh | null = null
  private snow: THREE.Points | null = null
  private snowVel: Float32Array = new Float32Array(0)

  private keys = new Set<string>()
  private joystick = { x: 0, y: 0 }
  private player = { x: 0, z: 0, heading: 0, speed: 0 }
  private computer = { x: 0, z: 0, heading: Math.PI, speed: 0 }
  private santaCooldowns = { elves: 0, jingle: 0, express: 0 }
  private elves: ElfScout[] = []
  private jingleStun = 0
  private jingleRing: { mesh: THREE.Mesh; life: number } | null = null
  private santaFlight: { dx: number; dz: number; remaining: number } | null = null
  private grinchCooldowns = { sled: 0, trap: 0, steal: 0 }
  private grinchSledTime = 0
  private grinchHaste = 0
  private santaSlow = 0
  private santaPull = 0
  private stealCharge: { x: number; z: number; radius: number; time: number } | null = null
  private giftTraps: GiftTrap[] = []
  private trapExplosions: TrapExplosion[] = []
  private grinchTrailX = 0
  private grinchTrailZ = 0
  private grinchRings: { mesh: THREE.Mesh; life: number; duration: number }[] = []
  private grinchRocketFx: THREE.Group | null = null
  private aiPath: { x: number; z: number }[] = []
  private aiRetarget = 0
  private decorationTimer = 0
  private timeLeft = 120
  private streak = 0
  private streakTimer = 0
  private streakCooldown = 0
  private paused = false
  private menuOpen = false
  private playing = false
  private attract = true
  private ended = false
  private musicOn = true
  private sfxOn = true
  private hiddenTab = false
  private hudTimer = 0
  private bellTimer = 0
  private attractAngle = 0
  private lastSteer = 0
  private dummy = new THREE.Object3D()
  private disposed = false

  constructor(canvas: HTMLCanvasElement, handlers: EngineHandlers) {
    this.canvas = canvas
    this.handlers = handlers
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0xe4eef4)
    this.scene.fog = new THREE.FogExp2(0xe4eef4, 0.011)
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.8, 280)

    const hemi = new THREE.HemisphereLight(0xf2f7fb, 0x8b97a3, 0.95)
    const sun = new THREE.DirectionalLight(0xfff4e4, 1.35)
    sun.position.set(40, 70, 24)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.near = 4
    sun.shadow.camera.far = 180
    sun.shadow.camera.left = -70
    sun.shadow.camera.right = 70
    sun.shadow.camera.top = 70
    sun.shadow.camera.bottom = -70
    sun.shadow.bias = -0.0008
    this.scene.add(hemi, sun, this.world)
    this.clock.connect(document)

    this.bindInput()
    this.resize()
    window.addEventListener('resize', this.resize)
    document.addEventListener('visibilitychange', this.onVisibility)
    this.startAttract('suburbs')
    this.loop()
    this.exposeDebug()
  }

  startAttract(tierId: TierId, character: Character = this.playerCharacter): void {
    this.attract = true
    this.playing = false
    this.ended = false
    this.paused = false
    this.menuOpen = false
    this.tierId = tierId
    this.playerCharacter = character
    this.seed = randomSeed()
    this.buildWorld(tierId, this.seed)
    this.timeLeft = TIERS[tierId].time
  }

  startRun(tierId: TierId, character: Character = this.playerCharacter, seed = randomSeed()): void {
    this.attract = false
    this.playing = true
    this.ended = false
    this.paused = false
    this.menuOpen = false
    this.tierId = tierId
    this.playerCharacter = character
    this.seed = seed
    this.buildWorld(tierId, seed)
    this.timeLeft = TIERS[tierId].time
    this.streak = 0
    this.alert = ''
    this.alertTimer = 0
    this.crashTimer = 0
    void this.audio.unlock().then(() => {
      if (this.playing && !this.paused && !this.hiddenTab && this.musicOn) this.audio.startBgm()
    })
    this.emitHud()
  }

  restartSeed(): void {
    this.startRun(this.tierId, this.playerCharacter, this.seed)
  }

  newTown(): void {
    this.startRun(this.tierId, this.playerCharacter, randomSeed())
  }

  quitToTitle(): void {
    this.audio.stopHum()
    this.audio.stopBgm()
    this.startAttract(this.tierId)
    this.emitHud()
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    this.menuOpen = paused
    if (paused) {
      this.audio.stopHum()
      this.audio.stopBgm()
    } else if (this.playing && !this.hiddenTab && this.musicOn) {
      this.audio.startBgm()
    }
    this.emitHud()
  }

  setMenuOpen(open: boolean): void {
    this.setPaused(open)
  }

  setSound(on: boolean): void {
    this.setSfx(on)
  }

  toggleSound(): void {
    this.setSfx(!this.sfxOn)
  }

  setMusic(on: boolean): void {
    this.musicOn = on
    this.audio.setMusic(on)
    if (on && this.playing && !this.paused && !this.hiddenTab) {
      void this.audio.unlock().then(() => {
        if (this.musicOn && this.playing && !this.paused && !this.hiddenTab) this.audio.startBgm()
      })
    }
    this.emitHud()
  }

  toggleMusic(): void {
    this.setMusic(!this.musicOn)
  }

  setSfx(on: boolean): void {
    this.sfxOn = on
    this.audio.setSfx(on)
    this.emitHud()
  }

  toggleSfx(): void {
    this.setSfx(!this.sfxOn)
  }

  setJoystick(x: number, y: number): void {
    this.joystick.x = x
    this.joystick.y = y
  }

  useSantaPower(power: SantaPower): void {
    if (!this.playing || this.ended || this.paused || this.hiddenTab || this.playerCharacter !== 'santa') return
    if (this.santaPowerActive(power)) { this.cancelSantaPower(power); return }
    this.castSantaPower(power)
  }

  useGrinchPower(power: GrinchPower): void {
    if (!this.playing || this.ended || this.paused || this.hiddenTab || this.playerCharacter !== 'grinch') return
    if (this.grinchPowerActive(power)) { this.cancelGrinchPower(power); return }
    this.castGrinchPower(power)
  }

  getHud(): HudSnapshot {
    return this.snapshotHud()
  }

  getMap(): MapSnapshot {
    const city = this.city
    if (!city) {
      return { extent: 1, blocks: [], playerX: 0, playerZ: 0, playerHeading: 0, computerX: 0, computerZ: 0, computerHeading: 0, playerCharacter: this.playerCharacter }
    }
    return {
      extent: city.extent,
      blocks: city.blocks.map((block) => ({
        x: block.x,
        z: block.z,
        santa: this.blockConversion(block.x, block.z, 1),
        grinch: this.blockConversion(block.x, block.z, 2),
        park: block.park,
      })),
      playerX: this.player.x,
      playerZ: this.player.z,
      playerHeading: this.player.heading,
      computerX: this.computer.x,
      computerZ: this.computer.z,
      computerHeading: this.computer.heading,
      playerCharacter: this.playerCharacter,
    }
  }

  dispose(): void {
    this.disposed = true
    this.running = false
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('keydown', this.onKeyDown, true)
    window.removeEventListener('keyup', this.onKeyUp, true)
    window.removeEventListener('blur', this.onBlur)
    this.clearWorld()
    this.clock.disconnect()
    this.audio.dispose()
    this.renderer.dispose()
    delete window.__santaGame
  }

  private bindInput(): void {
    window.addEventListener('keydown', this.onKeyDown, true)
    window.addEventListener('keyup', this.onKeyUp, true)
    window.addEventListener('blur', this.onBlur)
  }

  private inputCode(event: KeyboardEvent): string {
    const key = event.key.toLowerCase()
    if ('wasdqer'.includes(key) && key.length === 1) return `Key${key.toUpperCase()}`
    return event.code
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const code = this.inputCode(event)
    if (this.playing && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      event.preventDefault()
    }
    if (code !== 'Space') this.keys.add(code)
    if (code === 'Escape' && this.playing && !this.ended) {
      this.setMenuOpen(!this.menuOpen)
    }
    if (this.playing && this.playerCharacter === 'santa' && ['KeyQ', 'KeyE', 'KeyR'].includes(code)) {
      event.preventDefault()
      if (!event.repeat) this.useSantaPower(code === 'KeyQ' ? 'elves' : code === 'KeyE' ? 'jingle' : 'express')
    }
    if (this.playing && this.playerCharacter === 'grinch' && ['KeyQ', 'KeyE', 'KeyR'].includes(code)) {
      event.preventDefault()
      if (!event.repeat) this.useGrinchPower(code === 'KeyQ' ? 'sled' : code === 'KeyE' ? 'trap' : 'steal')
    }
  }

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(this.inputCode(event))
  }

  private onBlur = (): void => { this.keys.clear() }

  private onVisibility = (): void => {
    this.hiddenTab = document.hidden
    if (this.hiddenTab) {
      this.audio.stopBgm()
      this.audio.stopHum()
    } else if (this.playing && !this.paused && !this.ended && this.musicOn) {
      void this.audio.unlock().then(() => this.audio.startBgm())
    }
  }

  private resize = (): void => {
    const width = this.canvas.clientWidth || window.innerWidth
    const height = this.canvas.clientHeight || window.innerHeight
    this.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  renderHeroPreview(scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget, pixels: Uint8Array): void {
    if (this.disposed) return
    const previousTarget = this.renderer.getRenderTarget()
    const previousColor = this.renderer.getClearColor(new THREE.Color()).clone()
    const previousAlpha = this.renderer.getClearAlpha()
    this.renderer.setRenderTarget(target)
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.clear()
    this.renderer.render(scene, camera)
    this.renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels)
    this.renderer.setRenderTarget(previousTarget)
    this.renderer.setClearColor(previousColor, previousAlpha)
  }

  private loop = (): void => {
    if (!this.running || this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    this.clock.update()
    const dt = Math.min(0.05, this.clock.getDelta())
    this.update(dt)
    this.renderer.render(this.scene, this.camera)
  }

  private update(dt: number): void {
    this.updateSnow(dt)
    this.audio.setIntense(this.playing && this.timeLeft <= 20)
    this.audio.update()

    if (this.attract) {
      this.updateAttract(dt)
      this.updateCamera(dt, true)
      this.updateRibbon()
      this.animateTeam()
      this.updateActors(dt)
      this.hudTimer += dt
      if (this.hudTimer > 0.2) {
        this.hudTimer = 0
        this.emitHud()
      }
      return
    }

    if (!this.playing || this.ended) {
      this.updateCamera(dt, false)
      this.animateTeam()
      return
    }

    if (!this.paused && !this.hiddenTab) {
      this.updateSantaPowers(dt)
      this.updateGrinchPowers(dt)
      if (this.santaFlight && this.playerCharacter === 'santa') this.updateSantaFlight(dt)
      else if (this.grinchSledTime > 0 && this.playerCharacter === 'grinch') this.updatePlayerSled(dt)
      else if (!(this.playerCharacter === 'grinch' && this.jingleStun > 0)) this.updatePlayer(dt)
      else { this.player.speed = 0; this.updatePlayerSleigh() }
      if (this.santaFlight && this.playerCharacter === 'grinch') this.updateSantaFlight(dt)
      else if (!(this.playerCharacter === 'santa' && this.jingleStun > 0 && this.grinchSledTime <= 0)) this.updateComputer(dt)
      else this.computer.speed = 0
      this.applySantaPull(dt)
      this.updateConversion(dt)
      this.updateGrinchTrail()
      this.updateActors(dt)
      this.timeLeft = Math.max(0, this.timeLeft - dt)
      this.updateSparks(dt)
      this.updateFestiveFx(dt)
      this.checkEnd()
    }

    this.updateCamera(dt, false)
    if (!this.attract) this.keepCameraClear()
    this.updateRibbon()
    this.animateTeam()
    this.updateFrost()

    this.hudTimer += dt
    if (this.hudTimer > 0.08) {
      this.hudTimer = 0
      this.emitHud()
    }
  }

  private updateAttract(dt: number): void {
    this.attractAngle += dt * 0.12
    const city = this.city
    if (!city || !this.sleigh) return
    this.player.x = city.startX
    this.player.z = city.startZ
    this.player.heading = city.startHeading
    this.player.speed = 0
    this.sleigh.group.position.set(city.startX, Math.sin(this.attractAngle * 4) * 0.03, city.startZ)
    this.sleigh.group.rotation.y = city.startHeading
  }

  private updatePlayer(dt: number): void {
    const keyThrottle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) +
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? -1 : 0)
    const keySteer =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? -1 : 0)
    const throttle = THREE.MathUtils.clamp(keyThrottle + this.joystick.y, -1, 1)
    const steer = THREE.MathUtils.clamp(keySteer + this.joystick.x, -1, 1)
    const onIce = this.icePatches.some((patch) => Math.hypot(this.player.x - patch.x, this.player.z - patch.z) < patch.radius)
    const turf = this.playerCharacter === 'santa'
      ? (this.ownerAt(this.player.x, this.player.z) === 1 ? TURF_SPEED : 1) * (this.santaSlow > 0 ? 0.45 : 1)
      : this.grinchHaste > 0 ? TURF_SPEED : GRINCH_CAPTURE_SPEED
    const maxSpeed = 21 * turf * (onIce ? 0.62 : 1)
    const accel = 22 * turf

    if (throttle > 0) this.player.speed += accel * throttle * dt
    else if (throttle < 0) this.player.speed += 16 * throttle * dt
    else this.player.speed *= Math.exp(-2.1 * dt)

    this.player.speed = THREE.MathUtils.clamp(this.player.speed, -6, maxSpeed)
    if (Math.abs(this.player.speed) < 0.05 && throttle === 0) this.player.speed = 0

    const turn = steer * (1.7 + Math.min(1.2, Math.abs(this.player.speed) * 0.06))
    this.player.heading += turn * dt * (this.player.speed >= 0 ? 1 : -1)
    if (Math.abs(steer) > 0.35) {
      this.bellTimer -= dt
      if (this.bellTimer <= 0) {
        this.audio.bells(0.8 + Math.abs(steer) * 0.4)
        this.bellTimer = 0.28
      }
    }
    this.lastSteer = steer

    const fx = Math.sin(this.player.heading)
    const fz = Math.cos(this.player.heading)
    this.player.x += fx * this.player.speed * dt
    this.player.z += fz * this.player.speed * dt
    if (onIce && Math.abs(this.player.speed) > 2) {
      const drift = Math.sin(performance.now() * 0.006) * 3.4 * dt
      this.player.x += Math.cos(this.player.heading) * drift
      this.player.z -= Math.sin(this.player.heading) * drift
      this.player.speed *= Math.exp(-1.4 * dt)
      this.slushTimer -= dt
      if (this.slushTimer <= 0) {
        this.audio.slush()
        this.slushTimer = 0.45
      }
      this.showAlert('Slush — sleigh drifting', 0.5)
    }
    this.crashTimer = Math.max(0, this.crashTimer - dt)
    this.alertTimer = Math.max(0, this.alertTimer - dt)
    if (this.alertTimer <= 0) this.alert = ''
    this.resolveCollisions()
    this.dropTracks()

    this.updatePlayerSleigh(steer)
  }

  private updatePlayerSleigh(steer = 0): void {
    if (!this.sleigh) return
    this.sleigh.group.position.set(this.player.x, Math.abs(Math.sin(performance.now() * 0.008)) * 0.04, this.player.z)
    this.sleigh.group.rotation.y = this.player.heading
    this.sleigh.group.rotation.z = -steer * 0.06
  }

  private updatePlayerSled(dt: number): void {
    this.player.speed = GRINCH_SLED_SPEED
    this.player.x += Math.sin(this.player.heading) * GRINCH_SLED_SPEED * dt
    this.player.z += Math.cos(this.player.heading) * GRINCH_SLED_SPEED * dt
    this.resolveCollisions()
    this.dropTracks()
    this.updatePlayerSleigh()
    if (this.sleigh) this.sleigh.group.position.y = 0.7
  }

  private santaActor() { return this.playerCharacter === 'santa' ? this.player : this.computer }
  private grinchActor() { return this.playerCharacter === 'grinch' ? this.player : this.computer }

  private santaPowerActive(power: SantaPower): boolean {
    return power === 'elves' ? this.elves.length > 0 : power === 'jingle' ? this.jingleRing !== null : this.santaFlight !== null
  }

  private grinchPowerActive(power: GrinchPower): boolean {
    return power === 'sled' ? this.grinchSledTime > 0 : power === 'trap' ? this.giftTraps.length > 0 : this.stealCharge !== null
  }

  private cancelSantaPower(power: SantaPower): void {
    if (power === 'elves') {
      for (const elf of this.elves) { this.world.remove(elf.group); disposeObject(elf.group) }
      this.elves = []
    } else if (power === 'jingle') {
      if (this.jingleRing) { this.world.remove(this.jingleRing.mesh); disposeObject(this.jingleRing.mesh) }
      this.jingleRing = null
      this.jingleStun = 0
    } else {
      this.finishSantaFlight()
    }
    this.showAlert('Power cancelled', 1.2)
    this.emitHud()
  }

  private cancelGrinchPower(power: GrinchPower): void {
    if (power === 'sled') {
      this.grinchSledTime = 0
      this.grinchActor().speed = 0
      if (this.grinchRocketFx) this.grinchRocketFx.visible = false
      const rig = this.playerCharacter === 'grinch' ? this.sleigh : this.computerSleigh
      rig?.reindeer.forEach((reindeer) => { reindeer.group.visible = true })
      if (rig) rig.group.position.y = 0
    } else if (power === 'trap') {
      for (const trap of this.giftTraps) { this.world.remove(trap.group); disposeObject(trap.group) }
      this.giftTraps = []
    } else {
      this.stealCharge = null
    }
    this.showAlert('Power cancelled', 1.2)
    this.emitHud()
  }

  private castGrinchPower(power: GrinchPower): void {
    if (this.grinchCooldowns[power] > 0 || (power === 'sled' && this.grinchSledTime > 0)) return
    const grinch = this.grinchActor()
    if (power === 'sled') {
      this.grinchCooldowns.sled = 22
      this.grinchSledTime = 2.5
      this.jingleStun = 0
      this.grinchTrailX = grinch.x
      this.grinchTrailZ = grinch.z
      this.audio.rocket()
      this.showAlert("Grinch's Sled — stun immune!", 2)
    } else if (power === 'trap') {
      this.grinchCooldowns.trap = 15
      const group = new THREE.Group()
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.1, 2.5), new THREE.MeshStandardMaterial({ color: 0xb9273e, roughness: 0.55 }))
      box.position.y = 1.05
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.16, 0.4), new THREE.MeshStandardMaterial({ color: 0xf8d56a, metalness: 0.2 }))
      ribbon.position.y = 2.13
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.13, 6, 12), new THREE.MeshStandardMaterial({ color: 0xf8d56a, metalness: 0.2 }))
      bow.position.y = 2.45
      bow.rotation.x = Math.PI / 2
      const triggerRing = new THREE.Mesh(
        new THREE.RingGeometry((TRAP_TRIGGER_RADIUS - 0.25) / 0.8, TRAP_TRIGGER_RADIUS / 0.8, 64),
        new THREE.MeshBasicMaterial({ color: 0xa8ed67, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false }),
      )
      triggerRing.rotation.x = -Math.PI / 2
      triggerRing.position.y = 0.08
      group.add(box, ribbon, bow, triggerRing)
      const trapX = grinch.x - Math.sin(grinch.heading) * 2 + Math.cos(grinch.heading) * 4
      const trapZ = grinch.z - Math.cos(grinch.heading) * 2 - Math.sin(grinch.heading) * 4
      group.position.set(trapX, 0, trapZ)
      group.scale.setScalar(0.8)
      this.world.add(group)
      this.giftTraps.push({ group, x: trapX, z: trapZ, fuse: 1, ownerClear: false })
      this.audio.trapDrop()
      this.showAlert('Fake present planted!', 1.2)
    } else {
      this.grinchCooldowns.steal = 60
      const radius = Math.max(STEAL_RADIUS, (this.city?.extent ?? 0) * 0.22)
      this.stealCharge = { x: grinch.x, z: grinch.z, radius, time: 0.65 }
      this.showAlert('Steal Christmas charging — press R to cancel', 1.2)
    }
    this.emitHud()
  }

  private addGrinchRing(x: number, z: number, radius: number, duration: number): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.7, radius, 80),
      new THREE.MeshBasicMaterial({ color: 0xb3fa63, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, 0.44, z)
    this.world.add(mesh)
    this.grinchRings.push({ mesh, life: duration, duration })
  }

  private spawnTrapExplosion(x: number, z: number): void {
    const group = new THREE.Group()
    group.position.set(x, 0, z)
    const shards = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
      56,
    )
    shards.frustumCulled = false
    shards.renderOrder = 4
    const colors = [0xb7ff4b, 0x5bdf22, 0x218c1b, 0xeaff8b]
    const particles = Array.from({ length: shards.count }, (_, i) => {
      const angle = Math.random() * Math.PI * 2
      const speed = 6 + Math.random() * 12
      shards.setColorAt(i, new THREE.Color(colors[i % colors.length]))
      return {
        x: Math.cos(angle) * Math.random() * 1.5,
        y: 0.7 + Math.random() * 2.4,
        z: Math.sin(angle) * Math.random() * 1.5,
        vx: Math.cos(angle) * speed,
        vy: 5 + Math.random() * 10,
        vz: Math.sin(angle) * speed,
        spin: Math.random() * Math.PI * 2,
        size: 0.45 + Math.random() * 0.9,
      }
    })
    const flash = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xcaff55, transparent: true, opacity: 0.8, depthWrite: false, fog: false, toneMapped: false }),
    )
    flash.position.y = 2.1
    flash.scale.setScalar(0.2)
    flash.renderOrder = 5
    const cloud = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0x34b729, transparent: true, opacity: 0.45, depthWrite: false, fog: false, toneMapped: false }),
    )
    cloud.position.y = 2.8
    cloud.scale.setScalar(0.2)
    cloud.renderOrder = 3
    group.add(cloud, flash, shards)
    this.world.add(group)
    this.trapExplosions.push({ group, shards, flash, cloud, particles, life: 0.95 })
  }

  private updateTrapExplosions(dt: number): void {
    for (let i = this.trapExplosions.length - 1; i >= 0; i -= 1) {
      const blast = this.trapExplosions[i]
      blast.life -= dt
      if (blast.life <= 0) {
        this.world.remove(blast.group)
        disposeObject(blast.group)
        this.trapExplosions.splice(i, 1)
        continue
      }
      const progress = 1 - blast.life / 0.95
      blast.flash.scale.setScalar(0.2 + Math.min(progress * 22, 5))
      ;(blast.flash.material as THREE.MeshBasicMaterial).opacity = 0.8 * Math.max(0, 1 - progress * 3)
      blast.cloud.scale.setScalar(0.2 + progress * 7)
      blast.cloud.position.y = 2.8 + progress * 4
      ;(blast.cloud.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - progress)
      ;(blast.shards.material as THREE.MeshBasicMaterial).opacity = Math.min(1, blast.life * 2)
      for (let j = 0; j < blast.particles.length; j += 1) {
        const bit = blast.particles[j]
        bit.x += bit.vx * dt
        bit.y = Math.max(0.2, bit.y + bit.vy * dt)
        bit.z += bit.vz * dt
        bit.vy -= 20 * dt
        bit.spin += 7 * dt
        this.dummy.position.set(bit.x, bit.y, bit.z)
        this.dummy.rotation.set(bit.spin, bit.spin * 0.7, bit.spin * 0.4)
        this.dummy.scale.setScalar(bit.size * Math.min(1, blast.life * 3))
        this.dummy.updateMatrix()
        blast.shards.setMatrixAt(j, this.dummy.matrix)
      }
      blast.shards.instanceMatrix.needsUpdate = true
    }
  }

  private updateGrinchPowers(dt: number): void {
    for (const power of ['sled', 'trap', 'steal'] as GrinchPower[]) this.grinchCooldowns[power] = Math.max(0, this.grinchCooldowns[power] - dt)
    if (this.stealCharge) {
      this.stealCharge.time -= dt
      if (this.stealCharge.time <= 0) {
        const { x, z, radius } = this.stealCharge
        this.stealCharge = null
        this.claimArea(x, z, radius, 2)
        this.addGrinchRing(x, z, radius, 1.2)
        const santa = this.santaActor()
        if (Math.hypot(santa.x - x, santa.z - z) <= radius) {
          this.santaSlow = 2.2
          this.santaPull = 0.65
        }
        this.audio.stealChristmas()
        this.showAlert('Steal Christmas!', 2.5)
      }
    }
    this.grinchSledTime = Math.max(0, this.grinchSledTime - dt)
    this.grinchHaste = Math.max(0, this.grinchHaste - dt)
    this.santaSlow = Math.max(0, this.santaSlow - dt)
    this.santaPull = Math.max(0, this.santaPull - dt)
    const grinchRig = this.playerCharacter === 'grinch' ? this.sleigh : this.computerSleigh
    if (this.grinchRocketFx) {
      this.grinchRocketFx.visible = this.grinchSledTime > 0
      this.grinchRocketFx.scale.z = 0.85 + Math.sin(performance.now() * 0.028) * 0.2
    }
    grinchRig?.reindeer.forEach((reindeer) => { reindeer.group.visible = this.grinchSledTime <= 0 })
    const santa = this.santaActor()
    for (let i = this.giftTraps.length - 1; i >= 0; i -= 1) {
      const trap = this.giftTraps[i]
      trap.fuse -= dt
      trap.group.rotation.y += dt * 1.5
      trap.group.scale.setScalar(0.8 + Math.sin(trap.fuse * 18) * 0.04)
      const grinch = this.grinchActor()
      if (Math.hypot(grinch.x - trap.x, grinch.z - trap.z) > TRAP_TRIGGER_RADIUS) trap.ownerClear = true
      const triggered = trapTriggered(trap, santa, grinch, this.elves.map((elf) => elf.group.position))
      if (trap.fuse <= 0 || triggered) {
        this.claimArea(trap.x, trap.z, TRAP_RADIUS, 2)
        this.addGrinchRing(trap.x, trap.z, TRAP_RADIUS, 0.8)
        this.spawnTrapExplosion(trap.x, trap.z)
        for (let j = this.elves.length - 1; j >= 0; j -= 1) {
          const elf = this.elves[j]
          if (Math.hypot(elf.group.position.x - trap.x, elf.group.position.z - trap.z) <= TRAP_RADIUS) {
            this.world.remove(elf.group)
            disposeObject(elf.group)
            this.elves.splice(j, 1)
          }
        }
        this.world.remove(trap.group)
        disposeObject(trap.group)
        this.giftTraps.splice(i, 1)
        this.audio.trapBlast()
        this.showAlert('Chimney Trap exploded!', 1.5)
      }
    }
    this.updateTrapExplosions(dt)
    for (let i = this.grinchRings.length - 1; i >= 0; i -= 1) {
      const ring = this.grinchRings[i]
      ring.life -= dt
      ;(ring.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, ring.life / ring.duration) * 0.9
      if (ring.life <= 0) {
        this.world.remove(ring.mesh)
        disposeObject(ring.mesh)
        this.grinchRings.splice(i, 1)
      }
    }
    if (this.playerCharacter === 'santa') {
      const grinch = this.grinchActor()
      const distance = Math.hypot(grinch.x - santa.x, grinch.z - santa.z)
      if (this.timeLeft < TIERS[this.tierId].time - 2 && this.grinchCooldowns.sled === 0) this.castGrinchPower('sled')
      if ((distance < 35 || this.ownerAt(grinch.x, grinch.z) === 1) && this.grinchCooldowns.trap === 0) this.castGrinchPower('trap')
      if (this.timeLeft < TIERS[this.tierId].time - 15 && this.grinchCooldowns.steal === 0) this.castGrinchPower('steal')
    }
  }

  private updateGrinchTrail(): void {
    const grinch = this.grinchActor()
    if (this.grinchSledTime <= 0) { this.grinchTrailX = grinch.x; this.grinchTrailZ = grinch.z; return }
    const distance = Math.hypot(grinch.x - this.grinchTrailX, grinch.z - this.grinchTrailZ)
    const steps = Math.max(1, Math.ceil(distance / 3))
    for (let i = 1; i <= steps; i += 1) {
      this.claimArea(this.grinchTrailX + (grinch.x - this.grinchTrailX) * i / steps, this.grinchTrailZ + (grinch.z - this.grinchTrailZ) * i / steps, 14.5, 2)
    }
    this.grinchTrailX = grinch.x
    this.grinchTrailZ = grinch.z
  }

  private applySantaPull(dt: number): void {
    if (this.santaPull <= 0) return
    const santa = this.santaActor()
    const grinch = this.grinchActor()
    const distance = Math.hypot(grinch.x - santa.x, grinch.z - santa.z)
    if (distance < 2) return
    const step = Math.min(distance - 2, 22 * dt)
    santa.x += (grinch.x - santa.x) / distance * step
    santa.z += (grinch.z - santa.z) / distance * step
    if (this.playerCharacter === 'santa') { this.resolveCollisions(); this.updatePlayerSleigh() }
    else this.computerSleigh?.group.position.set(santa.x, 0, santa.z)
  }

  private castSantaPower(power: SantaPower): void {
    if (this.santaCooldowns[power] > 0 || this.santaFlight) return
    const santa = this.santaActor()
    if (power === 'elves') {
      this.santaCooldowns.elves = 24
      for (let i = 0; i < 3; i += 1) {
        const group = createElf()
        const angle = santa.heading + i * Math.PI * 2 / 3
        group.position.set(santa.x + Math.sin(angle) * 3, 0.05, santa.z + Math.cos(angle) * 3)
        group.scale.setScalar(1.5)
        this.world.add(group)
        this.elves.push({ group, angle, orbit: 3 + i * 1.6, life: 9 })
      }
      this.audio.chime()
      this.showAlert('Santa called the elves!', 2)
    } else if (power === 'jingle') {
      this.santaCooldowns.jingle = 18
      const rival = this.playerCharacter === 'santa' ? this.computer : this.player
      if (this.grinchSledTime <= 0 && Math.hypot(santa.x - rival.x, santa.z - rival.z) <= JINGLE_RADIUS) this.jingleStun = 1.5
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(JINGLE_RADIUS - 0.5, JINGLE_RADIUS, 80),
        new THREE.MeshBasicMaterial({ color: 0xffdc72, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false }),
      )
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(santa.x, 0.35, santa.z)
      this.world.add(mesh)
      this.jingleRing = { mesh, life: 1.5 }
      this.audio.jingle()
      this.showAlert(this.jingleStun > 0 ? 'Jingle Bells — rival stunned!' : 'Jingle Bells!', 2)
    } else {
      const city = this.city
      if (!city) return
      this.santaCooldowns.express = 55
      let dx = Math.sin(santa.heading)
      let dz = Math.cos(santa.heading)
      const limit = city.extent * 0.5 - 2.5
      const distanceToEdge = (vx: number, vz: number) => Math.min(
        Math.abs(vx) < 0.001 ? Infinity : ((vx > 0 ? limit : -limit) - santa.x) / vx,
        Math.abs(vz) < 0.001 ? Infinity : ((vz > 0 ? limit : -limit) - santa.z) / vz,
      )
      if (distanceToEdge(-dx, -dz) > distanceToEdge(dx, dz)) { dx = -dx; dz = -dz }
      santa.heading = Math.atan2(dx, dz)
      this.santaFlight = { dx, dz, remaining: Math.max(0, distanceToEdge(dx, dz)) }
      this.audio.express()
      this.showAlert('Sleigh Express!', 2.5)
    }
    this.emitHud()
  }

  private updateSantaPowers(dt: number): void {
    for (const power of ['elves', 'jingle', 'express'] as SantaPower[]) {
      this.santaCooldowns[power] = Math.max(0, this.santaCooldowns[power] - dt)
    }
    this.jingleStun = Math.max(0, this.jingleStun - dt)
    if (this.jingleRing) {
      this.jingleRing.life -= dt
      const rival = this.playerCharacter === 'santa' ? this.computer : this.player
      if (this.grinchSledTime <= 0 && this.jingleStun <= 0 && this.jingleRing.life > 0 && Math.hypot(rival.x - this.jingleRing.mesh.position.x, rival.z - this.jingleRing.mesh.position.z) <= JINGLE_RADIUS) {
        this.jingleStun = 1.5
      }
      const material = this.jingleRing.mesh.material as THREE.MeshBasicMaterial
      material.opacity = Math.max(0, this.jingleRing.life / 1.5) * 0.78
      if (this.jingleRing.life <= 0) {
        this.world.remove(this.jingleRing.mesh)
        disposeObject(this.jingleRing.mesh)
        this.jingleRing = null
      }
    }
    const santa = this.santaActor()
    for (let i = this.elves.length - 1; i >= 0; i -= 1) {
      const elf = this.elves[i]
      elf.life -= dt
      if (elf.life <= 0) {
        this.world.remove(elf.group)
        disposeObject(elf.group)
        this.elves.splice(i, 1)
        continue
      }
      elf.angle += dt * (0.8 + i * 0.12)
      const radius = Math.min(ELF_RADIUS, elf.orbit + (9 - elf.life) * 1.2)
      const targetX = santa.x + Math.sin(elf.angle) * radius
      const targetZ = santa.z + Math.cos(elf.angle) * radius
      const limit = (this.city?.extent ?? 100) * 0.5 - 2
      const x = THREE.MathUtils.clamp(targetX, -limit, limit)
      const z = THREE.MathUtils.clamp(targetZ, -limit, limit)
      const blocked = this.buildings.some((building) => Math.abs(x - building.x) < building.hw + 0.7 && Math.abs(z - building.z) < building.hd + 0.7)
      if (!blocked) {
        const step = Math.min(1, dt * 4)
        elf.group.position.x += (x - elf.group.position.x) * step
        elf.group.position.z += (z - elf.group.position.z) * step
      }
      elf.group.rotation.y = elf.angle
      elf.group.position.y = 0.05 + Math.abs(Math.sin(elf.life * 9)) * 0.08
      this.convertAround(elf.group.position.x, elf.group.position.z, 4.5, 'santa', false)
    }
    if (this.playerCharacter === 'grinch') {
      if (this.santaCooldowns.elves === 0) this.castSantaPower('elves')
      const distance = Math.hypot(santa.x - this.player.x, santa.z - this.player.z)
      if (distance <= JINGLE_RADIUS && this.santaCooldowns.jingle === 0) this.castSantaPower('jingle')
      if (this.timeLeft < TIERS[this.tierId].time - 12 && this.santaCooldowns.express === 0 && !this.santaFlight) this.castSantaPower('express')
    }
  }

  private updateSantaFlight(dt: number): void {
    const flight = this.santaFlight
    if (!flight) return
    const santa = this.santaActor()
    const travel = Math.min(flight.remaining, 75 * dt)
    const steps = Math.max(1, Math.ceil(travel / 3))
    for (let i = 1; i <= steps; i += 1) {
      this.claimArea(santa.x + flight.dx * travel * i / steps, santa.z + flight.dz * travel * i / steps, 5.5, 1)
    }
    santa.x += flight.dx * travel
    santa.z += flight.dz * travel
    santa.speed = travel / Math.max(dt, 0.001)
    flight.remaining -= travel
    const rig = this.playerCharacter === 'santa' ? this.sleigh : this.computerSleigh
    if (rig) {
      rig.group.position.set(santa.x, 4 + Math.sin(performance.now() * 0.008) * 0.25, santa.z)
      rig.group.rotation.y = santa.heading
    }
    if (flight.remaining <= 0.01) {
      this.finishSantaFlight()
    }
  }

  private finishSantaFlight(): void {
    this.santaFlight = null
    const santa = this.santaActor()
    santa.speed = 0
    const rig = this.playerCharacter === 'santa' ? this.sleigh : this.computerSleigh
    if (rig) rig.group.position.y = 0
    if (this.playerCharacter === 'grinch') {
      const city = this.city
      if (city) {
        let closest = -1
        let bestDistance = Infinity
        for (let index = 0; index < this.cellRoad.length; index += 1) {
          if (this.cellRoad[index] !== 1) continue
          const x = city.origin + ((index % this.cols) + 0.5) * CELL
          const z = city.origin + (Math.floor(index / this.cols) + 0.5) * CELL
          const distance = (x - santa.x) ** 2 + (z - santa.z) ** 2
          if (distance < bestDistance) { bestDistance = distance; closest = index }
        }
        if (closest >= 0) {
          santa.x = city.origin + ((closest % this.cols) + 0.5) * CELL
          santa.z = city.origin + (Math.floor(closest / this.cols) + 0.5) * CELL
          rig?.group.position.set(santa.x, 0, santa.z)
        }
      }
      this.aiPath = []
      this.aiRetarget = 0
    } else {
      this.updatePlayerSleigh()
    }
  }

  private claimArea(x: number, z: number, radius: number, owner: Owner): void {
    const city = this.city
    if (!city) return
    const minC = Math.max(0, Math.floor((x - radius - city.origin) / CELL))
    const maxC = Math.min(this.cols - 1, Math.floor((x + radius - city.origin) / CELL))
    const minR = Math.max(0, Math.floor((z - radius - city.origin) / CELL))
    const maxR = Math.min(this.rows - 1, Math.floor((z + radius - city.origin) / CELL))
    for (let row = minR; row <= maxR; row += 1) for (let col = minC; col <= maxC; col += 1) {
      const cx = city.origin + (col + 0.5) * CELL
      const cz = city.origin + (row + 0.5) * CELL
      if ((cx - x) ** 2 + (cz - z) ** 2 > radius * radius) continue
      const index = row * this.cols + col
      const previous = this.cellConverted[index]
      if (previous === owner) continue
      if (previous === 1) this.convertedCount -= 1
      if (previous === 2) this.grinchCount -= 1
      this.cellConverted[index] = owner
      if (owner === 1) this.convertedCount += 1
      if (owner === 2) {
        this.grinchCount += 1
        if (previous === 1) this.grinchHaste = 2.5
      }
      this.paintCell(index)
    }
    this.refreshRoadMarks()
    this.refreshInstanceBounds(this.snowTiles)
    this.refreshInstanceBounds(this.roadTiles)
    this.refreshInstanceBounds(this.grinchTiles)
    this.refreshInstanceBounds(this.grinchRoadTiles)
    this.refreshInstanceBounds(this.bankTiles)
  }

  private updateComputer(dt: number): void {
    const city = this.city
    if (!city) return
    this.aiRetarget -= dt
    if (this.aiRetarget <= 0 || this.aiPath.length === 0) this.planComputerRoute()
    const point = this.aiPath[0]
    if (!point) return
    const dx = point.x - this.computer.x
    const dz = point.z - this.computer.z
    const distance = Math.hypot(dx, dz)
    if (distance < 0.3) {
      this.aiPath.shift()
      return
    }
    const turf = this.playerCharacter === 'grinch'
      ? this.grinchSledTime > 0 ? GRINCH_SLED_SPEED / 21 : this.grinchHaste > 0 ? TURF_SPEED : GRINCH_CAPTURE_SPEED
      : (this.ownerAt(this.computer.x, this.computer.z) === 1 ? TURF_SPEED : 1) * (this.santaSlow > 0 ? 0.45 : 1)
    const step = Math.min(distance, 21 * turf * dt)
    this.computer.x += (dx / distance) * step
    this.computer.z += (dz / distance) * step
    this.computer.heading = Math.atan2(dx, dz)
    this.computer.speed = step / Math.max(dt, 0.001)
    if (this.computerSleigh) {
      this.computerSleigh.group.position.set(this.computer.x, 0, this.computer.z)
      this.computerSleigh.group.rotation.y = this.computer.heading
    }
  }

  private planComputerRoute(): void {
    const city = this.city
    if (!city) return
    this.aiRetarget = 2.5
    const startCol = THREE.MathUtils.clamp(Math.floor((this.computer.x - city.origin) / CELL), 0, this.cols - 1)
    const startRow = THREE.MathUtils.clamp(Math.floor((this.computer.z - city.origin) / CELL), 0, this.rows - 1)
    const start = startRow * this.cols + startCol
    const distance = new Int32Array(this.cellRoad.length).fill(-1)
    const previous = new Int32Array(this.cellRoad.length).fill(-1)
    const queue = new Int32Array(this.cellRoad.length)
    let head = 0
    let tail = 0
    distance[start] = 0
    queue[tail++] = start
    while (head < tail) {
      const index = queue[head++] as number
      const col = index % this.cols
      const row = Math.floor(index / this.cols)
      for (const next of [col > 0 ? index - 1 : -1, col < this.cols - 1 ? index + 1 : -1, row > 0 ? index - this.cols : -1, row < this.rows - 1 ? index + this.cols : -1]) {
        if (next < 0 || distance[next] >= 0 || this.cellRoad[next] !== 1) continue
        distance[next] = distance[index] + 1
        previous[next] = index
        queue[tail++] = next
      }
    }
    const computerOwner = ownerFor(otherCharacter(this.playerCharacter))
    let best = -1
    let bestScore = -Infinity
    for (let index = 0; index < this.cellRoad.length; index += 3) {
      if (this.cellRoad[index] !== 1 || distance[index] < 6) continue
      const col = index % this.cols
      const row = Math.floor(index / this.cols)
      let claimable = 0
      for (let r = Math.max(0, row - 3); r <= Math.min(this.rows - 1, row + 3); r += 2) {
        for (let c = Math.max(0, col - 3); c <= Math.min(this.cols - 1, col + 3); c += 2) {
          const owner = this.cellConverted[r * this.cols + c]
          if (owner !== computerOwner) claimable += owner === 0 ? 1 : 1.35
        }
      }
      const score = claimable - distance[index] * 0.04 + ((index * 13 + this.seed) % 17) * 0.012
      if (score > bestScore) {
        bestScore = score
        best = index
      }
    }
    if (best < 0) return
    const indices: number[] = []
    for (let at = best; at !== start && at >= 0; at = previous[at]) indices.push(at)
    indices.reverse()
    this.aiPath = indices.map((index) => ({
      x: city.origin + ((index % this.cols) + 0.5) * CELL,
      z: city.origin + (Math.floor(index / this.cols) + 0.5) * CELL,
    }))
  }

  private resolveCollisions(): void {
    const city = this.city
    if (!city) return
    const limit = city.extent * 0.5 - 2.2
    this.player.x = THREE.MathUtils.clamp(this.player.x, -limit, limit)
    this.player.z = THREE.MathUtils.clamp(this.player.z, -limit, limit)

    const radius = 1.35
    for (const building of this.buildings) {
      const dx = this.player.x - building.x
      const dz = this.player.z - building.z
      const ox = building.hw + radius - Math.abs(dx)
      const oz = building.hd + radius - Math.abs(dz)
      if (ox > 0 && oz > 0) {
        if (ox < oz) this.player.x += Math.sign(dx || 1) * ox
        else this.player.z += Math.sign(dz || 1) * oz
        this.player.speed *= 0.55
      }
    }

  }

  private updateConversion(dt: number): void {
    const gained = this.convertAround(this.player.x, this.player.z, BASE_RADIUS, this.playerCharacter, true)
    this.convertAround(this.computer.x, this.computer.z, BASE_RADIUS, otherCharacter(this.playerCharacter), false)
    this.decorationTimer -= dt
    if (this.decorationTimer <= 0) {
      this.decorationTimer = 0.35
      this.refreshDecorations()
    }
    this.streakCooldown = Math.max(0, this.streakCooldown - dt)
    if (gained > 0) {
      this.streakTimer = 1.1
      if (this.streakCooldown <= 0) {
        this.streak = Math.min(8, this.streak + 1)
        this.streakCooldown = 0.35
      }
    } else {
      this.streakTimer -= dt
      if (this.streakTimer <= 0) this.streak = Math.max(0, this.streak - dt * 2.4)
    }
  }

  private convertAround(x: number, z: number, radius: number, character: Character, playful: boolean): number {
    const city = this.city
    if (!city) return 0
    const owner = ownerFor(character)
    const rival = character === this.playerCharacter ? this.computer : this.player
    const minC = Math.max(0, Math.floor((x - radius - city.origin) / CELL))
    const maxC = Math.min(this.cols - 1, Math.floor((x + radius - city.origin) / CELL))
    const minR = Math.max(0, Math.floor((z - radius - city.origin) / CELL))
    const maxR = Math.min(this.rows - 1, Math.floor((z + radius - city.origin) / CELL))
    let gained = 0
    const r2 = radius * radius

    for (let row = minR; row <= maxR; row += 1) {
      for (let col = minC; col <= maxC; col += 1) {
        const index = row * this.cols + col
        const cx = city.origin + (col + 0.5) * CELL
        const cz = city.origin + (row + 0.5) * CELL
        const dx = cx - x
        const dz = cz - z
        if (dx * dx + dz * dz > r2) continue
        const rivalDist2 = (cx - rival.x) ** 2 + (cz - rival.z) ** 2
        const previous = this.cellConverted[index] as Owner
        const next = resolveOwner(previous, owner === 1 ? dx * dx + dz * dz : rivalDist2, owner === 2 ? dx * dx + dz * dz : rivalDist2, r2)
        if (previous === next) continue
        if (previous === 1) this.convertedCount -= 1
        if (previous === 2) this.grinchCount -= 1
        this.cellConverted[index] = next
        if (next === 1) this.convertedCount += 1
        else {
          this.grinchCount += 1
          if (previous === 1) this.grinchHaste = 2.5
        }
        gained += 1
        this.paintCell(index)
      }
    }

    if (gained > 0) {
      this.refreshInstanceBounds(this.snowTiles)
      this.refreshInstanceBounds(this.roadTiles)
      this.refreshInstanceBounds(this.grinchTiles)
      this.refreshInstanceBounds(this.grinchRoadTiles)
      this.refreshInstanceBounds(this.bankTiles)
    }

    if (playful && gained > 8) this.audio.chime()
    this.refreshRoadMarks()
    return gained
  }

  private refreshDecorations(): void {
    for (const building of this.buildings) {
      const santa = this.blockConversion(building.x, building.z, 1)
      const grinch = this.blockConversion(building.x, building.z, 2)
      const shouldBeFestive = santa > grinch && santa > 0.35
      if (shouldBeFestive && !building.converted) this.convertBuilding(building, false)
      if (!shouldBeFestive && building.converted) {
        building.converted = false
        building.pop = 0
        building.treePop = 0
        building.rig.group.scale.set(1, 1, 1)
        setBuildingConverted(building.rig, false)
      }
      building.rig.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || !building.rig.grey.includes(object)) return
        if (!object.userData.originalMaterial) object.userData.originalMaterial = object.material
        object.material = grinch > santa && grinch > 0.35
          ? GRINCH_BUILDING_MATERIAL
          : object.userData.originalMaterial
      })
    }
    for (const tree of this.trees) {
      const santa = this.blockConversion(tree.x, tree.z, 1)
      const grinch = this.blockConversion(tree.x, tree.z, 2)
      const shouldBeFestive = santa > grinch && santa > 0.35
      if (shouldBeFestive && !tree.converted) this.convertTree(tree)
      if (!shouldBeFestive && tree.converted) {
        tree.converted = false
        tree.pop = 0
        tree.rig.group.scale.setScalar(tree.baseScale)
        tree.rig.group.position.y = 0
        setTreeConverted(tree.rig, false)
      }
      tree.rig.bare.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        if (!object.userData.originalMaterial) object.userData.originalMaterial = object.material
        object.material = grinch > santa && grinch > 0.35
          ? GRINCH_TREE_MATERIAL
          : object.userData.originalMaterial
      })
    }
    for (const actor of [...this.cars, ...this.peds]) {
      const body = actor.group.children[0]
      if (!(body instanceof THREE.Mesh)) continue
      if (!body.userData.originalMaterial) body.userData.originalMaterial = body.material
      const owner = this.ownerAt(actor.x, actor.z)
      body.material = owner === 1 ? SANTA_ACTOR_MATERIAL : owner === 2 ? GRINCH_ACTOR_MATERIAL : body.userData.originalMaterial
    }
  }

  private ownerAt(x: number, z: number): Owner {
    const city = this.city
    if (!city) return 0
    const col = Math.floor((x - city.origin) / CELL)
    const row = Math.floor((z - city.origin) / CELL)
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return 0
    return (this.cellConverted[row * this.cols + col] ?? 0) as Owner
  }

  private convertBuilding(building: BuildingActor, playful: boolean): void {
    building.converted = true
    building.pop = 0.42
    building.treePop = 0.62
    setBuildingConverted(building.rig, true)
    const yardTree = building.rig.group.getObjectByName('festiveTree')
    if (yardTree) {
      yardTree.scale.setScalar(0.02)
      yardTree.position.y = 0
    }
    if (playful) this.celebrate(building.x, building.h + 3.4, building.z, 34)
  }

  private convertTree(tree: TreeActor): void {
    tree.converted = true
    tree.pop = 0.62
    setTreeConverted(tree.rig, true)
    tree.rig.group.scale.setScalar(0.02)
    tree.rig.group.position.y = 0
    this.celebrate(tree.x, 3.8 * tree.baseScale, tree.z, 24)
  }

  private updateActors(dt: number): void {
    const city = this.city
    if (!city) return

    for (const car of this.cars) {
      if (car.axis === 'x') car.x += car.dir * car.speed * dt
      else car.z += car.dir * car.speed * dt
      this.wrapRoadActor(car, city)
      car.group.position.set(car.x, 0, car.z)
      car.group.rotation.y = car.axis === 'x' ? (car.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : car.dir > 0 ? 0 : Math.PI
    }

    for (const ped of this.peds) {
      ped.angle += ped.speed * dt
      ped.x = ped.cx + Math.cos(ped.angle) * ped.radiusX
      ped.z = ped.cz + Math.sin(ped.angle) * ped.radiusZ
      ped.group.position.set(ped.x, 0, ped.z)
      ped.group.rotation.y = ped.angle + Math.PI * 0.5
    }

    for (const building of this.buildings) {
      if (building.pop > 0) {
        building.pop -= dt
        const pop = buildingPopScale(1 - Math.max(0, building.pop) / 0.42)
        building.rig.group.scale.set(pop.xz, pop.y, pop.xz)
      } else {
        building.rig.group.scale.set(1, 1, 1)
      }
      if (building.treePop > 0) {
        building.treePop -= dt
        const yardTree = building.rig.group.getObjectByName('festiveTree')
        if (yardTree) {
          const spring = treeSpring(1 - Math.max(0, building.treePop) / 0.62)
          yardTree.scale.setScalar(1.05 * spring)
          yardTree.position.y = Math.max(0, (spring - 1) * 0.55)
        }
      }
    }

    for (const tree of this.trees) {
      if (!tree.converted || tree.pop <= 0) continue
      tree.pop -= dt
      const spring = treeSpring(1 - Math.max(0, tree.pop) / 0.62)
      tree.rig.group.scale.setScalar(tree.baseScale * spring)
      tree.rig.group.position.y = Math.max(0, (spring - 1) * 0.7)
    }

  }

  private wrapRoadActor(car: CarActor, city: CityData): void {
    const limit = city.extent * 0.5 - 1
    if (car.x > limit) car.x = -limit
    if (car.x < -limit) car.x = limit
    if (car.z > limit) car.z = -limit
    if (car.z < -limit) car.z = limit
    if (car.axis === 'x') car.z = car.lane
    else car.x = car.lane
  }

  private checkEnd(): void {
    if (this.ended || this.timeLeft > 0) return
    this.ended = true
    this.playing = false
    this.audio.stopHum()
    this.audio.stopBgm()
    const result = this.stats()
    this.audio.playResult(result.winner === 'draw' ? 'draw' : result.winner === this.playerCharacter ? 'win' : 'loss')
    this.handlers.onResult(result)
  }

  private stats(): RunStats {
    const total = Math.max(1, this.cellConverted.length)
    const santa = this.convertedCount / total * 100
    const grinch = this.grinchCount / total * 100
    return {
      santa,
      grinch,
      winner: matchWinner(this.convertedCount, this.grinchCount),
      playerCharacter: this.playerCharacter,
      seed: this.seed,
      tierLabel: TIERS[this.tierId].label,
      grid: TIERS[this.tierId].grid,
    }
  }

  private updateCamera(dt: number, attract: boolean): void {
    if (attract) {
      const t = this.attractAngle
      const radius = (this.city?.extent ?? 180) * 0.42
      this.camera.position.lerp(new THREE.Vector3(Math.cos(t) * radius, 34, Math.sin(t) * radius), 1 - Math.exp(-2 * dt))
      this.camera.lookAt(0, 3, 0)
      return
    }
    const fx = Math.sin(this.player.heading)
    const fz = Math.cos(this.player.heading)
    const desired = new THREE.Vector3(this.player.x - fx * 12.2, 4.7, this.player.z - fz * 12.2)
    this.camera.position.lerp(desired, 1 - Math.exp(-4.6 * dt))
    const look = new THREE.Vector3(this.player.x + fx * 11, 1.55, this.player.z + fz * 11)
    this.camera.lookAt(look)
  }

  private keepCameraClear(): void {
    for (let step = 0; step < 10; step += 1) {
      const blocked = this.buildings.some((building) => {
        const insideX = Math.abs(this.camera.position.x - building.x) < building.hw + 1.3
        const insideZ = Math.abs(this.camera.position.z - building.z) < building.hd + 1.3
        return insideX && insideZ && this.camera.position.y < 12
      })
      if (!blocked) return
      this.camera.position.lerp(new THREE.Vector3(this.player.x, 9.2, this.player.z), 0.42)
    }
    this.camera.lookAt(this.player.x, 1.6, this.player.z)
  }

  private animateTeam(): void {
    if (!this.sleigh) return
    const time = performance.now() * 0.001
    this.sleigh.reindeer.forEach((rig, i) => animateReindeer(rig, time, Math.abs(this.player.speed) + 4, i * 0.7))
    this.computerSleigh?.reindeer.forEach((rig, i) => animateReindeer(rig, time, Math.abs(this.computer.speed) + 4, i * 0.7))
  }

  private updateRibbon(): void {
    if (!this.ribbon || !this.ribbonCore) return
    const points: THREE.Vector3[] = []
    let x = this.player.x
    let z = this.player.z
    let heading = this.player.heading
    const steer = this.attract ? 0.15 : this.lastSteer
    for (let i = 0; i < 24; i += 1) {
      heading += steer * 0.055
      x += Math.sin(heading) * 1.45
      z += Math.cos(heading) * 1.45
      points.push(new THREE.Vector3(x, 0.26, z))
    }
    this.writeRibbon(this.ribbon, points, 1.55)
    this.writeRibbon(this.ribbonCore, points, 0.42)
  }

  private writeRibbon(mesh: THREE.Mesh, points: THREE.Vector3[], width: number): void {
    const geo = mesh.geometry as THREE.BufferGeometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < points.length; i += 1) {
      const prev = points[Math.max(0, i - 1)] as THREE.Vector3
      const next = points[Math.min(points.length - 1, i + 1)] as THREE.Vector3
      const tx = next.x - prev.x
      const tz = next.z - prev.z
      const len = Math.hypot(tx, tz) || 1
      const nx = -tz / len
      const nz = tx / len
      const p = points[i] as THREE.Vector3
      pos.setXYZ(i * 2, p.x + nx * width, p.y, p.z + nz * width)
      pos.setXYZ(i * 2 + 1, p.x - nx * width, p.y, p.z - nz * width)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }

  private updateFrost(): void {
    if (!this.frost) return
    this.frost.position.set(this.player.x, 0.24, this.player.z)
    this.frost.scale.setScalar(1)
    const mat = this.frost.material as THREE.MeshBasicMaterial
    mat.color.setHex(this.crashTimer > 0 ? 0xff6b6b : 0xd7f3ff)
    mat.opacity = this.crashTimer > 0 ? 0.55 : 0.16 + Math.min(this.streak, 8) * 0.015
  }

  private showAlert(text: string, seconds: number): void {
    this.alert = text
    this.alertTimer = Math.max(this.alertTimer, seconds)
  }

  private updateSnow(dt: number): void {
    if (!this.snow) return
    const pos = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute
    const extent = (this.city?.extent ?? 180) * 0.7
    for (let i = 0; i < pos.count; i += 1) {
      let x = pos.getX(i) + this.snowVel[i * 3] * dt
      let y = pos.getY(i) - this.snowVel[i * 3 + 1] * dt
      let z = pos.getZ(i) + this.snowVel[i * 3 + 2] * dt
      if (y < 0) {
        y = 28 + Math.random() * 10
        x = this.player.x + (Math.random() - 0.5) * extent
        z = this.player.z + (Math.random() - 0.5) * extent
      }
      pos.setXYZ(i, x, y, z)
    }
    pos.needsUpdate = true
  }

  private updateSparks(dt: number): void {
    if (!this.sparkPoints) return
    const pos = this.sparkPoints.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < this.sparks.length; i += 1) {
      const spark = this.sparks[i] as Spark
      spark.life -= dt
      spark.x += spark.vx * dt
      spark.y += spark.vy * dt
      spark.z += spark.vz * dt
      spark.vy -= 2.4 * dt
      if (spark.life <= 0) {
        pos.setXYZ(i, 0, -20, 0)
      } else {
        pos.setXYZ(i, spark.x, spark.y, spark.z)
      }
    }
    pos.needsUpdate = true
  }

  private buildFestiveFx(): void {
    const hide = () => {
      this.dummy.position.set(0, -30, 0)
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.scale.set(0.001, 0.001, 0.001)
      this.dummy.updateMatrix()
    }
    const particleMat = () =>
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        fog: false,
        toneMapped: false,
        depthWrite: false,
      })
    const confetti = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.1, 0.2), particleMat(), 420)
    const stars = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.2, 0), particleMat(), 220)
    confetti.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(420 * 3), 3)
    stars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(220 * 3), 3)
    confetti.frustumCulled = false
    stars.frustumCulled = false
    confetti.renderOrder = 4
    stars.renderOrder = 4
    hide()
    for (let i = 0; i < 420; i += 1) confetti.setMatrixAt(i, this.dummy.matrix)
    for (let i = 0; i < 220; i += 1) stars.setMatrixAt(i, this.dummy.matrix)
    this.confetti = confetti
    this.stars = stars
    this.festiveBits = []
    this.world.add(confetti, stars)

    this.burstRings = []
    for (let i = 0; i < 24; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(1.35, 1.92, 36),
        new THREE.MeshBasicMaterial({
          color: 0xffe08a,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
      )
      const flash = new THREE.Mesh(
        new THREE.CircleGeometry(1.7, 28),
        new THREE.MeshBasicMaterial({
          color: 0xfff1c2,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      )
      mesh.rotation.x = -Math.PI * 0.5
      flash.rotation.x = -Math.PI * 0.5
      mesh.position.y = 0.34
      flash.position.y = 0.32
      mesh.visible = false
      flash.visible = false
      mesh.frustumCulled = false
      flash.frustumCulled = false
      mesh.renderOrder = 3
      flash.renderOrder = 3
      this.world.add(mesh, flash)
      this.burstRings.push({ mesh, flash, life: 0 })
    }
  }

  private celebrate(x: number, y: number, z: number, count: number): void {
    this.burstCount += 1
    this.audio.festivePop(this.streak)
    const ring = this.burstRings.find((item) => item.life <= 0) ?? this.burstRings[0]
    if (ring) {
      ring.life = 0.7
      ring.mesh.visible = true
      ring.flash.visible = true
      ring.mesh.position.set(x, 0.34, z)
      ring.flash.position.set(x, 0.32, z)
      ring.mesh.scale.setScalar(0.7)
      ring.flash.scale.setScalar(0.55)
      const gold = this.burstCount % 2 === 0
      const mat = ring.mesh.material as THREE.MeshBasicMaterial
      const flashMat = ring.flash.material as THREE.MeshBasicMaterial
      mat.opacity = 0.95
      flashMat.opacity = 0.55
      mat.color.setHex(gold ? 0xffe08a : 0xd7f6ff)
      flashMat.color.setHex(gold ? 0xfff1c2 : 0xe8fbff)
    }

    const palette = [0xffd36a, 0xff4d5a, 0x3dce72, 0xf7fbfe, 0x7ee7ff]
    for (let i = 0; i < count; i += 1) {
      const star = i % 3 === 0
      const mesh = star ? this.stars : this.confetti
      if (!mesh) continue
      const slot = this.claimFxSlot(star)
      if (slot < 0) continue
      const life = 0.85 + Math.random() * 0.45
      this.festiveBits.push({
        active: true,
        x,
        y,
        z,
        vx: (Math.random() - 0.5) * 8.4,
        vy: 4.2 + Math.random() * 4.8,
        vz: (Math.random() - 0.5) * 8.4,
        life,
        maxLife: life,
        spin: Math.random() * Math.PI,
        scale: 1 + Math.random() * 0.45,
        star,
        slot,
      })
      mesh.setColorAt(slot, new THREE.Color(palette[i % palette.length] as number))
    }
    if (this.confetti?.instanceColor) this.confetti.instanceColor.needsUpdate = true
    if (this.stars?.instanceColor) this.stars.instanceColor.needsUpdate = true
  }

  private claimFxSlot(star: boolean): number {
    const mesh = star ? this.stars : this.confetti
    if (!mesh) return -1
    const used = new Set(this.festiveBits.filter((bit) => bit.active && bit.star === star).map((bit) => bit.slot))
    for (let i = 0; i < mesh.count; i += 1) {
      if (!used.has(i)) return i
    }
    const oldest = this.festiveBits.find((bit) => bit.active && bit.star === star)
    if (!oldest) return -1
    oldest.active = false
    this.dummy.position.set(0, -30, 0)
    this.dummy.scale.set(0.001, 0.001, 0.001)
    this.dummy.rotation.set(0, 0, 0)
    this.dummy.updateMatrix()
    mesh.setMatrixAt(oldest.slot, this.dummy.matrix)
    return oldest.slot
  }

  private updateFestiveFx(dt: number): void {
    const hide = (mesh: THREE.InstancedMesh, index: number) => {
      this.dummy.position.set(0, -30, 0)
      this.dummy.scale.set(0.001, 0.001, 0.001)
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.updateMatrix()
      mesh.setMatrixAt(index, this.dummy.matrix)
    }

    for (const bit of this.festiveBits) {
      const mesh = bit.star ? this.stars : this.confetti
      if (!mesh) continue
      if (!bit.active) continue
      bit.life -= dt
      bit.vy -= 8.2 * dt
      bit.vx *= Math.exp(-1.5 * dt)
      bit.vz *= Math.exp(-1.5 * dt)
      bit.vx += Math.sin(bit.spin + bit.life * 8) * 0.8 * dt
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.z += bit.vz * dt
      bit.spin += dt * 6
      if (bit.life <= 0 || bit.y < 0.05) {
        bit.active = false
        hide(mesh, bit.slot)
        continue
      }
      const fade = Math.max(0.15, bit.life / bit.maxLife)
      this.dummy.position.set(bit.x, bit.y, bit.z)
      this.dummy.rotation.set(bit.spin, bit.spin * 0.7, bit.spin * 0.4)
      this.dummy.scale.setScalar(bit.scale * fade)
      this.dummy.updateMatrix()
      mesh.setMatrixAt(bit.slot, this.dummy.matrix)
    }
    if (this.festiveBits.length > 240) this.festiveBits = this.festiveBits.filter((bit) => bit.active)
    if (this.confetti) this.confetti.instanceMatrix.needsUpdate = true
    if (this.stars) this.stars.instanceMatrix.needsUpdate = true

    for (const ring of this.burstRings) {
      if (ring.life <= 0) continue
      ring.life -= dt
      const t = 1 - Math.max(0, ring.life) / 0.7
      ring.mesh.scale.setScalar(0.7 + t * 4.4)
      ring.flash.scale.setScalar(0.55 + t * 3.1)
      const mat = ring.mesh.material as THREE.MeshBasicMaterial
      const flashMat = ring.flash.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, 0.95 * (1 - t))
      flashMat.opacity = Math.max(0, 0.55 * (1 - t) * (1 - t))
      if (ring.life <= 0) {
        ring.mesh.visible = false
        ring.flash.visible = false
      }
    }
  }

  private dropTracks(): void {
    if (!this.trackMesh) return
    const dx = this.player.x - this.lastTrackX
    const dz = this.player.z - this.lastTrackZ
    if (dx * dx + dz * dz < 0.55) return
    this.lastTrackX = this.player.x
    this.lastTrackZ = this.player.z
    const fx = Math.sin(this.player.heading)
    const fz = Math.cos(this.player.heading)
    const rx = fz
    const rz = -fx
    for (const side of [-0.55, 0.55]) {
      const i = this.trackIndex % 360
      this.trackIndex += 1
      this.dummy.position.set(this.player.x + rx * side - fx * 1.2, 0.23, this.player.z + rz * side - fz * 1.2)
      this.dummy.rotation.set(0, this.player.heading, 0)
      this.dummy.scale.set(1, 1, 1)
      this.dummy.updateMatrix()
      this.trackMesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.refreshInstanceBounds(this.trackMesh)
  }

  private buildWorld(tierId: TierId, seed: number): void {
    this.clearWorld()
    const tier = TIERS[tierId]
    const city = generateCity(seed, tier)
    this.city = city
    this.scene.fog = new THREE.FogExp2(0xe4eef4, tier.fog)

    this.buildGround(city)
    this.buildDashes(city)
    this.buildRoadEdges(city)
    this.buildStreetLamps(city)
    this.buildIce(city, tier.grid)
    this.buildTracks()
    this.buildRibbon()
    this.buildFrost()
    this.buildSnow(tier.snow)
    this.buildSparks()
    this.buildFestiveFx()

    for (const block of city.blocks) {
      if (block.park) {
        const plaza = new THREE.Mesh(
          new THREE.CircleGeometry(4.2, 20),
          new THREE.MeshStandardMaterial({ color: 0xd9e4ec, roughness: 0.9, flatShading: true }),
        )
        plaza.rotation.x = -Math.PI * 0.5
        plaza.position.set(block.x, 0.03, block.z)
        plaza.receiveShadow = true
        this.world.add(plaza)
        const fountain = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.3, 0.7, 8),
          new THREE.MeshStandardMaterial({ color: 0xc5d2dc, roughness: 0.6, flatShading: true }),
        )
        fountain.position.set(block.x, 0.35, block.z)
        fountain.castShadow = true
        this.world.add(fountain)
      }

      for (const spec of block.buildings) {
        const rig = createBuilding(spec.kind, spec.w, spec.d, spec.h)
        rig.group.position.set(spec.x, 0, spec.z)
        rig.group.rotation.y = spec.rot
        this.world.add(rig.group)
        const swap = Math.abs(spec.rot) > 0.1
        this.buildings.push({
          rig,
          x: spec.x,
          z: spec.z,
          hw: (swap ? spec.d : spec.w) * 0.5,
          hd: (swap ? spec.w : spec.d) * 0.5,
          h: spec.h,
          converted: false,
          pop: 0,
          treePop: 0,
        })
      }

      for (const spec of block.trees) {
        const rig = createTree()
        rig.group.position.set(spec.x, 0, spec.z)
        rig.group.scale.setScalar(spec.scale)
        this.world.add(rig.group)
        this.trees.push({ rig, x: spec.x, z: spec.z, converted: false, pop: 0, baseScale: spec.scale })
      }
    }

    this.spawnTraffic(city, tier.cars, tier.pedestrians)

    this.sleigh = createSleigh(this.playerCharacter)
    this.sleigh.group.scale.setScalar(1.05)
    this.world.add(this.sleigh.group)
    this.computerSleigh = createSleigh(otherCharacter(this.playerCharacter))
    this.computerSleigh.group.scale.setScalar(1.05)
    this.world.add(this.computerSleigh.group)
    const grinchRig = this.playerCharacter === 'grinch' ? this.sleigh : this.computerSleigh
    this.grinchRocketFx = new THREE.Group()
    const flameOuter = new THREE.MeshBasicMaterial({ color: 0xff7733 })
    const flameInner = new THREE.MeshBasicMaterial({ color: 0xffe17a })
    for (const x of [-0.55, 0.55]) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.34, 2.1, 8), flameOuter)
      outer.rotation.x = -Math.PI / 2
      outer.position.set(x, 0.72, -2.1)
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.45, 8), flameInner)
      inner.rotation.x = -Math.PI / 2
      inner.position.set(x, 0.72, -2.15)
      this.grinchRocketFx.add(outer, inner)
    }
    this.grinchRocketFx.visible = false
    grinchRig.group.add(this.grinchRocketFx)
    this.player.x = city.startX
    this.player.z = city.startZ
    this.player.heading = city.startHeading
    this.player.speed = 0
    this.sleigh.group.position.set(this.player.x, 0, this.player.z)
    this.sleigh.group.rotation.y = this.player.heading
    this.computer.x = city.startX
    this.computer.z = roadCenter(city.origin, city.grid)
    this.computer.heading = Math.PI
    this.computer.speed = 0
    this.computerSleigh.group.position.set(this.computer.x, 0, this.computer.z)
    this.computerSleigh.group.rotation.y = this.computer.heading
    this.santaCooldowns = { elves: 0, jingle: 0, express: 0 }
    this.elves = []
    this.jingleStun = 0
    this.jingleRing = null
    this.santaFlight = null
    this.grinchCooldowns = { sled: 0, trap: 0, steal: 0 }
    this.grinchSledTime = 0
    this.grinchHaste = 0
    this.santaSlow = 0
    this.santaPull = 0
    this.stealCharge = null
    this.giftTraps = []
    this.trapExplosions = []
    this.grinchRings = []
    this.grinchTrailX = this.grinchActor().x
    this.grinchTrailZ = this.grinchActor().z
    this.aiPath = []
    this.aiRetarget = 0
    this.decorationTimer = 0
    this.lastTrackX = this.player.x
    this.lastTrackZ = this.player.z
    this.convertedCount = 0
    this.grinchCount = 0
    this.snapCamera()
  }

  private snapCamera(): void {
    const fx = Math.sin(this.player.heading)
    const fz = Math.cos(this.player.heading)
    this.camera.position.set(this.player.x - fx * 12.2, 4.7, this.player.z - fz * 12.2)
    this.camera.lookAt(this.player.x + fx * 11, 1.55, this.player.z + fz * 11)
    this.keepCameraClear()
  }

  private spawnTraffic(city: CityData, carCount: number, pedCount: number): void {
    for (let i = 0; i < carCount; i += 1) {
      const axis: 'x' | 'z' = i % 2 === 0 ? 'x' : 'z'
      const roadIndex = i % (city.grid + 1)
      const laneBase = roadCenter(city.origin, roadIndex)
      const dir = i % 3 === 0 ? -1 : 1
      const lane = laneBase + dir * 2.3
      const along = city.origin + 8 + ((i * 17) % Math.max(10, city.extent - 16))
      const car: CarActor = {
        group: createCar(),
        x: axis === 'x' ? along : lane,
        z: axis === 'x' ? lane : along,
        axis,
        dir,
        speed: 8.2 + (i % 5) * 0.7,
        lane,
      }
      car.group.position.set(car.x, 0, car.z)
      this.world.add(car.group)
      this.cars.push(car)
    }

    for (let i = 0; i < pedCount; i += 1) {
      const block = city.blocks[i % city.blocks.length]
      if (!block) continue
      const ped: PedActor = {
        group: createPedestrian(),
        x: block.x,
        z: block.z,
        angle: (i / pedCount) * Math.PI * 2,
        radiusX: BLOCK * 0.5 + 1.6,
        radiusZ: BLOCK * 0.5 + 1.6,
        cx: block.x,
        cz: block.z,
        speed: 0.25 + (i % 5) * 0.04,
      }
      ped.group.position.set(ped.x, 0, ped.z)
      this.world.add(ped.group)
      this.peds.push(ped)
    }
  }

  private buildGround(city: CityData): void {
    this.cols = Math.ceil(city.extent / CELL)
    this.rows = Math.ceil(city.extent / CELL)
    const count = this.cols * this.rows
    this.cellConverted = new Uint8Array(count)
    this.cellRoad = new Uint8Array(count)

    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        const index = row * this.cols + col
        const x = city.origin + (col + 0.5) * CELL
        const z = city.origin + (row + 0.5) * CELL
        this.cellRoad[index] = isRoadCoord(city.origin, city.grid, x, z) ? 1 : 0
      }
    }

    const blockMat = new THREE.MeshStandardMaterial({ color: 0x8b949c, roughness: 0.94, flatShading: true })
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x343c45, roughness: 0.88, flatShading: true })
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x9aa3aa, roughness: 0.9, flatShading: true })

    for (const block of city.blocks) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(BLOCK + 1.6, 0.08, BLOCK + 1.6), sidewalkMat)
      pad.position.set(block.x, 0.02, block.z)
      pad.receiveShadow = true
      this.world.add(pad)
      const yard = new THREE.Mesh(new THREE.BoxGeometry(BLOCK - 1.2, 0.06, BLOCK - 1.2), blockMat)
      yard.position.set(block.x, 0.05, block.z)
      yard.receiveShadow = true
      this.world.add(yard)
    }

    for (let i = 0; i <= city.grid; i += 1) {
      const road = roadCenter(city.origin, i)
      const vertical = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.05, city.extent), roadMat)
      vertical.position.set(road, 0.03, 0)
      vertical.receiveShadow = true
      const horizontal = new THREE.Mesh(new THREE.BoxGeometry(city.extent, 0.05, ROAD), roadMat)
      horizontal.position.set(0, 0.03, road)
      horizontal.receiveShadow = true
      this.world.add(vertical, horizontal)
    }

    const hide = () => {
      this.dummy.position.set(0, -20, 0)
      this.dummy.rotation.set(-Math.PI * 0.5, 0, 0)
      this.dummy.scale.set(0.001, 0.001, 0.001)
      this.dummy.updateMatrix()
    }
    const snowTiles = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(CELL + 0.12, CELL + 0.12),
      new THREE.MeshBasicMaterial({
        color: 0xf7fbfe,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      count,
    )
    const roadTiles = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(CELL + 0.08, CELL + 0.08),
      new THREE.MeshBasicMaterial({
        color: 0x5a7384,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      count,
    )
    const grinchTiles = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(CELL + 0.12, CELL + 0.12),
      new THREE.MeshBasicMaterial({ color: 0x70ae4c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      count,
    )
    const grinchRoadTiles = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(CELL + 0.08, CELL + 0.08),
      new THREE.MeshBasicMaterial({ color: 0x436b37, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      count,
    )
    snowTiles.frustumCulled = false
    roadTiles.frustumCulled = false
    grinchTiles.frustumCulled = false
    grinchRoadTiles.frustumCulled = false
    hide()
    for (let i = 0; i < count; i += 1) {
      snowTiles.setMatrixAt(i, this.dummy.matrix)
      roadTiles.setMatrixAt(i, this.dummy.matrix)
      grinchTiles.setMatrixAt(i, this.dummy.matrix)
      grinchRoadTiles.setMatrixAt(i, this.dummy.matrix)
    }
    this.snowTiles = snowTiles
    this.roadTiles = roadTiles
    this.grinchTiles = grinchTiles
    this.grinchRoadTiles = grinchRoadTiles
    this.world.add(snowTiles, roadTiles, grinchTiles, grinchRoadTiles)
    this.buildSnowbanks(city)

    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(city.extent + 90, city.extent + 90),
      new THREE.MeshStandardMaterial({ color: 0xd5e0e8, roughness: 1 }),
    )
    apron.rotation.x = -Math.PI * 0.5
    apron.position.y = -0.03
    apron.receiveShadow = true
    this.world.add(apron)
  }

  private paintCell(index: number): void {
    const city = this.city
    if (!city) return
    const col = index % this.cols
    const row = Math.floor(index / this.cols)
    const x = city.origin + (col + 0.5) * CELL
    const z = city.origin + (row + 0.5) * CELL
    const road = this.cellRoad[index] === 1
    this.dummy.position.set(0, -20, 0)
    this.dummy.rotation.set(-Math.PI * 0.5, 0, 0)
    this.dummy.scale.set(0.001, 0.001, 0.001)
    this.dummy.updateMatrix()
    this.snowTiles?.setMatrixAt(index, this.dummy.matrix)
    this.roadTiles?.setMatrixAt(index, this.dummy.matrix)
    this.grinchTiles?.setMatrixAt(index, this.dummy.matrix)
    this.grinchRoadTiles?.setMatrixAt(index, this.dummy.matrix)
    this.dummy.position.set(x, road ? 0.16 : 0.18, z)
    this.dummy.scale.set(1, 1, 1)
    this.dummy.updateMatrix()
    const owner = this.cellConverted[index]
    if (owner === 1 && road) this.roadTiles?.setMatrixAt(index, this.dummy.matrix)
    else if (owner === 1) this.snowTiles?.setMatrixAt(index, this.dummy.matrix)
    else if (owner === 2 && road) this.grinchRoadTiles?.setMatrixAt(index, this.dummy.matrix)
    else if (owner === 2) this.grinchTiles?.setMatrixAt(index, this.dummy.matrix)
    if (road && owner === 1) this.revealBanksNear(x, z)
  }

  private buildSnowbanks(city: CityData): void {
    const segments: { x: number; z: number; alongX: boolean }[] = []
    for (let i = 0; i <= city.grid; i += 1) {
      const road = roadCenter(city.origin, i)
      for (let t = city.origin + 2; t < city.origin + city.extent - 2; t += 3.2) {
        segments.push({ x: road - ROAD * 0.5 - 0.28, z: t, alongX: false })
        segments.push({ x: road + ROAD * 0.5 + 0.28, z: t, alongX: false })
        segments.push({ x: t, z: road - ROAD * 0.5 - 0.28, alongX: true })
        segments.push({ x: t, z: road + ROAD * 0.5 + 0.28, alongX: true })
      }
    }
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.7, 0.38, 3.15),
      new THREE.MeshStandardMaterial({ color: 0xf4f8fb, roughness: 0.92, flatShading: true }),
      segments.length,
    )
    this.dummy.position.set(0, -20, 0)
    this.dummy.rotation.set(0, 0, 0)
    this.dummy.scale.set(0.001, 0.001, 0.001)
    this.dummy.updateMatrix()
    for (let i = 0; i < segments.length; i += 1) mesh.setMatrixAt(i, this.dummy.matrix)
    mesh.userData.segments = segments
    mesh.frustumCulled = false
    this.bankTiles = mesh
    this.bankCount = segments.length
    this.world.add(mesh)
  }

  private revealBanksNear(x: number, z: number): void {
    if (!this.bankTiles) return
    const segments = this.bankTiles.userData.segments as { x: number; z: number; alongX: boolean }[]
    for (let i = 0; i < this.bankCount; i += 1) {
      const segment = segments[i]
      if (!segment) continue
      if (Math.hypot(segment.x - x, segment.z - z) > 5.2) continue
      this.dummy.position.set(segment.x, 0.32, segment.z)
      this.dummy.rotation.set(0, segment.alongX ? Math.PI * 0.5 : 0, 0)
      this.dummy.scale.set(1, 1, 1)
      this.dummy.updateMatrix()
      this.bankTiles.setMatrixAt(i, this.dummy.matrix)
    }
  }

  private buildDashes(city: CityData): void {
    const geo = new THREE.BoxGeometry(0.18, 0.03, 1.6)
    const material = new THREE.MeshStandardMaterial({ color: 0xf2f5f7, roughness: 0.6 })
    const mesh = new THREE.InstancedMesh(geo, material, city.dashes.length)
    city.dashes.forEach((dash, i) => {
      this.dummy.position.set(dash.x, 0.2, dash.z)
      this.dummy.rotation.set(0, dash.alongX ? Math.PI * 0.5 : 0, 0)
      this.dummy.scale.set(1, 1, 1)
      this.dummy.updateMatrix()
      mesh.setMatrixAt(i, this.dummy.matrix)
    })
    this.dashes = mesh
    this.world.add(mesh)
  }

  private refreshRoadMarks(): void {
    if (this.dashes) this.dashes.instanceMatrix.needsUpdate = true
  }

  private buildRoadEdges(city: CityData): void {
    const edges: { x: number; z: number; alongX: boolean }[] = []
    for (let i = 0; i <= city.grid; i += 1) {
      const road = roadCenter(city.origin, i)
      for (let t = city.origin + 1.5; t < city.origin + city.extent - 1.5; t += 2.4) {
        edges.push({ x: road - ROAD * 0.42, z: t, alongX: false })
        edges.push({ x: road + ROAD * 0.42, z: t, alongX: false })
        edges.push({ x: t, z: road - ROAD * 0.42, alongX: true })
        edges.push({ x: t, z: road + ROAD * 0.42, alongX: true })
      }
    }
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.12, 0.03, 2.1),
      new THREE.MeshBasicMaterial({ color: 0xf7fbfe }),
      edges.length,
    )
    edges.forEach((edge, i) => {
      this.dummy.position.set(edge.x, 0.2, edge.z)
      this.dummy.rotation.set(0, edge.alongX ? Math.PI * 0.5 : 0, 0)
      this.dummy.scale.set(1, 1, 1)
      this.dummy.updateMatrix()
      mesh.setMatrixAt(i, this.dummy.matrix)
    })
    this.world.add(mesh)
  }

  private buildStreetLamps(city: CityData): void {
    for (let ix = 0; ix <= city.grid; ix += 1) {
      for (let iz = 0; iz <= city.grid; iz += 1) {
        const lamp = createStreetLamp()
        lamp.position.set(roadCenter(city.origin, ix) + ROAD * 0.55, 0, roadCenter(city.origin, iz) + ROAD * 0.55)
        lamp.rotation.y = ((ix + iz) % 2) * Math.PI
        this.world.add(lamp)
      }
    }
  }

  private buildIce(city: CityData, grid: number): void {
    this.icePatches = []
    const count = 6 + grid
    for (let i = 0; i < count; i += 1) {
      const axis = i % 2 === 0
      const road = roadCenter(city.origin, 1 + (i % Math.max(1, grid - 1)))
      const along = city.origin + 18 + ((i * 37) % Math.max(20, city.extent - 36))
      const x = axis ? along : road
      const z = axis ? road : along
      if (Math.hypot(x - city.startX, z - city.startZ) < 16) continue
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(2.4, 16),
        new THREE.MeshStandardMaterial({
          color: 0xd7eef8,
          roughness: 0.12,
          metalness: 0.22,
          transparent: true,
          opacity: 0.88,
          emissive: 0x8ec4dc,
          emissiveIntensity: 0.35,
        }),
      )
      mesh.rotation.x = -Math.PI * 0.5
      mesh.position.set(x, 0.19, z)
      this.world.add(mesh)
      this.icePatches.push({ x, z, radius: 2.5, mesh })
    }
  }

  private buildTracks(): void {
    const geo = new THREE.BoxGeometry(0.16, 0.025, 1.05)
    const material = new THREE.MeshBasicMaterial({
      color: 0x3d5564,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
    const mesh = new THREE.InstancedMesh(geo, material, 360)
    this.dummy.position.set(0, -10, 0)
    this.dummy.rotation.set(0, 0, 0)
    this.dummy.scale.set(1, 1, 1)
    this.dummy.updateMatrix()
    for (let i = 0; i < 360; i += 1) mesh.setMatrixAt(i, this.dummy.matrix)
    mesh.frustumCulled = false
    this.trackMesh = mesh
    this.trackIndex = 0
    this.world.add(mesh)
  }

  private refreshInstanceBounds(mesh: THREE.InstancedMesh | null): void {
    if (!mesh) return
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }

  private buildRibbon(): void {
    const make = (color: number, opacity: number) => {
      const geo = new THREE.BufferGeometry()
      const positions = new Float32Array(24 * 2 * 3)
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const indices: number[] = []
      for (let i = 0; i < 23; i += 1) {
        const a = i * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
      geo.setIndex(indices)
      const material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
      })
      const mesh = new THREE.Mesh(geo, material)
      mesh.renderOrder = 2
      return mesh
    }
    this.ribbon = make(0x149dff, 0.82)
    this.ribbonCore = make(0xd8f6ff, 0.95)
    this.world.add(this.ribbon, this.ribbonCore)
  }

  private buildFrost(): void {
    const frost = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1, 48),
      new THREE.MeshBasicMaterial({
        color: 0xd7f3ff,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    frost.rotation.x = -Math.PI * 0.5
    this.frost = frost
    this.world.add(frost)
  }

  private buildSnow(count: number): void {
    const positions = new Float32Array(count * 3)
    this.snowVel = new Float32Array(count * 3)
    const extent = (this.city?.extent ?? 160) * 0.8
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * extent
      positions[i * 3 + 1] = Math.random() * 30
      positions[i * 3 + 2] = (Math.random() - 0.5) * extent
      this.snowVel[i * 3] = (Math.random() - 0.5) * 1.2
      this.snowVel[i * 3 + 1] = 2.2 + Math.random() * 2.4
      this.snowVel[i * 3 + 2] = (Math.random() - 0.5) * 1.2
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const material = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.28,
      map: makeDiscTexture(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
    this.snow = new THREE.Points(geo, material)
    this.world.add(this.snow)
  }

  private buildSparks(): void {
    const positions = new Float32Array(180 * 3)
    for (let i = 0; i < 180; i += 1) positions[i * 3 + 1] = -20
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.sparkPoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xffe7a0,
        size: 0.42,
        map: makeDiscTexture(),
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    )
    this.sparks = []
    this.world.add(this.sparkPoints)
  }

  private blockConversion(x: number, z: number, owner: Owner): number {
    const city = this.city
    if (!city) return 0
    let total = 0
    let claimed = 0
    const minC = Math.max(0, Math.floor((x - BLOCK * 0.5 - city.origin) / CELL))
    const maxC = Math.min(this.cols - 1, Math.floor((x + BLOCK * 0.5 - city.origin) / CELL))
    const minR = Math.max(0, Math.floor((z - BLOCK * 0.5 - city.origin) / CELL))
    const maxR = Math.min(this.rows - 1, Math.floor((z + BLOCK * 0.5 - city.origin) / CELL))
    for (let row = minR; row <= maxR; row += 1) {
      for (let col = minC; col <= maxC; col += 1) {
        total += 1
        if (this.cellConverted[row * this.cols + col] === owner) claimed += 1
      }
    }
    return total === 0 ? 0 : claimed / total
  }

  private snapshotHud(): HudSnapshot {
    const total = Math.max(1, this.cellConverted.length)
    return {
      santa: this.convertedCount / total * 100,
      grinch: this.grinchCount / total * 100,
      timeLeft: this.timeLeft,
      playerCharacter: this.playerCharacter,
      seed: this.seed,
      paused: this.paused || this.hiddenTab,
      menuOpen: this.menuOpen,
      musicOn: this.musicOn,
      sfxOn: this.sfxOn,
      alert: this.alertTimer > 0 ? this.alert : null,
      tierLabel: TIERS[this.tierId].label,
      grid: TIERS[this.tierId].grid,
      santaPowers: {
        ...this.santaCooldowns,
        turf: this.ownerAt(this.santaActor().x, this.santaActor().z) === 1,
        stunned: this.jingleStun,
        flying: this.santaFlight !== null,
        elvesActive: this.elves.length > 0,
        jingleActive: this.jingleRing !== null,
      },
      grinchPowers: {
        ...this.grinchCooldowns,
        riding: this.grinchSledTime > 0,
        haste: this.grinchHaste,
        traps: this.giftTraps.length,
        santaSlowed: this.santaSlow,
        stealCharging: this.stealCharge !== null,
      },
    }
  }

  private emitHud(): void {
    this.handlers.onHud(this.snapshotHud())
  }

  private clearWorld(): void {
    this.audio.stopHum()
    while (this.world.children.length > 0) {
      const child = this.world.children[0] as THREE.Object3D
      this.world.remove(child)
      disposeObject(child)
    }
    this.snowTiles = null
    this.roadTiles = null
    this.grinchTiles = null
    this.grinchRoadTiles = null
    this.bankTiles = null
    this.icePatches = []
    this.dashes = null
    this.trackMesh = null
    this.ribbon = null
    this.ribbonCore = null
    this.frost = null
    this.snow = null
    this.sparkPoints = null
    this.confetti = null
    this.stars = null
    this.festiveBits = []
    this.burstRings = []
    this.trapExplosions = []
    this.sleigh = null
    this.computerSleigh = null
    this.grinchRocketFx = null
    this.buildings = []
    this.trees = []
    this.cars = []
    this.peds = []
    this.sparks = []
  }

  private exposeDebug(): void {
    window.__santaGame = {
      getHud: () => this.snapshotHud(),
      getMap: () => this.getMap(),
      setTimeLeft: (seconds) => {
        this.timeLeft = Math.max(0, seconds)
        this.checkEnd()
        this.emitHud()
      },
      setPositions: (player, computer) => {
        this.player.x = player.x
        this.player.z = player.z
        this.computer.x = computer.x
        this.computer.z = computer.z
        this.sleigh?.group.position.set(player.x, 0, player.z)
        this.computerSleigh?.group.position.set(computer.x, 0, computer.z)
        this.aiPath = []
        this.snapCamera()
      },
      claimAt: (x, z, character) => {
        this.convertAround(x, z, BASE_RADIUS, character, false)
        this.refreshDecorations()
        this.emitHud()
      },
    }
  }
}

function treeSpring(t: number): number {
  const clamped = THREE.MathUtils.clamp(t, 0, 1)
  if (clamped < 0.58) return (clamped / 0.58) * 1.28
  return 1.28 - ((clamped - 0.58) / 0.42) * 0.28
}

function buildingPopScale(t: number): { xz: number; y: number } {
  const p = THREE.MathUtils.clamp(t, 0, 1)
  const squash = p < 0.22 ? Math.sin((p / 0.22) * Math.PI) : 0
  const stretch = p >= 0.22 ? Math.sin(((p - 0.22) / 0.78) * Math.PI) : 0
  return {
    xz: 1 + squash * 0.16 - stretch * 0.05,
    y: 1 - squash * 0.18 + stretch * 0.3,
  }
}

function makeDiscTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 32
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, 32, 32)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(16, 16, 14, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.flipY = false
  texture.premultiplyAlpha = false
  texture.needsUpdate = true
  return texture
}

