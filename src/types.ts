export type Mode = 'campaign' | 'endless';

export type Phase = 'ready' | 'playing' | 'clearing' | 'dying' | 'clear' | 'over' | 'victory';

export type BrickKind = 'basic' | 'silver' | 'gold' | 'bomb' | 'split' | 'mystery';

export type PowerKind =
  | 'expand'
  | 'laser'
  | 'magnet'
  | 'slow'
  | 'multi'
  | 'fire'
  | 'shield'
  | 'life';

export interface WorldTheme {
  id: number;
  name: string;
  en: string;
  skyTop: string;
  skyBottom: string;
  accent: string;
  accent2: string;
  grid: string;
  shadow: string;
  brick: string[];
  glow: string;
  caption: string;
}

export interface MotionSpec {
  rows: number[];
  amp: number;
  speed: number;
}

export interface LevelDef {
  id: number;
  world: number;
  name: string;
  code: string;
  rows: string[];
  parTime: number;
  speed: number;
  hint?: string;
  motion?: MotionSpec;
  boss?: boolean;
}

export interface Brick {
  id: number;
  col: number;
  row: number;
  x: number;
  y: number;
  baseX: number;
  w: number;
  h: number;
  kind: BrickKind;
  hp: number;
  maxHp: number;
  digit: number;
  points: number;
  alive: boolean;
  flash: number;
  motion: number;
  motionSpeed: number;
  motionPhase: number;
  seed: number;
}

export interface Ball {
  x: number;
  y: number;
  dx: number;
  dy: number;
  speed: number;
  r: number;
  stuck: boolean;
  stuckOffset: number;
  autoLaunch: number;
  trail: Array<{ x: number; y: number }>;
}

export interface Capsule {
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  kind: PowerKind;
  rot: number;
  age: number;
}

export interface Bolt {
  x: number;
  y: number;
  vy: number;
  alive: boolean;
}

export interface Orb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
}

export interface Boss {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  phase: number;
  fireTimer: number;
  flash: number;
  hitDrop: number;
  alive: boolean;
}

export type ParticleKind = 'shard' | 'spark' | 'glow' | 'dust';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vr: number;
  gravity: number;
  life: number;
  maxLife: number;
  color: string;
  kind: ParticleKind;
}

export interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  vy: number;
}

export interface Ring {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface PowerHud {
  kind: PowerKind;
  label: string;
  color: string;
  left: number;
  total: number;
  charges?: number;
}

export interface HudSnapshot {
  mode: Mode;
  phase: Phase;
  worldName: string;
  levelName: string;
  levelCode: string;
  wave: number;
  score: number;
  lives: number;
  combo: number;
  comboTimer: number;
  powerups: PowerHud[];
  ready: boolean;
  boss: boolean;
  bossHp: number;
  bossMaxHp: number;
}

export interface RunSummary {
  mode: Mode;
  levelIndex: number;
  levelName: string;
  wave: number;
  score: number;
  levelScore: number;
  stars: number;
  time: number;
  maxCombo: number;
  bricks: number;
  lives: number;
  livesLost: number;
  deathless: boolean;
  reason: 'clear' | 'over' | 'victory' | 'quit';
}

export type GameEvent =
  | { type: 'wall' }
  | { type: 'paddle' }
  | { type: 'brick'; combo: number; hp: number; kind: BrickKind }
  | { type: 'destroy'; kind: BrickKind; combo: number; points: number }
  | { type: 'launch' }
  | { type: 'laser' }
  | { type: 'explode'; power: number }
  | { type: 'bossHit'; hp: number; maxHp: number }
  | { type: 'bossPhase'; phase: number }
  | { type: 'bossDie' }
  | { type: 'orb'; destroyed: boolean }
  | { type: 'shield' }
  | { type: 'powerup'; kind: PowerKind; label: string }
  | { type: 'drop'; kind: PowerKind; label: string }
  | { type: 'loseLife'; lives: number }
  | { type: 'extraLife' }
  | { type: 'combo'; combo: number }
  | { type: 'levelClear'; summary: RunSummary }
  | { type: 'gameOver'; summary: RunSummary }
  | { type: 'victory'; summary: RunSummary };

export interface SavedGame {
  unlocked: number;
  stars: number[];
  bestLevels: number[];
  bestEndless: number;
  bestEndlessWave: number;
  muted: boolean;
  seenHelp: boolean;
}