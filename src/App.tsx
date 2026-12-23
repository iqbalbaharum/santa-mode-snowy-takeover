import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { GameEngine } from './game/engine'
import { seedLabel } from './game/rng'
import { nextTerritoryLeader } from './game/territory'
import { TIERS, otherCharacter, type Character, type HudSnapshot, type RunStats, type ScreenId } from './game/types'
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
const HEROES: Character[] = ['santa', 'grinch']
const HERO_DETAILS = {
  santa: {
    name: 'Santa', title: 'The festive force', description: 'Spread Christmas cheer across the town.',
    passive: { name: 'North Pole Turf', description: 'Move 75% faster while driving on Santa territory.' },
    powers: [
      { key: 'Q', icon: 'elves', name: 'Call for Elves', description: 'Summon three elves for 9 seconds. They roam nearby and claim the ground they cross.' },
      { key: 'E', icon: 'jingle', name: 'Jingle Bells', description: 'Ring a bell that stuns Grinch in range for 1.5 seconds. His sled can resist it.' },
      { key: 'R', icon: 'express', name: 'Sleigh Express', description: 'Fly straight to the map edge, over buildings, and claim everything beneath your path.' },
    ],
  },
  grinch: {
    name: 'Grinch', title: 'The green takeover', description: 'Take back the town, one stolen street at a time.',
    passive: { name: 'Greed is Good', description: 'Drive 30% faster. Stealing Santa territory gives you a brief extra speed burst.' },
    powers: [
      { key: 'Q', icon: 'sled', name: "Grinch's Sled", description: 'Rocket forward for 2.5 seconds, painting a wide trail and ignoring Jingle Bells.' },
      { key: 'E', icon: 'trap', name: 'Chimney Trap', description: 'Drop a gift that explodes after 1 second or on contact, claiming a wide area and removing elves.' },
      { key: 'R', icon: 'steal', name: 'Steal Christmas', description: 'Claim a huge circle around you. Santa caught inside is pulled inward and slowed.' },
    ],
  },
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<GameEngine | null>(null)
  const [engineView, setEngineView] = useState<GameEngine | null>(null)
  const [screen, setScreen] = useState<ScreenId>('title')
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
    engineRef.current?.startRun('suburbs', character)
    setStats(null)
    setScreen('play')
    canvasRef.current?.focus({ preventScroll: true })
  }

  const selectHero = (choice: Character) => {
    setCharacter(choice)
    engineRef.current?.startAttract('suburbs', choice)
  }

  const cycleHero = (direction: number) => {
    const current = HEROES.indexOf(character)
    selectHero(HEROES[(current + direction + HEROES.length) % HEROES.length])
  }

  useEffect(() => {
    if (screen !== 'select') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const direction = event.key === 'ArrowRight' ? 1 : -1
        setCharacter((previous) => {
          const next = HEROES[(HEROES.indexOf(previous) + direction + HEROES.length) % HEROES.length]
          engineRef.current?.startAttract('suburbs', next)
          return next
        })
      }
      if (event.key === 'Escape') setScreen('title')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [screen])

  const replay = () => {
    setLeader(character)
    engineRef.current?.restartSeed()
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
        <div className="takeover-menu" data-testid="start-screen">
          <div className="takeover-menu-panel">
            <div className="takeover-brand"><span className="brand-slash brand-slash-top" aria-hidden="true" /><h1>TAKEOVER</h1><span className="brand-slash brand-slash-bottom" aria-hidden="true" /></div>
            <p className="takeover-menu-caption">ONE TOWN <span>·</span> TWO RIVALS <span>·</span> CLAIM THE MOST TURF</p>
            <nav className="takeover-nav" aria-label="Main menu">
              <button className="takeover-nav-button featured" data-testid="open-hero-select" onClick={() => setScreen('select')}><span>Start Match</span><b aria-hidden="true">❯❯</b></button>
              <button className="takeover-nav-button upcoming" disabled><span>Multiplayer</span><small>Coming soon</small></button>
              <button className="takeover-nav-button upcoming" disabled><span>Quick Attack</span><small>Coming soon</small></button>
              <button className="takeover-nav-button settings-link" onClick={() => setScreen('settings')}><span>Settings</span></button>
            </nav>
            <p className="takeover-menu-footer">❄ A snowy territory showdown <span>✦</span> More heroes on the way</p>
          </div>
          <div className="takeover-map-badge" aria-hidden="true"><span>✦ Live arena</span><strong>Snowy Suburbs</strong></div>
        </div>
      )}

      {screen === 'select' && (
        <div className={`hero-select-screen hero-${character}`} data-testid="hero-select-screen">
          <header className="hero-select-header">
            <button className="hero-back" onClick={() => setScreen('title')}>❮ <span>Back</span></button>
            <div className="hero-select-heading"><span>TAKEOVER</span><h1>Choose Your Hero</h1><small>{HEROES.indexOf(character) + 1} / {HEROES.length}</small></div>
            <div className="hero-match-tag">Solo match <span>·</span> Snowy Suburbs</div>
          </header>
          <div className="hero-select-main">
            <div className="hero-showcase">
              <button className="hero-arrow previous" aria-label="Previous hero" onClick={() => cycleHero(-1)}>❮</button>
              <div className="hero-showcase-art"><span className="hero-aura" aria-hidden="true" /><img key={character} src={characterIcon(character)} alt={`${HERO_DETAILS[character].name} portrait`} /><span className="hero-showcase-label">{HERO_DETAILS[character].title}</span></div>
              <button className="hero-arrow next" aria-label="Next hero" onClick={() => cycleHero(1)}>❯</button>
            </div>
            <div className="hero-info"><span className="hero-info-kicker">✦ Select your driver</span><h2>{HERO_DETAILS[character].name}</h2><p>{HERO_DETAILS[character].description}</p><div className="hero-passive"><img src={powerIcon(character === 'santa' ? 'turf' : 'greed')} alt="" /><div><span>Passive</span><strong>{HERO_DETAILS[character].passive.name}</strong><small>{HERO_DETAILS[character].passive.description}</small></div></div><div className="hero-powers">{HERO_DETAILS[character].powers.map((power) => <div className="hero-power" key={power.key}><img src={powerIcon(power.icon)} alt="" /><b>{power.key}</b><span><strong>{power.name}</strong><small>{power.description}</small></span></div>)}</div></div>
          </div>
          <footer className="hero-select-footer"><div className="hero-tiles" role="group" aria-label="Choose your hero">{HEROES.map((hero) => <button key={hero} className={`hero-tile ${hero} ${character === hero ? 'selected' : ''}`} data-testid={`character-${hero}`} aria-pressed={character === hero} onClick={() => selectHero(hero)}><img src={characterIcon(hero)} alt="" /><strong>{HERO_DETAILS[hero].name}</strong></button>)}</div><button className="hero-start" data-testid="play-button" onClick={play}>Start Match <span aria-hidden="true">❯❯</span></button></footer>
        </div>
      )}

      {screen === 'settings' && (
        <div className="takeover-settings-screen" data-testid="settings-screen"><div className="takeover-settings-card"><button className="hero-back" onClick={() => setScreen('title')}>❮ <span>Back</span></button><span className="settings-kicker">TAKEOVER / OPTIONS</span><h1>Settings</h1><p>Set the sound for your next run through town.</p><button className="setting-row" data-testid="bgm-toggle" role="switch" aria-checked={hud.musicOn} onClick={() => engineRef.current?.toggleMusic()}><span><strong>Background music</strong><small>Festive music during the match</small></span><span className={`setting-switch ${hud.musicOn ? 'on' : ''}`}><i /></span></button><span className="settings-status">BGM {hud.musicOn ? 'ON' : 'OFF'}</span></div></div>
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
                  <button className="ghost-btn" onClick={replay}>Restart Match</button>
                  <button className="ghost-btn" onClick={() => { engineRef.current?.quitToTitle(); setScreen('title') }}>Main Menu</button>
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
            <div className="result-header"><span className="result-brand">TAKEOVER</span><span className="result-match-label">✦ {stats.tierLabel} · {seedLabel(stats.seed)} · Match complete</span></div>
            <div className="result-body">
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
              <div className="result-copy"><span className="result-eyebrow">{stats.winner === 'draw' ? 'The town holds its ground' : `${stats.winner === 'santa' ? 'Santa' : 'Grinch'} takes the town`}</span><h1>{outcome}</h1><p className="result-winner-line">{stats.winner === 'draw' ? 'The town is evenly divided.' : `${stats.winner === 'santa' ? 'Santa' : 'Grinch'} claims the town!`}</p><p className="result-summary">The clock has run out. The larger share of the town wins.</p></div>
            </div>
            <div className="result-final-scores"><div className="result-score santa"><img src={characterIcon('santa')} alt="" /><span><small>Final territory</small><strong>Santa</strong></span><b>{stats.santa.toFixed(1)}%</b></div><div className="result-score grinch"><img src={characterIcon('grinch')} alt="" /><span><small>Final territory</small><strong>Grinch</strong></span><b>{stats.grinch.toFixed(1)}%</b></div></div>
            <div className="end-actions">
              <button className="primary-btn" onClick={replay}>Replay Match <span aria-hidden="true">➜</span></button>
              <button className="ghost-btn" onClick={() => { engineRef.current?.quitToTitle(); setScreen('select') }}>Choose Hero</button>
              <button className="ghost-btn" onClick={() => { engineRef.current?.quitToTitle(); setScreen('title') }}>Main Menu</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
