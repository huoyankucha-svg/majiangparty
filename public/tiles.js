// 牌面绘制：全部使用内联 SVG 自绘，不依赖字体或图片资源
import { suitOf, rankOf, tileName } from '/shared/engine.js';

const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_GLYPHS = ['東', '南', '西', '北', '中', '發', '白'];
const GREEN = '#1f7258';
const RED = '#b63a2f';
const BLUE = '#265f88';
const INK = '#223d37';

function circle(x, y, r, color) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#0f2a25" stroke-opacity=".28" stroke-width=".7"/><circle cx="${x}" cy="${y}" r="${(r * 0.5).toFixed(2)}" fill="none" stroke="#fffdf5" stroke-opacity=".62" stroke-width="${Math.max(0.9, r * 0.2).toFixed(2)}"/>`;
}

function tongSVG(rank) {
  const P = {
    1: [[30, 42, 10.5, RED]],
    2: [[30, 25, 8.2, GREEN], [30, 59, 8.2, BLUE]],
    3: [[16, 19, 6.4, GREEN], [30, 42, 6.4, RED], [44, 65, 6.4, BLUE]],
    4: [[18, 24, 7.3, BLUE], [42, 24, 7.3, GREEN], [18, 60, 7.3, GREEN], [42, 60, 7.3, BLUE]],
    5: [[17, 22, 6.5, BLUE], [43, 22, 6.5, GREEN], [30, 42, 6.8, RED], [17, 62, 6.5, GREEN], [43, 62, 6.5, BLUE]],
    6: [[19, 18, 6.6, GREEN], [41, 18, 6.6, GREEN], [19, 42, 6.6, RED], [41, 42, 6.6, RED], [19, 66, 6.6, BLUE], [41, 66, 6.6, BLUE]],
    7: [[14, 20, 5.8, GREEN], [30, 17, 5.8, BLUE], [46, 20, 5.8, GREEN], [16, 45, 6.3, BLUE], [30, 43, 6.3, RED], [44, 45, 6.3, BLUE], [30, 67, 7.2, RED]],
    8: [[19, 13, 5.9, BLUE], [41, 13, 5.9, BLUE], [19, 33, 5.9, GREEN], [41, 33, 5.9, GREEN], [19, 53, 5.9, GREEN], [41, 53, 5.9, GREEN], [19, 73, 5.9, BLUE], [41, 73, 5.9, BLUE]],
    9: [[15, 17, 5.8, BLUE], [30, 17, 5.8, BLUE], [45, 17, 5.8, BLUE], [15, 42, 5.8, RED], [30, 42, 5.8, RED], [45, 42, 5.8, RED], [15, 67, 5.8, GREEN], [30, 67, 5.8, GREEN], [45, 67, 5.8, GREEN]],
  };
  return (P[rank] || []).map(([x, y, r, c]) => circle(x, y, r, c)).join('');
}

function stick(x, y, w, h, color) {
  const r = Math.min(w / 2, 4.2);
  const band = Math.min(h * 0.14, 3.2);
  return `<g transform="translate(${x} ${y})">
    <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${r}" fill="${color}" stroke="#0f2a25" stroke-opacity=".3" stroke-width=".6"/>
    <rect x="${-w / 2 + 0.5}" y="${-h / 2 + band}" width="${w - 1}" height="${band * 1.15}" rx="${Math.min(1.6, band / 2)}" fill="#fffdf5" fill-opacity=".5"/>
    <rect x="${-w / 2 + 0.5}" y="${h / 2 - band * 2.3}" width="${w - 1}" height="${band * 1.15}" rx="${Math.min(1.6, band / 2)}" fill="#fffdf5" fill-opacity=".42"/>
  </g>`;
}

function tiaoSVG(rank) {
  const G = GREEN, R = RED, B = BLUE;
  const rows = (ys, xs, w = 6.4, h = 14.5, colors = [G, B]) => {
    let s = '';
    ys.forEach((y, yi) => xs.forEach((x, xi) => {
      s += stick(x, y, w, h, colors[(xi + yi) % colors.length]);
    }));
    return s;
  };
  switch (rank) {
    case 1:
      return stick(30, 42, 10.5, 46, G) + `<circle cx="30" cy="21" r="3.2" fill="${RED}"/>`;
    case 2:
      return stick(20, 30, 7, 24, G) + stick(20, 58, 7, 24, G) + stick(40, 30, 7, 24, B) + stick(40, 58, 7, 24, B);
    case 3:
      return stick(30, 20, 7.4, 21, G) + stick(20, 56, 7.4, 24, B) + stick(40, 56, 7.4, 24, G);
    case 4:
      return stick(19, 24, 7, 24, G) + stick(41, 24, 7, 24, B) + stick(19, 60, 7, 24, B) + stick(41, 60, 7, 24, G);
    case 5:
      return stick(17, 21, 6.6, 22, G) + stick(43, 21, 6.6, 22, B) + stick(30, 42, 7, 22, R) + stick(17, 63, 6.6, 22, B) + stick(43, 63, 6.6, 22, G);
    case 6:
      return stick(20, 18, 6.8, 16.5, G) + stick(40, 18, 6.8, 16.5, G) + stick(20, 42, 6.8, 16.5, R) + stick(40, 42, 6.8, 16.5, R) + stick(20, 66, 6.8, 16.5, B) + stick(40, 66, 6.8, 16.5, B);
    case 7:
      return stick(30, 12, 7.6, 13.5, R) + stick(20, 32, 6.4, 15.5, G) + stick(40, 32, 6.4, 15.5, B) + stick(20, 53, 6.4, 15.5, B) + stick(40, 53, 6.4, 15.5, G) + stick(20, 72, 6.4, 13, G) + stick(40, 72, 6.4, 13, B);
    case 8:
      return rows([11, 31, 52, 72], [20, 40], 6.4, 13.5, [G, B]);
    case 9:
      return rows([16, 42, 68], [14, 30, 46], 6, 16, [G, G, G, B, R, B, B, B, B]);
    default:
      return '';
  }
}

const FACE_CACHE = new Map();

export function tileFaceHTML(tile) {
  const k = Number(tile);
  if (FACE_CACHE.has(k)) return FACE_CACHE.get(k);
  const svg = tileFaceHTMLRaw(k);
  if (k >= 0 && k < 34) FACE_CACHE.set(k, svg);
  return svg;
}

function tileFaceHTMLRaw(tile) {
  const suit = suitOf(tile);
  const rank = rankOf(tile);
  if (suit === 0) {
    const numSize = rank === 1 ? 34 : 31;
    return `<svg class="tile-svg" viewBox="0 0 60 84" role="img" aria-label="${tileName(tile)}">
      <text x="30" y="43" text-anchor="middle" font-family="'Noto Serif SC','Songti SC','SimSun',serif" font-weight="900" font-size="${numSize}" fill="${INK}">${CN_NUM[rank - 1]}</text>
      <text x="30" y="72" text-anchor="middle" font-family="'Noto Serif SC','Songti SC','SimSun',serif" font-weight="900" font-size="24" fill="${RED}">萬</text>
      <circle cx="51" cy="13" r="2" fill="${RED}" opacity=".72"/>
    </svg>`;
  }
  if (suit === 1) {
    return `<svg class="tile-svg" viewBox="0 0 60 84" role="img" aria-label="${tileName(tile)}">${tongSVG(rank)}</svg>`;
  }
  if (suit === 2) {
    return `<svg class="tile-svg" viewBox="0 0 60 84" role="img" aria-label="${tileName(tile)}">${tiaoSVG(rank)}</svg>`;
  }
  const glyph = HONOR_GLYPHS[rank - 1];
  if (rank === 7) {
    return `<svg class="tile-svg" viewBox="0 0 60 84" role="img" aria-label="${tileName(tile)}">
      <rect x="13" y="13" width="34" height="58" rx="3.5" fill="none" stroke="${BLUE}" stroke-width="3.2"/>
      <rect x="19.5" y="19.5" width="21" height="45" rx="1.5" fill="none" stroke="${BLUE}" stroke-width="1.5" opacity=".62"/>
      <path d="M25 28 H35 M25 56 H35" stroke="${BLUE}" stroke-width="1.4" opacity=".45" stroke-linecap="round"/>
    </svg>`;
  }
  const color = rank === 5 ? RED : rank === 6 ? GREEN : INK;
  return `<svg class="tile-svg" viewBox="0 0 60 84" role="img" aria-label="${tileName(tile)}">
    <text x="30" y="60" text-anchor="middle" font-family="'Noto Serif SC','Songti SC','KaiTi','SimSun',serif" font-weight="900" font-size="44" fill="${color}">${glyph}</text>
    <path d="M11 13 H21 M39 73 H49" stroke="${color}" stroke-width="1.6" stroke-linecap="round" opacity=".35"/>
  </svg>`;
}

export function renderTile(tile, { cls = '', title = '', attrs = '' } = {}) {
  return `<div class="tile tile-face ${cls}" ${attrs} title="${title || tileName(tile)}" aria-label="${tileName(tile)}">${tileFaceHTML(tile)}</div>`;
}

export function renderHandTile(tile, index, { cls = '', title = '', extra = '' } = {}) {
  return `<button type="button" class="tile tile-face hand-tile ${cls}" data-hand-index="${index}" data-tile="${tile}" title="${title || tileName(tile)}" aria-label="${tileName(tile)}，第${index + 1}张">${tileFaceHTML(tile)}${extra}</button>`;
}

const ZODIAC_KEYS = ['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'];
let backSeq = 0;
const BACK_CACHE = new Map();

export function renderBack(cls = '', zIdx) {
  const useCache = Number.isInteger(zIdx);
  const zi = useCache ? ((zIdx % 12) + 12) % 12 : backSeq++ % 12;
  const key = zi + '|' + cls;
  if (useCache && BACK_CACHE.has(key)) return BACK_CACHE.get(key);
  const html = `<div class="tile tile-back zodiac-back zb-${zi} ${cls}" aria-hidden="true"><span class="zb-plate"><img src="/assets/thumbs/${ZODIAC_KEYS[zi]}.png" alt="" draggable="false" decoding="async" onerror="this.onerror=null;this.src='/assets/zodiac/${ZODIAC_KEYS[zi]}.png'" /></span></div>`;
  if (useCache) BACK_CACHE.set(key, html);
  return html;
}

export function miniMeldsHTML(melds, extraCls = '') {
  return melds
    .map((m) => `<div class="meld-group ${extraCls}">${m.tiles.map((t) => renderTile(t, { cls: 'tile-mini' })).join('')}</div>`)
    .join('');
}