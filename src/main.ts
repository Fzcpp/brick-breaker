import { Game } from './game';
import { LEVELS, WORLD_THEMES } from './levels';
import { renderAttract, renderGame } from './visuals';
import { AudioEngine } from './audio';
import { clamp, formatScore, formatTime, readStorage, writeStorage } from './util';
import type { BrickKind, Difficulty, PowerKind, ScoreEntry, WorldTheme } from './types';

const SAVE_KEY = 'lowpoly-brick-breaker-v1';

interface SaveData {
  unlocked: number;
  stars: number[];
  bestLevels: number[];
  bestEndless: number;
  bestEndlessWave: number;
  bestDaily: number;
  muted: boolean;
  seenHelp: boolean;
  difficulty: Difficulty;
  achievements: string[];
  scores: { campaign: ScoreEntry[]; endless: ScoreEntry[]; daily: ScoreEntry[] };
}

const DEFAULT_SAVE: SaveData = {
  unlocked: 0,
  stars: [],
  bestLevels: [],
  bestEndless: 0,
  bestEndlessWave: 1,
  bestDaily: 0,
  muted: false,
  seenHelp: false,
  difficulty: 'normal',
  achievements: [],
  scores: { campaign: [], endless: [], daily: [] },
};

const ACHIEVEMENTS: Array<{ id: string; name: string; test: (ctx: AchieveContext) => boolean }> = [
  { id: 'first-clear', name: '首战告捷', test: (c) => c.cleared },
  { id: 'perfect', name: '精准控球', test: (c) => c.perfects >= 10 },
  { id: 'combo-6', name: '连击新手', test: (c) => c.maxCombo >= 6 },
  { id: 'combo-15', name: '连击大师', test: (c) => c.maxCombo >= 15 },
  { id: 'overheat', name: '过热状态', test: (c) => c.overheated },
  { id: 'three-star', name: '完美通关', test: (c) => c.stars >= 3 },
  { id: 'deathless', name: '一命通关', test: (c) => c.deathless },
  { id: 'portal', name: '时空穿梭', test: (c) => c.portals >= 5 },
  { id: 'bomb-chain', name: '连锁爆破', test: (c) => c.bombs >= 5 },
  { id: 'boss', name: '核心击破', test: (c) => c.bossKilled },
  { id: 'wave-10', name: '无尽十波', test: (c) => c.wave >= 10 },
  { id: 'daily', name: '每日挑战', test: (c) => c.daily },
];

interface AchieveContext {
  cleared: boolean;
  perfects: number;
  maxCombo: number;
  overheated: boolean;
  stars: number;
  deathless: boolean;
  portals: number;
  bombs: number;
  bossKilled: boolean;
  wave: number;
  daily: boolean;
}

const save: SaveData = { ...DEFAULT_SAVE, ...readStorage(SAVE_KEY, DEFAULT_SAVE) };
save.unlocked = clamp(save.unlocked, 0, LEVELS.length - 1);
save.stars = Array.from({ length: LEVELS.length }, (_, index) => save.stars[index] ?? 0);
save.bestLevels = Array.from({ length: LEVELS.length }, (_, index) => save.bestLevels[index] ?? 0);
const audio = new AudioEngine(Boolean(save.muted));

const $ = <T extends Element>(selector: string): T | null =>
  document.querySelector<T>(selector);

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
if (!canvas || !ctx) throw new Error('game canvas unavailable');

const game = new Game(ctx);
game.onEvent = handleGameEvent;

const screens = {
  title: $('#screen-title') as HTMLElement | null,
  level: $('#screen-level') as HTMLElement | null,
  help: $('#screen-help') as HTMLElement | null,
  pause: $('#screen-pause') as HTMLElement | null,
  clear: $('#screen-clear') as HTMLElement | null,
  over: $('#screen-over') as HTMLElement | null,
  victory: $('#screen-victory') as HTMLElement | null,
};

type ScreenName = keyof typeof screens;

const POWER_INFO: Record<PowerKind, { label: string; glyph: string; color: string }> = {
  expand: { label: '加宽', glyph: '宽', color: '#5de8ff' },
  laser: { label: '激光', glyph: '激', color: '#ff5d7d' },
  magnet: { label: '磁力', glyph: '磁', color: '#ffb03a' },
  slow: { label: '减速', glyph: '慢', color: '#8dff6a' },
  multi: { label: '多球', glyph: '分', color: '#a78bfa' },
  fire: { label: '火球', glyph: '火', color: '#ff7a2f' },
  shield: { label: '护盾', glyph: '盾', color: '#61f3ff' },
  life: { label: '生命', glyph: '命', color: '#ffe066' },
};

let currentScreen: ScreenName | null = 'title';
let helpReturn: ScreenName = 'title';
let gameStarted = false;
let toastTimer = 0;
let bannerTimer = 0;
const keys = new Set<string>();
let fireHeld = false;
let last = performance.now();
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let difficulty: Difficulty = save.difficulty;
let leaderTab: 'campaign' | 'endless' | 'daily' = 'campaign';
const session = { perfects: 0, portals: 0, bombs: 0, overheated: false, bossKilled: false };

function resetSession(): void {
  session.perfects = 0;
  session.portals = 0;
  session.bombs = 0;
  session.overheated = false;
  session.bossKilled = false;
}

function dailySeed(): number {
  const now = new Date();
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

function checkAchievements(context: AchieveContext): void {
  for (const entry of ACHIEVEMENTS) {
    if (save.achievements.includes(entry.id)) continue;
    if (!entry.test(context)) continue;
    save.achievements.push(entry.id);
    showToast(`成就解锁：${entry.name}`);
    audio.playExtraLife();
  }
  persist();
}

function recordScore(kind: 'campaign' | 'endless' | 'daily', stage: number): void {
  const list = save.scores[kind] ?? [];
  list.push({ score: game.score, stage, date: new Date().toISOString().slice(0, 10) });
  list.sort((a, b) => b.score - a.score);
  save.scores[kind] = list.slice(0, 5);
}

function showScreen(name: ScreenName): void {
  currentScreen = name;
  for (const [key, el] of Object.entries(screens)) {
    if (el) el.hidden = key !== name;
  }
}

function hideScreens(): void {
  currentScreen = null;
  for (const el of Object.values(screens)) {
    if (el) el.hidden = true;
  }
}

function showHud(visible: boolean): void {
  const hud = $('#hud') as HTMLElement | null;
  if (hud) hud.hidden = !visible;
  if (!visible) {
    const powerups = $('#powerup-bar') as HTMLElement | null;
    if (powerups) powerups.hidden = true;
    const skills = $('#skill-bar') as HTMLElement | null;
    if (skills) skills.hidden = true;
    const danger = $('#danger-badge') as HTMLElement | null;
    if (danger) danger.hidden = true;
  }
}

function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  canvas.height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function worldTransform(): { scale: number; ox: number; oy: number } {
  const scale = Math.min(canvas.clientWidth / game.W, canvas.clientHeight / game.H);
  return {
    scale,
    ox: (canvas.clientWidth - game.W * scale) / 2,
    oy: (canvas.clientHeight - game.H * scale) / 2,
  };
}

function paintBackdrop(theme: WorldTheme): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.clientHeight);
  gradient.addColorStop(0, theme.skyTop);
  gradient.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.clientWidth; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.clientHeight);
    ctx.stroke();
  }
  for (let y = 0; y < canvas.clientHeight; y += 56) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.clientWidth, y);
    ctx.stroke();
  }
  ctx.restore();
}

function renderGameFrame(): void {
  const { scale, ox, oy } = worldTransform();
  paintBackdrop(game.theme);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  if (!reduceMotion && game.shake > 0) {
    const power = game.shake * 14;
    ctx.translate((Math.random() * 2 - 1) * power, (Math.random() * 2 - 1) * power);
  }
  renderGame(ctx, game);
  ctx.restore();
}

function renderAttractFrame(time: number): void {
  const { scale, ox, oy } = worldTransform();
  paintBackdrop(WORLD_THEMES[0] ?? game.theme);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  renderAttract(ctx, game.W, game.H, time);
  ctx.restore();
}

function loop(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (gameStarted) {
    const dir = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
    if (dir !== 0 && !game.paused && currentScreen === null) {
      game.movePaddle(dir, dt * (keys.has('slow') ? 0.45 : 1));
    }
    if (fireHeld && !game.paused && currentScreen === null && game.phase === 'playing') {
      game.fireLaser();
    }
    game.update(dt);
    audio.update(dt);
    renderGameFrame();
    updateHud();
  } else {
    renderAttractFrame(now / 1000);
  }

  requestAnimationFrame(loop);
}

function updateHud(): void {
  const hud = game.getHud();

  const score = $('#hud-score');
  if (score) score.textContent = formatScore(hud.score);

  const level = $('#hud-level') as HTMLElement | null;
  if (level) {
    const stage = hud.stageLabel ? ` · ${hud.stageLabel}` : '';
    level.textContent = hud.mode === 'endless' || hud.mode === 'daily'
      ? `${hud.mode === 'daily' ? '每日挑战' : '无尽回廊'} · 第 ${hud.wave} 波`
      : `${WORLD_THEMES[game.level.world]?.name ?? ''} · ${hud.levelName}${stage}`;
  }

  const bestValue = hud.mode === 'endless'
    ? save.bestEndless
    : (save.bestLevels[game.levelIndex] ?? 0) + game.levelScoreStart;
  const best = $('#hud-best');
  if (best) best.textContent = formatScore(bestValue);

  const combo = $('#hud-combo') as HTMLElement | null;
  if (combo) {
    combo.hidden = hud.combo < 2;
    const count = combo.querySelector('b');
    if (count) count.textContent = String(hud.combo);
  }

  const lives = $('#hud-lives') as HTMLElement | null;
  if (lives) {
    const count = Math.max(0, hud.lives);
    if (lives.dataset.count !== String(count)) {
      lives.dataset.count = String(count);
      lives.innerHTML = '';
      for (let i = 0; i < count; i += 1) {
        const icon = document.createElement('span');
        icon.textContent = '♥';
        icon.setAttribute('aria-hidden', 'true');
        lives.append(icon);
      }
      lives.setAttribute('aria-label', `剩余 ${count} 条生命`);
    }
  }

  const bossWrap = $('#hud-boss-wrap') as HTMLElement | null;
  const bossFill = $('#hud-boss-fill') as HTMLElement | null;
  if (bossWrap && bossFill) {
    bossWrap.hidden = hud.bossHp == null;
    if (hud.bossHp != null) {
      const pct = clamp((hud.bossHp / Math.max(1, hud.bossMaxHp ?? 1)) * 100, 0, 100);
      bossFill.style.width = `${pct}%`;
    }
  }

  const bar = $('#powerup-bar') as HTMLElement | null;
  if (bar) {
    const entries = Object.entries(hud.powerups) as Array<[PowerKind, number]>;
    const signature = entries
      .map(([kind, left]) => `${kind}:${Math.ceil(left)}`)
      .join('|') + (hud.shield > 0 ? `|shield:${hud.shield}` : '');
    if (bar.dataset.signature !== signature) {
      bar.dataset.signature = signature;
      bar.innerHTML = '';
      for (const [kind, left] of entries) {
        const info = POWER_INFO[kind];
        if (!info) continue;
        const chip = document.createElement('span');
        chip.className = 'power-chip';
        chip.style.setProperty('--c', info.color);
        chip.innerHTML = `<i>${info.glyph}</i>${info.label}<b>${Math.ceil(left)}s</b>`;
        bar.append(chip);
      }
      if (hud.shield > 0) {
        const chip = document.createElement('span');
        chip.className = 'power-chip';
        chip.style.setProperty('--c', POWER_INFO.shield.color);
        chip.innerHTML = `<i>盾</i>护盾<b>×${hud.shield}</b>`;
        bar.append(chip);
      }
      bar.hidden = signature.length === 0;
    }
  }

  const dangerBadge = $('#danger-badge') as HTMLElement | null;
  if (dangerBadge) {
    dangerBadge.hidden = hud.danger < 0.12;
    const value = dangerBadge.querySelector('b');
    if (value) value.textContent = `×${hud.timeScale.toFixed(2)}`;
  }

  const overheat = $('#overheat-badge') as HTMLElement | null;
  if (overheat) overheat.hidden = !hud.overheat;

  const skillBar = $('#skill-bar') as HTMLElement | null;
  if (skillBar) {
    const signature = hud.inventory.join('|');
    if (skillBar.dataset.signature !== signature) {
      skillBar.dataset.signature = signature;
      const slots = skillBar.querySelectorAll<HTMLButtonElement>('.skill-slot');
      slots.forEach((slot, index) => {
        const kind = hud.inventory[index];
        const label = slot.querySelector('span');
        slot.classList.toggle('is-empty', !kind);
        slot.disabled = !kind;
        if (label) {
          label.textContent = kind ? POWER_INFO[kind]?.glyph ?? '?' : '·';
        }
        if (kind) slot.style.setProperty('--c', POWER_INFO[kind]?.color ?? '#fff');
        slot.setAttribute('aria-label', kind ? `${POWER_INFO[kind]?.label ?? '技能'}，按 ${index + 1} 释放` : '空技能槽');
      });
      skillBar.hidden = hud.inventory.length === 0;
    }
  }

  audio.setIntensity(hud.bossHp != null ? 2 : hud.overheat ? 2 : hud.combo >= 4 ? 1 : 0);
  audio.setDanger(hud.danger);

  const pauseScore = $('#pause-score');
  if (pauseScore) pauseScore.textContent = formatScore(hud.score);
}

function updateSoundUi(): void {
  const muted = audio.isMuted;
  for (const id of ['btn-mute']) {
    const button = $(`#${id}`) as HTMLButtonElement | null;
    if (!button) continue;
    button.classList.toggle('is-muted', muted);
    button.setAttribute('aria-pressed', String(!muted));
    button.setAttribute('aria-label', muted ? '打开音效' : '关闭音效');
  }
  for (const id of ['btn-sound-title', 'btn-pause-sound']) {
    const button = $(`#${id}`) as HTMLButtonElement | null;
    if (!button) continue;
    button.textContent = muted ? '音效：关' : '音效：开';
    button.setAttribute('aria-pressed', String(!muted));
  }
}

function updateTitle(): void {
  const stars = save.stars.reduce((sum, value) => sum + (value ?? 0), 0);
  const progress = $('#title-progress');
  if (progress) progress.textContent = `${stars} / ${LEVELS.length * 3} 星`;
  const note = $('#title-campaign-note');
  if (note) {
    if (save.unlocked >= LEVELS.length - 1 && (save.stars[LEVELS.length - 1] ?? 0) > 0) {
      note.textContent = '全部关卡已通关';
    } else if (save.unlocked > 0) {
      note.textContent = `已解锁 ${save.unlocked + 1} / ${LEVELS.length} 关`;
    } else {
      note.textContent = '从第一关开始';
    }
  }
  const endlessBest = $('#title-endless-best');
  if (endlessBest) endlessBest.textContent = formatScore(save.bestEndless);
  const dailyBest = $('#title-daily-best');
  if (dailyBest) dailyBest.textContent = formatScore(save.bestDaily);
  const achievements = $('#title-achievements');
  if (achievements) achievements.textContent = `${save.achievements.length} / ${ACHIEVEMENTS.length}`;

  document.querySelectorAll<HTMLButtonElement>('.diff-btn').forEach((button) => {
    const active = button.dataset.difficulty === difficulty;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function renderLeaderboard(): void {
  const box = $('#help-leaderboard');
  if (!box) return;
  box.innerHTML = '';
  const tabs = document.createElement('div');
  tabs.className = 'leader-tabs';
  const tabsDef: Array<[typeof leaderTab, string]> = [
    ['campaign', '闯关'],
    ['endless', '无尽'],
    ['daily', '每日'],
  ];
  for (const [key, label] of tabsDef) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.textContent = label;
    tab.classList.toggle('is-active', leaderTab === key);
    tab.addEventListener('click', () => {
      leaderTab = key;
      renderLeaderboard();
    });
    tabs.append(tab);
  }
  box.append(tabs);
  const list = save.scores[leaderTab] ?? [];
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'leader-row';
    empty.innerHTML = '<span>还没有记录</span><b>—</b>';
    box.append(empty);
    return;
  }
  list.forEach((entry, index) => {
    const row = document.createElement('div');
    row.className = 'leader-row';
    row.innerHTML = `<span>${String(index + 1).padStart(2, '0')} · ${leaderTab === 'campaign' ? `第 ${entry.stage + 1} 关` : `第 ${entry.stage} 波`}</span><b>${formatScore(entry.score)}</b>`;
    box.append(row);
  });
}

function renderAchievements(): void {
  const box = $('#help-achievements');
  if (!box) return;
  box.innerHTML = '';
  for (const entry of ACHIEVEMENTS) {
    const chip = document.createElement('span');
    chip.className = 'achievement-chip';
    if (save.achievements.includes(entry.id)) chip.classList.add('is-earned');
    chip.textContent = save.achievements.includes(entry.id) ? entry.name : '未解锁';
    box.append(chip);
  }
}

function persist(): void {
  save.muted = audio.isMuted;
  writeStorage(SAVE_KEY, save);
}

function showToast(message: string): void {
  const toast = $('#toast') as HTMLElement | null;
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  toast.style.animation = 'none';
  void toast.offsetWidth;
  toast.style.animation = '';
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 2200);
}

function showBanner(kicker: string, name: string): void {
  const banner = $('#level-banner') as HTMLElement | null;
  const world = $('#banner-world');
  const title = $('#banner-name');
  if (!banner || !world || !title) return;
  world.textContent = kicker;
  title.textContent = name;
  banner.hidden = false;
  banner.style.animation = 'none';
  void banner.offsetWidth;
  banner.style.animation = '';
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => {
    banner.hidden = true;
  }, 2600);
}

function buildLevelSelect(): void {
  const grid = $('#level-grid');
  if (!grid) return;
  grid.innerHTML = '';
  LEVELS.forEach((level, index) => {
    const unlocked = index <= save.unlocked;
    const stars = save.stars[index] ?? 0;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'level-card';
    if (level.boss || level.stages?.some((stage) => stage.boss)) button.classList.add('is-boss');
    if (!unlocked) button.classList.add('is-locked');
    button.disabled = !unlocked;
    button.innerHTML = `
      <span class="level-num">${String(index + 1).padStart(2, '0')}</span>
      <span class="level-name">${level.name}</span>
      <span class="level-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
    `;
    if (unlocked) {
      button.addEventListener('click', () => startCampaign(index));
    }
    grid.append(button);
  });
}

function startCampaign(index: number): void {
  resetSession();
  game.startCampaign(index, difficulty);
  game.setPaused(false);
  gameStarted = true;
  hideScreens();
  showHud(true);
  const theme = WORLD_THEMES[game.level.world] ?? WORLD_THEMES[0];
  const stage = game.stageLabel ? ` · ${game.stageLabel}` : '';
  showBanner(`${theme.name} · ${theme.en}`, `${String(index + 1).padStart(2, '0')} ${game.level.name}${stage}`);
  audio.ensure().then(() => {
    audio.setWorld(game.level.world);
    audio.startMusic(game.level.world);
  });
  audio.setPaused(false);
  updateHud();
  canvas.focus();
}

function startEndless(): void {
  resetSession();
  game.startEndless(20261205, difficulty);
  game.setPaused(false);
  gameStarted = true;
  hideScreens();
  showHud(true);
  showBanner('无尽回廊 · ENDLESS', `第 ${game.wave} 波`);
  audio.ensure().then(() => {
    audio.setWorld(game.level.world);
    audio.startMusic(game.level.world);
  });
  audio.setPaused(false);
  updateHud();
  canvas.focus();
}

function startDaily(): void {
  resetSession();
  game.startDaily(dailySeed(), difficulty);
  game.setPaused(false);
  gameStarted = true;
  hideScreens();
  showHud(true);
  showBanner('每日挑战 · DAILY', `${new Date().toISOString().slice(0, 10)} 固定种子`);
  audio.ensure().then(() => {
    audio.setWorld(game.level.world);
    audio.startMusic(game.level.world);
  });
  audio.setPaused(false);
  updateHud();
  canvas.focus();
}

function startLevelSelect(): void {
  gameStarted = false;
  game.setPaused(false);
  audio.stopMusic();
  showHud(false);
  buildLevelSelect();
  updateTitle();
  showScreen('level');
}

function returnToTitle(): void {
  gameStarted = false;
  game.setPaused(false);
  audio.stopMusic();
  showHud(false);
  hideScreens();
  updateTitle();
  showScreen('title');
  window.clearTimeout(bannerTimer);
  const banner = $('#level-banner') as HTMLElement | null;
  if (banner) banner.hidden = true;
}

function onLevelClear(): void {
  const stars = game.getStars();
  const index = game.levelIndex;
  const levelScore = Math.max(0, game.score - game.levelScoreStart);
  const oldBest = save.bestLevels[index] ?? 0;
  const isRecord = game.mode === 'campaign' && levelScore > oldBest;

  if (game.mode === 'campaign') {
    save.bestLevels[index] = Math.max(oldBest, levelScore);
    save.stars[index] = Math.max(save.stars[index] ?? 0, stars);
    save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length - 1, index + 1));
  } else if (game.mode === 'endless') {
    save.bestEndless = Math.max(save.bestEndless, game.score);
    save.bestEndlessWave = Math.max(save.bestEndlessWave, game.wave);
  } else {
    save.bestDaily = Math.max(save.bestDaily, game.score);
  }
  const scoreKind = game.mode === 'campaign' ? 'campaign' : game.mode === 'daily' ? 'daily' : 'endless';
  recordScore(scoreKind, game.mode === 'campaign' ? index : game.wave);
  checkAchievements({
    cleared: game.mode === 'campaign',
    perfects: session.perfects,
    maxCombo: game.maxCombo,
    overheated: session.overheated,
    stars,
    deathless: game.levelLivesLost === 0,
    portals: session.portals,
    bombs: session.bombs,
    bossKilled: session.bossKilled,
    wave: game.wave,
    daily: game.mode === 'daily',
  });
  persist();
  audio.playLevelClear();

  const screen = screens.clear;
  if (!screen) return;
  const title = screen.querySelector('#clear-title');
  const name = screen.querySelector('#clear-name');
  const score = screen.querySelector('#clear-score');
  const scoreLabel = screen.querySelector('#clear-score-label');
  const record = screen.querySelector('#clear-record') as HTMLElement | null;
  const starsRow = screen.querySelector('#clear-stars') as HTMLElement | null;
  const time = screen.querySelector('#clear-time');
  const combo = screen.querySelector('#clear-combo');
  const bricks = screen.querySelector('#clear-bricks');
  const next = screen.querySelector('#btn-next') as HTMLButtonElement | null;
  const retry = screen.querySelector('#btn-clear-retry');

  if (title) title.textContent = game.mode === 'endless' ? '波次清除' : '砖墙清除';
  if (name) {
    name.textContent = game.mode === 'endless'
      ? (game.level.hint ?? `第 ${game.wave} 波`)
      : `第 ${String(index + 1).padStart(2, '0')} 关 · ${game.level.name}`;
  }
  if (score) score.textContent = formatScore(game.mode === 'campaign' ? levelScore : game.score);
  if (scoreLabel) scoreLabel.textContent = game.mode === 'endless' ? '本波总分' : '本关得分';
  if (record) record.hidden = !isRecord;
  if (starsRow) {
    starsRow.hidden = game.mode === 'endless';
    const spans = starsRow.querySelectorAll('span');
    spans.forEach((span, i) => {
      span.classList.toggle('on', i < stars);
      span.textContent = i < stars ? '★' : '☆';
    });
  }
  if (time) time.textContent = formatTime(game.time);
  if (combo) combo.textContent = String(game.maxCombo);
  if (bricks) bricks.textContent = String(game.bricksBroken);
  if (next) {
    next.innerHTML = game.mode === 'endless'
      ? '下一波 <kbd>Enter</kbd>'
      : index >= LEVELS.length - 1
        ? '再次挑战 <kbd>Enter</kbd>'
        : '下一关 <kbd>Enter</kbd>';
  }
  if (retry) retry.textContent = game.mode === 'endless' ? '重新开始' : '重玩本关';

  showScreen('clear');
}

function onGameOver(): void {
  const oldBest = game.mode === 'endless' ? save.bestEndless : save.bestLevels[game.levelIndex] ?? 0;
  const isRecord = game.mode === 'endless' && game.score > oldBest;
  if (game.mode === 'endless') {
    save.bestEndless = Math.max(save.bestEndless, game.score);
    save.bestEndlessWave = Math.max(save.bestEndlessWave, game.wave);
  } else if (game.mode === 'daily') {
    save.bestDaily = Math.max(save.bestDaily, game.score);
  }
  const scoreKind = game.mode === 'campaign' ? 'campaign' : game.mode === 'daily' ? 'daily' : 'endless';
  recordScore(scoreKind, game.mode === 'campaign' ? game.levelIndex : game.wave);
  checkAchievements({
    cleared: false,
    perfects: session.perfects,
    maxCombo: game.maxCombo,
    overheated: session.overheated,
    stars: 0,
    deathless: false,
    portals: session.portals,
    bombs: session.bombs,
    bossKilled: session.bossKilled,
    wave: game.wave,
    daily: game.mode === 'daily',
  });
  persist();
  audio.playGameOver();

  const screen = screens.over;
  if (!screen) return;
  const reason = screen.querySelector('#over-reason');
  const score = screen.querySelector('#over-score');
  const record = screen.querySelector('#over-record') as HTMLElement | null;
  const best = screen.querySelector('#over-best');
  const stage = screen.querySelector('#over-stage');
  const combo = screen.querySelector('#over-combo');
  const bricks = screen.querySelector('#over-bricks');

  if (reason) {
    reason.textContent = game.mode === 'endless'
      ? `止步第 ${game.wave} 波`
      : `第 ${game.levelIndex + 1} 关 · 生命耗尽`;
  }
  if (score) score.textContent = formatScore(game.score);
  if (record) record.hidden = !isRecord;
  if (best) best.textContent = formatScore(game.mode === 'endless' ? save.bestEndless : oldBest);
  if (stage) stage.textContent = game.mode === 'endless' ? `第 ${game.wave} 波` : `第 ${game.levelIndex + 1} 关`;
  if (combo) combo.textContent = String(game.maxCombo);
  if (bricks) bricks.textContent = String(game.bricksBroken);

  showScreen('over');
}

function onVictory(): void {
  const stars = game.getStars();
  save.unlocked = LEVELS.length - 1;
  save.stars[LEVELS.length - 1] = Math.max(stars, save.stars[LEVELS.length - 1] ?? 0);
  save.bestLevels[LEVELS.length - 1] = Math.max(save.bestLevels[LEVELS.length - 1] ?? 0, game.score);
  checkAchievements({
    cleared: true,
    perfects: session.perfects,
    maxCombo: game.maxCombo,
    overheated: session.overheated,
    stars,
    deathless: game.levelLivesLost === 0,
    portals: session.portals,
    bombs: session.bombs,
    bossKilled: true,
    wave: game.wave,
    daily: false,
  });
  persist();
  audio.playVictory();

  const screen = screens.victory;
  if (!screen) return;
  const score = screen.querySelector('#victory-score');
  const time = screen.querySelector('#victory-time');
  const combo = screen.querySelector('#victory-combo');
  const bricks = screen.querySelector('#victory-bricks');
  if (score) score.textContent = formatScore(game.score);
  if (time) time.textContent = formatTime(game.runTime);
  if (combo) combo.textContent = String(game.maxCombo);
  if (bricks) bricks.textContent = String(game.bricksBroken);

  showScreen('victory');
}

function handleGameEvent(event: { type: string; [key: string]: unknown }): void {
  switch (event.type) {
    case 'paddle':
      audio.playPaddle();
      break;
    case 'wall':
      audio.playWall();
      break;
    case 'brick':
      audio.playBrick(Number(event.combo ?? 0), Number(event.hp ?? 0), event.kind as BrickKind);
      break;
    case 'destroy':
      if (event.kind === 'bomb') session.bombs += 1;
      audio.playDestroy(event.kind as BrickKind, Number(event.combo ?? 0));
      break;
    case 'launch':
      audio.playLaunch();
      break;
    case 'laser':
      audio.playLaser();
      break;
    case 'explosion':
      audio.playExplosion();
      break;
    case 'bossHit':
      audio.playBossHit();
      break;
    case 'bossDie':
      session.bossKilled = true;
      audio.playBossDie();
      break;
    case 'orb':
      audio.playOrb();
      break;
    case 'shield':
      audio.playShield();
      showToast('护盾抵消了一次漏球');
      break;
    case 'powerup': {
      const kind = event.kind as PowerKind;
      audio.playPowerup(kind);
      const info = POWER_INFO[kind];
      showToast(info ? `${info.label} · 已生效` : '胶囊已生效');
      break;
    }
    case 'extraLife':
      audio.playExtraLife();
      showToast('额外生命 +1');
      break;
    case 'perfect':
      session.perfects += 1;
      audio.playPerfect();
      break;
    case 'portal':
      session.portals += 1;
      audio.playUi();
      break;
    case 'combo':
      audio.playCombo(Number(event.combo ?? 0));
      break;
    case 'stage': {
      const index = Number(event.index ?? 0);
      const total = Number(event.total ?? 1);
      audio.playPhase2();
      showBanner('阶段推进', `${index + 1} / ${total} · ${String(event.label ?? '')}`);
      showToast(`进入阶段 ${index + 1} / ${total}：${String(event.label ?? '')}`);
      updateHud();
      break;
    }
    case 'overheat': {
      const active = Boolean(event.active);
      session.overheated = session.overheated || active;
      audio.playOverheat(active);
      showToast(active ? '过热！双倍得分' : '连击中断');
      break;
    }
    case 'phase2':
      audio.playPhase2();
      showBanner('关卡变化', String(event.label ?? '第二阶段'));
      break;
    case 'bossPhase':
      audio.playBossPhase();
      showToast(`核心进入第 ${Number(event.phase) + 1} 阶段`);
      break;
    case 'stored': {
      const kind = event.kind as PowerKind;
      audio.playUi();
      showToast(`${POWER_INFO[kind]?.label ?? '胶囊'} 已存入技能槽`);
      break;
    }
    case 'loseLife':
      audio.playLoseLife();
      showToast(Number(event.lives) > 0 ? `还剩 ${event.lives} 条命` : '最后一条命也漏掉了');
      break;
    case 'levelClear':
      onLevelClear();
      break;
    case 'gameOver':
      onGameOver();
      break;
    case 'victory':
      onVictory();
      break;
  }
  updateSoundUi();
}

function nextStage(): void {
  if (game.mode === 'campaign') {
    if (game.levelIndex >= LEVELS.length - 1) {
      restartGame();
      return;
    }
    game.nextLevel();
    const theme = WORLD_THEMES[game.level.world] ?? WORLD_THEMES[0];
    const stage = game.stageLabel ? ` · ${game.stageLabel}` : '';
    showBanner(`${theme.name} · ${theme.en}`, `${String(game.levelIndex + 1).padStart(2, '0')} ${game.level.name}${stage}`);
    audio.setWorld(game.level.world);
  } else {
    game.nextWave();
    showBanner('无尽回廊 · ENDLESS', `第 ${game.wave} 波`);
    audio.setWorld(game.level.world);
  }
  gameStarted = true;
  hideScreens();
  showHud(true);
  updateHud();
}

function restartGame(): void {
  resetSession();
  game.restart();
  game.setPaused(false);
  gameStarted = true;
  hideScreens();
  showHud(true);
  const theme = WORLD_THEMES[game.level.world] ?? WORLD_THEMES[0];
  const stage = game.stageLabel ? ` · ${game.stageLabel}` : '';
  showBanner(
    game.mode === 'endless' ? '无尽回廊 · ENDLESS' : `${theme.name} · ${theme.en}`,
    game.mode === 'endless' ? `第 ${game.wave} 波` : `${String(game.levelIndex + 1).padStart(2, '0')} ${game.level.name}${stage}`,
  );
  audio.ensure().then(() => {
    audio.setWorld(game.level.world);
    audio.startMusic(game.level.world);
  });
  audio.setPaused(false);
  updateHud();
  canvas.focus();
}

function pauseGame(): void {
  if (!gameStarted || currentScreen !== null) return;
  game.setPaused(true);
  audio.setPaused(true);
  const level = $('#pause-level');
  const score = $('#pause-score');
  if (level) level.textContent = game.mode === 'endless' ? `无尽回廊 · 第 ${game.wave} 波` : `${game.level.name}`;
  if (score) score.textContent = formatScore(game.score);
  showScreen('pause');
}

function resumeGame(): void {
  game.setPaused(false);
  audio.setPaused(false);
  hideScreens();
  canvas.focus();
}

function togglePause(): void {
  if (currentScreen === 'pause') {
    resumeGame();
  } else if (currentScreen === null) {
    pauseGame();
  }
}

function openHelp(returnTo: ScreenName): void {
  helpReturn = returnTo;
  if (gameStarted && currentScreen === null) {
    game.setPaused(true);
    audio.setPaused(true);
  }
  renderLeaderboard();
  renderAchievements();
  showScreen('help');
}

function closeHelp(): void {
  showScreen(helpReturn);
  if (helpReturn === 'title' || helpReturn === 'level') {
    gameStarted = false;
  }
}

function toggleSound(): void {
  audio.setMuted(!audio.isMuted);
  persist();
  updateSoundUi();
}

function exitGame(): void {
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'lowpoly:exit' }, '*');
  } else {
    showToast('请从游戏厅进入，使用游戏厅顶栏返回');
  }
}

function launchOrFire(): void {
  if (!gameStarted || currentScreen !== null) return;
  const hasStuckBall = game.balls.some((ball) => ball.stuck);
  if (game.phase === 'ready' || hasStuckBall) {
    game.launch();
    return;
  }
  if (game.phase === 'playing' && (game.getHud().powerups.laser ?? 0) > 0) {
    game.fireLaser();
  }
}

$('#btn-campaign')?.addEventListener('click', () => {
  audio.playUi();
  startLevelSelect();
});
$('#btn-endless')?.addEventListener('click', () => {
  audio.playUi();
  startEndless();
});
$('#btn-daily')?.addEventListener('click', () => {
  audio.playUi();
  startDaily();
});
document.querySelectorAll<HTMLButtonElement>('.diff-btn').forEach((button) => {
  button.addEventListener('click', () => {
    const chosen = button.dataset.difficulty as Difficulty | undefined;
    if (!chosen) return;
    difficulty = chosen;
    save.difficulty = difficulty;
    persist();
    updateTitle();
    audio.playUi();
  });
});
document.querySelectorAll<HTMLButtonElement>('.skill-slot').forEach((slot) => {
  slot.addEventListener('click', () => {
    if (!gameStarted || currentScreen !== null) return;
    const index = Number(slot.dataset.slot ?? '0');
    game.useSlot(index);
    updateHud();
  });
});
$('#btn-help')?.addEventListener('click', () => openHelp('title'));
$('#btn-level-help')?.addEventListener('click', () => openHelp('level'));
$('#btn-pause-help')?.addEventListener('click', () => openHelp('pause'));
$('#btn-help-back')?.addEventListener('click', () => closeHelp());
$('#btn-back')?.addEventListener('click', () => {
  audio.playUi();
  returnToTitle();
});
$('#btn-pause')?.addEventListener('click', () => togglePause());
$('#btn-resume')?.addEventListener('click', () => resumeGame());
$('#btn-restart-pause')?.addEventListener('click', () => restartGame());
$('#btn-clear-retry')?.addEventListener('click', () => restartGame());
$('#btn-retry')?.addEventListener('click', () => restartGame());
$('#btn-victory-again')?.addEventListener('click', () => restartGame());
$('#btn-next')?.addEventListener('click', () => nextStage());
$('#btn-clear-levels')?.addEventListener('click', () => startLevelSelect());
$('#btn-over-levels')?.addEventListener('click', () => startLevelSelect());
$('#btn-victory-levels')?.addEventListener('click', () => startLevelSelect());
$('#btn-clear-menu')?.addEventListener('click', () => returnToTitle());
$('#btn-over-menu')?.addEventListener('click', () => returnToTitle());
$('#btn-victory-menu')?.addEventListener('click', () => returnToTitle());
$('#btn-mute')?.addEventListener('click', () => toggleSound());
$('#btn-sound-title')?.addEventListener('click', () => toggleSound());
$('#btn-pause-sound')?.addEventListener('click', () => toggleSound());
$('#btn-pause-levels')?.addEventListener('click', () => startLevelSelect());
$('#btn-exit')?.addEventListener('click', () => exitGame());
$('#btn-pause-exit')?.addEventListener('click', () => exitGame());

canvas.addEventListener('pointermove', (event) => {
  if (!gameStarted || game.paused || currentScreen !== null) return;
  const rect = canvas.getBoundingClientRect();
  const { scale, ox } = worldTransform();
  const x = (event.clientX - rect.left - ox) / scale;
  game.setPaddle(x);
});

canvas.addEventListener('pointerdown', (event) => {
  if (!gameStarted || currentScreen !== null) return;
  audio.ensure();
  event.preventDefault();
  fireHeld = true;
  launchOrFire();
});

window.addEventListener('pointerup', () => {
  fireHeld = false;
});
window.addEventListener('pointercancel', () => {
  fireHeld = false;
});

window.addEventListener('keydown', (event) => {
  const key = event.key;
  if (key === 'Escape' || key === 'p' || key === 'P') {
    event.preventDefault();
    if (currentScreen === 'help') {
      closeHelp();
      return;
    }
    if (currentScreen === 'level') {
      returnToTitle();
      return;
    }
    if (currentScreen === 'pause') {
      resumeGame();
      return;
    }
    if (currentScreen === null) pauseGame();
    return;
  }

  if (!gameStarted) return;
  if (currentScreen === null && (key === '1' || key === '2' || key === '3')) {
    event.preventDefault();
    game.useSlot(Number(key) - 1);
    updateHud();
    return;
  }
  if (event.code === 'ArrowLeft' || key === 'a' || key === 'A') {
    event.preventDefault();
    keys.add('left');
  } else if (event.code === 'ArrowRight' || key === 'd' || key === 'D') {
    event.preventDefault();
    keys.add('right');
  } else if (key === 'Shift') {
    keys.add('slow');
  }

  if (currentScreen === 'clear' || currentScreen === 'over') {
    if (key === 'Enter') {
      event.preventDefault();
      if (currentScreen === 'clear') nextStage();
      else restartGame();
      return;
    }
    if (key === 'r' || key === 'R') {
      event.preventDefault();
      restartGame();
      return;
    }
  }
  if (currentScreen === 'victory' && key === 'Enter') {
    event.preventDefault();
    restartGame();
    return;
  }

  if (currentScreen !== null) return;
  if (key === ' ' || key === 'Enter') {
    event.preventDefault();
    fireHeld = true;
    launchOrFire();
  }
  if (key === 'm' || key === 'M') toggleSound();
});

window.addEventListener('keyup', (event) => {
  const key = event.key;
  if (event.code === 'ArrowLeft' || key === 'a' || key === 'A') keys.delete('left');
  if (event.code === 'ArrowRight' || key === 'd' || key === 'D') keys.delete('right');
  if (key === 'Shift') keys.delete('slow');
  if (key === ' ' || key === 'Enter') fireHeld = false;
});

window.addEventListener('resize', resize);
window.addEventListener('blur', () => {
  if (gameStarted && currentScreen === null) pauseGame();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && gameStarted && currentScreen === null) pauseGame();
});

resize();
updateSoundUi();
updateTitle();
renderLeaderboard();
renderAchievements();
showScreen('title');
requestAnimationFrame(loop);

if (window.parent !== window) {
  window.parent.postMessage({ type: 'lowpoly:ready' }, '*');
}

(window as unknown as { __brickBreaker: unknown }).__brickBreaker = {
  game,
  audio,
  startCampaign,
  startEndless,
  startDaily,
  startLevelSelect,
  restartGame,
  nextStage,
  pauseGame,
  resumeGame,
  returnToTitle,
  showScreen,
  winLevel: () => game.destroyAllBricks(),
  killBoss: () => game.killBoss(),
  state: () => game.debugState,
};