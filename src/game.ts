import {
  Ball,
  Boss,
  Brick,
  Capsule,
  FloatText,
  LevelDef,
  Mode,
  MotionSpec,
  Orb,
  Phase2Spec,
  Particle,
  Phase,
  PowerKind,
  Difficulty,
  Ring,
  WorldTheme,
} from './types';
import { COLS, LEVELS, WORLD_THEMES, generateEndlessWave } from './levels';
import { clamp, rand, randInt, chance } from './util';

export interface Paddle {
  x: number;
  y: number;
  w: number;
  h: number;
  targetX: number;
  vx: number;
}

export interface Bolt {
  x: number;
  y: number;
  alive: boolean;
}

export type GameEvent =
  | { type: 'wall' }
  | { type: 'paddle' }
  | { type: 'brick'; kind: string; combo: number; hp: number }
  | { type: 'destroy'; kind: string; points: number }
  | { type: 'launch' }
  | { type: 'laser' }
  | { type: 'explosion' }
  | { type: 'bossHit'; hp: number }
  | { type: 'bossDie' }
  | { type: 'orb' }
  | { type: 'shield' }
  | { type: 'powerup'; kind: PowerKind }
  | { type: 'stored'; kind: PowerKind }
  | { type: 'portal' }
  | { type: 'loseLife'; lives: number }
  | { type: 'extraLife' }
  | { type: 'perfect'; x: number; y: number }
  | { type: 'overheat'; active: boolean }
  | { type: 'phase2'; label: string }
  | { type: 'bossPhase'; phase: number }
  | { type: 'combo'; combo: number }
  | { type: 'stage'; index: number; label: string; total: number }
  | { type: 'levelClear' }
  | { type: 'gameOver' }
  | { type: 'victory' };

const W = 960;
const H = 640;
const PADDLE_Y = 590;
const PADDLE_BASE_W = 120;
const PADDLE_H = 14;
const BALL_R = 8;
const BASE_SPEED = 560;
const PADDLE_BOUNCE_ANGLE = 1.05;
const STEP = 1 / 120;
const BRICK_W = 60;
const BRICK_H = 22;
const BRICK_GAP_X = 6;
const BRICK_GAP_Y = 7;
const GRID_LEFT = 54;
const GRID_TOP = 138;

const POWER_TABLE: PowerKind[] = [
  'expand',
  'laser',
  'magnet',
  'slow',
  'multi',
  'fire',
  'shield',
  'life',
];

export class Game {
  readonly W = W;
  readonly H = H;
  readonly ctx: CanvasRenderingContext2D;

  mode: Mode = 'campaign';
  phase: Phase = 'ready';
  levelIndex = 0;
  wave = 1;
  level: LevelDef = LEVELS[0];
  theme: WorldTheme = WORLD_THEMES[0];
  stageIndex = 0;
  stageCount = 1;
  stageLabel = '';
  currentMotion: MotionSpec | undefined;
  currentPhase2: Phase2Spec | undefined;
  pendingStage = false;

  paddle: Paddle = {
    x: W / 2,
    y: PADDLE_Y,
    w: PADDLE_BASE_W,
    h: PADDLE_H,
    targetX: W / 2,
    vx: 0,
  };

  balls: Ball[] = [];
  bricks: Brick[] = [];
  capsules: Capsule[] = [];
  bolts: Bolt[] = [];
  orbs: Orb[] = [];
  particles: Particle[] = [];
  floats: FloatText[] = [];
  boss: Boss | null = null;

  score = 0;
  lives = 3;
  combo = 0;
  comboTimer = 0;
  maxCombo = 0;
  time = 0;
  runTime = 0;
  bricksBroken = 0;
  levelLivesLost = 0;
  levelScoreStart = 0;
  nextLifeAt = 20000;
  shake = 0;
  flash = 0;
  muted = false;
  paused = false;
  shield = 0;
  laserCooldown = 0;
  accumulator = 0;
  clearTimer = 0;
  clearAnnounced = false;
  pendingVictory = false;
  dropCounter = 0;
  lastDrop: PowerKind | null = null;
  worldTime = 0;

  inventory: PowerKind[] = [];
  overheat = false;
  hitStop = 0;
  slowmo = 0;
  danger = 0;
  paddleFlash = 0;
  rings: Ring[] = [];
  phase2Triggered = false;
  initialBreakable = 0;
  difficulty: Difficulty = 'normal';
  seed = 20261205;

  powerups: Record<string, number> = {};

  onEvent: ((event: GameEvent) => void) | null = null;

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  startCampaign(index: number, difficulty: Difficulty = this.difficulty): void {
    this.mode = 'campaign';
    this.difficulty = difficulty;
    this.levelIndex = clamp(index, 0, LEVELS.length - 1);
    this.score = 0;
    this.lives = this.startingLives();
    this.runTime = 0;
    this.bricksBroken = 0;
    this.nextLifeAt = 20000;
    this.levelLivesLost = 0;
    this.loadLevel(this.levelIndex);
    this.phase = 'ready';
  }

  startEndless(seed = 20261205, difficulty: Difficulty = this.difficulty): void {
    this.mode = 'endless';
    this.difficulty = difficulty;
    this.seed = seed;
    this.wave = 1;
    this.levelIndex = 0;
    this.score = 0;
    this.lives = this.startingLives();
    this.runTime = 0;
    this.bricksBroken = 0;
    this.nextLifeAt = 20000;
    this.levelLivesLost = 0;
    this.loadEndlessWave();
    this.phase = 'ready';
  }

  startDaily(seed: number, difficulty: Difficulty = this.difficulty): void {
    this.startEndless(seed, difficulty);
    this.mode = 'daily';
  }

  private startingLives(): number {
    return this.difficulty === 'casual' ? 5 : this.difficulty === 'hard' ? 2 : 3;
  }

  private difficultySpeed(): number {
    return this.difficulty === 'casual' ? 0.92 : this.difficulty === 'hard' ? 1.14 : 1;
  }

  private ballBaseSpeed(): number {
    return BASE_SPEED * this.level.speed * this.difficultySpeed();
  }

  nextLevel(): void {
    if (this.mode === 'campaign' && this.levelIndex < LEVELS.length - 1) {
      this.levelIndex += 1;
      this.clearAnnounced = false;
      this.pendingVictory = false;
      this.loadLevel(this.levelIndex);
      this.phase = 'ready';
      return;
    }
    this.phase = 'victory';
    this.emit({ type: 'victory' });
  }

  nextWave(): void {
    this.wave += 1;
    if (this.wave % 3 === 1 && this.lives < 5) {
      this.lives += 1;
      this.emit({ type: 'extraLife' });
    }
    this.clearAnnounced = false;
    this.pendingVictory = false;
    this.loadEndlessWave();
    this.phase = 'ready';
  }

  restart(): void {
    this.score = 0;
    this.lives = this.startingLives();
    this.runTime = 0;
    this.bricksBroken = 0;
    this.nextLifeAt = 20000;
    this.levelLivesLost = 0;
    this.clearAnnounced = false;
    this.pendingVictory = false;
    if (this.mode === 'endless') this.wave = 1;
    if (this.mode === 'campaign') this.loadLevel(this.levelIndex);
    else this.loadEndlessWave();
    this.phase = 'ready';
  }

  private loadLevel(index: number): void {
    this.level = LEVELS[index];
    this.theme = WORLD_THEMES[this.level.world] ?? WORLD_THEMES[0];
    this.stageIndex = 0;
    this.stageCount = this.level.stages?.length ?? 1;
    this.stageLabel = this.level.stages?.[0]?.label ?? '';
    this.currentMotion = this.level.stages?.[0]?.motion ?? this.level.motion;
    this.currentPhase2 = this.level.stages?.[0]?.phase2 ?? this.level.phase2;
    this.resetBoard(false);
    this.levelScoreStart = this.score;
    this.buildCurrentStage();
  }

  private loadEndlessWave(): void {
    this.level = generateEndlessWave(this.wave, this.seed);
    this.theme = WORLD_THEMES[this.level.world] ?? WORLD_THEMES[0];
    this.stageIndex = 0;
    this.stageCount = 1;
    this.stageLabel = '';
    this.currentMotion = this.level.motion;
    this.currentPhase2 = this.level.phase2;
    this.resetBoard(false);
    this.levelScoreStart = this.score;
    this.buildCurrentStage();
  }

  private buildCurrentStage(): void {
    const stage = this.level.stages?.[this.stageIndex];
    this.currentMotion = stage?.motion ?? this.level.motion;
    this.currentPhase2 = stage?.phase2 ?? this.level.phase2;
    const rows = stage?.rows ?? this.level.rows;
    this.buildBricks(rows);
    this.initialBreakable = this.bricks.filter((b) => b.kind !== 'gold' && b.kind !== 'portal').length;
    const boss = stage?.boss ?? this.level.boss;
    if (boss) this.spawnBoss(stage?.bossHp ?? this.level.bossHp ?? 45);
  }

  private advanceStage(): void {
    const stages = this.level.stages;
    if (!stages || this.stageIndex >= stages.length - 1) return;
    this.stageIndex += 1;
    this.stageLabel = stages[this.stageIndex]?.label ?? '';
    this.resetBoard(true);
    this.buildCurrentStage();
    this.phase = 'ready';
    this.emit({
      type: 'stage',
      index: this.stageIndex,
      label: this.stageLabel,
      total: this.stageCount,
    });
  }

  private resetBoard(preserveLevelStats = false): void {
    this.bricks = [];
    this.balls = [];
    this.capsules = [];
    this.bolts = [];
    this.orbs = [];
    this.particles = [];
    this.floats = [];
    this.rings = [];
    this.boss = null;
    this.inventory = [];
    this.overheat = false;
    this.hitStop = 0;
    this.slowmo = 0;
    this.danger = 0;
    this.paddleFlash = 0;
    this.phase2Triggered = false;
    this.paddle.x = W / 2;
    this.paddle.targetX = W / 2;
    this.paddle.w = PADDLE_BASE_W;
    this.paddle.vx = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = preserveLevelStats ? this.maxCombo : 0;
    this.shield = 0;
    this.laserCooldown = 0;
    if (!preserveLevelStats) this.levelLivesLost = 0;
    this.powerups = {};
    this.clearTimer = 0;
    this.clearAnnounced = false;
    this.pendingStage = false;
    this.pendingVictory = false;
    if (!preserveLevelStats) this.time = 0;
    this.worldTime = 0;
    this.dropCounter = 0;
    this.lastDrop = null;
    this.spawnBall();
  }

  private buildBricks(rows: string[]): void {
    for (let row = 0; row < rows.length; row += 1) {
      const line = rows[row] ?? '';
      for (let col = 0; col < line.length; col += 1) {
        const char = line[col];
        if (!char || char === '.') continue;
        const brick: Brick = {
          id: row * 100 + col,
          col,
          row,
          x: GRID_LEFT + col * (BRICK_W + BRICK_GAP_X),
          y: GRID_TOP + row * (BRICK_H + BRICK_GAP_Y),
          baseX: GRID_LEFT + col * (BRICK_W + BRICK_GAP_X),
          w: BRICK_W,
          h: BRICK_H,
          kind: 'basic',
          hp: 1,
          maxHp: 1,
          digit: 1,
          points: 50,
          alive: true,
          flash: 0,
          motion: 0,
          motionSpeed: 0,
          motionPhase: 0,
          seed: rand(0, 1000),
          timer: -1,
          portal: -1,
        };

        if (char >= '1' && char <= '8') {
          const digit = Number(char);
          brick.kind = 'basic';
          brick.digit = digit;
          brick.points = 50 + (digit - 1) * 10;
        } else if (char === 'S') {
          brick.kind = 'silver';
          brick.hp = 2;
          brick.maxHp = 2;
          brick.points = 100;
        } else if (char === 'G') {
          brick.kind = 'gold';
          brick.hp = 999;
          brick.maxHp = 999;
          brick.points = 0;
        } else if (char === 'X') {
          brick.kind = 'bomb';
          brick.hp = 1;
          brick.maxHp = 1;
          brick.points = 120;
        } else if (char === 'V') {
          brick.kind = 'split';
          brick.hp = 1;
          brick.maxHp = 1;
          brick.points = 100;
        } else if (char === 'M') {
          brick.kind = 'mystery';
          brick.hp = 1;
          brick.maxHp = 1;
          brick.points = 150;
        } else if (char === 'P') {
          brick.kind = 'portal';
          brick.hp = 999;
          brick.maxHp = 999;
          brick.points = 0;
        } else if (char === 'T') {
          brick.kind = 'timed';
          brick.hp = 1;
          brick.maxHp = 1;
          brick.points = 160;
          brick.timer = 9;
        }

        if (this.currentMotion) {
          brick.motion = this.currentMotion.amp;
          brick.motionSpeed = this.currentMotion.speed;
          brick.motionPhase = row * 0.5;
        }
        this.bricks.push(brick);
      }
    }

    const portals = this.bricks.filter((brick) => brick.kind === 'portal');
    portals.forEach((brick, index) => {
      brick.portal = index;
    });
  }

  private spawnBoss(hp: number): void {
    this.boss = {
      x: W / 2,
      y: 160,
      w: 280,
      h: 90,
      hp,
      maxHp: hp,
      phase: 0,
      fireTimer: 2.4,
      flash: 0,
      hitDrop: 0,
      telegraph: 0,
      phaseFlash: 0,
      alive: true,
    };
  }

  private spawnBall(): void {
    this.balls.push({
      x: this.paddle.x,
      y: PADDLE_Y - BALL_R - 1,
      dx: 0,
      dy: 0,
      speed: this.ballBaseSpeed(),
      r: BALL_R,
      stuck: true,
      stuckOffset: 0,
      trail: [],
      perfect: 0,
      portalCooldown: 0,
    });
  }

  private clampPaddleX(x: number): number {
    const half = this.paddle.w / 2;
    return clamp(x, half, W - half);
  }

  setPaddleTarget(x: number): void {
    this.paddle.targetX = this.clampPaddleX(x);
  }

  setPaddle(x: number): void {
    this.setPaddleTarget(x);
  }

  /**
   * 幽灵球轨迹预测：按真实物理逐步推进，遇到砖块/墙壁/首领反弹，
   * 遇到传送门跳转，直到挡板、掉底或达到预测上限。
   * 辅助线与挡板反弹共用 PADDLE_BOUNCE_ANGLE。
   */
  getAimPath(): {
    segments: Array<Array<{ x: number; y: number }>>;
    bounces: Array<{ x: number; y: number }>;
    paddle: { x: number; y: number; angle: number } | null;
    launching: boolean;
  } | null {
    const stuckBall = this.balls.find((item) => item.stuck);
    if (stuckBall) {
      const offset = clamp((stuckBall.x - this.paddle.x) / (this.paddle.w / 2), -1, 1);
      const angle = offset * PADDLE_BOUNCE_ANGLE;
      const length = 260;
      return {
        segments: [[
          { x: stuckBall.x, y: stuckBall.y },
          {
            x: stuckBall.x + Math.sin(angle) * length,
            y: stuckBall.y - Math.cos(angle) * length,
          },
        ]],
        bounces: [],
        paddle: null,
        launching: true,
      };
    }

    const falling = this.balls.filter((item) => !item.stuck && item.dy > 0);
    const ball = falling.length > 0
      ? falling.reduce((lowest, item) => (item.y > lowest.y ? item : lowest))
      : this.balls[0];
    if (!ball || ball.dy <= 0) return null;

    const r = ball.r;
    let x = ball.x;
    let y = ball.y;
    const speed = Math.hypot(ball.dx, ball.dy) || 1;
    let dx = ball.dx / speed;
    let dy = ball.dy / speed;

    const segments: Array<Array<{ x: number; y: number }>> = [[{ x, y }]];
    const bounces: Array<{ x: number; y: number }> = [];
    const bricks = this.bricks.filter((brick) => brick.alive).map((brick) => ({ ...brick }));
    const fire = (this.powerups.fire ?? 0) > 0;
    const maxDistance = 1250;
    let travelled = 0;
    let paddle: { x: number; y: number; angle: number } | null = null;
    const pushPoint = (): void => {
      segments[segments.length - 1]!.push({ x, y });
    };

    for (let bounceCount = 0; bounceCount < 3 && travelled < maxDistance; bounceCount += 1) {
      let bestT = Infinity;
      let hitKind: 'wall' | 'brick' | 'boss' | 'paddle' | 'portal' | 'bottom' = 'bottom';
      let hitBrick: Brick | null = null;
      let normalX = 0;
      let normalY = 0;
      let paddleContactX = 0;

      if (dx < -0.00001) {
        const t = (r - x) / dx;
        if (t > 0 && t < bestT) {
          bestT = t;
          hitKind = 'wall';
          normalX = 1;
          normalY = 0;
        }
      } else if (dx > 0.00001) {
        const t = (W - r - x) / dx;
        if (t > 0 && t < bestT) {
          bestT = t;
          hitKind = 'wall';
          normalX = -1;
          normalY = 0;
        }
      }
      if (dy < -0.00001) {
        const t = (r - y) / dy;
        if (t > 0 && t < bestT) {
          bestT = t;
          hitKind = 'wall';
          normalX = 0;
          normalY = 1;
        }
      } else if (dy > 0.00001) {
        const t = (H - r - y) / dy;
        if (t > 0 && t < bestT) {
          bestT = t;
          hitKind = 'bottom';
          normalX = 0;
          normalY = -1;
        }
      }

      const p = this.paddle;
      if (dy > 0) {
        const hit = this.rayAimHit(
          x, y, dx, dy, r,
          p.x - p.w / 2, p.y, p.x + p.w / 2, p.y + p.h,
        );
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          hitKind = 'paddle';
          paddleContactX = x + dx * hit.t;
          normalX = hit.nx;
          normalY = hit.ny;
        }
      }

      for (const brick of bricks) {
        if (!brick.alive) continue;
        const hit = this.rayAimHit(
          x, y, dx, dy, r,
          brick.x, brick.y, brick.x + brick.w, brick.y + brick.h,
        );
        if (!hit || hit.t >= bestT) continue;
        bestT = hit.t;
        hitKind = brick.kind === 'portal' ? 'portal' : 'brick';
        hitBrick = brick;
        normalX = hit.nx;
        normalY = hit.ny;
      }

      const boss = this.boss;
      if (boss?.alive) {
        const hit = this.rayAimHit(
          x, y, dx, dy, r,
          boss.x - boss.w / 2, boss.y - boss.h / 2, boss.x + boss.w / 2, boss.y + boss.h / 2,
        );
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          hitKind = 'boss';
          normalX = hit.nx;
          normalY = hit.ny;
        }
      }

      if (!Number.isFinite(bestT)) break;
      const travel = Math.min(bestT, maxDistance - travelled);
      x += dx * travel;
      y += dy * travel;
      travelled += travel;
      pushPoint();

      if (hitKind === 'bottom') break;

      if (hitKind === 'paddle') {
        const offset = clamp((paddleContactX - p.x) / (p.w / 2), -1, 1);
        paddle = { x: paddleContactX, y: p.y - r, angle: offset * PADDLE_BOUNCE_ANGLE };
        break;
      }

      if (hitKind === 'portal' && hitBrick) {
        const portals = bricks.filter((brick) => brick.kind === 'portal');
        const index = portals.indexOf(hitBrick);
        const target = portals.length >= 2
          ? portals[(index + 1) % portals.length]
          : undefined;
        if (target) {
          segments.push([]);
          const direction = Math.sign(dx) || 1;
          x = target.x + target.w / 2 + direction * (target.w / 2 + r + 4);
          y = target.y + target.h / 2;
          segments[segments.length - 1]!.push({ x, y });
          bounces.push({ x, y });
          continue;
        }
      }

      if (hitKind === 'brick' && hitBrick) {
        if (fire) {
          if (hitBrick.kind !== 'gold') hitBrick.alive = false;
          bounces.push({ x, y });
          continue;
        }
        if (hitBrick.kind !== 'gold') {
          if (hitBrick.hp <= 1) hitBrick.alive = false;
          else hitBrick.hp -= 1;
        }
        bounces.push({ x, y });
      } else if (hitKind === 'boss' || hitKind === 'wall') {
        bounces.push({ x, y });
      }

      if (normalX !== 0 || normalY !== 0) {
        const dot = dx * normalX + dy * normalY;
        if (dot < 0) {
          dx -= 2 * dot * normalX;
          dy -= 2 * dot * normalY;
        }
      }
    }

    if (!paddle) return null;
    return { segments, bounces, paddle, launching: false };
  }

  private rayAimHit(
    x: number,
    y: number,
    dx: number,
    dy: number,
    radius: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
  ): { t: number; nx: number; ny: number } | null {
    const left = minX - radius;
    const right = maxX + radius;
    const top = minY - radius;
    const bottom = maxY + radius;
    let tmin = -Infinity;
    let tmax = Infinity;
    let nx = 0;
    let ny = 0;

    if (Math.abs(dx) < 0.000001) {
      if (x < left || x > right) return null;
    } else {
      let t1 = (left - x) / dx;
      let t2 = (right - x) / dx;
      let n1 = -1;
      if (t1 > t2) {
        const swap = t1;
        t1 = t2;
        t2 = swap;
        n1 = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = n1;
        ny = 0;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (Math.abs(dy) < 0.000001) {
      if (y < top || y > bottom) return null;
    } else {
      let t1 = (top - y) / dy;
      let t2 = (bottom - y) / dy;
      let n1 = -1;
      if (t1 > t2) {
        const swap = t1;
        t1 = t2;
        t2 = swap;
        n1 = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = 0;
        ny = n1;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (tmax < 0) return null;
    if (tmin <= 0.0001) return null;
    return { t: tmin, nx, ny };
  }

  movePaddle(dir: number, dt: number): void {
    this.paddle.targetX = this.clampPaddleX(this.paddle.targetX + dir * 840 * dt);
  }

  setPaused(value: boolean): void {
    this.paused = value;
  }

  launch(): void {
    if (this.phase !== 'ready' && this.phase !== 'playing') return;
    let launched = false;
    for (const ball of this.balls) {
      if (!ball.stuck) continue;
      const offset = clamp((ball.x - this.paddle.x) / (this.paddle.w / 2), -1, 1);
      const angle = offset * PADDLE_BOUNCE_ANGLE;
      ball.stuck = false;
      ball.trail.length = 0;
      ball.speed = this.ballBaseSpeed();
      ball.dx = Math.sin(angle) * ball.speed;
      ball.dy = -Math.cos(angle) * ball.speed;
      launched = true;
    }
    if (!launched) return;
    this.danger = Math.min(this.danger, 0.05);
    this.paddleFlash = 0.3;
    this.shake = Math.max(this.shake, 0.13);
    this.flash = Math.max(this.flash, 0.05);
    this.addRing(this.paddle.x, PADDLE_Y, 50, this.theme.accent, 2.5, 0.32);
    this.spawnParticles(this.paddle.x, PADDLE_Y - 8, this.theme.accent, 12, 'spark', 230);
    if (this.phase === 'ready') this.phase = 'playing';
    this.emit({ type: 'launch' });
  }

  fireLaser(): void {
    if (this.phase !== 'playing') return;
    if ((this.powerups.laser ?? 0) <= 0) return;
    if (this.laserCooldown > 0) return;
    this.laserCooldown = 0.24;
    this.bolts.push({ x: this.paddle.x - this.paddle.w / 2 + 8, y: PADDLE_Y - 10, alive: true });
    this.bolts.push({ x: this.paddle.x + this.paddle.w / 2 - 8, y: PADDLE_Y - 10, alive: true });
    this.emit({ type: 'laser' });
  }

  /**
   * 控球区：下行进入下半场后，短时间线性减到固定速度，然后匀速巡航。
   * 这样玩家有稳定时间窗选择挡板落点，而不是越往下越拖沓。
   */
  private applyAirDrag(ball: Ball, dt: number): void {
    if (ball.dy <= 0) return;
    const depth = clamp(ball.y / H, 0, 1);
    if (depth < 0.5) return;

    const base = this.ballBaseSpeed();
    const target = base * 0.34;
    const speed = Math.hypot(ball.dx, ball.dy);
    if (speed < 0.1) return;

    const next = speed > target
      ? Math.max(target, speed - base * 2.4 * dt)
      : Math.min(target, speed + base * 1.2 * dt);
    if (Math.abs(next - speed) < 0.001) return;
    const scale = next / speed;
    ball.dx *= scale;
    ball.dy *= scale;
  }

  get timeScale(): number {
    return (this.slowmo > 0 ? 0.38 : 1) * (1 - this.danger * 0.42);
  }

  private updateDanger(dt: number): void {
    let target = 0;
    if (this.phase === 'playing' || this.phase === 'ready') {
      const falling = this.balls.filter((ball) => !ball.stuck && ball.dy > 0);
      if (falling.length > 0) {
        const lowest = falling.reduce((max, ball) => Math.max(max, ball.y), 0);
        if (lowest >= H * 0.5) {
          // 控球区内保持固定慢镜，保证屏幕上是匀速巡航。
          target = 0.55;
          if (this.lives <= 1) target += 0.15;
          else if (this.lives === 2) target += 0.05;
        }
      }
      for (const orb of this.orbs) {
        if (orb.y > H * 0.55 && Math.abs(orb.x - this.paddle.x) < this.paddle.w / 2 + 130) {
          target = Math.max(target, 0.6);
        }
      }
    }
    const rate = target < this.danger ? 9 : 7;
    this.danger += (target - this.danger) * Math.min(1, dt * rate);
    if (this.danger < 0.002) this.danger = 0;
  }

  update(dt: number): void {
    const real = Math.min(dt, 0.05);
    this.updateDanger(real);
    const frame = real * this.timeScale;
    this.worldTime += frame;

    if (this.paused) return;

    if (this.hitStop > 0) {
      this.hitStop -= real;
      this.updateEffects(frame);
      return;
    }
    if (this.slowmo > 0) this.slowmo -= real;

    if (this.phase === 'playing' || this.phase === 'ready') {
      this.accumulator += frame;
      let guard = 0;
      while (this.accumulator >= STEP && guard < 8) {
        this.step(STEP);
        this.accumulator -= STEP;
        guard += 1;
      }
    } else {
      this.accumulator = 0;
      this.updateEffects(frame);
      if (this.phase === 'clearing') {
        this.clearTimer -= real;
        if (this.clearTimer <= 0 && !this.clearAnnounced) {
          this.clearAnnounced = true;
          if (this.pendingStage) {
            this.pendingStage = false;
            this.advanceStage();
          } else if (this.pendingVictory) {
            this.phase = 'victory';
            this.emit({ type: 'victory' });
          } else {
            this.phase = 'clear';
            this.emit({ type: 'levelClear' });
          }
        }
      }
    }
  }

  private step(dt: number): void {
    this.time += dt;
    this.runTime += dt;
    this.updatePowerups(dt);
    this.updatePaddle(dt);
    this.updateBrickMotion();
    this.updateBalls(dt);
    this.updateBoss(dt);
    this.updateBolts(dt);
    this.updateOrbs(dt);
    this.updateCapsules(dt);
    this.updateEffects(dt);
    this.updateCombo(dt);
    this.checkLevelClear();
  }

  private updatePowerups(dt: number): void {
    for (const key of Object.keys(this.powerups)) {
      const left = (this.powerups[key] ?? 0) - dt;
      if (left <= 0) delete this.powerups[key];
      else this.powerups[key] = left;
    }
    if (this.laserCooldown > 0) this.laserCooldown -= dt;

    const targetW = (this.powerups.expand ?? 0) > 0 ? PADDLE_BASE_W * 1.5 : PADDLE_BASE_W;
    this.paddle.w += (targetW - this.paddle.w) * Math.min(1, dt * 10);
    this.paddle.targetX = this.clampPaddleX(this.paddle.targetX);
  }

  private updatePaddle(dt: number): void {
    const oldX = this.paddle.x;
    this.paddle.x += (this.paddle.targetX - this.paddle.x) * Math.min(1, dt * 18);
    this.paddle.vx = (this.paddle.x - oldX) / dt;

    for (const ball of this.balls) {
      if (!ball.stuck) continue;
      ball.x = this.paddle.x + ball.stuckOffset;
      ball.y = PADDLE_Y - BALL_R - 1;
    }
  }

  private updateBrickMotion(): void {
    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      if (brick.timer > 0) {
        brick.timer -= STEP;
        if (brick.timer <= 0) {
          brick.kind = 'silver';
          brick.hp = 2;
          brick.maxHp = 2;
          brick.points = 180;
          brick.timer = -1;
          brick.flash = 0.35;
          this.emit({ type: 'brick', kind: brick.kind, combo: this.combo, hp: brick.hp });
        }
      }
      if (brick.motion > 0) {
        brick.x = brick.baseX + Math.sin(this.time * brick.motionSpeed + brick.motionPhase) * brick.motion;
      } else {
        brick.x = brick.baseX;
      }
    }
  }

  private updateBalls(dt: number): void {
    for (const ball of this.balls) {
      if (ball.perfect > 0) ball.perfect -= dt;
      if (ball.portalCooldown > 0) ball.portalCooldown -= dt;
      if (ball.stuck) continue;

      this.applyAirDrag(ball, dt);

      const fire = (this.powerups.fire ?? 0) > 0;
      const slow = (this.powerups.slow ?? 0) > 0 ? 0.65 : 1;
      const speedScale = slow;
      let remaining = Math.hypot(ball.dx * speedScale, ball.dy * speedScale) * dt;
      const nx = ball.dx * speedScale;
      const ny = ball.dy * speedScale;
      const len = Math.hypot(nx, ny) || 1;
      const ux = nx / len;
      const uy = ny / len;
      let steps = Math.max(1, Math.ceil(remaining / 4));
      steps = Math.min(steps, 8);
      const stepLen = (remaining / steps) * (len / Math.max(1, len));

      for (let i = 0; i < steps; i += 1) {
        ball.x += ux * stepLen;
        ball.y += uy * stepLen;
        this.collideWalls(ball);
        this.collideBricks(ball, fire);
        this.collidePaddle(ball);
        this.collideBoss(ball);
        this.avoidHorizontal(ball);
      }
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 8) ball.trail.shift();
    }

    for (let i = this.balls.length - 1; i >= 0; i -= 1) {
      const ball = this.balls[i];
      if (ball.y - ball.r > H + 20) {
        if (this.shield > 0) {
          this.shield -= 1;
          ball.y = H - 26;
          ball.dy = -Math.abs(ball.dy);
          this.shake = Math.max(this.shake, 0.2);
          this.emit({ type: 'shield' });
          this.spawnParticles(ball.x, H - 30, '#61f3ff', 8);
          continue;
        }
        this.balls.splice(i, 1);
      }
    }

    if (this.balls.length === 0) {
      this.loseLife();
    }
  }

  private avoidHorizontal(ball: Ball): void {
    const speed = Math.hypot(ball.dx, ball.dy);
    if (speed < 1) return;
    const minDy = Math.abs(ball.dx) * Math.tan(0.36);
    if (Math.abs(ball.dy) >= minDy) return;
    const sign = ball.dy >= 0 ? 1 : -1;
    ball.dy = sign * minDy;
    const len = Math.hypot(ball.dx, ball.dy) || 1;
    ball.dx = (ball.dx / len) * speed;
    ball.dy = (ball.dy / len) * speed;
  }

  private collideWalls(ball: Ball): void {
    if (ball.x - ball.r < 0) {
      ball.x = ball.r;
      ball.dx = Math.abs(ball.dx);
      this.emit({ type: 'wall' });
    } else if (ball.x + ball.r > W) {
      ball.x = W - ball.r;
      ball.dx = -Math.abs(ball.dx);
      this.emit({ type: 'wall' });
    }
    if (ball.y - ball.r < 0) {
      ball.y = ball.r;
      ball.dy = Math.abs(ball.dy);
      this.emit({ type: 'wall' });
    }
  }

  private collidePaddle(ball: Ball): void {
    const p = this.paddle;
    if (ball.dy <= 0) return;
    const left = p.x - p.w / 2;
    const right = p.x + p.w / 2;
    if (ball.y + ball.r < p.y || ball.y - ball.r > p.y + p.h) return;
    if (ball.x < left - ball.r || ball.x > right + ball.r) return;

    const offset = clamp((ball.x - p.x) / (p.w / 2), -1, 1);
    const angle = offset * PADDLE_BOUNCE_ANGLE;
    const speed = Math.max(this.ballBaseSpeed(), Math.hypot(ball.dx, ball.dy));
    const perfect = Math.abs(offset) < 0.16;
    ball.speed = Math.min(speed * (perfect ? 1.09 : 1.001), BASE_SPEED * 2.2);
    ball.dx = Math.sin(angle) * ball.speed;
    ball.dy = -Math.abs(Math.cos(angle) * ball.speed);
    ball.y = p.y - ball.r - 1;
    this.danger = Math.min(this.danger, 0.05);

    if ((this.powerups.magnet ?? 0) > 0) {
      ball.stuck = true;
      ball.stuckOffset = clamp(ball.x - p.x, -p.w / 2 + ball.r, p.w / 2 - ball.r);
      ball.trail.length = 0;
    }
    this.paddleFlash = 0.26;
    this.shake = Math.max(this.shake, perfect ? 0.16 : 0.075);
    this.flash = Math.max(this.flash, perfect ? 0.08 : 0.035);
    this.addRing(ball.x, p.y, perfect ? 54 : 36, perfect ? '#ffe066' : this.theme.accent, perfect ? 3 : 2, perfect ? 0.4 : 0.26);
    this.spawnParticles(ball.x, p.y - 2, perfect ? '#ffe066' : this.theme.accent, perfect ? 14 : 7, 'spark', 240);
    if (perfect) {
      ball.perfect = 0.5;
      this.score += 50;
      this.comboTimer = Math.max(this.comboTimer, 6.5);
      this.addRing(ball.x, p.y, 48, '#ffe066', 3, 0.35);
      this.floats.push({
        x: ball.x,
        y: p.y - 18,
        text: '完美',
        color: '#ffe066',
        size: 17,
        life: 0.55,
        maxLife: 0.55,
        vy: -42,
      });
      this.emit({ type: 'perfect', x: ball.x, y: p.y });
    }
    this.emit({ type: 'paddle' });
  }

  private collideBoss(ball: Ball): void {
    const boss = this.boss;
    if (!boss || !boss.alive) return;
    const nearestX = clamp(ball.x, boss.x - boss.w / 2, boss.x + boss.w / 2);
    const nearestY = clamp(ball.y, boss.y - boss.h / 2, boss.y + boss.h / 2);
    const dx = ball.x - nearestX;
    const dy = ball.y - nearestY;
    if (dx * dx + dy * dy > ball.r * ball.r) return;

    const dist = Math.hypot(dx, dy);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : -1;
    const dot = ball.dx * nx + ball.dy * ny;
    if (dot < 0) {
      ball.dx -= 2 * dot * nx;
      ball.dy -= 2 * dot * ny;
    }
    ball.x = nearestX + nx * (ball.r + 0.1);
    ball.y = nearestY + ny * (ball.r + 0.1);

    boss.hp -= 1;
    boss.flash = 0.2;
    this.score += 200;
    this.shake = Math.max(this.shake, 0.14);
    this.bossDrop(boss);
    this.emit({ type: 'bossHit', hp: boss.hp });
    this.spawnParticles(ball.x, ball.y, '#ffb03a', 10);

    if (boss.hp <= 0 && boss.alive) {
      boss.alive = false;
      this.explodeBoss();
    }
  }

  private bossDrop(boss: Boss): void {
    boss.hitDrop += 1;
    if (boss.hitDrop < 6) return;
    boss.hitDrop = 0;
    const pool: PowerKind[] = ['expand', 'multi', 'laser', 'shield', 'slow', 'fire', 'magnet'];
    const kind = pool[randInt(0, pool.length - 1)]!;
    this.dropCapsule(boss.x, boss.y + boss.h / 2 - 6, kind);
  }

  private explodeBoss(): void {
    if (!this.boss) return;
    this.score += 3000;
    this.shake = 0.9;
    this.flash = 0.36;
    this.slowmo = 1.3;
    this.addRing(this.boss.x, this.boss.y, 500, '#ffffff', 6, 0.9);
    for (let i = 0; i < 80; i += 1) {
      this.spawnParticles(this.boss.x + rand(-120, 120), this.boss.y + rand(-40, 40), '#ff6ad5', 1);
    }
    this.emit({ type: 'bossDie' });
    this.phase = 'clearing';
    this.clearTimer = 2.2;
    this.clearAnnounced = false;
    this.pendingVictory = this.mode === 'campaign';
  }

  private collideBricks(ball: Ball, fire: boolean): void {
    for (let i = this.bricks.length - 1; i >= 0; i -= 1) {
      const brick = this.bricks[i];
      if (!brick.alive) continue;
      const nearestX = clamp(ball.x, brick.x, brick.x + brick.w);
      const nearestY = clamp(ball.y, brick.y, brick.y + brick.h);
      const dx = ball.x - nearestX;
      const dy = ball.y - nearestY;
      if (dx * dx + dy * dy > ball.r * ball.r) continue;

      if (brick.kind === 'portal') {
        if (ball.portalCooldown <= 0) {
          const portals = this.bricks.filter((item) => item.kind === 'portal' && item.alive);
          if (portals.length >= 2) {
            const index = portals.indexOf(brick);
            const target = portals[(index + 1) % portals.length]!;
            const direction = Math.sign(ball.dx) || (brick.col < COLS / 2 ? 1 : -1);
            ball.x = target.x + target.w / 2 + direction * (target.w / 2 + ball.r + 4);
            ball.y = target.y + target.h / 2;
            ball.portalCooldown = 0.4;
            ball.trail.length = 0;
            this.addRing(brick.x + brick.w / 2, brick.y + brick.h / 2, 34, '#61f3ff', 2, 0.3);
            this.addRing(target.x + target.w / 2, target.y + target.h / 2, 34, '#ff6ad5', 2, 0.3);
            this.emit({ type: 'portal' });
          }
        }
        return;
      }

      if (fire) {
        this.damageBrick(brick, 2);
        this.speedUpBall(ball);
        ball.trail.push({ x: ball.x, y: ball.y });
        if (this.bricks[i]?.alive === false) this.bricks.splice(i, 1);
        continue;
      }

      const dist = Math.hypot(dx, dy);
      let nx = 0;
      let ny = -1;
      if (dist > 0.001) {
        nx = dx / dist;
        ny = dy / dist;
      } else {
        const overlapX = ball.x - (brick.x + brick.w / 2);
        const overlapY = ball.y - (brick.y + brick.h / 2);
        if (Math.abs(overlapX) > Math.abs(overlapY)) {
          nx = Math.sign(overlapX) || 1;
          ny = 0;
        } else {
          ny = Math.sign(overlapY) || -1;
          nx = 0;
        }
      }
      const dot = ball.dx * nx + ball.dy * ny;
      if (dot < 0) {
        ball.dx -= 2 * dot * nx;
        ball.dy -= 2 * dot * ny;
      }
      ball.x = nearestX + nx * (ball.r + 0.1);
      ball.y = nearestY + ny * (ball.r + 0.1);
      this.damageBrick(brick, 1);
      this.speedUpBall(ball);
      if (this.bricks[i]?.alive === false) this.bricks.splice(i, 1);
      break;
    }
  }

  private speedUpBall(ball: Ball): void {
    const speed = Math.hypot(ball.dx, ball.dy);
    if (speed < 1) return;
    const target = Math.min(BASE_SPEED * 1.9, speed * 1.004);
    ball.dx = (ball.dx / speed) * target;
    ball.dy = (ball.dy / speed) * target;
    ball.speed = target;
  }

  private damageBrick(brick: Brick, amount: number): void {
    if (brick.kind === 'gold' || brick.kind === 'portal') {
      this.spawnParticles(brick.x + brick.w / 2, brick.y + brick.h / 2, '#ffd166', 5, 'spark', 190);
      return;
    }
    brick.hp -= amount;
    brick.flash = 0.18;
    this.emit({ type: 'brick', kind: brick.kind, combo: this.combo, hp: brick.hp });
    if (brick.hp > 0) {
      this.spawnParticles(brick.x + brick.w / 2, brick.y + brick.h / 2, '#d7f7ff', 5, 'spark', 210);
      this.addRing(brick.x + brick.w / 2, brick.y + brick.h / 2, 38, '#d7f7ff', 2, 0.24);
      this.shake = Math.max(this.shake, 0.035);
      return;
    }

    brick.alive = false;
    this.bricksBroken += 1;
    this.combo += 1;
    this.comboTimer = 5.5;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (this.combo >= 5 && this.combo % 5 === 0) {
      this.emit({ type: 'combo', combo: this.combo });
    }
    if (this.combo >= 6 && !this.overheat) {
      this.overheat = true;
      this.flash = Math.max(this.flash, 0.16);
      this.addRing(brick.x + brick.w / 2, brick.y + brick.h / 2, 120, '#ff7a2f', 4, 0.6);
      this.emit({ type: 'overheat', active: true });
    }
    const multiplier = (1 + Math.min(this.combo, 12) * 0.1) * (this.overheat ? 2 : 1);
    const points = Math.round(brick.points * multiplier);
    this.score += points;
    if (this.score >= this.nextLifeAt && this.lives < 5) {
      this.lives += 1;
      this.nextLifeAt += 60000;
      this.emit({ type: 'extraLife' });
    }
    this.floats.push({
      x: brick.x + brick.w / 2,
      y: brick.y + brick.h / 2,
      text: `+${points}`,
      color: brick.kind === 'silver' ? '#c7f9ff' : '#ffe066',
      size: 18,
      life: 0.8,
      maxLife: 0.8,
      vy: -46,
    });
    const burstColor = brick.kind === 'silver'
      ? '#e2f7ff'
      : brick.kind === 'bomb'
        ? '#ffb03a'
        : brick.kind === 'split'
          ? '#e0c8ff'
          : brick.kind === 'timed'
            ? '#ffb38a'
            : '#9df7ff';
    const cx = brick.x + brick.w / 2;
    const cy = brick.y + brick.h / 2;
    this.spawnParticles(cx, cy, burstColor, 12, 'shard', 240);
    this.spawnParticles(cx, cy, '#ffffff', 7, 'spark', 260);
    this.addRing(cx, cy, 54 + Math.min(24, this.combo * 2), burstColor, 2, 0.3);
    this.shake = Math.max(this.shake, 0.06 + Math.min(this.combo, 10) * 0.008);
    this.hitStop = Math.max(this.hitStop, 0.012);
    this.emit({ type: 'destroy', kind: brick.kind, points });

    if (brick.kind === 'bomb') this.explodeBrick(brick);
    if (brick.kind === 'split') this.splitBrick(brick);
    if (brick.kind === 'mystery') this.dropCapsule(brick.x + brick.w / 2, brick.y, 'mystery');
    this.maybeDrop(brick);
  }

  private explodeBrick(source: Brick): void {
    this.emit({ type: 'explosion' });
    this.shake = Math.max(this.shake, 0.36);
    this.flash = Math.max(this.flash, 0.12);
    this.hitStop = Math.max(this.hitStop, 0.055);
    this.addRing(source.x + source.w / 2, source.y + source.h / 2, 190, '#ffb03a', 5, 0.55);
    this.spawnParticles(source.x + source.w / 2, source.y + source.h / 2, '#ffcf7a', 18, 'shard', 320);
    this.spawnParticles(source.x + source.w / 2, source.y + source.h / 2, '#ffffff', 14, 'spark', 380);
    for (const brick of this.bricks) {
      if (!brick.alive || brick === source || brick.kind === 'gold') continue;
      const dx = brick.x + brick.w / 2 - (source.x + source.w / 2);
      const dy = brick.y + brick.h / 2 - (source.y + source.h / 2);
      if (Math.hypot(dx, dy) <= 150) this.damageBrick(brick, 2);
    }
  }

  private splitBrick(brick: Brick): void {
    const angle = rand(-0.6, 0.6);
    for (let i = 0; i < 2; i += 1) {
      this.balls.push({
        x: brick.x + brick.w / 2,
        y: brick.y + brick.h / 2,
        dx: Math.sin(angle + i) * this.ballBaseSpeed(),
        dy: -Math.cos(angle + i) * this.ballBaseSpeed(),
        speed: this.ballBaseSpeed(),
        r: BALL_R,
        stuck: false,
        stuckOffset: 0,
        trail: [],
        perfect: 0,
        portalCooldown: 0,
        });
    }
  }

  private updateCombo(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        if (this.overheat) {
          this.overheat = false;
          this.emit({ type: 'overheat', active: false });
        }
      }
    }
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss || !boss.alive) return;

    const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
    const phase = ratio > 0.66 ? 0 : ratio > 0.33 ? 1 : 2;
    if (phase !== boss.phase) {
      boss.phase = phase;
      boss.phaseFlash = 0.7;
      boss.fireTimer = 0.9;
      boss.telegraph = 0;
      this.shake = Math.max(this.shake, 0.4);
      this.flash = Math.max(this.flash, 0.22);
      this.addRing(boss.x, boss.y, 320, '#ff6ad5', 5, 0.7);
      this.emit({ type: 'bossPhase', phase });
    }

    boss.x += Math.sin(this.time * 0.8) * (70 + phase * 22) * dt;
    boss.x = clamp(boss.x, 180, W - 180);
    boss.y = 160 + Math.sin(this.time * 1.3) * 16;
    if (boss.flash > 0) boss.flash -= dt;
    if (boss.phaseFlash > 0) boss.phaseFlash -= dt;

    if (boss.telegraph > 0) {
      boss.telegraph -= dt;
      if (boss.telegraph <= 0) this.fireOrbSpread(phase === 2 ? 5 : 3);
    }

    boss.fireTimer -= dt;
    if (boss.fireTimer <= 0) {
      boss.fireTimer = Math.max(1.05, 2.6 - phase * 0.55);
      if (phase === 0) {
        this.fireOrb(0);
      } else {
        boss.telegraph = 0.5;
        this.addRing(boss.x, boss.y + boss.h / 2, 70, '#ff6ad5', 3, 0.5);
      }
    }
  }

  private fireOrb(offset = 0): void {
    const boss = this.boss;
    if (!boss) return;
    const dx = this.paddle.x - boss.x;
    const dy = PADDLE_Y - boss.y;
    const base = Math.atan2(dy, dx);
    const angle = base + offset;
    this.orbs.push({
      x: boss.x,
      y: boss.y + 20,
      vx: Math.cos(angle) * 195,
      vy: Math.sin(angle) * 195,
      r: 9,
      age: 0,
    });
    this.emit({ type: 'orb' });
  }

  private fireOrbSpread(count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.fireOrb((i - (count - 1) / 2) * 0.2);
    }
  }

  private updateOrbs(dt: number): void {
    for (let i = this.orbs.length - 1; i >= 0; i -= 1) {
      const orb = this.orbs[i];
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      orb.age += dt;

      const p = this.paddle;
      if (
        orb.y + orb.r > p.y &&
        orb.y - orb.r < p.y + p.h &&
        orb.x > p.x - p.w / 2 &&
        orb.x < p.x + p.w / 2
      ) {
        this.orbs.splice(i, 1);
        if (this.shield > 0) {
          this.shield -= 1;
          this.emit({ type: 'shield' });
        } else {
          this.loseLife();
        }
        continue;
      }

      for (const ball of this.balls) {
        const dx = ball.x - orb.x;
        const dy = ball.y - orb.y;
        if (dx * dx + dy * dy < (ball.r + orb.r) ** 2) {
          this.orbs.splice(i, 1);
          this.score += 80;
          this.spawnParticles(orb.x, orb.y, '#ff6ad5', 8);
          break;
        }
      }

      if (orb.y > H + 40 || orb.x < -40 || orb.x > W + 40) this.orbs.splice(i, 1);
    }
  }

  private updateBolts(dt: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i -= 1) {
      const bolt = this.bolts[i];
      if (!bolt.alive) {
        this.bolts.splice(i, 1);
        continue;
      }
      bolt.y -= 880 * dt;
      if (bolt.y < -20) {
        this.bolts.splice(i, 1);
        continue;
      }

      for (let j = this.bricks.length - 1; j >= 0; j -= 1) {
        const brick = this.bricks[j];
        if (!brick.alive) continue;
        if (
          bolt.x > brick.x &&
          bolt.x < brick.x + brick.w &&
          bolt.y > brick.y &&
          bolt.y < brick.y + brick.h
        ) {
          bolt.alive = false;
          this.damageBrick(brick, 1);
          if (this.bricks[j]?.alive === false) this.bricks.splice(j, 1);
          break;
        }
      }

      const boss = this.boss;
      if (bolt.alive && boss && boss.alive) {
        if (
          bolt.x > boss.x - boss.w / 2 &&
          bolt.x < boss.x + boss.w / 2 &&
          bolt.y > boss.y - boss.h / 2 &&
          bolt.y < boss.y + boss.h / 2
        ) {
          bolt.alive = false;
          boss.hp -= 1;
          boss.flash = 0.2;
          this.bossDrop(boss);
          this.emit({ type: 'bossHit', hp: boss.hp });
          if (boss.hp <= 0) this.explodeBoss();
        }
      }

      for (let k = this.orbs.length - 1; k >= 0; k -= 1) {
        const orb = this.orbs[k];
        if (Math.hypot(bolt.x - orb.x, bolt.y - orb.y) < orb.r + 4) {
          bolt.alive = false;
          this.orbs.splice(k, 1);
          this.score += 80;
          this.spawnParticles(orb.x, orb.y, '#ff6ad5', 6);
          break;
        }
      }
    }
  }

  private maybeDrop(brick: Brick): void {
    if (brick.kind === 'mystery') return;
    this.dropCounter += 1;
    if (!chance(0.16)) return;
    if (this.capsules.length >= 3) return;
    this.dropCounter = 0;
    const kind = POWER_TABLE[randInt(0, POWER_TABLE.length - 1)];
    if (kind === this.lastDrop && chance(0.6)) return;
    this.lastDrop = kind;
    this.dropCapsule(brick.x + brick.w / 2, brick.y, kind);
  }

  private dropCapsule(x: number, y: number, kind: PowerKind | 'mystery'): void {
    const actual: PowerKind =
      kind === 'mystery' ? POWER_TABLE[randInt(0, POWER_TABLE.length - 1)] : kind;
    this.capsules.push({
      x,
      y,
      vy: 110,
      w: 26,
      h: 18,
      kind: actual,
      rot: rand(0, Math.PI),
      age: 0,
    });
  }

  private updateCapsules(dt: number): void {
    const p = this.paddle;
    for (let i = this.capsules.length - 1; i >= 0; i -= 1) {
      const capsule = this.capsules[i];
      capsule.y += capsule.vy * dt;
      capsule.age += dt;
      capsule.rot += dt * 2;

      if (
        capsule.y + capsule.h / 2 > p.y &&
        capsule.y - capsule.h / 2 < p.y + p.h &&
        capsule.x > p.x - p.w / 2 - capsule.w / 2 &&
        capsule.x < p.x + p.w / 2 + capsule.w / 2
      ) {
        this.capsules.splice(i, 1);
        this.collectPower(capsule.kind);
        continue;
      }
      if (capsule.y > H + 40) this.capsules.splice(i, 1);
    }
  }

  collectPower(kind: PowerKind): void {
    if (this.inventory.length >= 3) {
      this.applyPowerup(kind);
      return;
    }
    this.inventory.push(kind);
    this.emit({ type: 'stored', kind });
  }

  useSlot(index: number): void {
    if (index < 0 || index >= this.inventory.length) return;
    const kind = this.inventory.splice(index, 1)[0];
    if (!kind) return;
    this.applyPowerup(kind);
  }

  applyPowerup(kind: PowerKind): void {
    this.emit({ type: 'powerup', kind });
    switch (kind) {
      case 'expand':
        this.powerups.expand = 20;
        break;
      case 'laser':
        this.powerups.laser = 12;
        break;
      case 'magnet':
        this.powerups.magnet = 15;
        break;
      case 'slow':
        this.powerups.slow = 12;
        break;
      case 'fire':
        this.powerups.fire = 8;
        break;
      case 'multi':
        this.spawnMultiBalls();
        break;
      case 'shield':
        this.shield = Math.min(3, this.shield + 1);
        break;
      case 'life':
        this.lives = Math.min(5, this.lives + 1);
        this.emit({ type: 'extraLife' });
        break;
    }
  }

  private spawnMultiBalls(): void {
    const source = this.balls[0];
    if (!source) return;
    for (let i = 0; i < 2; i += 1) {
      this.balls.push({
        x: source.x,
        y: source.y,
        dx: rand(-260, 260),
        dy: -this.ballBaseSpeed(),
        speed: this.ballBaseSpeed(),
        r: BALL_R,
        stuck: false,
        stuckOffset: 0,
        trail: [],
        perfect: 0,
        portalCooldown: 0,
        });
    }
  }

  private loseLife(): void {
    this.lives -= 1;
    this.levelLivesLost += 1;
    if (this.overheat) {
      this.overheat = false;
      this.emit({ type: 'overheat', active: false });
    }
    this.shake = 0.45;
    this.flash = 0.18;
    this.combo = 0;
    this.comboTimer = 0;
    this.powerups = {};
    this.balls = [];
    this.orbs = [];
    this.emit({ type: 'loseLife', lives: this.lives });
    if (this.lives <= 0) {
      this.phase = 'over';
      this.emit({ type: 'gameOver' });
      return;
    }
    this.spawnBall();
    this.phase = 'ready';
  }

  private checkLevelClear(): void {
    if (this.phase !== 'playing' && this.phase !== 'ready') return;
    const breakable = this.bricks.filter((brick) => brick.alive && brick.kind !== 'gold' && brick.kind !== 'portal');
    const bossAlive = this.boss?.alive ?? false;

    if (
      !this.phase2Triggered
      && this.currentPhase2
      && !bossAlive
      && breakable.length > 0
      && this.initialBreakable > 0
      && breakable.length <= this.initialBreakable * 0.5
    ) {
      this.triggerPhase2();
    }

    if (!breakable.length && !bossAlive) {
      this.phase = 'clearing';
      this.clearAnnounced = false;
      if (this.level.stages && this.stageIndex < this.stageCount - 1) {
        this.pendingStage = true;
        this.pendingVictory = false;
        this.clearTimer = 1.1;
        this.slowmo = 0.5;
        return;
      }
      this.clearTimer = 1.2;
      this.slowmo = 0.8;
      this.score += 2000;
      if (this.levelLivesLost === 0) this.score += 1000;
    }
  }

  private triggerPhase2(): void {
    this.phase2Triggered = true;
    const spec = this.currentPhase2!;
    if (spec.armor) {
      for (const brick of this.bricks) {
        if (!brick.alive || brick.kind !== 'silver') continue;
        brick.hp += 1;
        brick.maxHp += 1;
        brick.flash = 0.4;
      }
    }
    if (spec.motion) {
      for (const brick of this.bricks) {
        if (!brick.alive || !spec.motion.rows.includes(brick.row)) continue;
        brick.motion = spec.motion.amp;
        brick.motionSpeed = spec.motion.speed;
        brick.motionPhase = brick.row * 0.5;
      }
    }
    this.shake = Math.max(this.shake, 0.3);
    this.flash = Math.max(this.flash, 0.2);
    this.addRing(W / 2, 260, 420, this.theme.accent, 5, 0.8);
    this.emit({ type: 'phase2', label: spec.label });
  }

  private addRing(x: number, y: number, maxRadius: number, color: string, width = 3, life = 0.45): void {
    this.rings.push({
      x,
      y,
      radius: 8,
      maxRadius,
      life,
      maxLife: life,
      color,
      width,
    });
  }

  private spawnParticles(
    x: number,
    y: number,
    color: string,
    count: number,
    kind: Particle['kind'] = 'spark',
    speed = 160,
  ): void {
    if (this.particles.length > 420) {
      this.particles.splice(0, this.particles.length - 420);
    }
    for (let i = 0; i < count; i += 1) {
      const shard = kind === 'shard';
      const spark = kind === 'spark';
      const life = shard ? rand(0.45, 0.95) : spark ? rand(0.2, 0.55) : rand(0.3, 0.7);
      this.particles.push({
        x,
        y,
        vx: rand(-speed, speed),
        vy: shard ? rand(-speed * 1.25, -speed * 0.15) : rand(-speed * 0.9, speed * 0.35),
        size: shard ? rand(3, 7) : spark ? rand(1.4, 3.2) : rand(2.5, 5),
        rot: rand(0, Math.PI),
        vr: shard ? rand(-9, 9) : rand(-4, 4),
        gravity: shard ? 620 : spark ? 240 : 120,
        life,
        maxLife: life,
        color,
        kind,
      });
    }
  }

  private updateEffects(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.flash = Math.max(0, this.flash - dt * 1.6);
    this.paddleFlash = Math.max(0, this.paddleFlash - dt * 4.5);
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const ring = this.rings[i];
      ring.life -= dt;
      ring.radius += (ring.maxRadius - ring.radius) * Math.min(1, dt * 7);
      if (ring.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (let i = this.floats.length - 1; i >= 0; i -= 1) {
      const f = this.floats[i];
      f.life -= dt;
      f.y += f.vy * dt;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
    for (const brick of this.bricks) {
      if (brick.flash > 0) brick.flash -= dt;
    }
    if (this.boss && this.boss.flash > 0) this.boss.flash -= dt;
  }

  private emit(event: GameEvent): void {
    this.onEvent?.(event);
  }

  getHud(): {
    score: number;
    lives: number;
    combo: number;
    levelName: string;
    stageLabel: string;
    stageIndex: number;
    stageCount: number;
    mode: Mode;
    wave: number;
    bossHp: number | null;
    bossMaxHp: number | null;
    powerups: Record<string, number>;
    shield: number;
    phase: Phase;
    ready: boolean;
    time: number;
    maxCombo: number;
    bricksBroken: number;
    runTime: number;
    inventory: PowerKind[];
    overheat: boolean;
    difficulty: Difficulty;
    danger: number;
    timeScale: number;
  } {
    return {
      score: this.score,
      lives: this.lives,
      combo: this.combo,
      levelName: this.level.name,
      stageLabel: this.stageLabel,
      stageIndex: this.stageIndex,
      stageCount: this.stageCount,
      mode: this.mode,
      wave: this.wave,
      bossHp: this.boss && this.boss.alive ? this.boss.hp : null,
      bossMaxHp: this.boss ? this.boss.maxHp : null,
      powerups: this.powerups,
      shield: this.shield,
      phase: this.phase,
      ready: this.phase === 'ready',
      time: this.time,
      maxCombo: this.maxCombo,
      bricksBroken: this.bricksBroken,
      runTime: this.runTime,
      inventory: this.inventory,
      overheat: this.overheat,
      difficulty: this.difficulty,
      danger: this.danger,
      timeScale: this.timeScale,
    };
  }

  getStars(): number {
    if (this.mode !== 'campaign') return 0;
    if (this.levelLivesLost > 0) return 1;
    return this.time <= this.level.parTime ? 3 : 2;
  }

  killBoss(): void {
    if (!this.boss || !this.boss.alive) return;
    this.boss.hp = 0;
    this.boss.alive = false;
    this.explodeBoss();
  }

  get debugState(): Record<string, unknown> {
    return {
      mode: this.mode,
      phase: this.phase,
      levelIndex: this.levelIndex,
      wave: this.wave,
      score: this.score,
      lives: this.lives,
      combo: this.combo,
      maxCombo: this.maxCombo,
      bricks: this.bricks.filter((b) => b.alive).length,
      bricksBroken: this.bricksBroken,
      bossHp: this.boss?.hp ?? null,
      balls: this.balls.length,
      stars: this.getStars(),
      overheat: this.overheat,
      inventory: this.inventory,
      difficulty: this.difficulty,
      mode2: this.mode,
      danger: this.danger,
      timeScale: this.timeScale,
    };
  }

  destroyAllBricks(): void {
    for (const brick of this.bricks) {
      if (brick.alive && brick.kind !== 'gold') {
        brick.hp = 0;
        this.damageBrick(brick, 1);
      }
    }
    this.bricks = this.bricks.filter((brick) => brick.alive);
  }
}