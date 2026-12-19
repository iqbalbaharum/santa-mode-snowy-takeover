import { useEffect, useMemo, useRef, useState } from 'react'
import { GameEngine } from './game/engine'
import { seedLabel } from './game/rng'
import { TIERS, type HudSnapshot, type RunStats, type ScreenId, type TierId } from './game/types'
import { MiniMap } from './ui/MiniMap'
import { MobileControls } from './ui/MobileControls'

const INITIAL_HUD: HudSnapshot = {
  festive: 0,
  battery: 100,
  timeLeft: 88,
  charging: false,
  streak: 0,
  seed: 1,
  paused: false,
  menuOpen: false,
  soundOn: true,
  musicOn: true,
  sfxOn: true,
  boost: false,
  lowBattery: false,
  alert: null,
  chargerHint: null,
  reindeerConverted: 0,
  elvesConverted: 0,
  festiveBlocks: 0,
  coverage: 0,
  tierLabel: TIERS.suburbs.label,
  grid: 6,
}

function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds))
  const m = Math.floor(whole / 60)
  const s = whole % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<GameEngine | null>(null)
  const [engineReady, setEngineReady] = useState(false)
  const [screen, setScreen] = useState<ScreenId>('title')
  const [tier, setTier] = useState<TierId>('suburbs')
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD)
  const [stats, setStats] = useState<RunStats | null>(null)
  const [coarse, setCoarse] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(pointer: coarse), (max-width: 820px)')
    const sync = () => setCoarse(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const engine = new GameEngine(canvas, {
      onHud: setHud,
      onVictory: (next) => {
        setStats(next)
        setScreen('victory')
      },
      onFail: (next) => {
        setStats(next)
        setScreen('fail')
      },
    })
    engineRef.current = engine
    setEngineReady(true)
    return () => {
      engine.dispose()
      engineRef.current = null
      setEngineReady(false)
    }
  }, [])

  const batteryClass = useMemo(() => {
    if (hud.charging) return 'charging'
    if (hud.battery < 20) return 'battery low pulse'
    if (hud.battery < 45) return 'battery mid'
    return 'battery'
  }, [hud.battery, hud.charging])

  const play = () => {
    engineRef.current?.startRun(tier)
    setStats(null)
    setScreen('play')
  }

  return (
    <div className="app-shell">
      <canvas ref={canvasRef} className="game-canvas" />

      {screen === 'title' && (
        <div className="start-screen" data-testid="start-screen">
          <div className="start-card glass">
            <p className="eyebrow">Festive autopilot</p>
            <h1>Santa Mode: Snowy Takeover</h1>
            <p className="rules">Convert 80% of the town before time or battery hits 0%.</p>
            <div className="tier-row">
              {(Object.keys(TIERS) as TierId[]).map((id) => (
                <button
                  key={id}
                  className={`tier-btn ${tier === id ? 'active' : ''}`}
                  onClick={() => {
                    setTier(id)
                    engineRef.current?.startAttract(id)
                  }}
                >
                  <strong>{TIERS[id].label}</strong>
                  <span>{TIERS[id].time}s · {TIERS[id].chargers} chargers</span>
                </button>
              ))}
            </div>
            <button className="primary-btn" data-testid="play-button" onClick={play}>
              Play
            </button>
            <p className="controls-note">WASD or arrows to drive · Space to boost · Esc for menu</p>
          </div>
        </div>
      )}

      {screen === 'play' && (
        <>
          <div className="hud">
            <div className="hud-panel glass">
              <div className="hud-label">
                <span>Festive goal 80%</span>
              </div>
              <div className="hud-value" data-testid="hud-festive">
                {Math.round(hud.festive)}% FESTIVE
              </div>
              <div className="bar">
                <span style={{ width: `${Math.min(100, hud.festive)}%` }} />
                <i className="goal-marker" />
              </div>
            </div>
            <div className="hud-panel glass">
              <div className="hud-label">
                <span>{hud.charging ? 'Charging' : 'Battery'}</span>
              </div>
              <div className="hud-value" data-testid="hud-battery">
                {Math.round(hud.battery)}%
              </div>
              <div className={`bar ${batteryClass}`}>
                <span style={{ width: `${Math.min(100, hud.battery)}%` }} />
              </div>
            </div>
            <div className="hud-panel glass timer-panel">
              <div className="hud-label">
                <span>Timer</span>
              </div>
              <div className="hud-value" data-testid="hud-timer">
                {formatTime(hud.timeLeft)}
              </div>
            </div>
            <div className="hud-actions">
              <button
                className="menu-btn"
                data-testid="music-toggle"
                onClick={() => engineRef.current?.toggleMusic()}
              >
                Music {hud.musicOn ? 'On' : 'Off'}
              </button>
              <button
                className="menu-btn"
                data-testid="menu-button"
                onClick={() => engineRef.current?.setMenuOpen(true)}
              >
                Menu
              </button>
            </div>
          </div>

          {engineReady && <MiniMap engine={engineRef.current} />}
          {hud.streak >= 2 && <div className="streak-chip glass">Festive streak ×{Math.floor(hud.streak)}</div>}
          {hud.alert && <div className="alert-chip glass" data-testid="hazard-alert">{hud.alert}</div>}
          {hud.chargerHint && (
            <div
              className="charger-hint"
              style={{ left: `${hud.chargerHint.x}%`, top: `${hud.chargerHint.y}%` }}
            />
          )}

          {coarse && (
            <MobileControls
              boost={hud.boost}
              onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
              onBoost={(on) => engineRef.current?.setBoostButton(on)}
            />
          )}

          {hud.menuOpen && (
            <div className="menu-overlay" data-testid="menu-modal">
              <div className="menu-card glass">
                <h2>Paused</h2>
                <button className="primary-btn" onClick={() => engineRef.current?.setMenuOpen(false)}>
                  Resume
                </button>
                <button
                  className="ghost-btn"
                  onClick={() => {
                    engineRef.current?.newTown()
                    setScreen('play')
                  }}
                >
                  New Game
                </button>
                <button
                  className="ghost-btn"
                  onClick={() => {
                    engineRef.current?.quitToTitle()
                    setScreen('title')
                  }}
                >
                  Quit to Title
                </button>
                <button className="ghost-btn" data-testid="menu-music-toggle" onClick={() => engineRef.current?.toggleMusic()}>
                  Music {hud.musicOn ? 'On' : 'Off'}
                </button>
                <button className="ghost-btn" data-testid="menu-sfx-toggle" onClick={() => engineRef.current?.toggleSfx()}>
                  SFX {hud.sfxOn ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {(screen === 'victory' || screen === 'fail') && stats && (
        <div className="end-screen" data-testid={screen === 'victory' ? 'victory-screen' : 'fail-screen'}>
          <div className="end-card glass">
            <p className="eyebrow">{stats.tierLabel}</p>
            <h1>{screen === 'victory' ? 'Town Transformed' : stats.reason === 'battery' ? 'Out of Juice' : "Time's Up"}</h1>
            <p className="rules">
              {screen === 'victory'
                ? `${Math.round(stats.festive)}% Festive — the neighborhood is ready for the holiday run.`
                : 'The town is still waiting on a little more snow and sparkle.'}
            </p>
            <div className="stat-grid">
              <div className="stat">
                <span>Coverage</span>
                <strong>{Math.round(stats.coverage)}%</strong>
              </div>
              <div className="stat">
                <span>Time left</span>
                <strong>{formatTime(stats.timeLeft)}</strong>
              </div>
              <div className="stat">
                <span>Battery left</span>
                <strong>{Math.round(stats.battery)}%</strong>
              </div>
              <div className="stat">
                <span>Reindeer converted</span>
                <strong>{stats.reindeerConverted}</strong>
              </div>
              <div className="stat">
                <span>Festive blocks</span>
                <strong>{stats.festiveBlocks}</strong>
              </div>
              <div className="stat">
                <span>Seed</span>
                <strong>{seedLabel(stats.seed)}</strong>
              </div>
            </div>
            <div className="end-actions">
              {screen === 'victory' ? (
                <button
                  className="primary-btn"
                  onClick={() => {
                    engineRef.current?.newTown()
                    setScreen('play')
                  }}
                >
                  Play Next Town
                </button>
              ) : (
                <button
                  className="primary-btn"
                  onClick={() => {
                    engineRef.current?.restartSeed()
                    setScreen('play')
                  }}
                >
                  Retry Seed
                </button>
              )}
              <button
                className="ghost-btn"
                onClick={() => {
                  if (screen === 'fail') engineRef.current?.newTown()
                  else engineRef.current?.quitToTitle()
                  setScreen(screen === 'fail' ? 'play' : 'title')
                }}
              >
                {screen === 'fail' ? 'New Town' : 'Quit to Title'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
