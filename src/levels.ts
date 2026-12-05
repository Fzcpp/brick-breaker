import type { LevelDef, WorldTheme } from './types';
import { mulberry32 } from './util';

export const COLS = 13;
export const BRICK_W = 58;
export const BRICK_H = 22;
export const BRICK_GAP_X = 6;
export const BRICK_GAP_Y = 7;
export const GRID_LEFT = 67;
export const GRID_TOP = 138;

export const WORLD_THEMES: WorldTheme[] = [
  {
    id: 0,
    name: '霓虹港',
    en: 'NEON HARBOR',
    skyTop: '#030a14',
    skyBottom: '#071a27',
    accent: '#5de8ff',
    accent2: '#c8ff57',
    grid: '#2b6c86',
    shadow: '#04101a',
    glow: '#1e7fa0',
    caption: '潮湿的霓虹灯管，倒映在午夜的海面。',
    brick: ['#eef7ff', '#ffb03a', '#5de8ff', '#8dff6a', '#ff5d7d', '#7c9dff', '#ff6ad5', '#ffe066'],
  },
  {
    id: 1,
    name: '水晶洞窟',
    en: 'CRYSTAL CAVERN',
    skyTop: '#070417',
    skyBottom: '#17082d',
    accent: '#a78bfa',
    accent2: '#61f3ff',
    grid: '#5a3d8f',
    shadow: '#0a0517',
    glow: '#6d3eae',
    caption: '会呼吸的晶簇，把每一次撞击折成七种颜色。',
    brick: ['#f0ecff', '#ffb86b', '#6ff3ff', '#8dffc0', '#ff7a9c', '#9aa8ff', '#e08bff', '#ffe58a'],
  },
  {
    id: 2,
    name: '太阳熔炉',
    en: 'SOLAR FORGE',
    skyTop: '#120403',
    skyBottom: '#240b05',
    accent: '#ffb03a',
    accent2: '#ff6a3d',
    grid: '#8c4023',
    shadow: '#120504',
    glow: '#b6461c',
    caption: '炉心把金属烧成琥珀色，连空气都在发烫。',
    brick: ['#fff1da', '#ff9a3d', '#6ff3ff', '#d4ff5a', '#ff5d4d', '#8a9bff', '#ff6ad5', '#ffd166'],
  },
];

export const LEVELS: LevelDef[] = [
  {
    id: 0,
    world: 0,
    name: '霓虹序曲',
    code: '01',
    parTime: 50,
    speed: 1,
    hint: '移动挡板，把球弹向砖墙',
    rows: [
      '..333333333..',
      '...3333333...',
      '....33M33....',
      '.....2.2.....',
      '....2...2....',
    ],
  },
  {
    id: 1,
    world: 0,
    name: '港湾灯标',
    code: '02',
    parTime: 55,
    speed: 1.01,
    hint: '银色装甲砖需要多次击打',
    rows: [
      '......8......',
      '.....888.....',
      '....88888....',
      '..2.8SSS8.2..',
      '...2.....2...',
    ],
  },
  {
    id: 2,
    world: 0,
    name: '潮汐回廊',
    code: '03',
    parTime: 60,
    speed: 1.02,
    hint: '打砖块之间的连击会加分',
    rows: [
      '3.3.3.3.3.3.3',
      '2222222222222',
      '..SSS...SSS..',
      '..P.......P..',
      '..4.4...4.4..',
      '.44444.44444.',
    ],
    phase2: { motion: { rows: [1, 4], amp: 12, speed: 0.7 }, label: '潮汐倒转' },
  },
  {
    id: 3,
    world: 0,
    name: '霓虹穹顶',
    code: '04',
    parTime: 70,
    speed: 1.03,
    hint: '爆炸砖能炸开周围的砖块',
    rows: [
      '....77777....',
      '...7777777...',
      '..77TX7XT77..',
      '.77777777777.',
      '..SS.....SS..',
      '....V...V....',
    ],
    phase2: { armor: true, label: '穹顶加压' },
  },
  {
    id: 4,
    world: 1,
    name: '晶簇',
    code: '05',
    parTime: 65,
    speed: 1.04,
    hint: '护盾胶囊能救回一个球',
    rows: [
      '......T......',
      '..S..SSS..S..',
      '.SS.SSSSS.SS.',
      'SSSSSSSSSSSSS',
      '..6..6.6..6..',
      '...6.6.6.6...',
    ],
    phase2: { motion: { rows: [0, 2, 4], amp: 20, speed: 0.85 }, label: '晶簇共振' },
  },
  {
    id: 5,
    world: 1,
    name: '断层',
    code: '06',
    parTime: 70,
    speed: 1.05,
    hint: '金色砖不可摧毁，只能绕开',
    rows: [
      'GG..55555..GG',
      '.GG.5SSS5.GG.',
      '..GG5SXS5GG..',
      '...G55555G...',
      '..P.V...V.P..',
    ],
    phase2: { armor: true, label: '断层活化' },
  },
  {
    id: 6,
    world: 1,
    name: '回音室',
    code: '07',
    parTime: 75,
    speed: 1.06,
    hint: '分裂砖会放出两个额外小球',
    rows: [
      '..6.......6..',
      '..6..XXX..6..',
      '..6..TVS..6..',
      '..6..SSS..6..',
      '..6.......6..',
      '.666.....666.',
    ],
    phase2: { motion: { rows: [1, 3], amp: 16, speed: 1 }, label: '回声加速' },
  },
  {
    id: 7,
    world: 1,
    name: '棱镜花园',
    code: '08',
    parTime: 80,
    speed: 1.07,
    hint: '这一关的砖墙会左右移动',
    motion: { rows: [0, 4], amp: 18, speed: 0.8 },
    phase2: { motion: { rows: [0, 2, 4], amp: 24, speed: 1.1 }, armor: true, label: '棱镜折射' },
    rows: [
      '..7.7.7.7.7..',
      '.77777777777.',
      '..V.77777.V..',
      'S..SSSSSSS..S',
      '..4.4.4.4.4..',
      '....SSSSS....',
    ],
  },
  {
    id: 8,
    world: 2,
    name: '熔炉入口',
    code: '09',
    parTime: 80,
    speed: 1.08,
    hint: '激光胶囊可以穿透前排砖块',
    motion: { rows: [2], amp: 14, speed: 0.75 },
    rows: [
      'GG.........GG',
      'GG..5XX5..GG.',
      'GG.5555555.GG',
      '..P.S...S.P..',
      '..555555555..',
      '...S..V..S...',
    ],
    phase2: { armor: true, label: '熔炉升温' },
  },
  {
    id: 9,
    world: 2,
    name: '熔岩脉搏',
    code: '10',
    parTime: 85,
    speed: 1.09,
    hint: '火球会直接烧穿砖块',
    motion: { rows: [0, 4], amp: 16, speed: 0.9 },
    rows: [
      '..888T88888..',
      '.8SSS888SSS8.',
      '..8X88888X8..',
      '..8SSS8SSS8..',
      '..888888888..',
      'S...........S',
    ],
    phase2: { motion: { rows: [0, 2, 4], amp: 22, speed: 1.2 }, label: '熔岩喷发' },
  },
  {
    id: 10,
    world: 2,
    name: '日冕',
    code: '11',
    parTime: 90,
    speed: 1.1,
    hint: '连击越高，每一块砖的分越值钱',
    motion: { rows: [1, 5], amp: 12, speed: 1 },
    rows: [
      '..P...8...P..',
      '....8.8.8....',
      '..8.88888.8..',
      '.8SSSXXXSSS8.',
      '..8.88888.8..',
      '....8.8.8....',
      '......V......',
    ],
    phase2: { motion: { rows: [1, 3, 5], amp: 18, speed: 1.2 }, armor: true, label: '日冕爆发' },
  },
  {
    id: 11,
    world: 2,
    name: '棱镜核心',
    code: '12',
    parTime: 100,
    speed: 1.12,
    hint: '躲开等离子球，击破棱镜核心',
    boss: true,
    bossHp: 48,
    rows: [
      '.............',
      'G...........G',
      'G...........G',
      '.............',
      '.............',
      '.............',
    ],
  },
];

export const LEVEL_GROUPS = [
  { world: 0, title: '世界一', subtitle: '霓虹港', range: [0, 4] },
  { world: 1, title: '世界二', subtitle: '水晶洞窟', range: [4, 8] },
  { world: 2, title: '世界三', subtitle: '太阳熔炉', range: [8, 12] },
] as const;

export const ENDLESS_NAMES = [
  '噪声回廊',
  '失重码头',
  '碎光井',
  '逆流塔',
  '余烬环',
  '零号月台',
  '折叠海',
  '静默反应堆',
];

/** 构建时立刻暴露排版错误，避免一行多一个字导致整墙歪掉。 */
for (const level of LEVELS) {
  for (const [index, row] of level.rows.entries()) {
    if (row.length !== COLS) {
      throw new Error(`关卡 ${level.code} 第 ${index + 1} 行长度是 ${row.length}，应为 ${COLS}`);
    }
  }
}

export function worldOf(level: LevelDef): WorldTheme {
  return WORLD_THEMES[level.world] ?? WORLD_THEMES[0];
}

export function generateEndlessWave(wave: number, seed: number): LevelDef {
  const rng = mulberry32(seed + wave * 7919);
  const world = Math.floor((wave - 1) / 3) % WORLD_THEMES.length;
  const speed = 1 + Math.min(0.42, (wave - 1) * 0.022);
  const name = `第 ${wave} 波`;

  // 每五波是一场迷你核心战，给无尽模式一个节奏高点。
  if (wave % 5 === 0) {
    return {
      id: -1,
      world,
      name: `${name} · 迷你核心`,
      code: `WAVE ${wave}`,
      parTime: 70,
      speed,
      hint: '迷你核心 · 击破后继续前进',
      boss: true,
      bossHp: 18 + wave * 2,
      rows: [
        '.............',
        'G...........G',
        'G...........G',
        '.............',
        '.............',
        '.............',
      ],
    };
  }

  const rowCount = Math.min(7, 4 + Math.floor(wave / 3));
  const pattern = Math.floor(rng() * 4);
  const rows: string[] = [];

  for (let row = 0; row < rowCount; row += 1) {
    let line = '';
    for (let col = 0; col < COLS; col += 1) {
      const edge = col === 0 || col === COLS - 1 || row === 0 || row === rowCount - 1;
      let filled = false;
      if (pattern === 0) {
        filled = row % 2 === 0 ? rng() < 0.9 : rng() < 0.46;
      } else if (pattern === 1) {
        const distance = Math.abs(col - 6);
        filled = rng() < (distance >= 2 && distance <= 5 ? 0.82 : 0.24);
      } else if (pattern === 2) {
        filled = (col + row * 2) % 4 !== 0 && rng() < 0.78;
      } else {
        filled = edge ? rng() < 0.8 : rng() < 0.38;
      }
      if (!filled) {
        line += '.';
        continue;
      }
      const roll = rng();
      if (wave >= 3 && roll < 0.045) line += 'P';
      else if (wave >= 3 && roll < 0.09) line += 'T';
      else if (wave >= 2 && roll < 0.13) line += 'X';
      else if (wave >= 3 && roll < 0.18) line += 'V';
      else if (wave >= 2 && roll < 0.18 + Math.min(0.1, wave * 0.006)) line += 'S';
      else if (wave >= 4 && edge && roll < 0.94) line += 'G';
      else line += String(2 + Math.floor(rng() * 7));
    }
    rows.push(line);
  }

  // 神秘砖保证补给；传送门必须成对出现。
  if (rng() < 0.72) {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const row = Math.floor(rng() * rows.length);
      const col = Math.floor(rng() * COLS);
      if (rows[row]?.[col] && rows[row]![col] !== '.' && rows[row]![col] !== 'P') {
        rows[row] = `${rows[row]!.slice(0, col)}M${rows[row]!.slice(col + 1)}`;
        break;
      }
    }
  }

  const cells: Array<[number, number]> = [];
  for (let row = 0; row < rows.length; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const ch = rows[row]![col];
      if (ch && ch !== '.' && ch !== 'P') cells.push([row, col]);
    }
  }
  if (cells.length >= 2) {
    for (const [row, col] of [cells[0]!, cells[Math.floor(cells.length / 2)]!]) {
      rows[row] = `${rows[row]!.slice(0, col)}P${rows[row]!.slice(col + 1)}`;
    }
  }

  const theme = wave % 3;
  const phase2 = theme === 1
    ? {
      motion: {
        rows: [0, rowCount - 1],
        amp: 12 + Math.min(20, wave),
        speed: 0.8 + Math.min(0.5, wave * 0.02),
      },
      label: '重力扰动',
    }
    : theme === 2
      ? { armor: true, label: '核心过载' }
      : undefined;

  return {
    id: -1,
    world,
    name,
    code: `WAVE ${wave}`,
    parTime: 55 + rowCount * 4,
    speed,
    hint: ENDLESS_NAMES[(wave - 1) % ENDLESS_NAMES.length],
    phase2,
    motion: phase2?.motion,
    rows,
  };
}