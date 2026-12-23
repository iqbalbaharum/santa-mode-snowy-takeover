const CHORDS = [
  [261.63, 329.63, 392.0],
  [196.0, 246.94, 293.66],
  [220.0, 261.63, 329.63],
  [174.61, 220.0, 261.63],
  [261.63, 329.63, 392.0],
  [164.81, 196.0, 246.94],
  [174.61, 220.0, 261.63],
  [196.0, 246.94, 293.66],
]

const BASS = [130.81, 98.0, 110.0, 87.31, 130.81, 82.41, 87.31, 98.0]

const LEAD = [
  523.25, 659.25, 783.99, 659.25, 523.25, 783.99, 880.0, 783.99,
  493.88, 587.33, 783.99, 587.33, 493.88, 783.99, 880.0, 783.99,
  440.0, 523.25, 659.25, 523.25, 440.0, 659.25, 783.99, 659.25,
  349.23, 440.0, 523.25, 440.0, 349.23, 523.25, 659.25, 523.25,
  523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 523.25,
  493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 493.88, 392.0,
  440.0, 523.25, 659.25, 783.99, 659.25, 523.25, 440.0, 523.25,
  493.88, 587.33, 783.99, 987.77, 783.99, 587.33, 523.25, 392.0,
]

export interface AudioDebugState {
  unlocked: boolean
  contextState: string
  musicOn: boolean
  sfxOn: boolean
  bgmPlaying: boolean
  intense: boolean
  step: number
}

export class GameAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private sfxGain: GainNode | null = null
  private musicGain: GainNode | null = null
  private hum: { osc: OscillatorNode; gain: GainNode } | null = null
  private noise: AudioBuffer | null = null
  private sfxEnabled = true
  private musicEnabled = true
  private unlocked = false
  private lastBell = 0
  private lastPop = 0
  private bgmPlaying = false
  private intense = false
  private bgmStep = 0
  private nextNoteTime = 0
  private scheduler = 0

  get isEnabled(): boolean {
    return this.sfxEnabled
  }

  get musicOn(): boolean {
    return this.musicEnabled
  }

  get sfxOn(): boolean {
    return this.sfxEnabled
  }

  setEnabled(on: boolean): void {
    this.setSfx(on)
  }

  setSfx(on: boolean): void {
    this.sfxEnabled = on
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.03)
    }
    if (!on) this.stopHum()
  }

  setMusic(on: boolean): void {
    this.musicEnabled = on
    if (!on) this.stopBgm()
    this.applyMusicGain()
  }

  setIntense(on: boolean): void {
    this.intense = on
    this.applyMusicGain()
  }

  debugState(): AudioDebugState {
    return {
      unlocked: this.unlocked,
      contextState: this.ctx?.state ?? 'none',
      musicOn: this.musicEnabled,
      sfxOn: this.sfxEnabled,
      bgmPlaying: this.bgmPlaying,
      intense: this.intense,
      step: this.bgmStep,
    }
  }

  async unlock(): Promise<void> {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume()
      return
    }
    const Ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    this.ctx = new Ctor()
    this.master = this.ctx.createGain()
    this.master.gain.value = 1
    this.master.connect(this.ctx.destination)
    this.sfxGain = this.ctx.createGain()
    this.sfxGain.gain.value = this.sfxEnabled ? 1 : 0
    this.sfxGain.connect(this.master)
    this.musicGain = this.ctx.createGain()
    this.musicGain.gain.value = 0.0001
    this.musicGain.connect(this.master)
    this.noise = this.makeNoise(this.ctx)
    this.unlocked = true
    if (this.ctx.state === 'suspended') await this.ctx.resume()
  }

  startBgm(): void {
    if (!this.unlocked || !this.ctx || !this.musicEnabled || this.bgmPlaying) return
    this.bgmPlaying = true
    this.nextNoteTime = this.ctx.currentTime + 0.06
    this.applyMusicGain()
    this.scheduleBgm()
    this.scheduler = window.setInterval(() => this.scheduleBgm(), 30)
  }

  stopBgm(): void {
    this.bgmPlaying = false
    if (this.scheduler) {
      window.clearInterval(this.scheduler)
      this.scheduler = 0
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05)
    }
  }

  update(): void {
    // BGM is scheduled on the audio clock.
  }

  bells(intensity = 1): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    if (now - this.lastBell < 0.16) return
    this.lastBell = now
    const freqs = [1760, 2093, 2349]
    freqs.forEach((freq, i) => {
      this.tone(freq, 0.09, 0.03 * intensity, 'triangle', this.sfxGain!, now + i * 0.045)
    })
  }

  chime(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this.tone(freq, 0.18, 0.05, 'sine', this.sfxGain!, now + i * 0.05)
    })
  }

  jingle(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    ;[783.99, 783.99, 783.99, 783.99, 783.99, 783.99, 783.99, 1046.5, 659.25, 698.46, 783.99].forEach((freq, i) => {
      this.tone(freq, 0.2, 0.075, 'triangle', this.sfxGain!, now + i * 0.18)
      this.tone(freq * 2, 0.12, 0.018, 'sine', this.sfxGain!, now + i * 0.18)
    })
  }

  express(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    this.noiseBurst(now, 0.65, 0.045, this.sfxGain!)
    ;[392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this.tone(freq, 0.34, 0.055, 'triangle', this.sfxGain!, now + i * 0.11)
    })
  }

  rocket(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    this.noiseBurst(now, 0.45, 0.08, this.sfxGain!)
    ;[196, 246.94, 329.63, 440].forEach((freq, i) => this.tone(freq, 0.25, 0.04, 'sawtooth', this.sfxGain!, now + i * 0.08))
  }

  trapDrop(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    this.tone(523.25, 0.14, 0.05, 'triangle', this.sfxGain!, now)
    this.tone(392, 0.18, 0.04, 'triangle', this.sfxGain!, now + 0.08)
  }

  trapBlast(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    this.noiseBurst(now, 0.3, 0.09, this.sfxGain!)
    this.tone(130.81, 0.35, 0.08, 'sawtooth', this.sfxGain!, now)
  }

  stealChristmas(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    this.noiseBurst(now, 0.6, 0.06, this.sfxGain!)
    ;[392, 311.13, 261.63, 196].forEach((freq, i) => this.tone(freq, 0.4, 0.07, 'sawtooth', this.sfxGain!, now + i * 0.12))
  }

  festivePop(streak = 0): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    if (now - this.lastPop < 0.08) return
    this.lastPop = now
    const lift = 1 + Math.min(8, streak) * 0.035
    this.noiseBurst(now, 0.07, 0.05, this.sfxGain!)
    this.tone(180 * lift, 0.08, 0.045, 'triangle', this.sfxGain!, now)
    const notes = [659.25, 783.99, 987.77, 1318.5]
    notes.forEach((freq, i) => {
      this.tone(freq * lift, 0.16, 0.04, 'sine', this.sfxGain!, now + 0.03 + i * 0.045)
      this.tone(freq * lift * 2, 0.1, 0.012, 'triangle', this.sfxGain!, now + 0.03 + i * 0.045)
    })
  }

  startHum(): void {
    if (!this.canPlaySfx() || this.hum) return
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.value = 92
    gain.gain.value = 0.0001
    osc.connect(gain)
    gain.connect(this.sfxGain!)
    osc.start()
    gain.gain.exponentialRampToValueAtTime(0.035, ctx.currentTime + 0.2)
    this.hum = { osc, gain }
  }

  stopHum(): void {
    if (!this.hum || !this.ctx) return
    const { osc, gain } = this.hum
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.12)
    osc.stop(this.ctx.currentTime + 0.14)
    this.hum = null
  }

  crash(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    this.tone(140, 0.16, 0.08, 'sawtooth', this.sfxGain!, now)
    this.tone(90, 0.22, 0.06, 'square', this.sfxGain!, now + 0.04)
  }

  slush(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    if (now - this.lastBell < 0.35) return
    this.lastBell = now
    this.tone(220, 0.12, 0.03, 'triangle', this.sfxGain!, now)
  }

  chargeDing(): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime
    this.tone(880, 0.22, 0.07, 'sine', this.sfxGain!, now)
    this.tone(1318.5, 0.34, 0.05, 'triangle', this.sfxGain!, now + 0.08)
  }

  playResult(outcome: 'win' | 'loss' | 'draw'): void {
    if (!this.canPlaySfx()) return
    const now = this.ctx!.currentTime + 0.03
    if (outcome === 'win') {
      ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        this.tone(freq, 0.32, 0.055, 'triangle', this.sfxGain!, now + i * 0.12)
      })
      ;[523.25, 659.25, 783.99, 1046.5].forEach((freq) => {
        this.tone(freq, 0.72, 0.023, 'sine', this.sfxGain!, now + 0.53)
      })
      this.noiseBurst(now + 0.53, 0.18, 0.018, this.sfxGain!)
    } else if (outcome === 'loss') {
      ;[392, 311.13, 261.63, 196].forEach((freq, i) => {
        this.tone(freq, 0.34, 0.042, 'sine', this.sfxGain!, now + i * 0.18)
      })
      this.tone(98, 0.65, 0.035, 'triangle', this.sfxGain!, now + 0.56)
    } else {
      ;[392, 440, 392].forEach((freq, i) => {
        this.tone(freq, 0.24, 0.035, 'sine', this.sfxGain!, now + i * 0.18)
      })
    }
  }

  dispose(): void {
    this.stopBgm()
    this.stopHum()
    void this.ctx?.close()
    this.ctx = null
    this.master = null
    this.sfxGain = null
    this.musicGain = null
    this.noise = null
    this.unlocked = false
  }

  private applyMusicGain(): void {
    if (!this.musicGain || !this.ctx || !this.bgmPlaying || !this.musicEnabled) return
    const level = this.intense ? 0.13 : 0.1
    this.musicGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.08)
  }

  private scheduleBgm(): void {
    if (!this.bgmPlaying || !this.ctx || !this.musicGain || !this.musicEnabled) return
    const tempo = this.intense ? 138 : 124
    const stepDur = 60 / tempo / 2
    while (this.nextNoteTime < this.ctx.currentTime + 0.16) {
      this.playBgmStep(this.bgmStep, this.nextNoteTime, stepDur)
      this.nextNoteTime += stepDur
      this.bgmStep = (this.bgmStep + 1) % LEAD.length
    }
  }

  private playBgmStep(step: number, when: number, stepDur: number): void {
    const bar = Math.floor(step / 8)
    const beat = step % 8
    const lead = LEAD[step] as number
    this.tone(lead, stepDur * 0.82, this.intense ? 0.045 : 0.036, 'sine', this.musicGain!, when)
    this.tone(lead * 2, stepDur * 0.4, 0.01, 'triangle', this.musicGain!, when)

    if (beat % 2 === 0) {
      const bass = BASS[bar] as number
      const freq = beat === 4 ? bass * 1.5 : bass
      this.tone(freq, stepDur * 1.4, 0.05, 'triangle', this.musicGain!, when)
    }

    if (beat === 0) {
      const chord = CHORDS[bar] as number[]
      chord.forEach((freq) => {
        this.tone(freq, stepDur * 7.2, 0.016, 'sine', this.musicGain!, when)
      })
    }

    if (beat % 2 === 1) {
      this.noiseBurst(when, 0.045, this.intense ? 0.028 : 0.02, this.musicGain!)
      this.tone(2480, 0.04, 0.012, 'triangle', this.musicGain!, when)
      if (this.intense) this.tone(3120, 0.035, 0.008, 'sine', this.musicGain!, when + 0.02)
    }
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
    return buffer
  }

  private noiseBurst(when: number, dur: number, volume: number, dest: AudioNode): void {
    if (!this.ctx || !this.noise) return
    const src = this.ctx.createBufferSource()
    const filter = this.ctx.createBiquadFilter()
    const gain = this.ctx.createGain()
    src.buffer = this.noise
    filter.type = 'highpass'
    filter.frequency.value = 1800
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.exponentialRampToValueAtTime(volume, when + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    src.start(when)
    src.stop(when + dur + 0.02)
  }

  private canPlaySfx(): boolean {
    return this.sfxEnabled && this.unlocked && this.ctx !== null && this.sfxGain !== null
  }

  private tone(
    freq: number,
    dur: number,
    volume: number,
    type: OscillatorType,
    dest: AudioNode,
    when?: number,
  ): void {
    if (!this.ctx) return
    const ctx = this.ctx
    const t = when ?? ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain)
    gain.connect(dest)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }
}
