import * as THREE from 'three'
import { GameAudio, type AudioDebugState } from './audio'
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
  createCharger,
  createElf,
  createPedestrian,
  createReindeer,
  createSleigh,
  createStreetLamp,
  createTree,
  disposeObject,
  setBuildingConverted,
  setTreeConverted,
  type BuildingRig,
  type ReindeerRig,
  type SleighRig,
  type TreeRig,
} from './models'
import { randomSeed } from './rng'
import {
  FESTIVE_GOAL,
  TIERS,
  type FailReason,
  type HudSnapshot,
  type MapSnapshot,
  type RunStats,
  type TierId,
} from './types'

const CELL = 4
const BASE_RADIUS = 11.2
const DRIVE_DRAIN = 1.7
const IDLE_DRAIN = 0.32
const BOOST_DRAIN = 2.2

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
  reindeer: ReindeerRig | null
  x: number
  z: number
  axis: 'x' | 'z'
  dir: number
  speed: number
  converted: boolean
  lane: number
}

interface PedActor {
  group: THREE.Group
  elf: THREE.Group | null
  x: number
  z: number
  angle: number
  radiusX: number
  radiusZ: number
  cx: number
  cz: number
  speed: number
  converted: boolean
}

interface ChargerActor {
  group: THREE.Group
  ring: THREE.Mesh
  x: number
  z: number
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
  onVictory: (stats: RunStats) => void
  onFail: (stats: RunStats) => void
}

declare global {
  interface Window {
    __santaGame?: {
      getHud: () => HudSnapshot
      getMap: () => MapSnapshot
      teleportToCharger: () => void
      setBattery: (value: number) => void
      setFestiveNear: () => void
      convertWide: () => void
      convertNearestCar: () => void
      ramNearestCar: () => void
      teleportToIce: () => void
      forceWin: () => void
      forceFail: (reason: FailReason) => void
      getAudioState: () => AudioDebugState
      getFxState: () => {
        particles: number
        rings: number
        bursts: number
        buildingPop: number
        treePop: number
        buildingScaleY: number
        treeScale: number
      }
      convertNearestHouse: () => void
      convertNearestTree: () => void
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
  private city: CityData | null = null
  private tierId: TierId = 'suburbs'
  private seed = 1

  private snowTiles: THREE.InstancedMesh | null = null
  private roadTiles: THREE.InstancedMesh | null = null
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
  private trackMesh: THREE.InstancedMesh | null = null
  private trackIndex = 0
  private lastTrackX = 0
  private lastTrackZ = 0

  private buildings: BuildingActor[] = []
  private trees: TreeActor[] = []
  private cars: CarActor[] = []
  private peds: PedActor[] = []
  private chargers: ChargerActor[] = []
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
  private boostBtn = false
  private player = { x: 0, z: 0, heading: 0, speed: 0 }
  private battery = 100
  private timeLeft = 120
  private festive = 0
  private streak = 0
  private streakTimer = 0
  private streakCooldown = 0
  private charging = false
  private chargeTimer = 0
  private reindeerConverted = 0
  private elvesConverted = 0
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

  startAttract(tierId: TierId): void {
    this.attract = true
    this.playing = false
    this.ended = false
    this.paused = false
    this.menuOpen = false
    this.tierId = tierId
    this.seed = randomSeed()
    this.buildWorld(tierId, this.seed)
    this.timeLeft = TIERS[tierId].time
    this.battery = 100
  }

  startRun(tierId: TierId, seed = randomSeed()): void {
    this.attract = false
    this.playing = true
    this.ended = false
    this.paused = false
    this.menuOpen = false
    this.tierId = tierId
    this.seed = seed
    this.buildWorld(tierId, seed)
    this.timeLeft = TIERS[tierId].time
    this.battery = 100
    this.reindeerConverted = 0
    this.elvesConverted = 0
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
    this.startRun(this.tierId, this.seed)
  }

  newTown(): void {
    this.startRun(this.tierId, randomSeed())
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

  setBoostButton(on: boolean): void {
    this.boostBtn = on
  }

  getHud(): HudSnapshot {
    return this.snapshotHud()
  }

  getMap(): MapSnapshot {
    const city = this.city
    if (!city) {
      return { extent: 1, blocks: [], chargers: [], playerX: 0, playerZ: 0, heading: 0 }
    }
    return {
      extent: city.extent,
      blocks: city.blocks.map((block) => ({
        x: block.x,
        z: block.z,
        converted: this.blockConversion(block.x, block.z),
        park: block.park,
      })),
      chargers: city.chargers.map((c) => ({ x: c.x, z: c.z })),
      playerX: this.player.x,
      playerZ: this.player.z,
      heading: this.player.heading,
    }
  }

  dispose(): void {
    this.disposed = true
    this.running = false
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    this.clearWorld()
    this.clock.disconnect()
    this.audio.dispose()
    this.renderer.dispose()
    delete window.__santaGame
  }

  private bindInput(): void {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase()
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'spacebar'].includes(key) || event.code === 'Space') {
      event.preventDefault()
    }
    this.keys.add(event.code)
    if (event.code === 'Escape' && this.playing && !this.ended) {
      this.setMenuOpen(!this.menuOpen)
    }
    if (event.code === 'KeyR' && this.playing) {
      this.restartSeed()
    }
  }

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code)
  }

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
    this.audio.setIntense(this.playing && (this.timeLeft <= 20 || this.streak >= 3))
    this.audio.update()

    if (this.attract) {
      this.updateAttract(dt)
      this.updateCamera(dt, true)
      this.updateRibbon()
      this.animateTeam()
      this.updateActors(dt, false)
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

    if (!this.paused) {
      this.updatePlayer(dt)
      this.updateConversion(dt)
      this.updateActors(dt, true)
      this.updateCharge(dt)
      this.updateBatteryAndTime(dt)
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
    const boost = this.boostBtn || this.keys.has('Space')
    const onIce = this.icePatches.some((patch) => Math.hypot(this.player.x - patch.x, this.player.z - patch.z) < patch.radius)
    const maxSpeed = (boost ? 32 : 21) * (onIce ? 0.62 : 1)
    const accel = boost ? 30 : 22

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

    if (this.sleigh) {
      this.sleigh.group.position.set(this.player.x, Math.abs(Math.sin(performance.now() * 0.008)) * 0.04, this.player.z)
      this.sleigh.group.rotation.y = this.player.heading
      this.sleigh.group.rotation.z = -steer * 0.06
    }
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

    for (const car of this.cars) {
      if (car.converted) continue
      const dx = this.player.x - car.x
      const dz = this.player.z - car.z
      const dist = Math.hypot(dx, dz)
      if (dist < 2.5) {
        const nx = dx / (dist || 1)
        const nz = dz / (dist || 1)
        this.player.x += nx * (2.5 - dist)
        this.player.z += nz * (2.5 - dist)
        const hard = Math.abs(this.player.speed) > 9
        this.player.speed *= hard ? 0.38 : 0.7
        this.convertCar(car, !hard)
        if (hard) {
          this.battery = Math.max(0, this.battery - 5)
          this.crashTimer = 0.45
          this.audio.crash()
          this.burst(car.x, 1.1, car.z, 14)
          this.showAlert('Bump −5% battery', 1.2)
        }
      }
    }
  }

  private updateConversion(dt: number): void {
    const boost = this.boostBtn || this.keys.has('Space')
    const radius = (BASE_RADIUS + (boost ? 2.4 : 0)) * (1 + Math.min(this.streak, 8) * 0.09)
    const gained = this.convertAround(this.player.x, this.player.z, radius, true)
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
    this.festive = (this.convertedCount / Math.max(1, this.cellConverted.length)) * 100
  }

  private convertAround(x: number, z: number, radius: number, playful: boolean): number {
    const city = this.city
    if (!city) return 0
    const minC = Math.max(0, Math.floor((x - radius - city.origin) / CELL))
    const maxC = Math.min(this.cols - 1, Math.floor((x + radius - city.origin) / CELL))
    const minR = Math.max(0, Math.floor((z - radius - city.origin) / CELL))
    const maxR = Math.min(this.rows - 1, Math.floor((z + radius - city.origin) / CELL))
    let gained = 0
    const r2 = radius * radius

    for (let row = minR; row <= maxR; row += 1) {
      for (let col = minC; col <= maxC; col += 1) {
        const index = row * this.cols + col
        if (this.cellConverted[index]) continue
        const cx = city.origin + (col + 0.5) * CELL
        const cz = city.origin + (row + 0.5) * CELL
        const dx = cx - x
        const dz = cz - z
        if (dx * dx + dz * dz > r2) continue
        this.cellConverted[index] = 1
        this.convertedCount += 1
        gained += 1
        this.paintCell(index)
      }
    }

    if (gained > 0) {
      this.refreshInstanceBounds(this.snowTiles)
      this.refreshInstanceBounds(this.roadTiles)
      this.refreshInstanceBounds(this.bankTiles)
    }

    for (const building of this.buildings) {
      if (building.converted) continue
      if (Math.hypot(building.x - x, building.z - z) < radius + 2) this.convertBuilding(building, playful)
    }
    for (const tree of this.trees) {
      if (tree.converted) continue
      if (Math.hypot(tree.x - x, tree.z - z) < radius + 1) this.convertTree(tree)
    }
    for (const car of this.cars) {
      if (car.converted) continue
      if (Math.hypot(car.x - x, car.z - z) < radius) this.convertCar(car, playful)
    }
    for (const ped of this.peds) {
      if (ped.converted) continue
      if (Math.hypot(ped.x - x, ped.z - z) < radius) this.convertPed(ped, playful)
    }

    if (playful && gained > 8) this.audio.chime()
    this.refreshRoadMarks()
    return gained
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

  private convertCar(car: CarActor, streakBonus = true): void {
    if (car.converted) return
    car.converted = true
    if (streakBonus) this.awardStreak()
    car.group.visible = false
    const reindeer = createReindeer(this.reindeerConverted % 5 === 0)
    reindeer.group.position.set(car.x, 0, car.z)
    reindeer.group.rotation.y = car.axis === 'x' ? (car.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : car.dir > 0 ? 0 : Math.PI
    this.world.add(reindeer.group)
    car.reindeer = reindeer
    this.reindeerConverted += 1
    this.burst(car.x, 1.2, car.z, 16)
    this.audio.chime()
  }

  private convertPed(ped: PedActor, streakBonus = true): void {
    if (ped.converted) return
    ped.converted = true
    if (streakBonus) this.awardStreak()
    ped.group.visible = false
    const elf = createElf()
    elf.position.set(ped.x, 0, ped.z)
    this.world.add(elf)
    ped.elf = elf
    this.elvesConverted += 1
    this.burst(ped.x, 1.4, ped.z, 8)
  }

  private updateActors(dt: number, interactive: boolean): void {
    const city = this.city
    if (!city) return
    const time = performance.now() * 0.001

    for (const car of this.cars) {
      if (!car.converted) {
        if (car.axis === 'x') car.x += car.dir * car.speed * dt
        else car.z += car.dir * car.speed * dt
        this.wrapRoadActor(car, city)
        car.group.position.set(car.x, 0, car.z)
        car.group.rotation.y =
          car.axis === 'x' ? (car.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : car.dir > 0 ? 0 : Math.PI
      } else if (car.reindeer) {
        if (car.axis === 'x') car.x += car.dir * (car.speed * 0.7) * dt
        else car.z += car.dir * (car.speed * 0.7) * dt
        this.wrapRoadActor(car, city)
        car.reindeer.group.position.x = car.x
        car.reindeer.group.position.z = car.z
        car.reindeer.group.rotation.y =
          car.axis === 'x' ? (car.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : car.dir > 0 ? 0 : Math.PI
        animateReindeer(car.reindeer, time, car.speed, car.x)
      }
    }

    for (const ped of this.peds) {
      ped.angle += ped.speed * dt
      ped.x = ped.cx + Math.cos(ped.angle) * ped.radiusX
      ped.z = ped.cz + Math.sin(ped.angle) * ped.radiusZ
      if (!ped.converted) {
        ped.group.position.set(ped.x, 0, ped.z)
        ped.group.rotation.y = ped.angle + Math.PI * 0.5
      } else if (ped.elf) {
        ped.elf.position.set(ped.x, 0, ped.z)
        ped.elf.rotation.y = ped.angle + Math.PI * 0.5
        const armL = ped.elf.getObjectByName('armL')
        const armR = ped.elf.getObjectByName('armR')
        if (armL) armL.rotation.z = 0.5 + Math.sin(time * 5 + ped.angle) * 0.6
        if (armR) armR.rotation.z = -0.5 - Math.sin(time * 5 + ped.angle) * 0.6
      }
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

    if (interactive) {
      for (const charger of this.chargers) {
        const ringMat = charger.ring.material as THREE.MeshBasicMaterial
        const near = Math.hypot(this.player.x - charger.x, this.player.z - charger.z) < 7
        ringMat.opacity = this.charging && near ? 0.85 + Math.sin(time * 6) * 0.12 : near ? 0.35 : 0.12
        charger.ring.scale.setScalar(1 + Math.sin(time * 3) * 0.04)
      }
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

  private updateCharge(dt: number): void {
    let active: ChargerActor | null = null
    for (const charger of this.chargers) {
      const dist = Math.hypot(this.player.x - charger.x, this.player.z - charger.z)
      if (dist < 6.4 && Math.abs(this.player.speed) < 3.4) {
        active = charger
        break
      }
    }

    if (active) {
      if (!this.charging) {
        this.charging = true
        this.chargeTimer = 0
        this.audio.startHum()
      }
      this.player.speed *= Math.exp(-4 * dt)
      const before = this.battery
      this.battery = Math.min(100, this.battery + (100 / 2.5) * dt)
      this.chargeTimer += dt
      if (before < 100 && this.battery >= 100) {
        this.audio.chargeDing()
        this.audio.stopHum()
      }
    } else if (this.charging) {
      this.charging = false
      this.audio.stopHum()
    }
  }

  private updateBatteryAndTime(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt)
    if (this.charging) return
    const boost = this.boostBtn || this.keys.has('Space')
    const driving = Math.abs(this.player.speed) > 0.8
    let drain = driving ? DRIVE_DRAIN : IDLE_DRAIN
    if (boost) drain *= BOOST_DRAIN
    this.battery = Math.max(0, this.battery - drain * dt)
  }

  private checkEnd(): void {
    if (this.ended) return
    if (this.festive >= FESTIVE_GOAL) {
    this.ended = true
    this.playing = false
    this.audio.stopHum()
    this.audio.stopBgm()
    this.handlers.onVictory(this.stats())
      return
    }
    if (this.battery <= 0) this.fail('battery')
    else if (this.timeLeft <= 0) this.fail('time')
  }

  private fail(reason: FailReason): void {
    this.ended = true
    this.playing = false
    this.audio.stopHum()
    this.audio.stopBgm()
    this.handlers.onFail(this.stats(reason))
  }

  private stats(reason?: FailReason): RunStats {
    const blocks = this.city?.blocks ?? []
    const festiveBlocks = blocks.filter((b) => this.blockConversion(b.x, b.z) > 0.55).length
    return {
      festive: this.festive,
      battery: this.battery,
      timeLeft: this.timeLeft,
      reindeerConverted: this.reindeerConverted,
      elvesConverted: this.elvesConverted,
      festiveBlocks,
      coverage: this.festive,
      seed: this.seed,
      tierLabel: TIERS[this.tierId].label,
      grid: TIERS[this.tierId].grid,
      reason,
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
    const boost = this.boostBtn || this.keys.has('Space')
    const radius = (BASE_RADIUS + (boost ? 2.4 : 0)) * (1 + Math.min(this.streak, 8) * 0.09)
    this.frost.position.set(this.player.x, 0.24, this.player.z)
    this.frost.scale.setScalar(radius / BASE_RADIUS)
    const mat = this.frost.material as THREE.MeshBasicMaterial
    mat.color.setHex(this.crashTimer > 0 ? 0xff6b6b : 0xd7f3ff)
    mat.opacity = this.crashTimer > 0 ? 0.55 : 0.16 + Math.min(this.streak, 8) * 0.015
  }

  private awardStreak(): void {
    this.streak = Math.min(8, this.streak + 1.5)
    this.streakTimer = 1.4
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

  private burst(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const slot = this.sparks.findIndex((s) => s.life <= 0)
      const spark: Spark = {
        x,
        y,
        z,
        vx: (Math.random() - 0.5) * 6,
        vy: 2 + Math.random() * 4,
        vz: (Math.random() - 0.5) * 6,
        life: 0.55 + Math.random() * 0.3,
      }
      if (slot >= 0) this.sparks[slot] = spark
      else if (this.sparks.length < 180) this.sparks.push(spark)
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

    for (const spec of city.chargers) {
      const group = createCharger()
      group.position.set(spec.x, 0, spec.z)
      group.rotation.y = spec.yaw
      this.world.add(group)
      const ring = group.getObjectByName('chargeRing') as THREE.Mesh
      this.chargers.push({ group, ring, x: spec.x, z: spec.z })
    }

    this.spawnTraffic(city, tier.cars, tier.pedestrians)

    this.sleigh = createSleigh()
    this.sleigh.group.scale.setScalar(1.05)
    this.world.add(this.sleigh.group)
    this.player.x = city.startX
    this.player.z = city.startZ
    this.player.heading = city.startHeading
    this.player.speed = 0
    this.sleigh.group.position.set(this.player.x, 0, this.player.z)
    this.sleigh.group.rotation.y = this.player.heading
    this.lastTrackX = this.player.x
    this.lastTrackZ = this.player.z
    this.convertedCount = 0
    this.festive = 0
    this.charging = false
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
        reindeer: null,
        x: axis === 'x' ? along : lane,
        z: axis === 'x' ? lane : along,
        axis,
        dir,
        speed: 8.2 + (i % 5) * 0.7,
        converted: false,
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
        elf: null,
        x: block.x,
        z: block.z,
        angle: (i / pedCount) * Math.PI * 2,
        radiusX: BLOCK * 0.5 + 1.6,
        radiusZ: BLOCK * 0.5 + 1.6,
        cx: block.x,
        cz: block.z,
        speed: 0.25 + (i % 5) * 0.04,
        converted: false,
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
    snowTiles.frustumCulled = false
    roadTiles.frustumCulled = false
    hide()
    for (let i = 0; i < count; i += 1) {
      snowTiles.setMatrixAt(i, this.dummy.matrix)
      roadTiles.setMatrixAt(i, this.dummy.matrix)
    }
    this.snowTiles = snowTiles
    this.roadTiles = roadTiles
    this.world.add(snowTiles, roadTiles)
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
    this.dummy.position.set(x, road ? 0.16 : 0.18, z)
    this.dummy.rotation.set(-Math.PI * 0.5, 0, 0)
    this.dummy.scale.set(1, 1, 1)
    this.dummy.updateMatrix()
    if (road) this.roadTiles?.setMatrixAt(index, this.dummy.matrix)
    else this.snowTiles?.setMatrixAt(index, this.dummy.matrix)
    if (road) this.revealBanksNear(x, z)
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

  private blockConversion(x: number, z: number): number {
    const city = this.city
    if (!city) return 0
    let total = 0
    let converted = 0
    const minC = Math.max(0, Math.floor((x - BLOCK * 0.5 - city.origin) / CELL))
    const maxC = Math.min(this.cols - 1, Math.floor((x + BLOCK * 0.5 - city.origin) / CELL))
    const minR = Math.max(0, Math.floor((z - BLOCK * 0.5 - city.origin) / CELL))
    const maxR = Math.min(this.rows - 1, Math.floor((z + BLOCK * 0.5 - city.origin) / CELL))
    for (let row = minR; row <= maxR; row += 1) {
      for (let col = minC; col <= maxC; col += 1) {
        total += 1
        if (this.cellConverted[row * this.cols + col]) converted += 1
      }
    }
    return total === 0 ? 0 : converted / total
  }

  private snapshotHud(): HudSnapshot {
    const low = this.battery < 20 && !this.charging
    return {
      festive: this.festive,
      battery: this.battery,
      timeLeft: this.timeLeft,
      charging: this.charging,
      streak: this.streak,
      seed: this.seed,
      paused: this.paused,
      menuOpen: this.menuOpen,
      soundOn: this.sfxOn,
      musicOn: this.musicOn,
      sfxOn: this.sfxOn,
      boost: this.boostBtn || this.keys.has('Space'),
      lowBattery: low,
      alert: this.alertTimer > 0 ? this.alert : null,
      chargerHint: low ? this.chargerHint() : null,
      reindeerConverted: this.reindeerConverted,
      elvesConverted: this.elvesConverted,
      festiveBlocks: (this.city?.blocks ?? []).filter((b) => this.blockConversion(b.x, b.z) > 0.55).length,
      coverage: this.festive,
      tierLabel: TIERS[this.tierId].label,
      grid: TIERS[this.tierId].grid,
    }
  }

  private chargerHint(): { x: number; y: number } | null {
    if (this.chargers.length === 0) return null
    let best = this.chargers[0] as ChargerActor
    let bestDist = Infinity
    for (const charger of this.chargers) {
      const dist = Math.hypot(charger.x - this.player.x, charger.z - this.player.z)
      if (dist < bestDist) {
        bestDist = dist
        best = charger
      }
    }
    const projected = new THREE.Vector3(best.x, 1.5, best.z).project(this.camera)
    return {
      x: (projected.x * 0.5 + 0.5) * 100,
      y: (-projected.y * 0.5 + 0.5) * 100,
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
    this.sleigh = null
    this.buildings = []
    this.trees = []
    this.cars = []
    this.peds = []
    this.chargers = []
    this.sparks = []
  }

  private exposeDebug(): void {
    window.__santaGame = {
      getHud: () => this.snapshotHud(),
      getMap: () => this.getMap(),
      teleportToCharger: () => {
        const charger = this.chargers[0]
        if (!charger) return
        this.player.x = charger.x - 5.2
        this.player.z = charger.z - 0.4
        this.player.speed = 0
        this.player.heading = Math.PI * 0.5
        this.snapCamera()
      },
      setBattery: (value: number) => {
        this.battery = THREE.MathUtils.clamp(value, 0, 100)
      },
      setFestiveNear: () => {
        this.convertAround(this.player.x, this.player.z, 28, true)
        this.festive = (this.convertedCount / Math.max(1, this.cellConverted.length)) * 100
      },
      convertWide: () => {
        this.convertAround(this.player.x, this.player.z, 64, true)
        this.festive = (this.convertedCount / Math.max(1, this.cellConverted.length)) * 100
      },
      convertNearestHouse: () => {
        const house = this.buildings
          .filter((item) => !item.converted)
          .sort((a, b) => Math.hypot(a.x - this.player.x, a.z - this.player.z) - Math.hypot(b.x - this.player.x, b.z - this.player.z))[0]
        if (!house) return
        this.player.x = house.x
        this.player.z = house.z - house.hd - 9
        this.player.speed = 0
        this.player.heading = 0
        this.convertBuilding(house, true)
        this.snapCamera()
      },
      convertNearestTree: () => {
        const tree = this.trees
          .filter((item) => !item.converted)
          .sort((a, b) => Math.hypot(a.x - this.player.x, a.z - this.player.z) - Math.hypot(b.x - this.player.x, b.z - this.player.z))[0]
        if (!tree) return
        this.player.x = tree.x
        this.player.z = tree.z + 11
        this.player.speed = 0
        this.player.heading = Math.PI
        this.convertTree(tree)
        this.snapCamera()
      },
      convertNearestCar: () => {
        const car = this.cars.find((item) => !item.converted)
        if (!car) return
        this.player.x = car.x - 1.2
        this.player.z = car.z
        this.player.speed = 0
        this.player.heading = Math.PI * 0.5
        this.convertCar(car)
        this.snapCamera()
      },
      ramNearestCar: () => {
        const city = this.city
        const car = this.cars.find((item) => {
          if (item.converted || !city) return false
          const inland = Math.abs(item.x) < city.extent * 0.32 && Math.abs(item.z) < city.extent * 0.32
          const clearOfCharger = this.chargers.every((charger) => Math.hypot(charger.x - item.x, charger.z - item.z) > 10)
          return inland && clearOfCharger
        })
        if (!car) return
        this.player.x = car.x
        this.player.z = car.z
        this.player.speed = 16
        this.player.heading = car.axis === 'x' ? (car.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : car.dir > 0 ? 0 : Math.PI
        this.resolveCollisions()
        this.snapCamera()
      },
      teleportToIce: () => {
        const patch = this.icePatches[0]
        if (!patch) return
        this.player.x = patch.x
        this.player.z = patch.z - 4
        this.player.speed = 12
        this.player.heading = 0
        this.snapCamera()
      },
      forceWin: () => {
        this.festive = 81
        this.checkEnd()
      },
      forceFail: (reason: FailReason) => {
        if (reason === 'battery') this.battery = 0
        else this.timeLeft = 0
        this.checkEnd()
      },
      getAudioState: () => this.audio.debugState(),
      getFxState: () => {
        const poppingBuilding = this.buildings.find((item) => item.pop > 0)
        const poppingTree = this.trees.find((item) => item.pop > 0)
        return {
          particles: this.festiveBits.filter((bit) => bit.active).length,
          rings: this.burstRings.filter((ring) => ring.life > 0).length,
          bursts: this.burstCount,
          buildingPop: poppingBuilding?.pop ?? 0,
          treePop: poppingTree?.pop ?? 0,
          buildingScaleY: poppingBuilding?.rig.group.scale.y ?? 1,
          treeScale: poppingTree?.rig.group.scale.x ?? 0,
        }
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

