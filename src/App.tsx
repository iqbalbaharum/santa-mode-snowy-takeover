import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { GameEngine } from './game/engine'
import { seedLabel } from './game/rng'
import { nextTerritoryLeader } from './game/territory'
import { TIERS, otherCharacter, type Character, type HudSnapshot, type RunStats, type ScreenId, type TierId } from './game/types'
import { MiniMap } from './ui/MiniMap'
import { MobileControls } from './ui/MobileControls'

const INITIAL_HUD: HudSnapshot = {
  santa: 0, grinch: 0, timeLeft: 88, playerCharacter: 'santa', seed: 1,
  paused: false, menuOpen: false, musicOn: true, sfxOn: true, alert: null,
  tierLabel: TIERS.suburbs.label, grid: 6,
  santaPowers: { elves: 0, jingle: 0, express: 0, turf: false, stunned: 0, flying: false, elvesActive: false, jingleActive: false },
  grinchPowers: { sled: 0, trap: 0, steal: 0, riding: false, haste: 0, traps: 0, santaSlowed: 0, stealCharging: false },
}

function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(whole / 60)}:${(whole % 60).toString().padStart(2, '0')}`
}

function characterIcon(character: Character): string {
  return `${import.meta.env.BASE_URL}characters/${character}.png`
}

function powerIcon(power: string): string {
  return `${import.meta.env.BASE_URL}powers/${power}.svg`
}

const POWER_COOLDOWNS = { elves: 24, jingle: 18, express: 55, sled: 22, trap: 15, steal: 60 }

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<GameEngine | null>(null)
  const [engineView, setEngineView] = useState<GameEngine | null>(null)
  const [screen, setScreen] = useState<ScreenId>('title')
  const [tier, setTier] = useState<TierId>('suburbs')
  const [character, setCharacter] = useState<Character>('santa')
  const [leader, setLeader] = useState<Character>('santa')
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
      onHud: (snapshot) => {
        setHud(snapshot)
        setLeader((previous) => nextTerritoryLeader(previous, snapshot.santa, snapshot.grinch))
      },
      onResult: (result) => { setStats(result); setScreen('result') },
    })
    engineRef.current = engine
    setEngineView(engine)
    return () => {
      engine.dispose()
      engineRef.current = null
      setEngineView(null)
    }
  }, [])

  const play = () => {
    setLeader(character)
    engineRef.current?.startRun(tier, character)
    setStats(null)
    setScreen('play')
    canvasRef.current?.focus({ preventScroll: true })
  }

  const replay = (newTown: boolean) => {
    setLeader(character)
    if (newTown) engineRef.current?.newTown()
    else engineRef.current?.restartSeed()
    setStats(null)
    setScreen('play')
    canvasRef.current?.focus({ preventScroll: true })
  }

  const resultMood = stats?.winner === 'draw' ? 'draw' : stats?.winner === character ? 'victory' : 'defeat'
  const outcome = resultMood === 'draw' ? 'Draw!' : resultMood === 'victory' ? 'Victory!' : 'Defeat!'

  return (
    <div className={`app-shell theme-${character}`}>
      <canvas ref={canvasRef} className="game-canvas" tabIndex={-1} />

      {screen === 'title' && (
        <div className={`start-screen theme-${character}`} data-testid="start-screen">
          <div className="start-card">
            <header className="menu-hero">
              <div className="menu-kicker"><span>✦ Winter territory</span><span>Santa vs Grinch</span></div>
              <h1><span>Santa</span><em>vs</em><span>Grinch</span></h1>
              <p className="rules">Race across town. Claim the streets. Hold the larger share when the clock runs out.</p>
              <div className="menu-rules"><span>✦ Reclaim rival territory</span><span>✦ Most cells wins</span><span>✦ Timed match</span></div>
            </header>
            <div className="menu-content">
              <p className="selector-label"><span>01</span> Choose your side</p>
              <div className="character-row" role="group" aria-label="Choose your character">
                {(['santa', 'grinch'] as Character[]).map((choice) => (
                  <button key={choice} className={`character-btn ${choice} ${character === choice ? 'active' : ''}`}
                    data-testid={`character-${choice}`} aria-pressed={character === choice}
                    onClick={() => { setCharacter(choice); engineRef.current?.startAttract(tier, choice) }}>
                    <img className="character-icon" src={characterIcon(choice)} alt="" />
                    <span className="character-details">
                      <strong>{choice === 'santa' ? 'Santa' : 'Grinch'}</strong>
                      <small>{choice === 'santa' ? 'Snow & sparkle' : 'Green takeover'}</small>
                      <span className="character-pick">{character === choice ? 'Selected' : 'Choose side'}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="selector-label"><span>02</span> Choose your town</p>
              <div className="tier-row">
                {(Object.keys(TIERS) as TierId[]).map((id) => (
                  <button key={id} className={`tier-btn ${tier === id ? 'active' : ''}`}
                    aria-pressed={tier === id}
                    onClick={() => { setTier(id); engineRef.current?.startAttract(id, character) }}>
                    <strong>{TIERS[id].label}</strong><span>{formatTime(TIERS[id].time)} match</span>
                  </button>
                ))}
              </div>
              <button className="primary-btn" data-testid="play-button" onClick={play}>Start Match <span aria-hidden="true">➜</span></button>
              <p className="controls-note">WASD or arrows to drive <span>✦</span> Esc for menu <span>✦</span> {character === 'santa' ? 'Q elves · E jingle · R express' : 'Q sled · E trap · R steal Christmas'}</p>
            </div>
          </div>
        </div>
      )}

      {screen === 'play' && (
        <>
          <div className={`hud hud-${character}`}>
            <div className="hud-status">
              <div className="hud-brush hud-town">
                <span className="hud-symbol" aria-hidden="true">⌂</span>
                <strong>{hud.tierLabel}</strong>
              </div>
              <div className="hud-brush hud-objective">
                <span className="hud-symbol" aria-hidden="true">✧</span>
                <span>Claim the most territory</span>
              </div>
            </div>
            <div className="hud-center">
              <div className="hud-match-label"><span>❄ Santa</span><i>vs</i><span>Grinch ✦</span></div>
              <div className="hud-clock"><span>Time left</span><strong data-testid="hud-timer">{formatTime(hud.timeLeft)}</strong></div>
            </div>
            <div className="hud-right">
              <div className="territory-ranking" aria-label="Territory rankings" data-testid="territory-ranking">
                <div className="ranking-title"><span>✦ Territory Rankings</span><small>Live match</small></div>
                <div className="ranking-columns"><span>Pos</span><span>Character</span><span>Share</span><span>Gap</span></div>
                <div className="ranking-rows">
                  {(['santa', 'grinch'] as Character[]).map((side) => {
                    const first = side === leader
                    const difference = Math.abs(hud[side] - hud[otherCharacter(side)])
                    return (
                      <div key={side} className={`ranking-row ${side} ${first ? 'leading' : ''}`}
                        data-testid={`rank-${side}`} data-rank={first ? 1 : 2}
                        style={{ '--rank': first ? 0 : 1 } as CSSProperties}>
                        <strong className="ranking-position">{first ? '1' : '2'}</strong>
                        <div className="ranking-character"><img src={characterIcon(side)} alt="" /><span><strong>{side === 'santa' ? 'Santa' : 'Grinch'}</strong><small>{side === character ? 'You' : 'Computer'}</small></span></div>
                        <strong className="ranking-share" data-testid={`hud-${side}`}>{hud[side].toFixed(1)}%</strong>
                        <span className="ranking-gap">{difference === 0 ? '—' : `${first ? '+' : '−'}${difference.toFixed(1)}`}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
              <div className="hud-actions">
                <button className="menu-btn music-btn" data-testid="music-toggle" aria-label={`Music ${hud.musicOn ? 'on' : 'off'}`} onClick={() => engineRef.current?.toggleMusic()}>{hud.musicOn ? '♫' : '♪'}</button>
                <button className="menu-btn pause-btn" data-testid="menu-button" aria-label="Pause match" onClick={() => engineRef.current?.setMenuOpen(true)}>Ⅱ</button>
              </div>
            </div>
          </div>
          {engineView && <MiniMap engine={engineView} />}
          {hud.alert && <div className="alert-chip" data-testid="hazard-alert"><span aria-hidden="true">✦</span>{hud.alert}</div>}
          {character === 'santa' && <div className="ability-bar" aria-label="Santa powers">
            <div className={`passive-skill ${hud.santaPowers.turf ? 'active' : ''}`} title="North Pole Turf: move faster on Santa territory">
              <img src={powerIcon('turf')} alt="" />
              <span className="passive-label">Passive</span><strong>North Pole Turf</strong>
              <small>{hud.santaPowers.turf ? 'Speed ×1.75' : 'On own turf'}</small>
            </div>
            {([['elves', 'Q', 'Call for Elves'], ['jingle', 'E', 'Jingle Bells'], ['express', 'R', 'Sleigh Express']] as const).map(([power, key, label]) => {
              const active = power === 'elves' ? hud.santaPowers.elvesActive : power === 'jingle' ? hud.santaPowers.jingleActive : hud.santaPowers.flying
              return <button key={power} className={`ability-button ${power} ${power === 'express' ? 'ultimate' : ''} ${active ? 'cancellable' : ''}`} data-testid={`power-${power}`}
                disabled={hud.menuOpen || (!active && (hud.santaPowers[power] > 0 || hud.santaPowers.flying))}
                onClick={() => engineRef.current?.useSantaPower(power)}
                aria-label={active ? `Cancel ${label}` : `${label}${hud.santaPowers[power] > 0 ? `, ready in ${Math.ceil(hud.santaPowers[power])} seconds` : ', ready'}`}>
                <span className="ability-art"><img src={powerIcon(power)} alt="" /><span className="ability-key">{key}</span>
                  {active ? <span className="ability-cancel">CANCEL</span> : hud.santaPowers[power] > 0 ? <><span className="ability-cooldown-fill" style={{ height: `${Math.min(100, hud.santaPowers[power] / POWER_COOLDOWNS[power] * 100)}%` }} /><span className="ability-timer">{Math.ceil(hud.santaPowers[power])}</span></> : <span className="ability-ready" aria-hidden="true">✦</span>}
                </span>
                <span className="ability-name">{label}</span>
              </button>
            })}
          </div>}
          {character === 'grinch' && <div className="ability-bar grinch-abilities" aria-label="Grinch powers">
            <div className={`passive-skill ${hud.grinchPowers.haste > 0 ? 'active' : ''}`} title="Greed is Good: capture faster and gain speed when stealing Santa territory">
              <img src={powerIcon('greed')} alt="" />
              <span className="passive-label">Passive</span><strong>Greed is Good</strong>
              <small>{hud.grinchPowers.haste > 0 ? `Haste ${Math.ceil(hud.grinchPowers.haste)}s` : 'Capture ×1.3'}</small>
            </div>
            {([['sled', 'Q', "Grinch's Sled"], ['trap', 'E', 'Chimney Trap'], ['steal', 'R', 'Steal Christmas']] as const).map(([power, key, label]) => {
              const active = power === 'sled' ? hud.grinchPowers.riding : power === 'trap' ? hud.grinchPowers.traps > 0 : hud.grinchPowers.stealCharging
              return <button key={power} className={`ability-button ${power} ${power === 'steal' ? 'ultimate' : ''} ${active ? 'cancellable' : ''}`} data-testid={`power-${power}`}
                disabled={hud.menuOpen || (!active && hud.grinchPowers[power] > 0)}
                onClick={() => engineRef.current?.useGrinchPower(power)}
                aria-label={active ? `Cancel ${label}` : `${label}${hud.grinchPowers[power] > 0 ? `, ready in ${Math.ceil(hud.grinchPowers[power])} seconds` : ', ready'}`}>
                <span className="ability-art"><img src={powerIcon(power)} alt="" /><span className="ability-key">{key}</span>
                  {active ? <span className="ability-cancel">CANCEL</span> : hud.grinchPowers[power] > 0 ? <><span className="ability-cooldown-fill" style={{ height: `${Math.min(100, hud.grinchPowers[power] / POWER_COOLDOWNS[power] * 100)}%` }} /><span className="ability-timer">{Math.ceil(hud.grinchPowers[power])}</span></> : <span className="ability-ready" aria-hidden="true">✦</span>}
                </span>
                <span className="ability-name">{label}</span>
              </button>
            })}
          </div>}
          {character === 'grinch' && hud.santaPowers.stunned > 0 && !hud.grinchPowers.riding && <div className="stun-indicator">Jingle Bells! Stunned {hud.santaPowers.stunned.toFixed(1)}s</div>}
          {character === 'santa' && hud.grinchPowers.santaSlowed > 0 && <div className="stun-indicator">Steal Christmas! Slowed {hud.grinchPowers.santaSlowed.toFixed(1)}s</div>}
          {coarse && <MobileControls onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)} />}
          {hud.menuOpen && (
            <div className="menu-overlay" data-testid="menu-modal">
              <div className="menu-card">
                <p className="overlay-kicker">✦ {hud.tierLabel} · {formatTime(hud.timeLeft)} left</p>
                <h2>Match paused <span aria-hidden="true">{character === 'santa' ? '❄' : '✦'}</span></h2>
                <p className="overlay-summary">Your territory is safe while the match is paused.</p>
                <div className="pause-scores">
                  <div><span><img src={characterIcon('santa')} alt="" />Santa</span><strong>{hud.santa.toFixed(1)}%</strong></div>
                  <div><span><img src={characterIcon('grinch')} alt="" />Grinch</span><strong>{hud.grinch.toFixed(1)}%</strong></div>
                </div>
                <div className="pause-actions">
                  <button className="primary-btn" onClick={() => { engineRef.current?.setMenuOpen(false); canvasRef.current?.focus({ preventScroll: true }) }}>Resume Match <span aria-hidden="true">➜</span></button>
                  <button className="ghost-btn" onClick={() => replay(true)}>New Town</button>
                  <button className="ghost-btn" onClick={() => { engineRef.current?.quitToTitle(); setScreen('title') }}>Quit to Title</button>
                </div>
                <div className="pause-settings">
                  <button className="ghost-btn" onClick={() => engineRef.current?.toggleMusic()}>♫ Music <strong>{hud.musicOn ? 'On' : 'Off'}</strong></button>
                  <button className="ghost-btn" onClick={() => engineRef.current?.toggleSfx()}>♪ SFX <strong>{hud.sfxOn ? 'On' : 'Off'}</strong></button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {screen === 'result' && stats && (
        <div className={`end-screen result-${resultMood} winner-${stats.winner}`} data-testid="result-screen">
          <div className="end-card">
            <p className="overlay-kicker">✦ {stats.tierLabel} · {seedLabel(stats.seed)} · Match complete</p>
            <div className="result-hero">
              <span className="result-spark spark-left" aria-hidden="true">✦</span>
              <div className={`result-portrait ${stats.winner === 'draw' ? 'draw-portraits' : ''}`}>
                {stats.winner === 'draw' ? (
                  <><img src={characterIcon('santa')} alt="Santa" /><img src={characterIcon('grinch')} alt="Grinch" /></>
                ) : (
                  <img src={characterIcon(stats.winner)} alt={stats.winner === 'santa' ? 'Santa' : 'Grinch'} />
                )}
              </div>
              <span className="result-spark spark-right" aria-hidden="true">✧</span>
            </div>
            <h1>{outcome}</h1>
            <p className="result-winner-line">{stats.winner === 'draw' ? 'The town is evenly divided.' : `${stats.winner === 'santa' ? 'Santa' : 'Grinch'} claims the town!`}</p>
            <p className="result-final-scores"><span>Santa {stats.santa.toFixed(1)}%</span><span aria-hidden="true">✦</span><span>Grinch {stats.grinch.toFixed(1)}%</span></p>
            <div className="end-actions">
              <button className="primary-btn" onClick={() => replay(false)}>Replay Town <span aria-hidden="true">➜</span></button>
              <button className="ghost-btn" onClick={() => replay(true)}>New Town</button>
              <button className="ghost-btn" onClick={() => { engineRef.current?.quitToTitle(); setScreen('title') }}>Choose Side</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
