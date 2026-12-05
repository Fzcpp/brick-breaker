import { Game } from './game';
import { WORLD_THEMES } from './levels';
import { Brick, WorldTheme } from './types';
import { chamferRect, clamp, withAlpha, mixColor } from './util';

export function renderAttract(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
): void {
  const theme = { ...WORLD_THEMES[0] } as WorldTheme;
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, theme.skyTop);
  gradient.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.strokeStyle = theme.grid;
  for (let x = 0; x < width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  const brickWidth = 64;
  const brickHeight = 22;
  const gap = 8;
  const columns = 5;
  const startX = width - (columns * brickWidth + (columns - 1) * gap) - 50;
  const startY = 150;
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      if ((row + col) % 3 === 0) continue;
      const x = startX + col * (brickWidth + gap);
      const y = startY + row * (brickHeight + 10);
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = row % 2 === 0 ? theme.accent : theme.accent2;
      ctx.beginPath();
      ctx.roundRect(x, y, brickWidth, brickHeight, 4);
      ctx.fill();
      ctx.restore();
    }
  }

  const ballX = width - 190 + Math.sin(time * 0.7) * 90;
  const ballY = 390 + Math.sin(time * 1.2) * 50;
  ctx.save();
  const glow = ctx.createRadialGradient(ballX, ballY, 1, ballX, ballY, 30);
  glow.addColorStop(0, withAlpha('#ffffff', 0.9));
  glow.addColorStop(0.4, withAlpha(theme.accent, 0.7));
  glow.addColorStop(1, withAlpha(theme.accent, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ballX, ballY, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(width / 2 - 60 + Math.sin(time * 0.6) * 180, height - 110, 120, 14, 7);
  ctx.fill();
}

export function renderGame(ctx: CanvasRenderingContext2D, game: Game): void {
  const theme = game.theme;
  drawBackground(ctx, game, theme);
  drawAim(ctx, game);
  drawBricks(ctx, game, theme);
  drawPaddle(ctx, game, theme);
  drawShield(ctx, game);
  drawBalls(ctx, game, theme);
  drawCapsules(ctx, game);
  drawBolts(ctx, game);
  drawOrbs(ctx, game);
  drawBoss(ctx, game);
  drawParticles(ctx, game);
  drawRings(ctx, game);
  drawFloats(ctx, game);
  drawDanger(ctx, game);
  if (game.flash > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(game.flash, 0, 0.5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, game.W, game.H);
    ctx.restore();
  }
  drawServeHint(ctx, game);
}

function drawShield(ctx: CanvasRenderingContext2D, game: Game): void {
  if (game.shield <= 0) return;
  const y = 622;
  ctx.save();
  const glow = ctx.createLinearGradient(0, y - 12, 0, y + 12);
  glow.addColorStop(0, 'rgba(93, 232, 255, 0)');
  glow.addColorStop(0.42, 'rgba(93, 232, 255, .22)');
  glow.addColorStop(0.5, 'rgba(93, 232, 255, .9)');
  glow.addColorStop(0.58, 'rgba(93, 232, 255, .22)');
  glow.addColorStop(1, 'rgba(93, 232, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(44, y - 12, game.W - 88, 24);
  ctx.fillStyle = '#d8fbff';
  for (let i = 0; i < game.shield; i += 1) {
    ctx.fillRect(500 + i * 14, y - 2, 8, 4);
  }
  ctx.restore();
}

function drawServeHint(ctx: CanvasRenderingContext2D, game: Game): void {
  const stuck = game.balls.some((ball) => ball.stuck);
  if (game.phase !== 'ready' && !stuck) return;
  const pulse = 0.62 + Math.sin(game.time * 5) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffe6b0';
  ctx.font = '700 15px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(game.phase === 'ready' ? '点击 / 空格发球' : '点击 / 空格放出小球', game.paddle.x, game.paddle.y - 42);
  ctx.strokeStyle = withAlpha('#ffe6b0', 0.55);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(game.paddle.x, game.paddle.y - 34);
  ctx.lineTo(game.paddle.x, game.paddle.y - 22);
  ctx.lineTo(game.paddle.x - 5, game.paddle.y - 27);
  ctx.moveTo(game.paddle.x, game.paddle.y - 22);
  ctx.lineTo(game.paddle.x + 5, game.paddle.y - 27);
  ctx.stroke();
  ctx.restore();
}

function drawBackground(ctx: CanvasRenderingContext2D, game: Game, theme: WorldTheme): void {
  const w = game.W;
  const h = game.H;
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, theme.skyTop);
  gradient.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.2;
  for (let i = 0; i < 6; i += 1) {
    const y = 80 + i * 90;
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, y, w, 1);
  }
  ctx.restore();
}

function drawBricks(ctx: CanvasRenderingContext2D, game: Game, theme: WorldTheme): void {
  for (const brick of game.bricks) {
    if (!brick.alive) continue;
    const color = brickColor(brick, theme);
    const x = brick.x;
    const y = brick.y;
    const w = brick.w;
    const h = brick.h;

    ctx.save();
    ctx.globalAlpha = brick.flash > 0 ? 0.9 : 1;
    const body = ctx.createLinearGradient(x, y, x, y + h);
    body.addColorStop(0, mixColor(color, '#ffffff', 0.22));
    body.addColorStop(0.55, color);
    body.addColorStop(1, mixColor(color, '#000000', 0.28));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 3);
    ctx.fill();

    ctx.strokeStyle = withAlpha('#ffffff', 0.24);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + 2);
    ctx.lineTo(x + w - 3, y + 2);
    ctx.stroke();

    if (brick.hp < brick.maxHp) {
      ctx.strokeStyle = withAlpha('#ffffff', 0.5);
      ctx.beginPath();
      ctx.moveTo(x + w * 0.3, y + h * 0.2);
      ctx.lineTo(x + w * 0.45, y + h * 0.7);
      ctx.lineTo(x + w * 0.6, y + h * 0.35);
      ctx.stroke();
    }

    if (brick.kind === 'gold') {
      ctx.strokeStyle = withAlpha('#fff3b0', 0.8);
      ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    }

    if (brick.kind === 'silver' && brick.hp < brick.maxHp) {
      ctx.strokeStyle = withAlpha('#0a1420', 0.65);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + 4);
      ctx.lineTo(x + w * 0.42, y + h * 0.52);
      ctx.lineTo(x + w * 0.32, y + h - 4);
      ctx.moveTo(x + w * 0.7, y + 3);
      ctx.lineTo(x + w * 0.58, y + h * 0.5);
      ctx.lineTo(x + w * 0.8, y + h - 3);
      ctx.stroke();
    }

    if (brick.kind === 'bomb') {
      ctx.fillStyle = '#24080c';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 + 2, y + h / 2 - 4);
      ctx.lineTo(x + w / 2 + 5, y + h / 2 - 8);
      ctx.stroke();
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(x + w / 2 + 6, y + h / 2 - 9, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (brick.kind === 'split') {
      ctx.strokeStyle = '#f3e8ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 10, y + h / 2);
      ctx.lineTo(x + w / 2 - 2, y + h / 2);
      ctx.moveTo(x + w / 2 + 10, y + h / 2);
      ctx.lineTo(x + w / 2 + 2, y + h / 2);
      ctx.stroke();
      ctx.fillStyle = '#f3e8ff';
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 13, y + h / 2 - 3);
      ctx.lineTo(x + w / 2 - 8, y + h / 2);
      ctx.lineTo(x + w / 2 - 13, y + h / 2 + 3);
      ctx.moveTo(x + w / 2 + 13, y + h / 2 - 3);
      ctx.lineTo(x + w / 2 + 8, y + h / 2);
      ctx.lineTo(x + w / 2 + 13, y + h / 2 + 3);
      ctx.fill();
    } else if (brick.kind === 'mystery') {
      ctx.fillStyle = 'rgba(20, 12, 4, .8)';
      ctx.font = '900 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', x + w / 2, y + h / 2 + 1);
    } else if (brick.kind === 'portal') {
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(game.time * 1.4 + brick.portal);
      ctx.strokeStyle = withAlpha('#ffffff', 0.85);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0.2, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    } else if (brick.kind === 'timed') {
      const left = clamp(brick.timer / 9, 0, 1);
      ctx.fillStyle = 'rgba(10, 8, 4, .78)';
      ctx.fillRect(x + 5, y + h - 6, w - 10, 3);
      ctx.fillStyle = left > 0.35 ? '#ffe066' : '#ff5d4d';
      ctx.fillRect(x + 5, y + h - 6, (w - 10) * left, 3);
      ctx.fillStyle = '#1a0c02';
      ctx.font = '900 11px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('限', x + w / 2, y + h / 2);
    } else if (brick.kind === 'gold') {
      ctx.globalAlpha = 0.5 + Math.sin(game.time * 2 + brick.seed) * 0.2;
      ctx.fillStyle = '#fff7ca';
      ctx.fillRect(x + 6, y + 5, w - 12, 2);
      ctx.globalAlpha = 1;
    }

    if (brick.maxHp > 1 && brick.kind !== 'gold' && brick.kind !== 'portal') {
      for (let i = 0; i < brick.maxHp; i += 1) {
        ctx.fillStyle = i < brick.hp ? '#ffffff' : 'rgba(0,0,0,.35)';
        ctx.fillRect(x + w - 6 - i * 4, y + h - 5, 3, 3);
      }
    }
    ctx.restore();
  }
}

function brickColor(brick: Brick, theme: WorldTheme): string {
  if (brick.kind === 'portal') return '#61f3ff';
  if (brick.kind === 'timed') return '#ff8c42';
  if (brick.kind === 'gold') return theme.accent2;
  if (brick.kind === 'silver') return '#c9d6e8';
  if (brick.kind === 'bomb') return '#ff6b6b';
  if (brick.kind === 'split') return '#a78bfa';
  if (brick.kind === 'mystery') return '#f4c95d';
  return theme.brick[brick.digit % theme.brick.length] ?? theme.accent;
}

function drawPaddle(ctx: CanvasRenderingContext2D, game: Game, theme: WorldTheme): void {
  const p = game.paddle;
  const x = p.x - p.w / 2;
  ctx.save();
  const gradient = ctx.createLinearGradient(x, p.y, x, p.y + p.h);
  gradient.addColorStop(0, '#f8fbff');
  gradient.addColorStop(0.4, theme.accent);
  gradient.addColorStop(1, mixColor(theme.accent, '#000000', 0.4));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(x, p.y, p.w, p.h, 6);
  ctx.fill();

  ctx.strokeStyle = withAlpha('#ffffff', 0.7);
  ctx.beginPath();
  ctx.moveTo(x + 6, p.y + 2);
  ctx.lineTo(x + p.w - 6, p.y + 2);
  ctx.stroke();

  ctx.globalAlpha = 0.4;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(x + 8, p.y + p.h + 2, p.w - 16, 3, 2);
  ctx.fill();
  ctx.restore();
}

function drawBalls(ctx: CanvasRenderingContext2D, game: Game, theme: WorldTheme): void {
  const hot = game.overheat || (game.powerups.fire ?? 0) > 0;
  const glowColor = hot ? '#ff7a2f' : game.combo >= 4 ? '#ffe066' : theme.accent;
  for (const ball of game.balls) {
    ctx.save();
    ctx.globalAlpha = hot ? 0.6 : 0.4;
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = hot ? 4 : 2;
    ctx.beginPath();
    for (let i = 0; i < ball.trail.length; i += 1) {
      const point = ball.trail[i];
      if (i === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    const radius = ball.r * (hot ? 3.8 : 3);
    const glow = ctx.createRadialGradient(ball.x, ball.y, 1, ball.x, ball.y, radius);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(0.35, withAlpha(glowColor, 0.85));
    glow.addColorStop(1, withAlpha(glowColor, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();

    if (ball.perfect > 0) {
      ctx.globalAlpha = clamp(ball.perfect / 0.5, 0, 1);
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r + 8 + (1 - ball.perfect / 0.5) * 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawCapsules(ctx: CanvasRenderingContext2D, game: Game): void {
  for (const capsule of game.capsules) {
    ctx.save();
    ctx.translate(capsule.x, capsule.y);
    ctx.rotate(capsule.rot * 0.35);
    const color = capsuleColor(capsule.kind);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-capsule.w / 2, -capsule.h / 2, capsule.w, capsule.h, 8);
    ctx.fill();
    ctx.strokeStyle = withAlpha('#ffffff', 0.65);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = withAlpha('#ffffff', 0.4);
    ctx.beginPath();
    ctx.roundRect(-capsule.w / 2 + 3, -capsule.h / 2 + 2, capsule.w - 6, 3, 2);
    ctx.fill();
    ctx.fillStyle = '#071018';
    ctx.font = '900 10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(capsuleGlyph(capsule.kind), 0, 1);
    ctx.restore();
  }
}

function capsuleGlyph(kind: string): string {
  switch (kind) {
    case 'expand': return '宽';
    case 'laser': return '激';
    case 'magnet': return '磁';
    case 'slow': return '慢';
    case 'multi': return '分';
    case 'fire': return '火';
    case 'shield': return '盾';
    case 'life': return '命';
    default: return '?';
  }
}

function capsuleColor(kind: string): string {
  switch (kind) {
    case 'expand': return '#5de8ff';
    case 'laser': return '#ff5d7d';
    case 'magnet': return '#ffb03a';
    case 'slow': return '#8dff6a';
    case 'multi': return '#a78bfa';
    case 'fire': return '#ff7a2f';
    case 'shield': return '#61f3ff';
    case 'life': return '#ffe066';
    default: return '#c9d6e8';
  }
}

function drawBolts(ctx: CanvasRenderingContext2D, game: Game): void {
  ctx.save();
  ctx.fillStyle = '#ffd166';
  for (const bolt of game.bolts) {
    ctx.beginPath();
    ctx.roundRect(bolt.x - 2, bolt.y - 12, 4, 12, 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawOrbs(ctx: CanvasRenderingContext2D, game: Game): void {
  for (const orb of game.orbs) {
    ctx.save();
    const glow = ctx.createRadialGradient(orb.x, orb.y, 1, orb.x, orb.y, orb.r * 2);
    glow.addColorStop(0, '#ff9de2');
    glow.addColorStop(1, withAlpha('#ff9de2', 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.r * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff6ad5';
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawBoss(ctx: CanvasRenderingContext2D, game: Game): void {
  const boss = game.boss;
  if (!boss || !boss.alive) return;
  const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
  const core = ratio > 0.66 ? '#ff6ad5' : ratio > 0.33 ? '#ffa63a' : '#ff4d4d';
  const x = boss.x - boss.w / 2;
  const y = boss.y - boss.h / 2;
  ctx.save();

  const aura = ctx.createRadialGradient(boss.x, boss.y, 10, boss.x, boss.y, boss.w * 0.65);
  aura.addColorStop(0, withAlpha(core, 0.32));
  aura.addColorStop(0.55, withAlpha(core, 0.1));
  aura.addColorStop(1, withAlpha(core, 0));
  ctx.fillStyle = aura;
  ctx.fillRect(boss.x - boss.w, boss.y - boss.w / 2, boss.w * 2, boss.w);

  chamferRect(ctx, x, y, boss.w, boss.h, 20);
  const body = ctx.createLinearGradient(x, y, x, y + boss.h);
  body.addColorStop(0, mixColor(core, '#ffffff', 0.35));
  body.addColorStop(0.45, core);
  body.addColorStop(1, mixColor(core, '#120015', 0.55));
  ctx.fillStyle = body;
  ctx.fill();

  ctx.save();
  chamferRect(ctx, x, y, boss.w, boss.h, 20);
  ctx.clip();
  ctx.fillStyle = withAlpha('#ffffff', 0.16);
  ctx.beginPath();
  ctx.moveTo(x, y + 18);
  ctx.lineTo(x + boss.w, y + 6);
  ctx.lineTo(x + boss.w, y + 24);
  ctx.lineTo(x, y + 38);
  ctx.fill();
  ctx.fillStyle = withAlpha('#000000', 0.15);
  ctx.beginPath();
  ctx.moveTo(x, y + boss.h - 18);
  ctx.lineTo(x + boss.w, y + boss.h - 30);
  ctx.lineTo(x + boss.w, y + boss.h);
  ctx.lineTo(x, y + boss.h);
  ctx.fill();
  ctx.restore();

  chamferRect(ctx, x, y, boss.w, boss.h, 20);
  ctx.strokeStyle = withAlpha('#ffffff', 0.7);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = withAlpha(core, 0.8);
  ctx.lineWidth = 1;
  ctx.stroke();

  // 中央棱镜眼
  const eyeGlow = ctx.createRadialGradient(boss.x, boss.y, 2, boss.x, boss.y, 34);
  eyeGlow.addColorStop(0, '#ffffff');
  eyeGlow.addColorStop(0.35, withAlpha('#ffffff', 0.85));
  eyeGlow.addColorStop(0.6, withAlpha(core, 0.42));
  eyeGlow.addColorStop(1, withAlpha(core, 0));
  ctx.fillStyle = eyeGlow;
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, 8, 0, Math.PI * 2);
  ctx.fill();

  // 旋转的棱镜环
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.rotate(game.time * 0.45);
  ctx.strokeStyle = withAlpha('#ffffff', 0.26);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(0, 0, 48 + i * 9, i * 0.7, i * 0.7 + 1.5);
    ctx.stroke();
  }
  ctx.rotate(-game.time * 0.9);
  ctx.fillStyle = withAlpha(core, 0.85);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const r = 62;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a + 0.12) * (r + 7), Math.sin(a + 0.12) * (r + 7));
    ctx.lineTo(Math.cos(a - 0.12) * (r + 7), Math.sin(a - 0.12) * (r + 7));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  if (boss.telegraph > 0) {
    ctx.save();
    ctx.globalAlpha = 0.35 + Math.sin(game.worldTime * 30) * 0.2;
    ctx.strokeStyle = '#ff4d4d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(boss.x, boss.y + boss.h / 2, 16 + (1 - boss.telegraph / 0.5) * 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (boss.phaseFlash > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(boss.phaseFlash, 0, 1) * 0.7;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    chamferRect(ctx, x - 8, y - 8, boss.w + 16, boss.h + 16, 24);
    ctx.stroke();
    ctx.restore();
  }

  if (boss.flash > 0) {
    ctx.save();
    ctx.globalAlpha = boss.flash * 3;
    ctx.fillStyle = '#ffffff';
    chamferRect(ctx, x, y, boss.w, boss.h, 20);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, game: Game): void {
  for (const particle of game.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawFloats(ctx: CanvasRenderingContext2D, game: Game): void {
  for (const float of game.floats) {
    ctx.save();
    ctx.globalAlpha = clamp(float.life / float.maxLife, 0, 1);
    ctx.fillStyle = float.color;
    ctx.font = `700 ${float.size}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(float.text, float.x, float.y);
    ctx.restore();
  }
}

function drawAim(ctx: CanvasRenderingContext2D, game: Game): void {
  const ball = game.balls[0];
  if (!ball) return;
  const approaching = !ball.stuck && ball.dy > 0 && ball.y > game.H * 0.55;
  if (!ball.stuck && !approaching) return;
  const offset = clamp((ball.x - game.paddle.x) / (game.paddle.w / 2), -1, 1);
  const angle = offset * 1.05;
  const length = 230;
  const x2 = ball.x + Math.sin(angle) * length;
  const y2 = ball.y - Math.cos(angle) * length;
  ctx.save();
  ctx.globalAlpha = ball.stuck ? 0.5 : 0.22;
  ctx.strokeStyle = game.overheat ? '#ff7a2f' : '#ffe066';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = game.overheat ? '#ff7a2f' : '#ffe066';
  ctx.beginPath();
  ctx.arc(x2, y2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRings(ctx: CanvasRenderingContext2D, game: Game): void {
  for (const ring of game.rings) {
    ctx.save();
    ctx.globalAlpha = clamp(ring.life / ring.maxLife, 0, 1) * 0.85;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.width;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawDanger(ctx: CanvasRenderingContext2D, game: Game): void {
  if (game.phase !== 'playing' || game.danger <= 0.02) return;
  const intensity = game.danger;
  const pulse = 0.32 + Math.sin(game.worldTime * 9) * 0.18;
  ctx.save();

  const glow = ctx.createLinearGradient(0, game.H - 150, 0, game.H);
  glow.addColorStop(0, 'rgba(255, 80, 80, 0)');
  glow.addColorStop(1, `rgba(255, 50, 50, ${(intensity * pulse * 0.7).toFixed(3)})`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, game.H - 150, game.W, 150);

  if (intensity > 0.3) {
    ctx.globalAlpha = (intensity - 0.3) * 0.5;
    ctx.strokeStyle = '#ff5d5d';
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 12]);
    ctx.beginPath();
    ctx.moveTo(0, game.H * 0.55);
    ctx.lineTo(game.W, game.H * 0.55);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (intensity > 0.15) {
    ctx.globalAlpha = clamp(intensity, 0, 1);
    ctx.fillStyle = '#ff9a9a';
    ctx.font = '700 13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`时间 ×${game.timeScale.toFixed(2)}`, game.W / 2, game.H - 128);
  }
  ctx.restore();
}