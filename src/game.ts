import {
  Ball,
  Boss,
  Brick,
  Capsule,
  FloatText,
  LevelDef,
  Mode,
  Orb,
  Particle,
  Phase,
  PowerKind,
  WorldTheme,
} from './types';
import { LEVELS, WORLD_THEMES, generateEndlessWave } from './levels';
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
  | { type: 'loseLife'; lives: number }
  | { type: 'extraLife' }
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

  powerups: Record<string, number> = {};

  onEvent: ((event: GameEvent) => void) | null = null;

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  startCampaign(index: number): void {
    this.mode = 'campaign';
    this.levelIndex = clamp(index, 0, LEVELS.length - 1);
    this.score = 0;
    this.lives = 3;
    this.runTime = 0;
    this.bricksBroken = 0;
    this.nextLifeAt = 20000;
    this.levelLivesLost = 0;
    this.loadLevel(this.levelIndex);
    this.phase = 'ready';
  }

  startEndless(): void {
    this.mode = 'endless';
    this.wave = 1;
    this.levelIndex = 0;
    this.score = 0;
    this.lives = 3;
    this.runTime = 0;
    this.bricksBroken = 0;
    this.nextLifeAt = 20000;
    this.levelLivesLost = 0;
    this.loadEndlessWave();
    this.phase = 'ready';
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
    this.lives = 3;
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
    this.resetBoard();
    this.levelScoreStart = this.score;
    this.buildBricks(this.level.rows);
    if (this.level.boss) this.spawnBoss(45);
  }

  private loadEndlessWave(): void {
    this.level = generateEndlessWave(this.wave, 20261205);
    this.theme = WORLD_THEMES[this.level.world] ?? WORLD_THEMES[0];
    this.resetBoard();
    this.levelScoreStart = this.score;
    this.buildBricks(this.level.rows);
  }

  private resetBoard(): void {
    this.bricks = [];
    this.balls = [];
    this.capsules = [];
    this.bolts = [];
    this.orbs = [];
    this.particles = [];
    this.floats = [];
    this.boss = null;
    this.paddle.x = W / 2;
    this.paddle.targetX = W / 2;
    this.paddle.w = PADDLE_BASE_W;
    this.paddle.vx = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.shield = 0;
    this.laserCooldown = 0;
    this.levelLivesLost = 0;
    this.powerups = {};
    this.clearTimer = 0;
    this.clearAnnounced = false;
    this.pendingVictory = false;
    this.time = 0;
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
        }

        if (this.level.motion) {
          brick.motion = this.level.motion.amp;
          brick.motionSpeed = this.level.motion.speed;
          brick.motionPhase = row * 0.5;
        }
        this.bricks.push(brick);
      }
    }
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
      alive: true,
    };
  }

  private spawnBall(): void {
    this.balls.push({
      x: this.paddle.x,
      y: PADDLE_Y - BALL_R - 1,
      dx: 0,
      dy: 0,
      speed: BASE_SPEED,
      r: BALL_R,
      stuck: true,
      stuckOffset: 0,
      autoLaunch: 0,
      trail: [],
    });
  }

  setPaddleTarget(x: number): void {
    this.paddle.targetX = clamp(x, 30 + this.paddle.w / 2, W - 30 - this.paddle.w / 2);
  }

  setPaddle(x: number): void {
    this.setPaddleTarget(x);
  }

  movePaddle(dir: number, dt: number): void {
    this.paddle.targetX = clamp(
      this.paddle.targetX + dir * 840 * dt,
      30 + this.paddle.w / 2,
      W - 30 - this.paddle.w / 2,
    );
  }

  setPaused(value: boolean): void {
    this.paused = value;
  }

  launch(): void {
    if (this.phase !== 'ready' && this.phase !== 'playing') return;
    let launched = false;
    for (const ball of this.balls) {
      if (!ball.stuck) continue;
      const angle = rand(-0.18, 0.18);
      ball.stuck = false;
      ball.autoLaunch = 0;
      ball.dx = Math.sin(angle) * ball.speed;
      ball.dy = -Math.cos(angle) * ball.speed;
      launched = true;
    }
    if (!launched) return;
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

  update(dt: number): void {
    const frame = Math.min(dt, 0.05);
    this.worldTime += frame;

    if (this.paused) return;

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
        this.clearTimer -= frame;
        if (this.clearTimer <= 0 && !this.clearAnnounced) {
          this.clearAnnounced = true;
          if (this.pendingVictory) {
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
    this.paddle.targetX = clamp(
      this.paddle.targetX,
      30 + this.paddle.w / 2,
      W - 30 - this.paddle.w / 2,
    );
  }

  private updatePaddle(dt: number): void {
    const oldX = this.paddle.x;
    this.paddle.x += (this.paddle.targetX - this.paddle.x) * Math.min(1, dt * 18);
    this.paddle.vx = (this.paddle.x - oldX) / dt;

    for (const ball of this.balls) {
      if (ball.stuck) {
        ball.x = this.paddle.x + ball.stuckOffset;
        ball.y = PADDLE_Y - BALL_R - 1;
        if (ball.autoLaunch > 0) {
          ball.autoLaunch -= dt;
          if (ball.autoLaunch <= 0) {
            ball.stuck = false;
            ball.dx = rand(-40, 40);
            ball.dy = -BASE_SPEED;
          }
        }
      }
    }
  }

  private updateBrickMotion(): void {
    if (!this.level.motion) return;
    const motion = this.level.motion;
    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      if (!motion.rows.includes(brick.row)) continue;
      brick.x = brick.baseX + Math.sin(this.time * motion.speed + brick.row * 0.55) * motion.amp;
    }
  }

  private updateBalls(dt: number): void {
    for (const ball of this.balls) {
      if (ball.stuck) continue;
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
    const angle = offset * 1.05;
    const speed = Math.max(BASE_SPEED, Math.hypot(ball.dx, ball.dy));
    ball.speed = Math.min(speed * 1.001, BASE_SPEED * 1.6);
    ball.dx = Math.sin(angle) * ball.speed + p.vx * 0.18;
    ball.dy = -Math.abs(Math.cos(angle) * ball.speed);
    ball.y = p.y - ball.r - 1;

    if ((this.powerups.magnet ?? 0) > 0) {
      ball.stuck = true;
      ball.stuckOffset = clamp(ball.x - p.x, -p.w / 2 + ball.r, p.w / 2 - ball.r);
      ball.autoLaunch = 2.6;
    }
    this.combo = 0;
    this.comboTimer = 0;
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
    const target = Math.min(BASE_SPEED * 1.5, speed * 1.004);
    ball.dx = (ball.dx / speed) * target;
    ball.dy = (ball.dy / speed) * target;
    ball.speed = target;
  }

  private damageBrick(brick: Brick, amount: number): void {
    if (brick.kind === 'gold') {
      this.spawnParticles(brick.x + brick.w / 2, brick.y + brick.h / 2, '#ffd166', 4);
      return;
    }
    brick.hp -= amount;
    brick.flash = 0.18;
    this.emit({ type: 'brick', kind: brick.kind, combo: this.combo, hp: brick.hp });
    if (brick.hp > 0) {
      this.spawnParticles(brick.x + brick.w / 2, brick.y + brick.h / 2, '#9de8ff', 3);
      return;
    }

    brick.alive = false;
    this.bricksBroken += 1;
    this.combo += 1;
    this.comboTimer = 2.2;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const multiplier = 1 + Math.min(this.combo, 12) * 0.1;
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
    this.spawnParticles(brick.x + brick.w / 2, brick.y + brick.h / 2, '#7cf6ff', 10);
    this.emit({ type: 'destroy', kind: brick.kind, points });

    if (brick.kind === 'bomb') this.explodeBrick(brick);
    if (brick.kind === 'split') this.splitBrick(brick);
    if (brick.kind === 'mystery') this.dropCapsule(brick.x + brick.w / 2, brick.y, 'mystery');
    this.maybeDrop(brick);
  }

  private explodeBrick(source: Brick): void {
    this.emit({ type: 'explosion' });
    this.shake = Math.max(this.shake, 0.36);
    this.flash = Math.max(this.flash, 0.1);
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
        dx: Math.sin(angle + i) * BASE_SPEED,
        dy: -Math.cos(angle + i) * BASE_SPEED,
        speed: BASE_SPEED,
        r: BALL_R,
        stuck: false,
        stuckOffset: 0,
        autoLaunch: 0,
        trail: [],
      });
    }
  }

  private updateCombo(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss || !boss.alive) return;
    boss.x += Math.sin(this.time * 0.8) * 90 * dt;
    boss.x = clamp(boss.x, 180, W - 180);
    boss.y = 160 + Math.sin(this.time * 1.3) * 16;
    if (boss.flash > 0) boss.flash -= dt;
    boss.fireTimer -= dt;
    if (boss.fireTimer <= 0) {
      boss.fireTimer = Math.max(1.2, 2.6 - (1 - boss.hp / boss.maxHp) * 1.2);
      this.fireOrb();
    }
  }

  private fireOrb(): void {
    const boss = this.boss;
    if (!boss) return;
    const dx = this.paddle.x - boss.x;
    const dy = PADDLE_Y - boss.y;
    const len = Math.hypot(dx, dy) || 1;
    this.orbs.push({
      x: boss.x,
      y: boss.y + 20,
      vx: (dx / len) * 190,
      vy: (dy / len) * 190,
      r: 9,
      age: 0,
    });
    this.emit({ type: 'orb' });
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
        this.applyPowerup(capsule.kind);
        continue;
      }
      if (capsule.y > H + 40) this.capsules.splice(i, 1);
    }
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
        dy: -BASE_SPEED,
        speed: BASE_SPEED,
        r: BALL_R,
        stuck: false,
        stuckOffset: 0,
        autoLaunch: 0,
        trail: [],
      });
    }
  }

  private loseLife(): void {
    this.lives -= 1;
    this.levelLivesLost += 1;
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
    const remaining = this.bricks.some((brick) => brick.alive && brick.kind !== 'gold');
    const bossAlive = this.boss?.alive ?? false;
    if (!remaining && !bossAlive) {
      this.phase = 'clearing';
      this.clearTimer = 1.2;
      this.clearAnnounced = false;
      this.score += 2000;
      if (this.levelLivesLost === 0) this.score += 1000;
    }
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    if (this.particles.length > 420) {
      this.particles.splice(0, this.particles.length - 420);
    }
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x,
        y,
        vx: rand(-160, 160),
        vy: rand(-180, 80),
        size: rand(2, 5),
        rot: rand(0, Math.PI),
        vr: rand(-6, 6),
        gravity: 420,
        life: rand(0.35, 0.8),
        maxLife: 0.8,
        color,
        kind: 'spark',
      });
    }
  }

  private updateEffects(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.flash = Math.max(0, this.flash - dt * 1.6);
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
  } {
    return {
      score: this.score,
      lives: this.lives,
      combo: this.combo,
      levelName: this.level.name,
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
    };
  }

  getStars(): number {
    if (this.mode === 'endless') return 0;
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