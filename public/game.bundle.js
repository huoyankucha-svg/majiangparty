(function(){
"use strict";

// ===== shared/engine.js =====
// 竹间雀局 · 共享规则引擎（浏览器与服务端共用，无任何平台依赖）
// 牌编号：0-8 万，9-17 筒，18-26 条，27-33 字（东南西北中发白）

const SUITS = ['m', 'p', 's', 'z'];
const SUIT_LABELS = ['万', '筒', '条', '字'];
const HONOR_NAMES = ['东', '南', '西', '北', '中', '发', '白'];
const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

const MODE_META = {
  xuezhan: {
    name: '血战到底',
    badge: '川麻经典',
    sub: '三家胡完，才算收场',
    desc: '108 张万筒条，开局定缺、缺门不能胡。不吃牌，可碰可杠；有人胡牌后退场，其余玩家继续血战，直到三家胡牌或牌墙摸完。',
    tags: ['定缺', '一炮多响', '血战不退'],
    maxFan: 8,
  },
  huansan: {
    name: '换三张 · 血战',
    badge: '川麻进阶',
    sub: '先换三张，再定缺血战',
    desc: '在血战到底基础上，开局每人选出三张同花色的牌，随机按同向、反向或对家交换，再定缺开打，牌型更顺、节奏更快。',
    tags: ['换三张', '定缺', '一炮多响'],
    maxFan: 8,
  },
  xueliu: {
    name: '血流成河',
    badge: '川麻连胡',
    sub: '胡了不下桌，还能继续胡',
    desc: '定缺开打，胡牌后不退出牌局：点炮胡后牌局继续，自摸胡后打出一张继续打，同一局可以反复胡牌、反复计分，直到牌墙摸完。',
    tags: ['定缺', '连胡不止', '牌墙摸完'],
    maxFan: 8,
  },
  tuidao: {
    name: '经典推倒胡',
    badge: '新手友好',
    sub: '136 张含风牌，吃碰杠胡',
    desc: '加入东南西北中发白的经典玩法，可以吃上家、碰、杠。谁先胡牌谁结束本局，风牌与门清都能加番，最适合刚接触麻将的朋友。',
    tags: ['可吃牌', '含风牌', '一门先胡'],
    maxFan: 8,
  },
  tiaowen: {
    name: '词条乱斗',
    badge: '派对整活',
    sub: '每人抽一张专属规则，整小局必须遵守',
    desc: '136 张含字牌，开局每人随机抽取一张卡通词条卡（八类百余条线上判定规则），本小局出牌、吃碰杠、胡牌都必须遵守自己的词条。词条全桌公开，胡牌后暂退场，支持多人先后胡牌。',
    tags: ['专属词条', '全桌公开', '百余种规则'],
    maxFan: 8,
  },
};

function isSichuan(mode) {
  return mode === 'xuezhan' || mode === 'huansan' || mode === 'xueliu';
}

function isBloodFlow(mode) {
  return mode === 'xueliu';
}

function tileCode(t) {
  if (t < 27) return SUITS[Math.floor(t / 9)] + (t % 9 + 1);
  return 'z' + (t - 26);
}

function tileName(t) {
  if (t < 27) return CN_NUMS[t % 9] + SUIT_LABELS[Math.floor(t / 9)];
  return HONOR_NAMES[t - 27];
}

function suitOf(t) {
  return t < 27 ? Math.floor(t / 9) : 3;
}

function rankOf(t) {
  return t < 27 ? t % 9 + 1 : t - 26;
}

function sortTiles(tiles) {
  return [...tiles].sort((a, b) => a - b);
}

function buildWall(mode = 'xuezhan', rng = Math.random) {
  const kinds = isSichuan(mode) ? 27 : 34;
  const wall = [];
  for (let t = 0; t < kinds; t++) {
    for (let k = 0; k < 4; k++) wall.push(t);
  }
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }
  return wall;
}

function countTileKinds(tiles) {
  const counts = new Array(34).fill(0);
  for (const t of tiles) counts[t]++;
  return counts;
}

function hasSuit(tiles, suit) {
  for (const t of tiles) if (t < 27 && Math.floor(t / 9) === suit) return true;
  return false;
}

function hasDingque(tiles, dingque) {
  if (dingque === null || dingque === undefined || dingque < 0) return false;
  return hasSuit(tiles, dingque);
}

function totalCount(counts) {
  let n = 0;
  for (const c of counts) n += c;
  return n;
}

function canFormMelds(counts, needed) {
  if (needed === 0) return totalCount(counts) === 0;
  let first = -1;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) {
      first = i;
      break;
    }
  }
  if (first < 0) return false;
  // 刻子
  if (counts[first] >= 3) {
    counts[first] -= 3;
    const ok = canFormMelds(counts, needed - 1);
    counts[first] += 3;
    if (ok) return true;
  }
  // 顺子
  if (first < 27 && first % 9 <= 6 && counts[first + 1] > 0 && counts[first + 2] > 0) {
    counts[first]--;
    counts[first + 1]--;
    counts[first + 2]--;
    const ok = canFormMelds(counts, needed - 1);
    counts[first]++;
    counts[first + 1]++;
    counts[first + 2]++;
    if (ok) return true;
  }
  return false;
}

function isRegularCounts(counts, needed) {
  if (needed < 0 || totalCount(counts) !== needed * 3 + 2) return false;
  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      const ok = canFormMelds(counts, needed);
      counts[i] += 2;
      if (ok) return true;
    }
  }
  return false;
}

function isAllTripletsCounts(counts, needed) {
  if (needed < 0 || totalCount(counts) !== needed * 3 + 2) return false;
  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      let ok = true;
      for (let j = 0; j < 34; j++) {
        if (counts[j] % 3 !== 0) {
          ok = false;
          break;
        }
      }
      counts[i] += 2;
      if (ok) return true;
    }
  }
  return false;
}

function isSevenPairsCounts(counts) {
  if (totalCount(counts) !== 14) return false;
  for (const c of counts) if (c !== 0 && c !== 2 && c !== 4) return false;
  return true;
}

// 只判断牌型是否成胡（不检查定缺）
function isWinningShape(tiles, melds = []) {
  const needed = 4 - melds.length;
  if (needed < 0) return false;
  const counts = countTileKinds(tiles);
  const len = tiles.length;
  if (len === needed * 3 + 2 && isRegularCounts(counts, needed)) return true;
  if (melds.length === 0 && len === 14 && isSevenPairsCounts(counts)) return true;
  return false;
}

function canWinHand(tiles, melds = [], { mode = 'xuezhan', dingque = null } = {}) {
  if (isSichuan(mode) && hasDingque(tiles, dingque)) return false;
  return isWinningShape(tiles, melds);
}

function analyzeWin(tiles, melds = []) {
  const needed = 4 - melds.length;
  if (needed < 0) return null;
  const counts = countTileKinds(tiles);
  const len = tiles.length;
  const regular = len === needed * 3 + 2 && isRegularCounts(counts, needed);
  const sevenPairs = melds.length === 0 && len === 14 && isSevenPairsCounts(counts);
  if (!regular && !sevenPairs) return null;
  const noChi = melds.every((m) => m.type !== 'chi');
  const allTriplets = regular && noChi && isAllTripletsCounts(counts, needed);
  const dragonSeven = sevenPairs && counts.some((c) => c === 4);
  return { regular, sevenPairs, allTriplets, dragonSeven };
}

function suitProfile(tiles, melds) {
  const suited = new Set();
  let hasHonor = false;
  let total = 0;
  for (const t of tiles) {
    total++;
    if (t < 27) suited.add(Math.floor(t / 9));
    else hasHonor = true;
  }
  for (const m of melds) {
    for (const t of m.tiles) {
      total++;
      if (t < 27) suited.add(Math.floor(t / 9));
      else hasHonor = true;
    }
  }
  return {
    allSameSuit: total > 0 && suited.size === 1 && !hasHonor,
    oneSuitWithHonor: suited.size === 1 && hasHonor,
    allHonors: total > 0 && suited.size === 0 && hasHonor,
  };
}

function mergePatterns(patterns) {
  const out = [];
  const map = new Map();
  for (const p of patterns) {
    if (!p || !(p.fan > 0)) continue;
    if (map.has(p.name)) {
      map.get(p.name).fan += p.fan;
    } else {
      const item = { name: p.name, fan: p.fan };
      map.set(p.name, item);
      out.push(item);
    }
  }
  return out;
}

function buildCandidate(kind, { tiles, melds, mode, dingque, flags, info, maxFan }) {
  const profile = suitProfile(tiles, melds);
  const patterns = [];
  const isClassic = mode === 'tuidao' || mode === 'tiaowen';

  if (kind === 'seven') {
    if (isClassic) {
      if (profile.allHonors) patterns.push({ name: '字一色七对', fan: 12 });
      else if (profile.allSameSuit) patterns.push({ name: '清七对', fan: 8 });
      else if (profile.oneSuitWithHonor) patterns.push({ name: '混七对', fan: 6 });
      else patterns.push({ name: '七对', fan: 4 });
      if (info.dragonSeven) patterns.push({ name: '龙七对', fan: 4 });
    } else {
      if (profile.allSameSuit) {
        patterns.push(info.dragonSeven ? { name: '清龙七对', fan: 12 } : { name: '清七对', fan: 8 });
      } else if (info.dragonSeven) {
        patterns.push({ name: '龙七对', fan: 8 });
      } else {
        patterns.push({ name: '七对', fan: 4 });
      }
    }
  } else {
    let hasBase = false;
    if (isClassic) {
      if (profile.allHonors) {
        patterns.push({ name: '字一色', fan: 8 });
        hasBase = true;
      } else if (profile.allSameSuit) {
        patterns.push({ name: '清一色', fan: 4 });
        hasBase = true;
      } else if (profile.oneSuitWithHonor) {
        patterns.push({ name: '混一色', fan: 2 });
        hasBase = true;
      }
      if (info.allTriplets) {
        patterns.push({ name: '对对胡', fan: 2 });
        hasBase = true;
      }
      if (!hasBase) patterns.push({ name: '平胡', fan: 1 });
    } else {
      if (profile.allSameSuit) {
        patterns.push({ name: '清一色', fan: 4 });
        hasBase = true;
      }
      if (info.allTriplets) {
        const isJinGouDiao = melds.length === 4 && tiles.length === 2 && tiles[0] === tiles[1];
        if (isJinGouDiao) patterns.push({ name: '金钩钓', fan: 4 });
        else patterns.push({ name: '对对胡', fan: 2 });
        hasBase = true;
      }
      if (!hasBase) patterns.push({ name: '平胡', fan: 1 });
      // 根：四张相同的牌（含杠），七对系列已由龙七对计算，不再重复加根
      const counts = countTileKinds(tiles);
      for (const m of melds) for (const t of m.tiles) counts[t]++;
      let roots = 0;
      for (const c of counts) if (c === 4) roots++;
      if (roots > 0) patterns.push({ name: '根', fan: roots });
    }
  }

  const bonus = [];
  if (flags.selfDraw) bonus.push({ name: '自摸', fan: 1 });
  if (flags.gangFlower) bonus.push({ name: '杠上开花', fan: 1 });
  if (flags.gangPao) bonus.push({ name: '杠上炮', fan: 1 });
  if (flags.robKong) bonus.push({ name: '抢杠胡', fan: 1 });
  if (flags.haidi) bonus.push({ name: '海底捞月', fan: 1 });
  if (flags.tianhu) bonus.push({ name: '天胡', fan: 8 });
  if (isClassic && flags.menqing && kind !== 'seven') bonus.push({ name: '门清', fan: 1 });

  const merged = mergePatterns([...patterns, ...bonus]);
  const rawFan = merged.reduce((s, p) => s + p.fan, 0);
  const fan = Math.max(1, Math.min(maxFan, rawFan));
  const capped = rawFan > maxFan;
  if (capped) merged.push({ name: '封顶', fan: 0 });
  return {
    kind,
    rawFan,
    fan,
    capped,
    points: 1 << (fan - 1),
    patterns: merged,
  };
}

/**
 * 计算一手胡牌的番型与分数（1 番 = 1 分，每多 1 番翻倍，8 番封顶 = 128 分）
 * @param {{tiles:number[], melds:Array, mode:string, dingque?:number|null, flags?:object, maxFan?:number}} opts
 */
function scoreWin({ tiles, melds = [], mode = 'xuezhan', dingque = null, flags = {}, maxFan } = {}) {
  if (isSichuan(mode) && hasDingque(tiles, dingque)) return null;
  const info = analyzeWin(tiles, melds);
  if (!info) return null;
  const cap = maxFan || (MODE_META[mode]?.maxFan || 8);
  const allFlags = { ...flags };
  if ((mode === 'tuidao' || mode === 'tiaowen') && allFlags.menqing === undefined) {
    allFlags.menqing = melds.length === 0;
  }
  const candidates = [];
  if (info.sevenPairs) {
    candidates.push(buildCandidate('seven', { tiles, melds, mode, dingque, flags: allFlags, info, maxFan: cap }));
  }
  if (info.regular) {
    candidates.push(buildCandidate('regular', { tiles, melds, mode, dingque, flags: allFlags, info, maxFan: cap }));
  }
  candidates.sort((a, b) => b.fan - a.fan || b.rawFan - a.rawFan);
  const best = candidates[0];
  return {
    ...best,
    waitTile: tiles[tiles.length - 1],
    isSevenPairs: best.kind === 'seven',
  };
}

function allowedDrawTiles(mode, dingque) {
  if (!isSichuan(mode)) return Array.from({ length: 34 }, (_, i) => i);
  const res = [];
  for (let s = 0; s < 3; s++) {
    if (s === dingque) continue;
    for (let r = 0; r < 9; r++) res.push(s * 9 + r);
  }
  return res;
}

// 13 张（考虑已有副露）听哪些牌
function getWaitTiles(hand, melds = [], mode = 'xuezhan', dingque = null) {
  if (isSichuan(mode) && hasDingque(hand, dingque)) return [];
  const needed = 4 - melds.length;
  if (needed < 0) return [];
  if (hand.length !== needed * 3 + 1) return [];
  const own = countTileKinds(hand);
  const result = [];
  for (const t of allowedDrawTiles(mode, dingque)) {
    if (own[t] >= 4) continue;
    hand.push(t);
    const ok = isWinningShape(hand, melds);
    hand.pop();
    if (ok) result.push(t);
  }
  return result;
}

// 14 张手牌：打哪张分别听什么
function getTingHints(hand, melds = [], mode = 'xuezhan', dingque = null) {
  const hints = [];
  const seen = new Set();
  for (const t of [...hand].sort((a, b) => a - b)) {
    if (seen.has(t)) continue;
    seen.add(t);
    const idx = hand.indexOf(t);
    const rest = [...hand.slice(0, idx), ...hand.slice(idx + 1)];
    const waits = getWaitTiles(rest, melds, mode, dingque);
    if (waits.length) hints.push({ discard: t, waits });
  }
  return hints;
}

function isTenpai(hand, melds = [], mode = 'xuezhan', dingque = null) {
  return getWaitTiles(hand, melds, mode, dingque).length > 0;
}

// 查大叫用：当前听牌可胡到的最大分数（不含自摸）
function maxWaitScore(hand, melds = [], mode = 'xuezhan', dingque = null) {
  const waits = getWaitTiles(hand, melds, mode, dingque);
  let best = 0;
  let bestTile = null;
  let bestResult = null;
  for (const t of waits) {
    const res = scoreWin({
      tiles: [...hand, t],
      melds,
      mode,
      dingque,
      flags: { selfDraw: false },
    });
    if (res && res.points > best) {
      best = res.points;
      bestTile = t;
      bestResult = res;
    }
  }
  return { points: best, tile: bestTile, result: bestResult, waits };
}

// 听牌提示文案：例如 “三六万”
function waitsText(waits) {
  if (!waits || !waits.length) return '';
  const bySuit = [[], [], [], []];
  for (const t of waits) bySuit[suitOf(t)].push(rankOf(t));
  const parts = [];
  for (let s = 0; s < 4; s++) {
    if (!bySuit[s].length) continue;
    const nums = bySuit[s].map((n) => CN_NUMS[n - 1]).join('');
    parts.push(nums + (s === 3 ? '' : SUIT_LABELS[s]));
  }
  return parts.join(' ');
}

function validateSwapTiles(hand, tiles) {
  if (!Array.isArray(tiles) || tiles.length !== 3) return false;
  const copy = [...hand];
  let suit = -1;
  for (const t of tiles) {
    const idx = copy.indexOf(t);
    if (idx < 0) return false;
    copy.splice(idx, 1);
    const s = suitOf(t);
    if (s > 2) return false;
    if (suit === -1) suit = s;
    else if (suit !== s) return false;
  }
  return true;
}

// ===== shared/tiaowen.js =====
// 词条乱斗：八大类词条池与纯函数判定（浏览器与服务端共用）

const ZODIAC_LIST = [
  { key: 'rat', name: '鼠', label: '子鼠', bg: '#EEF0F3', accent: '#6B7280' },
  { key: 'ox', name: '牛', label: '丑牛', bg: '#FFF4E6', accent: '#9A6B3B' },
  { key: 'tiger', name: '虎', label: '寅虎', bg: '#FFEED6', accent: '#D97724' },
  { key: 'rabbit', name: '兔', label: '卯兔', bg: '#FFF0F4', accent: '#D66B87' },
  { key: 'dragon', name: '龙', label: '辰龙', bg: '#E6F2FF', accent: '#4A90E2' },
  { key: 'snake', name: '蛇', label: '巳蛇', bg: '#EFE8FF', accent: '#8B6BCB' },
  { key: 'horse', name: '马', label: '午马', bg: '#F8ECE2', accent: '#A4653A' },
  { key: 'goat', name: '羊', label: '未羊', bg: '#F5F2EA', accent: '#8C7E64' },
  { key: 'monkey', name: '猴', label: '申猴', bg: '#FFF1DE', accent: '#B97835' },
  { key: 'rooster', name: '鸡', label: '酉鸡', bg: '#FFF0EC', accent: '#D65045' },
  { key: 'dog', name: '狗', label: '戌狗', bg: '#FFF5D9', accent: '#C49332' },
  { key: 'pig', name: '猪', label: '亥猪', bg: '#FFE8EF', accent: '#D46E93' },
];

const RULE_CATEGORIES = [
  { key: 'exchange', name: '换牌与摸打类', short: '换牌摸打', bg: '#FFF3D6', accent: '#D88A2D', ribbon: '#FFE3A3' },
  { key: 'limit', name: '出牌限制类', short: '出牌限制', bg: '#FFE6E1', accent: '#D45748', ribbon: '#FFC9BF' },
  { key: 'hand', name: '手牌特殊条件类', short: '手牌条件', bg: '#E6F3FF', accent: '#3E82C4', ribbon: '#CBE5FF' },
  { key: 'claim', name: '碰杠吃类', short: '吃碰杠', bg: '#E3F1FF', accent: '#3585D6', ribbon: '#BFDFFF' },
  { key: 'open', name: '信息公开与互动类', short: '信息公开', bg: '#F2EBFF', accent: '#7E5AC7', ribbon: '#E1D3FF' },
  { key: 'win', name: '特殊胡牌与胜负类', short: '特殊胜负', bg: '#FFF0C7', accent: '#B9821E', ribbon: '#FFE19A' },
  { key: 'prank', name: '离谱整蛊类', short: '整蛊派对', bg: '#FFE7F2', accent: '#D4538C', ribbon: '#FFC7E2' },
  { key: 'hard', name: '高难度特殊词条', short: '高难度', bg: '#FFE8DA', accent: '#E07A3F', ribbon: '#FFCDB3' },
];

const CAT_MAP = Object.fromEntries(RULE_CATEGORIES.map((c) => [c.key, c]));

// 八大类词条池：原文 + 线上判定说明（必要时）
const rawRules = [
  // 一、换牌与摸打类
  ['exchange', 'ex_swap_opp_1', '本局所有玩家随机抽取对方1张手牌，进行交换。'],
  ['exchange', 'ex_give_right_1', '本局每位玩家开局必须向右手边玩家交出1张牌。', { note: '线上与右手边玩家互换1张，保持双方手牌数不变' }],
  ['exchange', 'ex_give_left_2', '本局每位玩家开局必须向左手边玩家交出2张牌。', { note: '线上与左手边玩家互换2张，保持双方手牌数不变' }],
  ['exchange', 'ex_random_swap_3', '本局所有玩家开局随机交换3张手牌。', { note: '抽到者随机选一位对手，与对方互换3张手牌' }],
  ['exchange', 'ex_dealer_swap', '本局庄家可以指定任意两名玩家交换1张手牌。', { note: '线上由抽到者指定两名玩家换牌（整局1次）', skill: 'dealer_swap' }],
  ['exchange', 'ex_extra_discard', '本局每位玩家摸牌后，必须额外打出1张牌。', { note: '每次出牌后自动补摸1张，再打出第2张，手牌数不变' }],
  ['exchange', 'ex_first_draw_show', '本局每位玩家第一次摸牌必须立即亮出。'],
  ['exchange', 'ex_first_draw_end', '本局第一次摸牌只能摸牌墙最末尾的牌。'],
  ['exchange', 'ex_first_wan', '本局每位玩家第一次打出的牌必须是万子。'],
  ['exchange', 'ex_first_honor', '本局每位玩家第一次打出的牌必须是字牌。'],
  ['exchange', 'ex_draw_show_all', '本局每次摸牌后必须向其他玩家展示。'],
  ['exchange', 'ex_return_2_wall', '本局每位玩家开局随机将2张手牌放入牌墙。', { note: '洗回牌墙后立刻补摸2张，手牌数量保持不变' }],
  ['exchange', 'ex_extra_draw_discard', '本局每位玩家可以额外摸1张牌，但必须随机弃掉2张。', { note: '开局多摸1张并随机洗回2张、再补摸1张，保持牌型完整' }],
  ['exchange', 'ex_draw_feng_show', '本局每位玩家摸到第一张风牌时，必须立即展示。'],
  ['exchange', 'ex_draw_give_1', '本局每次摸牌后必须随机交给其他玩家一张手牌。', { note: '线上按与随机对手互换1张执行，避免手牌数错位' }],

  // 二、出牌限制类
  ['limit', 'lim_no_max_suit', '本局所有玩家不能打出自己开局手牌中数量最多的花色。'],
  ['limit', 'lim_no_repeat_suit', '本局所有玩家不能连续两次打出同一种花色。', { note: '与自己上一张打出的牌比较花色' }],
  ['limit', 'lim_no_same_as_prev', '本局所有玩家不能打出与上一家相同的牌。', { note: '不能打出全场刚打出的那张同名牌' }],
  ['limit', 'lim_no_5', '本局所有玩家不能打出数字为5的牌。'],
  ['limit', 'lim_no_19', '本局所有玩家不能打出数字为1和9的牌。'],
  ['limit', 'lim_no_east', '本局所有玩家不能打出东风。'],
  ['limit', 'lim_no_west', '本局所有玩家不能打出西风。'],
  ['limit', 'lim_no_zhong', '本局所有玩家不能打出红中。'],
  ['limit', 'lim_no_fa', '本局所有玩家不能打出发财。'],
  ['limit', 'lim_no_bai', '本局所有玩家不能打出白板。'],
  ['limit', 'lim_diff_1', '本局所有玩家打出的牌必须与上一张牌相差1点。', { note: '与全场上一张数字牌同花色且点数差1；实在无牌可打时兜底解禁' }],
  ['limit', 'lim_honor_first', '本局所有玩家必须优先打出字牌。'],
  ['limit', 'lim_isolated_first', '本局所有玩家必须优先打出孤张。', { note: '孤张指没有相邻搭子的牌，优先把孤张打出去' }],
  ['limit', 'lim_no_drawn', '本局所有玩家不能打出自己摸上来的牌。'],
  ['limit', 'lim_next_same_suit', '本局所有玩家打出一张牌后，下一轮必须打出相同花色的牌。'],

  // 三、手牌特殊条件类（“手牌里”按暗手判定，“胡牌时”含副露）
  ['hand', 'hd_no_3pairs', '本局所有玩家手牌里有三个对子不能胡牌。'],
  ['hand', 'hd_no_4same', '本局所有玩家手牌里有四张相同数字不能胡牌。'],
  ['hand', 'hd_no_5wan', '本局所有玩家手牌里有五张万子不能胡牌。'],
  ['hand', 'hd_no_6tiao', '本局所有玩家手牌里有六张条子不能胡牌。'],
  ['hand', 'hd_no_7tong', '本局所有玩家手牌里有七张筒子不能胡牌。'],
  ['hand', 'hd_no_8honor', '本局所有玩家手牌里有八张字牌不能胡牌。'],
  ['hand', 'hd_no_4winds', '本局所有玩家手牌里有东南西北不能胡牌。', { note: '同时拥有东、南、西、北四种风牌时不可胡' }],
  ['hand', 'hd_no_3dragons', '本局所有玩家手牌里有中发白不能胡牌。', { note: '同时拥有中、发、白三种字牌时不可胡' }],
  ['hand', 'hd_no_three_suits', '本局所有玩家手牌里不能同时拥有万、条、筒三种花色。'],
  ['hand', 'hd_no_19wan', '本局所有玩家手牌里有一九万不能胡牌。', { note: '暗手中同时有1万和9万时不可胡' }],
  ['hand', 'hd_need_bai', '本局所有玩家手牌里必须有一张白板才能胡牌。', { note: '暗手或副露中含白板即可' }],
  ['hand', 'hd_need_zhong', '本局所有玩家手牌里必须有一张红中才能胡牌。', { note: '暗手或副露中含红中即可' }],
  ['hand', 'hd_need_fa', '本局所有玩家手牌里必须有一张发财才能胡牌。', { note: '暗手或副露中含发财即可' }],
  ['hand', 'hd_hu_wind', '本局所有玩家胡牌时必须包含至少一张风牌。'],
  ['hand', 'hd_hu_no_honor', '本局所有玩家胡牌时不能包含任何字牌。'],
  ['hand', 'hd_hu_triplet', '本局所有玩家胡牌时必须有一组刻子。'],
  ['hand', 'hd_hu_seq', '本局所有玩家胡牌时必须有一组顺子。'],
  ['hand', 'hd_hu_only_pairs', '本局所有玩家胡牌时不能有对子以外的相同牌。', { note: '线上按七对牌型判定' }],
  ['hand', 'hd_hu_two_suits', '本局所有玩家胡牌时必须至少包含两种花色。'],

  // 四、碰杠吃类
  ['claim', 'cl_no_peng', '本局所有玩家不能碰牌。'],
  ['claim', 'cl_no_gang', '本局所有玩家不能杠牌。'],
  ['claim', 'cl_no_chi', '本局所有玩家不能吃牌。'],
  ['claim', 'cl_only_peng', '本局所有玩家只能碰不能吃。'],
  ['claim', 'cl_only_chi', '本局所有玩家只能吃不能碰。'],
  ['claim', 'cl_peng_extra_discard', '本局所有玩家碰牌后必须额外弃掉一张牌。', { note: '碰后可连打2张，下一轮开局补摸1张补齐手牌' }],
  ['claim', 'cl_gang_open_all', '本局所有玩家杠牌后必须展示全部手牌。'],
  ['claim', 'cl_peng_steal', '本局所有玩家碰牌时必须随机抽取对方1张手牌。', { note: '与对方随机换1张手牌，避免牌数失衡' }],
  ['claim', 'cl_peng_honor', '本局所有玩家只能碰字牌。'],
  ['claim', 'cl_peng_5', '本局所有玩家只能碰数字为5的牌。'],
  ['claim', 'cl_after_chi_skip', '本局所有玩家吃牌后必须跳过下一次摸牌。', { note: '线上按下一轮整轮跳过（不摸不打）执行，保持牌型完整' }],
  ['claim', 'cl_first_peng_open', '本局所有玩家第一次碰牌必须选择明碰。', { note: '碰牌全程明置，并额外公开自己1张手牌' }],
  ['claim', 'cl_gang_others_show', '本局任何玩家杠牌后，其他玩家必须轮流展示一张手牌。'],
  ['claim', 'cl_peng_once', '本局碰牌后不能再碰第二次。'],
  ['claim', 'cl_claim_once', '本局每位玩家只能进行一次吃、碰或杠操作。'],

  // 五、信息公开与互动类
  ['open', 'op_pub_2', '本局所有玩家必须公开自己的2张手牌。'],
  ['open', 'op_pub_4', '本局所有玩家必须公开自己的4张手牌。'],
  ['open', 'op_pub_all', '本局所有玩家必须公开自己的全部手牌。'],
  ['open', 'op_turn_show_1', '本局所有玩家每轮必须向其他玩家展示一张手牌。'],
  ['open', 'op_peek_left', '本局所有玩家可以随时查看左手边玩家的一张手牌。', { note: '每轮限看1次，仅自己可见牌面', skill: 'peek_left' }],
  ['open', 'op_peek_right', '本局所有玩家可以随时查看右手边玩家的一张手牌。', { note: '每轮限看1次，仅自己可见牌面', skill: 'peek_right' }],
  ['open', 'op_announce_want', '本局每位玩家必须在开局时公布自己最想打出的牌。'],
  ['open', 'op_designate_show', '本局每位玩家可以指定一名玩家公开一张手牌。', { note: '每轮可指定1次', skill: 'designate_show' }],
  ['open', 'op_peek_wall3', '本局每位玩家可以随机查看牌墙顶部3张牌，并放回原位。', { note: '仅自己可见，不改变牌墙顺序', skill: 'peek_wall3' }],
  ['open', 'op_ask_show', '本局所有玩家可以要求任意玩家展示一张随机手牌。', { note: '每轮可要求1次', skill: 'ask_show' }],
  ['open', 'op_report_count', '本局所有玩家每打出一张牌，必须报出自己的剩余手牌数量。'],
  ['open', 'op_peng_public', '本局所有玩家必须将自己碰过的牌保持公开。', { note: '副露全程公开，碰牌时再公开自己1张手牌' }],

  // 六、特殊胡牌与胜负类
  ['win', 'wn_only_self', '本局只能自摸胡牌，不能点炮胡牌。'],
  ['win', 'wn_only_discard', '本局只能点炮胡牌，不能自摸胡牌。'],
  ['win', 'wn_from_prev', '本局所有玩家只能胡上一家打出的牌。'],
  ['win', 'wn_from_next', '本局所有玩家只能胡下一家打出的牌。'],
  ['win', 'wn_no_own_peng', '本局所有玩家不能胡自己碰过的牌。'],
  ['win', 'wn_report_max', '本局所有玩家胡牌必须报出自己手牌中最大的数字。'],
  ['win', 'wn_need_zhong_fa', '本局所有玩家胡牌时必须包含红中和发财。'],
  ['win', 'wn_need_east_south', '本局所有玩家胡牌时必须包含东风和南风。'],
  ['win', 'wn_first_open3', '本局第一位胡牌的玩家必须额外公开3张手牌。', { note: '若抽到此词条者是全场首位胡牌者，公开其3张手牌' }],
  ['win', 'wn_last_choose', '本局最后一位胡牌的玩家可以指定下一局的特殊规则。', { note: '若你是本局最后胡牌者，下局抽词条时可免费重抽1次' }],
  ['win', 'wn_hu_swap', '本局所有玩家胡牌后，必须与其他玩家交换一张手牌再结算。', { note: '胡牌分数先按原牌型锁定，随后与随机对手换1张手牌' }],
  ['win', 'wn_ting_public', '本局所有玩家必须在听牌后公开自己的听牌范围。'],
  ['win', 'wn_no_first_draw_hu', '本局所有玩家不能胡自己摸到的第一张牌。', { note: '不能拿本局第一次摸到的牌胡牌' }],
  ['win', 'wn_only_no_honor', '本局只有手牌中没有字牌的玩家才能胡牌。'],
  ['win', 'wn_need_1', '本局胡牌时必须至少有一张1万、一张1条或一张1筒。'],

  // 七、离谱整蛊类（全部转化为线上真实效果，不做纯线下口号）
  ['prank', 'pr_think_5s', '本局每位玩家每轮只能思考5秒，超时随机弃牌。'],
  ['prank', 'pr_claim_10s', '本局每位玩家只能用10秒决定是否吃、碰、杠。', { note: '含你在内的响应窗口压缩为10秒' }],
  ['prank', 'pr_wrong_open', '本局每位玩家打错一张牌，必须公开一张手牌。', { note: '原本听牌却打出导致失去听口，即判为打错' }],
  ['prank', 'pr_hand_name', '本局所有玩家必须给自己的手牌取一个名字。', { note: '可在词条面板上修改你的手牌昵称' }],

  // 八、再来一批高难度特殊词条
  ['hard', 'hr_no_min_suit', '本局所有玩家不能打出自己手牌中数量最少的花色。', { note: '按开局手牌统计最少花色（同最少取第一门）' }],
  ['hard', 'hr_only_max_suit', '本局所有玩家只能打出自己手牌中数量最多的花色。', { note: '按开局手牌统计最多花色（同最多取第一门）' }],
  ['hard', 'hr_prev_suit_first', '本局所有玩家必须优先打出与自己上一张弃牌相同花色的牌。'],
  ['hard', 'hr_no_adj_prev', '本局所有玩家不能打出与自己上一张弃牌相邻数字的牌。'],
  ['hard', 'hr_draw_give_random', '本局所有玩家每次摸牌后必须随机交给其他玩家一张手牌。', { note: '与随机对手互换1张，保持双方牌数完整' }],
  ['hard', 'hr_desk_show', '本局所有玩家每轮必须将一张手牌放在桌面上，下一轮才能收回。', { note: '每轮摆1张牌在桌角公开展示，下一轮换一张' }],
  ['hard', 'hr_keep_honor', '本局所有玩家必须保留至少一张字牌。'],
  ['hard', 'hr_keep_1wan', '本局所有玩家手牌中必须始终保留一张1万。'],
  ['hard', 'hr_tenpai_swap', '本局每有一名玩家听牌，其他玩家必须随机交换一张手牌。', { note: '首次进入听牌时触发相关玩家随机换牌' }],
  ['hard', 'hr_bai_all_show', '本局有人打出白板后，所有玩家必须展示一张手牌。'],
  ['hard', 'hr_nine_wan_discard', '本局有人打出九万后，所有玩家必须额外弃掉一张牌。', { note: '其他人各将1张手牌洗回牌墙并补摸1张，手牌数不变' }],
  ['hard', 'hr_odd_only', '本局每位玩家只能保留单数数字的牌。', { note: '手里有可打的双数牌时必须先打双数牌' }],
  ['hard', 'hr_even_only', '本局每位玩家只能保留双数数字的牌。', { note: '手里有可打的单数牌时必须先打单数牌' }],
  ['hard', 'hr_draw_match_show', '本局每位玩家摸到与上一张弃牌相同的牌时，必须立即公开。'],
  ['hard', 'hr_tenpai_give', '本局每位玩家听牌后必须将一张手牌交给对家。', { note: '进入听牌时与对家互换1张，保持牌数完整' }],
  ['hard', 'hr_wind_before_hu', '本局每位玩家胡牌前必须至少打出一张风牌。'],
  ['hard', 'hr_ban_digit', '本局每位玩家可以指定一个数字，本局不能打出该数字。', { note: '抽卡时可自选 1~9，未选则随机指定' }],
];

const RULES = rawRules.map(([cat, id, text, opts = {}], i) => ({
  ...opts,
  id,
  cat,
  text,
  zodiac: opts.zodiac !== undefined ? opts.zodiac : (i * 7 + 3) % 12,
  catInfo: CAT_MAP[cat],
}));
const RULE_MAP = Object.fromEntries(RULES.map((r) => [r.id, r]));

function isTiaowen(mode) {
  return mode === 'tiaowen';
}

function ruleCatInfo(ruleId) {
  const r = RULE_MAP[ruleId];
  return r ? CAT_MAP[r.cat] : CAT_MAP.exchange;
}

function drawRuleIds(rng = Math.random, count = 4, exclude = []) {
  const blocked = new Set(exclude);
  const pool = RULES.filter((r) => !blocked.has(r.id)).map((r) => r.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

const HAND_NAMES = ['闪电旋风手', '雀神附体中', '低调发育牌', '今天不吃炮', '摸啥都来牌', '翻倍快乐手', '稳住别点炮', '天选锦鲤牌'];


function pickRandom(arr, rng = Math.random) {
  if (!arr || !arr.length) return undefined;
  return arr[Math.floor(rng() * arr.length)];
}

function makeHandName(rng = Math.random) {
  return pickRandom(HAND_NAMES, rng);
}



function isWindTile(t) {
  return t >= 27 && t <= 30;
}

function initRuleState(ruleId, rng = Math.random) {
  return {
    ready: false,
    param: ruleId === 'hr_ban_digit' ? 1 + Math.floor(rng() * 9) : null,
    handName: ruleId === 'pr_hand_name' ? makeHandName(rng) : '',
    initSuitCounts: null,
    maxSuit: 0,
    minSuit: 0,
    myDiscards: [],
    drawCount: 0,
    firstDrawTile: null,
    shownFeng: false,
    nextSuit: null,
    discardedWind: false,
    pengCount: 0,
    gangCount: 0,
    chiCount: 0,
    claimCount: 0,
    extraDrawNext: 0,
    bonusDiscardsLeft: 0,
    skipTurn: false,
    revealedCount: 0,
    revealTiles: [],
    tempReveal: [],
    shownTile: null,
    lockUntil: 0,
    tenpaiNow: false,
    tenpaiGave: false,
    skillUsed: false,
    lastSkillTurn: -1,
    rerolled: false,
    peeks: [],
    wallPeek: null,
    guessSuit: null,
  };
}

// 计算“孤张”：无对/刻，且同花色前后两张范围内无牌
function isolatedSet(hand) {
  const counts = countTileKinds(hand);
  const out = new Set();
  for (const t of hand) {
    if (counts[t] !== 1) continue;
    if (t >= 27) {
      out.add(t);
      continue;
    }
    const r = t % 9;
    let alone = true;
    for (const d of [-2, -1, 1, 2]) {
      const nr = r + d;
      if (nr < 0 || nr > 8) continue;
      if (counts[t + d] > 0) alone = false;
    }
    if (alone) out.add(t);
  }
  return out;
}

function suitCountsOf(hand) {
  const c = [0, 0, 0, 0];
  for (const t of hand) c[suitOf(t)]++;
  return c;
}

function numRank(t) {
  return t < 27 ? t % 9 + 1 : 0;
}

// 出牌合法性判定（单规则内判定；外层会做“无合法牌时兜底”保证绝不卡死）
function checkDiscardRule(gp, tile, g) {
  const id = gp.ruleId;
  const rs = gp.rs || {};
  const hand = gp.hand || [];
  const lastMine = rs.myDiscards && rs.myDiscards.length ? rs.myDiscards[rs.myDiscards.length - 1] : null;
  const lastGlobal = g.lastDiscard ? g.lastDiscard.tile : null;
  const deny = (reason) => ({ ok: false, reason });

  switch (id) {
    case 'ex_first_wan':
      if (rs.myDiscards.length === 0 && !(tile < 9)) return deny('第一次打出的牌必须是万子');
      break;
    case 'ex_first_honor':
      if (rs.myDiscards.length === 0 && !(tile >= 27)) return deny('第一次打出的牌必须是字牌');
      break;
    case 'lim_no_max_suit':
      if (tile < 27 && suitOf(tile) === rs.maxSuit) return deny('不能打出开局数量最多的花色');
      break;
    case 'lim_no_repeat_suit':
      if (lastMine !== null && lastMine < 27 && tile < 27 && suitOf(tile) === suitOf(lastMine)) return deny('不能连续两次打出同花色');
      break;
    case 'lim_no_same_as_prev':
      if (lastGlobal !== null && tile === lastGlobal) return deny('不能打出与上一家相同的牌');
      break;
    case 'lim_no_5':
      if (tile < 27 && numRank(tile) === 5) return deny('不能打出数字为5的牌');
      break;
    case 'lim_no_19':
      if (tile < 27 && (numRank(tile) === 1 || numRank(tile) === 9)) return deny('不能打出1或9的牌');
      break;
    case 'lim_no_east':
      if (tile === 27) return deny('不能打出东风');
      break;
    case 'lim_no_west':
      if (tile === 29) return deny('不能打出西风');
      break;
    case 'lim_no_zhong':
      if (tile === 31) return deny('不能打出红中');
      break;
    case 'lim_no_fa':
      if (tile === 32) return deny('不能打出发财');
      break;
    case 'lim_no_bai':
      if (tile === 33) return deny('不能打出白板');
      break;
    case 'lim_diff_1':
      if (lastGlobal !== null && lastGlobal < 27) {
        if (!(tile < 27 && suitOf(tile) === suitOf(lastGlobal) && Math.abs(numRank(tile) - numRank(lastGlobal)) === 1)) {
          return deny(`必须与上一张（${tileName(lastGlobal)}）相差1点`);
        }
      }
      break;
    case 'lim_honor_first': {
      const hasHonor = hand.some((t) => t >= 27);
      if (hasHonor && tile < 27) return deny('必须优先打出字牌');
      break;
    }
    case 'lim_isolated_first': {
      const iso = isolatedSet(hand);
      if (iso.size > 0 && !iso.has(tile)) return deny('必须优先打出孤张');
      break;
    }
    case 'lim_no_drawn':
      if (gp.drawn && gp.lastDraw === tile && hand.filter((t) => t === tile).length === 1) return deny('不能打出刚摸上来的牌');
      // 若有两张同名牌，打任意一张也可能被认为是摸牌；严格禁止打出与摸牌同值的牌
      if (gp.drawn && gp.lastDraw === tile) return deny('不能打出刚摸上来的那张牌');
      break;
    case 'lim_next_same_suit':
      if (rs.nextSuit !== null && rs.nextSuit !== undefined && tile < 27 && suitOf(tile) !== rs.nextSuit) {
        return deny('本轮必须打出与上一轮相同花色的牌');
      }
      break;
    case 'hr_no_min_suit':
      if (tile < 27 && suitOf(tile) === rs.minSuit) return deny('不能打出开局数量最少的花色');
      break;
    case 'hr_only_max_suit':
      if (!(tile < 27 && suitOf(tile) === rs.maxSuit)) return deny('只能打出开局数量最多的花色');
      break;
    case 'hr_prev_suit_first':
      if (lastMine !== null && lastMine < 27) {
        const hasSuit = hand.some((t) => t < 27 && suitOf(t) === suitOf(lastMine));
        if (hasSuit && !(tile < 27 && suitOf(tile) === suitOf(lastMine))) return deny('必须优先打出与上一张弃牌同花色的牌');
      }
      break;
    case 'hr_no_adj_prev':
      if (lastMine !== null && lastMine < 27 && tile < 27 && Math.abs(numRank(tile) - numRank(lastMine)) === 1) {
        return deny('不能打出与上一张弃牌相邻数字的牌');
      }
      break;
    case 'hr_keep_honor': {
      if (tile >= 27) {
        const honors = hand.filter((t) => t >= 27).length;
        if (honors <= 1) return deny('必须保留至少一张字牌');
      }
      break;
    }
    case 'hr_keep_1wan': {
      if (tile === 0) {
        const ones = hand.filter((t) => t === 0).length;
        if (ones <= 1) return deny('必须始终保留一张1万');
      }
      break;
    }
    case 'hr_odd_only': {
      const hasEven = hand.some((t) => t < 27 && numRank(t) % 2 === 0);
      if (hasEven && !(tile < 27 && numRank(tile) % 2 === 0)) return deny('只能保留单数牌，须先打出双数牌');
      break;
    }
    case 'hr_even_only': {
      const hasOdd = hand.some((t) => t < 27 && numRank(t) % 2 === 1);
      if (hasOdd && !(tile < 27 && numRank(tile) % 2 === 1)) return deny('只能保留双数牌，须先打出单数牌');
      break;
    }
    case 'hr_ban_digit':
      if (tile < 27 && numRank(tile) === (rs.param || 5)) return deny(`本局指定数字 ${rs.param || 5} 不能打出`);
      break;
    default:
      break;
  }
  return { ok: true, reason: '' };
}

function decompositionHasSequence(counts, setsLeft, usedSeq) {
  if (setsLeft === 0) {
    for (let i = 0; i < 34; i++) if (counts[i] !== 0) return false;
    return usedSeq;
  }
  let first = -1;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) { first = i; break; }
  }
  if (first < 0) return false;
  if (counts[first] >= 3) {
    counts[first] -= 3;
    const ok = decompositionHasSequence(counts, setsLeft - 1, usedSeq);
    counts[first] += 3;
    if (ok) return true;
  }
  if (first < 27 && first % 9 <= 6 && counts[first + 1] > 0 && counts[first + 2] > 0) {
    counts[first]--; counts[first + 1]--; counts[first + 2]--;
    const ok = decompositionHasSequence(counts, setsLeft - 1, true);
    counts[first]++; counts[first + 1]++; counts[first + 2]++;
    if (ok) return true;
  }
  return false;
}

function winHasSequence(winTiles, melds) {
  if (melds.some((m) => m.type === 'chi')) return true;
  return decompositionHasSequence(countTileKinds(winTiles), 4 - melds.length, false);
}

function winHasTriplet(winTiles, melds) {
  if (melds.some((m) => m.type === 'peng' || m.type === 'gang' || m.type === 'angang' || m.type === 'bugang')) return true;
  const counts = countTileKinds(winTiles);
  return counts.some((c) => c >= 3);
}

function isSevenPairsShape(winTiles, melds) {
  if (melds.length !== 0 || winTiles.length !== 14) return false;
  return countTileKinds(winTiles).every((c) => c === 0 || c === 2 || c === 4);
}

function suitedSet(tiles) {
  return new Set(tiles.filter((t) => t < 27).map((t) => suitOf(t)));
}

// 胡牌附加条件：调用前需已满足基础麻将胡牌牌型
function checkHuRule(gp, winTiles, melds, ctx = {}) {
  const id = gp.ruleId;
  const rs = gp.rs || {};
  const deny = (reason) => ({ ok: false, reason });
  const pass = { ok: true, reason: '' };
  const concealed = countTileKinds(winTiles);
  const all = [...winTiles, ...melds.flatMap((m) => m.tiles || [])];
  const allCounts = countTileKinds(all);
  const pairKinds = concealed.filter((c) => c >= 2).length;
  const has = (t) => allCounts[t] > 0;

  switch (id) {
    case 'hd_no_3pairs':
      return pairKinds >= 3 ? deny('暗手有三个对子，不能胡牌') : pass;
    case 'hd_no_4same':
      return concealed.some((c) => c >= 4) ? deny('暗手有四张相同的牌，不能胡牌') : pass;
    case 'hd_no_5wan':
      return winTiles.filter((t) => t < 9).length >= 5 ? deny('暗手有五张万子，不能胡牌') : pass;
    case 'hd_no_6tiao':
      return winTiles.filter((t) => t >= 18 && t < 27).length >= 6 ? deny('暗手有六张条子，不能胡牌') : pass;
    case 'hd_no_7tong':
      return winTiles.filter((t) => t >= 9 && t < 18).length >= 7 ? deny('暗手有七张筒子，不能胡牌') : pass;
    case 'hd_no_8honor':
      return winTiles.filter((t) => t >= 27).length >= 8 ? deny('暗手有八张字牌，不能胡牌') : pass;
    case 'hd_no_4winds':
      return has(27) && has(28) && has(29) && has(30) ? deny('手牌集齐了东南西北，不能胡牌') : pass;
    case 'hd_no_3dragons':
      return has(31) && has(32) && has(33) ? deny('手牌集齐了中发白，不能胡牌') : pass;
    case 'hd_no_three_suits': {
      const ss = suitedSet(all);
      return ss.size >= 3 ? deny('同时拥有万、条、筒三种花色，不能胡牌') : pass;
    }
    case 'hd_no_19wan':
      return concealed[0] > 0 && concealed[8] > 0 ? deny('暗手同时有一万和九万，不能胡牌') : pass;
    case 'hd_need_bai':
      return has(33) ? pass : deny('胡牌必须包含白板');
    case 'hd_need_zhong':
      return has(31) ? pass : deny('胡牌必须包含红中');
    case 'hd_need_fa':
      return has(32) ? pass : deny('胡牌必须包含发财');
    case 'hd_hu_wind':
      return [27, 28, 29, 30].some(has) ? pass : deny('胡牌必须包含至少一张风牌');
    case 'hd_hu_no_honor':
      return all.some((t) => t >= 27) ? deny('胡牌不能包含任何字牌') : pass;
    case 'hd_hu_triplet':
      return winHasTriplet(winTiles, melds) ? pass : deny('胡牌必须有一组刻子');
    case 'hd_hu_seq':
      return winHasSequence(winTiles, melds) ? pass : deny('胡牌必须有一组顺子');
    case 'hd_hu_only_pairs':
      return isSevenPairsShape(winTiles, melds) ? pass : deny('只能以七对牌型胡牌');
    case 'hd_hu_two_suits':
      return suitedSet(all).size >= 2 || (all.some((t) => t >= 27) && suitedSet(all).size >= 1) ? pass : deny('胡牌必须至少包含两种花色');
    case 'wn_only_self':
      return ctx.selfDraw ? pass : deny('只能自摸胡牌，不能点炮');
    case 'wn_only_discard':
      return !ctx.selfDraw ? pass : deny('只能点炮胡牌，不能自摸');
    case 'wn_from_prev':
      return !ctx.selfDraw && ctx.from === (gp.seat + 3) % 4 ? pass : deny('只能胡上一家打出的牌');
    case 'wn_from_next':
      return !ctx.selfDraw && ctx.from === (gp.seat + 1) % 4 ? pass : deny('只能胡下一家打出的牌');
    case 'wn_no_own_peng': {
      const pengTiles = melds.filter((m) => m.type !== 'chi').map((m) => m.tiles[0]);
      return pengTiles.includes(ctx.tile) ? deny('不能胡自己碰过的牌') : pass;
    }
    case 'wn_need_zhong_fa':
      return has(31) && has(32) ? pass : deny('胡牌必须包含红中和发财');
    case 'wn_need_east_south':
      return has(27) && has(28) ? pass : deny('胡牌必须包含东风和南风');
    case 'wn_no_first_draw_hu':
      return ctx.selfDraw && rs.firstDrawTile !== null && ctx.tile === rs.firstDrawTile ? deny('不能胡本局第一次摸到的牌') : pass;
    case 'wn_only_no_honor':
      return all.some((t) => t >= 27) ? deny('手牌没有字牌的玩家才能胡牌') : pass;
    case 'wn_need_1':
      return has(0) || has(9) || has(18) ? pass : deny('胡牌必须含1万、1条或1筒');
    case 'hr_wind_before_hu':
      return rs.discardedWind ? pass : deny('胡牌前必须至少打出过一张风牌');
    default:
      return pass;
  }
}

// 计算某玩家在词条约束下的真实听口（用于提示与公开听牌范围）
function getRuleWaits(gp, g) {
  const hand = gp.hand;
  const melds = gp.melds || [];
  if (gp.isHu || !hand || hand.length % 3 !== 1) return [];
  const base = getWaitTiles(hand, melds, g.mode, gp.dingque);
  return base.filter((t) => checkHuRule({ ...gp, seat: gp.seat ?? 0 }, [...hand, t], melds, { selfDraw: false, from: (gp.seat ?? 0) + 1, tile: t }).ok);
}


// ===== public/tiles.js =====
// 牌面绘制：全部使用内联 SVG 自绘，不依赖字体或图片资源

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

function tileFaceHTML(tile) {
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

function renderTile(tile, { cls = '', title = '', attrs = '' } = {}) {
  return `<div class="tile tile-face ${cls}" ${attrs} title="${title || tileName(tile)}" aria-label="${tileName(tile)}">${tileFaceHTML(tile)}</div>`;
}

function renderHandTile(tile, index, { cls = '', title = '', extra = '' } = {}) {
  return `<button type="button" class="tile tile-face hand-tile ${cls}" data-hand-index="${index}" data-tile="${tile}" title="${title || tileName(tile)}" aria-label="${tileName(tile)}，第${index + 1}张">${tileFaceHTML(tile)}${extra}</button>`;
}

const ZODIAC_KEYS = ['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'];
let backSeq = 0;
const BACK_CACHE = new Map();

function renderBack(cls = '', zIdx) {
  const useCache = Number.isInteger(zIdx);
  const zi = useCache ? ((zIdx % 12) + 12) % 12 : backSeq++ % 12;
  const key = zi + '|' + cls;
  if (useCache && BACK_CACHE.has(key)) return BACK_CACHE.get(key);
  const html = `<div class="tile tile-back zodiac-back zb-${zi} ${cls}" aria-hidden="true"><span class="zb-plate"><img src="/assets/thumbs/${ZODIAC_KEYS[zi]}.png" alt="" draggable="false" decoding="async" onerror="this.onerror=null;this.src='/assets/zodiac/${ZODIAC_KEYS[zi]}.png'" /></span></div>`;
  if (useCache) BACK_CACHE.set(key, html);
  return html;
}

function miniMeldsHTML(melds, extraCls = '') {
  return melds
    .map((m) => `<div class="meld-group ${extraCls}">${m.tiles.map((t) => renderTile(t, { cls: 'tile-mini' })).join('')}</div>`)
    .join('');
}

// ===== public/mascots.js =====
// 十二生肖与百兽伙伴卡通素材索引
const ZODIAC_MASCOTS = [
  { key: 'rat', name: '子鼠', short: '鼠' },
  { key: 'ox', name: '丑牛', short: '牛' },
  { key: 'tiger', name: '寅虎', short: '虎' },
  { key: 'rabbit', name: '卯兔', short: '兔' },
  { key: 'dragon', name: '辰龙', short: '龙' },
  { key: 'snake', name: '巳蛇', short: '蛇' },
  { key: 'horse', name: '午马', short: '马' },
  { key: 'goat', name: '未羊', short: '羊' },
  { key: 'monkey', name: '申猴', short: '猴' },
  { key: 'rooster', name: '酉鸡', short: '鸡' },
  { key: 'dog', name: '戌狗', short: '狗' },
  { key: 'pig', name: '亥猪', short: '猪' },
];

const EXTRA_MASCOTS = [
  { key: 'capybara', name: '卡皮巴拉' },
  { key: 'axolotl', name: '六角恐龙' },
  { key: 'penguin_fish', name: '摸鱼企鹅' },
  { key: 'llama', name: '旅行羊驼' },
  { key: 'dino', name: '恐龙服' },
  { key: 'duck_crown', name: '皇冠鸭' },
  { key: 'seal', name: '小海豹' },
  { key: 'deer', name: '梅花鹿' },
  { key: 'banana', name: '香蕉鸭' },
  { key: 'mammoth', name: '长毛象' },
  { key: 'giraffe', name: '长颈鹿' },
  { key: 'croc', name: '小鳄鱼' },
  { key: 'penguin', name: '小企鹅' },
  { key: 'frog', name: '青蛙君' },
  { key: 'panda', name: '大熊猫' },
  { key: 'cat', name: '橘猫' },
  { key: 'corgi', name: '柯基' },
  { key: 'duck', name: '加油鸭' },
  { key: 'alpaca', name: '卷毛驼' },
  { key: 'koala', name: '考拉' },
  { key: 'hedgehog', name: '小刺猬' },
  { key: 'squirrel', name: '松鼠' },
  { key: 'fox', name: '小狐狸' },
  { key: 'raccoon', name: '浣熊' },
];

function zodiacSrc(indexOrKey) {
  const z = typeof indexOrKey === 'string'
    ? ZODIAC_MASCOTS.find((x) => x.key === indexOrKey) || ZODIAC_MASCOTS[0]
    : ZODIAC_MASCOTS[((indexOrKey % 12) + 12) % 12];
  return `/assets/zodiac/${z.key}.png`;
}

function mascotSrc(key) {
  return `/assets/mascots/${key}.png`;
}

function thumbFrom(fullSrc) {
  return fullSrc.replace('/assets/mascots/', '/assets/thumbs/').replace('/assets/zodiac/', '/assets/thumbs/');
}

function mascotImg(key, cls = '', alt = '', full = false) {
  const found = EXTRA_MASCOTS.find((m) => m.key === key) || ZODIAC_MASCOTS.find((m) => m.key === key);
  const orig = found && found.short !== undefined ? zodiacSrc(key) : mascotSrc(key);
  const src = full ? orig : thumbFrom(orig);
  const fb = full ? '' : ` onerror="this.onerror=null;this.src='${orig}'"`;
  return `<img class="mascot-img ${cls}" src="${src}" alt="${alt || (found ? found.name : '')}" draggable="false" decoding="async"${fb} />`;
}

function zodiacImg(indexOrKey, cls = '', label = '') {
  const orig = zodiacSrc(indexOrKey);
  return `<img class="mascot-img zodiac-img ${cls}" src="${thumbFrom(orig)}" alt="${label}" draggable="false" decoding="async" onerror="this.onerror=null;this.src='${orig}'" />`;
}


// ===== public/app.js =====
// 麻酱Party · 浏览器端应用




const MODES = ['xuezhan', 'huansan', 'xueliu', 'tuidao', 'tiaowen'];
const MODE_GLYPH = { xuezhan: '战', huansan: '换', xueliu: '流', tuidao: '胡', tiaowen: '词' };
const MODE_MASCOT = { xuezhan: 'dragon', huansan: 'rabbit', xueliu: 'tiger', tuidao: 'dog', tiaowen: 'fox' };
const AVATAR_ZODIAC_BY_SEAT = [2, 3, 4, 11];
const SEAT_ORDER = ['壹', '贰', '叁', '肆'];
const REL_LABEL = ['你', '下家', '对家', '上家'];
const RIVER_CLASS = ['bottom', 'right', 'top', 'left'];
const SUIT_GLYPH = ['万', '筒', '条'];
const EMOTES = ['好牌！', '稳住别慌', '手气不错～', '快出牌啦'];
const BOT_EMOTES = ['好牌！', '稳住，能赢', '手气不错～', '快出牌啦', '漂亮！', '这把稳了'];

/* ───────────── 图标 ───────────── */
const ICONS = {
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5.5a9 9 0 0 1 0 13"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  exit: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M15 8l4 4-4 4"/><path d="M19 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4"/><circle cx="9.5" cy="13" r="1"/><circle cx="14.5" cy="13" r="1"/><path d="M9 16.5h6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  crown: '<path d="M4 18h16l1.4-10-4.9 4L12 5 7.5 12l-4.9-4z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r=".9" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r=".9" fill="currentColor" stroke="none"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5 5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1.2-1.2"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 11V4.5a1.5 1.5 0 0 1 3 0V11"/><path d="M14 11V6a1.5 1.5 0 0 1 3 0v7"/><path d="M17 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-5-2.6L4 13.2a1.6 1.6 0 0 1 2.6-1.8L8 13"/>',
};
function icon(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* ───────────── 工具函数 ───────────── */
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtScore = (n) => (n > 0 ? `+${n}` : `${n}`);
const deltaClass = (n) => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');
const roundKeyOf = (st) => (st ? `${st.code}:${st.round}` : null);
const playerAt = (st, seat) => (st && st.players ? st.players.find((p) => p.seat === seat) : null);
const playerName = (st, seat) => playerAt(st, seat)?.name || '雀友';
const suitName = (s) => SUIT_LABELS[s] || '';
function formatClock(ts) {
  try {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}
function avatarChar(name) {
  const s = String(name || '雀').replace(/（托管）$/, '');
  if (s.includes('·')) return s.split('·').pop().slice(0, 1) || '雀';
  return s.slice(0, 1) || '雀';
}
function avatarHTML(name, seat, p) {
  const zi = AVATAR_ZODIAC_BY_SEAT[(((Number(seat) || 0) % 4) + 4) % 4];
  return `<span class="avatar avatar-zodiac a${(((Number(seat) || 0) % 4) + 4) % 4}" aria-hidden="true"><img src="${zodiacSrc(zi)}" alt="" draggable="false" /></span>`;
}
function twoTilesLabel(tiles) {
  if (!tiles || tiles.length < 2) return '';
  const a = tiles[0];
  const b = tiles[1];
  return `${CN_NUMS[rankOf(a) - 1]}${CN_NUMS[rankOf(b) - 1]}${SUIT_LABELS[suitOf(a)]}`;
}
function inlineTile(tile) {
  return renderTile(tile, { cls: 'inline-tile' });
}

/* ───────────── 应用状态与本地存储 ───────────── */
function getClientId() {
  try {
    let id = localStorage.getItem('zj_clientId');
    if (!id || !/^[A-Za-z0-9_-]{8,80}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : `c${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
      localStorage.setItem('zj_clientId', id);
    }
    return id;
  } catch {
    return `guest${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  }
}

const bootParams = new URLSearchParams(location.search);
const initialRoom = (bootParams.get('room') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

const S = {
  ws: null,
  transport: 'ws',
  wsFails: 0,
  pollFails: 0,
  lastWsMsgAt: 0,
  lastPingSentAt: 0,
  forcePollParam: false,
  pollSid: '',
  connected: false,
  clientId: getClientId(),
  name: '',
  roomCode: null,
  state: null,
  prevState: null,
  view: 'landing',
  busy: null,
  error: '',
  landingCode: initialRoom,
  pendingEntry: null,
  joining: null,
  reconnecting: false,
  modal: null,
  rulesTab: 'flow',
  ruleCatFilter: 'all',
  skillTargets: [],
  handNameDraft: '',
  viewRuleSeat: 0,
  serverBase: '',
  selectedIndex: null,
  swapSel: new Set(),
  localSwapSent: false,
  localDingque: null,
  emoteOpen: false,
  sound: true,
  music: true,
  lastRoundKey: null,
  lastEventId: 0,
  resultRoundKey: null,
  promptKey: null,
  pendingSent: false,
  actionLockUntil: 0,
  reconnectTimer: null,
  reconnectAttempt: 0,
  entryTimer: null,
  entryToken: 0,
  clockOffset: 0,
  justReconnected: false,
  initialAutoResuming: false,
  sentEntry: null,
  leaveTimer: null,
};

try {
  S.name = (localStorage.getItem('zj_name') || '').trim().slice(0, 12);
  S.sound = localStorage.getItem('zj_sound') !== '0';
  S.music = localStorage.getItem('zj_music') !== '0';
  const storedRoom = (localStorage.getItem('zj_room') || '').trim().toUpperCase();
  if (initialRoom && storedRoom === initialRoom && S.name) {
    S.roomCode = initialRoom;
    S.busy = 'resume';
    S.initialAutoResuming = true;
    S.joining = { code: initialRoom, auto: true };
    S.pendingEntry = { type: 'join', clientId: S.clientId, name: S.name, code: initialRoom };
  }
} catch {
  /* localStorage 不可用时忽略 */
}

/* ───────────── 轻量音效（WebAudio 合成） ───────────── */
let audioCtx = null;
function ensureAudio() {
  if (!S.sound) return null;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}
function tone(ctx, freq, delay, dur, type = 'sine', vol = 0.06) {
  try {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  } catch {
    /* 忽略音频错误 */
  }
}
function noiseBurst(ctx, delay, dur, vol) {
  try {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(ctx.destination);
    src.start(ctx.currentTime + delay);
  } catch {
    /* ignore */
  }
}
function playSound(name) {
  if (!S.sound) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const seq = (notes, wave = 'sine', dur = 0.12, gap = 0.08, vol = 0.05) => notes.forEach((f, i) => tone(ctx, f, i * gap, dur, wave, vol));
  switch (name) {
    case 'discard':
      noiseBurst(ctx, 0, 0.055, 0.055);
      tone(ctx, 250, 0, 0.05, 'triangle', 0.035);
      break;
    case 'turn':
      seq([620, 830], 'sine', 0.14, 0.1, 0.04);
      break;
    case 'prompt':
      seq([740, 988, 1175], 'sine', 0.16, 0.085, 0.045);
      break;
    case 'peng':
      noiseBurst(ctx, 0, 0.08, 0.08);
      tone(ctx, 170, 0, 0.09, 'square', 0.035);
      break;
    case 'chi':
      seq([520, 650], 'triangle', 0.08, 0.05, 0.04);
      break;
    case 'gang':
      noiseBurst(ctx, 0, 0.09, 0.09);
      seq([150, 150, 190], 'square', 0.08, 0.1, 0.04);
      break;
    case 'hu':
      noiseBurst(ctx, 0, 0.07, 0.06);
      seq([523, 659, 784, 1047], 'sine', 0.34, 0.11, 0.065);
      break;
    case 'end':
      seq([392, 330, 262], 'sine', 0.5, 0.17, 0.055);
      break;
    case 'settle':
      seq([700, 930], 'triangle', 0.14, 0.09, 0.04);
      break;
    case 'swap':
      seq([500, 660, 830], 'sine', 0.11, 0.065, 0.04);
      break;
    case 'ding':
      tone(ctx, 470, 0, 0.13, 'triangle', 0.04);
      break;
    case 'emote':
      seq([780, 980], 'sine', 0.09, 0.06, 0.03);
      break;
    case 'click':
      tone(ctx, 430, 0, 0.035, 'triangle', 0.025);
      break;
    case 'error':
      seq([220, 175], 'sawtooth', 0.1, 0.085, 0.028);
      break;
    default:
      break;
  }
}

/* ───────────── Toast / 大字提示 / 表情气泡 ───────────── */
/* ───────────── 背景音乐与语音报牌（兼容 Safari / Chrome / Edge / Firefox / 微信与国产浏览器） ───────────── */
let bgmAudio = null;
const voiceQueue = [];
let voiceCurrent = null;
let voiceAdvanceTimer = null;

function syncBgm() {
  try {
    if (S.music !== false && !document.hidden) {
      if (!bgmAudio) {
        bgmAudio = new Audio('/audio/bgm-yumantang.mp3');
        bgmAudio.loop = true;
        bgmAudio.preload = 'auto';
        bgmAudio.volume = 0.28;
        bgmAudio.setAttribute('playsinline', '');
        bgmAudio.setAttribute('webkit-playsinline', 'true');
        bgmAudio.addEventListener('playing', updateBgmFlag);
        bgmAudio.addEventListener('pause', updateBgmFlag);
      }
      if (bgmAudio.paused) {
        const p = bgmAudio.play();
        if (p && typeof p.then === 'function') {
          p.then(updateBgmFlag).catch(() => {});
        }
      }
    } else if (bgmAudio && !bgmAudio.paused) {
      bgmAudio.pause();
    }
  } catch {
    /* ignore */
  }
  updateBgmFlag();
}

function updateBgmFlag() {
  const root = document.getElementById('app');
  if (root) root.setAttribute('data-bgm-playing', bgmAudio && !bgmAudio.paused ? '1' : '0');
}

function unlockAudioGesture() {
  try {
    const ctx = ensureAudio();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  } catch {
    /* ignore */
  }
  syncBgm();
}

function stopVoiceAll() {
  voiceQueue.length = 0;
  if (voiceAdvanceTimer) {
    clearTimeout(voiceAdvanceTimer);
    voiceAdvanceTimer = null;
  }
  if (voiceCurrent) {
    try {
      voiceCurrent.onended = null;
      voiceCurrent.onerror = null;
      voiceCurrent.pause();
    } catch {
      /* ignore */
    }
    voiceCurrent = null;
  }
}

const voiceWarmCache = new Map();
function getWarmVoice(key) {
  if (voiceWarmCache.has(key)) return voiceWarmCache.get(key);
  const a = new Audio('/audio/voice/' + key + '.mp3');
  a.preload = 'auto';
  a.load();
  voiceWarmCache.set(key, a);
  return a;
}

let voicesWarming = false;
function warmVoices() {
  if (voicesWarming) return;
  voicesWarming = true;
  const keys = [];
  for (let i = 0; i < 34; i++) keys.push('tile_' + i);
  ['act_peng', 'act_gang', 'act_chi', 'act_hu', 'act_zimo', 'ui_start'].forEach((k) => keys.push(k));
  let i = 0;
  const step = () => {
    const end = Math.min(i + 5, keys.length);
    for (; i < end; i++) getWarmVoice(keys[i]);
    if (i < keys.length) setTimeout(step, 180);
  };
  setTimeout(step, 600);
}

function playVoiceClip(key) {
  if (!S.sound || document.hidden) return;
  // 语音积压最多保留 2 条，跟牌局节奏保持实时，不延迟炸音
  if (voiceQueue.length >= 2) {
    voiceQueue.shift();
  }
  voiceQueue.push(key);
  drainVoiceQueue();
}

function drainVoiceQueue() {
  if (voiceCurrent || !voiceQueue.length) return;
  const key = voiceQueue.shift();
  const root = document.getElementById('app');
  if (root) {
    root.setAttribute('data-last-voice', key);
    root.setAttribute('data-voice-count', String(Number(root.getAttribute('data-voice-count') || '0') + 1));
  }
  const a = new Audio('/audio/voice/' + key + '.mp3');
  a.volume = 1.0;
  voiceCurrent = a;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (voiceAdvanceTimer) {
      clearTimeout(voiceAdvanceTimer);
      voiceAdvanceTimer = null;
    }
    a.onended = null;
    a.onerror = null;
    voiceCurrent = null;
    voiceAdvanceTimer = setTimeout(() => {
      voiceAdvanceTimer = null;
      drainVoiceQueue();
    }, 40);
  };
  a.onended = finish;
  a.onerror = finish;
  voiceAdvanceTimer = setTimeout(finish, 2200);
  try {
    const p = a.play();
    if (p && typeof p.catch === 'function') p.catch(finish);
  } catch {
    finish();
  }
}

const VOICE_HONOR_NAMES = ['东风', '南风', '西风', '北风', '红中', '发财', '白板'];
function spokenTileName(t) {
  const n = Number(t);
  if (n >= 27 && n < 34) return VOICE_HONOR_NAMES[n - 27];
  return tileName(n);
}

function showCalloutBubble(seat, label, st) {
  const layer = document.getElementById('emote-layer');
  if (!layer || !label) return;
  const stYou = st && Number.isFinite(Number(st.youSeat)) ? Number(st.youSeat) : 0;
  const rel = ((Number(seat) - stYou + 4) % 4 + 4) % 4;
  const sel = ['.pos-bottom', '.pos-right', '.pos-top', '.pos-left'][rel] || '.pos-bottom';
  const target = document.querySelector(sel);
  let x = window.innerWidth / 2;
  let y = window.innerHeight * 0.62;
  if (target) {
    const r = target.getBoundingClientRect();
    if (r.width > 0) {
      x = Math.min(window.innerWidth - 58, Math.max(58, r.left + r.width / 2));
      y = rel === 0 ? Math.max(96, r.top - 4) : Math.min(window.innerHeight - 80, r.top + 12);
    }
  }
  while (layer.querySelectorAll('.voice-callout').length >= 4) {
    const first = layer.querySelector('.voice-callout');
    if (!first) break;
    first.remove();
  }
  const div = document.createElement('div');
  div.className = 'voice-callout' + (rel === 0 ? ' mine' : '');
  div.style.left = Math.round(x) + 'px';
  div.style.top = Math.round(y) + 'px';
  div.textContent = label;
  layer.appendChild(div);
  setTimeout(() => {
    if (div.parentNode) div.remove();
  }, 1350);
}

function showToast(text, kind = '') {
  const layer = document.getElementById('toast-layer');
  if (!layer) return;
  const nowT = Date.now();
  const key = String(text);
  const dup = [...layer.children].find((n) => n.dataset.msg === key && nowT - (n._born || 0) < 2500);
  if (dup) return;
  while (layer.children.length >= 4) layer.removeChild(layer.firstElementChild);
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.dataset.msg = key;
  el._born = nowT;
  el.innerHTML = `${icon(kind === 'warn' ? 'info' : 'check')}<span>${esc(text)}</span>`;
  layer.appendChild(el);
  setTimeout(() => {
    if (el.parentNode === layer) layer.removeChild(el);
  }, 3600);
}
function flashCalligraphy(char, sub, kind = '') {
  const layer = document.getElementById('flash-layer');
  if (!layer) return;
  layer.innerHTML = '';
  const el = document.createElement('div');
  el.className = `flash-char ${kind === 'hu' ? 'hu' : ''}`;
  el.innerHTML = `<span>${esc(char)}</span><span class="flash-sub">${esc(sub)}</span>`;
  layer.appendChild(el);
  setTimeout(() => {
    if (el.parentNode === layer) layer.removeChild(el);
  }, 1250);
}
function showEmoteBubble(name, text) {
  const layer = document.getElementById('emote-layer');
  if (!layer) return;
  while (layer.children.length >= 3) layer.removeChild(layer.firstElementChild);
  const el = document.createElement('div');
  el.className = 'emote-bubble';
  el.innerHTML = `<b>${esc(name)}</b>${esc(text)}`;
  layer.appendChild(el);
  setTimeout(() => {
    if (el.parentNode === layer) layer.removeChild(el);
  }, 3900);
}

/* ───────────── 首页 ───────────── */
function renderLanding() {
  const busyCreate = S.busy === 'create';
  const busyJoin = S.busy === 'join';
  const busyResume = S.busy === 'resume';
  const anyBusy = !!S.busy;
  const isOnline = S.connected;
  const modeCards = MODES.map((m) => {
    const meta = MODE_META[m];
    return `<article class="mode-card ${m === 'tiaowen' ? 'mode-tiaowen' : ''}" data-glyph="${MODE_GLYPH[m]}">
      <div class="mode-card-top"><div class="mode-seal">${MODE_GLYPH[m]}</div><span class="mode-badge">${esc(meta.badge)}</span></div>
      <div class="mode-zodiac">${mascotImg(MODE_MASCOT[m] || 'tiger')}</div>
      <h3>${esc(meta.name)}</h3>
      <div class="mode-sub">${esc(meta.sub)}</div>
      <p>${esc(meta.desc)}</p>
      <div class="tag-row">${meta.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
    </article>`;
  }).join('');

  const artTiles = [
    { tile: 0, tx: -132, ty: 6, rot: -22 },
    { tile: 13, tx: -68, ty: -9, rot: -11 },
    { tile: 20, tx: 0, ty: -18, rot: 0 },
    { tile: 31, tx: 68, ty: -9, rot: 11 },
    { tile: 16, tx: 132, ty: 6, rot: 22 },
  ]
    .map((t) => `<div class="art-tile" style="--tx:${t.tx}px;--ty:${t.ty}px;--rot:${t.rot}deg">${renderTile(t.tile)}</div>`)
    .join('');

  return `<div class="landing">
    <header class="site-header">
      <a class="brand" href="/" data-action="go-home" aria-label="麻酱Party首页">
        <span class="brand-seal">麻</span>
        <span class="brand-text"><span class="brand-name">麻酱Party</span><span class="brand-sub">MAJIANG PARTY</span></span>
      </a>
      <nav class="site-nav" aria-label="快捷入口">
        <span class="nav-chip"><span class="dot-live" id="net-dot" style="${isOnline ? '' : 'background:#c4914e;box-shadow:0 0 0 3px rgba(196,145,78,.18)'}"></span><span id="net-label">${isOnline ? (window.innerWidth <= 560 ? '服务在线' : '服务在线 · 即开即玩') : '连接中…'}</span></span>
        <button class="nav-chip optional" type="button" data-action="open-rules">${icon('book', 'sm')} 规则与番型</button>
        <button class="nav-chip" type="button" data-action="toggle-sound" aria-label="切换音效">${icon('sound', 'sm')} ${S.sound ? '音效开' : '音效关'}</button>
        <button class="nav-chip nav-music-chip" type="button" data-action="toggle-music" aria-label="切换背景音乐">${icon('music', 'sm')} ${S.music ? '音乐开' : '音乐关'}</button>
      </nav>
    </header>

    <section class="landing-hero">
      <div class="hero-copy">
        <div class="eyebrow">四人联机 · 百兽卡通派对</div>
        <h1 class="hero-title">麻酱<em class="accent accent-party" style="font-style:normal">Party</em></h1>
        <p class="hero-tagline">十二生肖坐镇牌背，百兽陪你抽词条开黑！</p>
        <p class="hero-lead">不用下载、不用注册，Chrome、Edge、Safari、Firefox 输入同一房间码就能互通开黑。除血战、换三张、血流与推倒胡外，还有「词条乱斗」：开局每人随机抽一张卡通词条，这一小局都得照它出牌和胡牌！</p>

        <div class="entry-card">
          <label class="field-label" for="name-input"><span>你的称呼</span><span class="field-hint">最多 12 个字，牌桌上这样称呼你</span></label>
          <input id="name-input" class="input" type="text" maxlength="12" autocomplete="nickname" placeholder="例如：阿竹" value="${esc(S.name)}" ${anyBusy ? 'disabled' : ''} />
          <div class="entry-actions">
            <button class="btn btn-primary btn-lg btn-block" type="button" data-action="create" ${anyBusy ? 'disabled' : ''}>
              ${busyCreate ? '<span class="spin"></span> 正在开桌…' : `${icon('sparkle')} 开一桌 · 邀请好友`}
            </button>
          </div>
          <div class="or-divider">或 输入好友发来的房间码</div>
          <div class="entry-row">
            <input id="code-input" class="input code-input" type="text" maxlength="4" inputmode="text" autocapitalize="characters" autocomplete="off" autocorrect="off" enterkeyhint="go" spellcheck="false" placeholder="房间码" value="${esc(S.landingCode || '')}" aria-label="房间码" ${anyBusy ? 'disabled' : ''} />
            <button class="btn btn-paper btn-lg" type="button" data-action="join" ${anyBusy ? 'disabled' : ''}>
              ${busyJoin || busyResume ? '<span class="spin"></span> 入座中…' : `${icon('hand')} 加入房间`}
            </button>
          </div>
          ${S.error ? `<div class="entry-error" role="alert">${esc(S.error)}</div>` : ''}
          <div class="entry-features">
            <span>${icon('users')} 四人联机</span>
            <span>${icon('refresh')} 断线重连</span>
            <span>${icon('bot')} 单机加雀灵</span>
            <span>${icon('shield')} 房间码邀请</span>
          </div>
        </div>

        <div class="hero-stats">
          <div class="hero-stat"><b>5 种</b><span>含词条乱斗</span></div>
          <div class="hero-stat"><b>${RULES.length} 条</b><span>卡通词条随机抽</span></div>
          <div class="hero-stat"><b>12 生肖</b><span>卡通图案牌背</span></div>
          <div class="hero-stat"><b>4 人</b><span>跨浏览器互通开黑</span></div>
        </div>
      </div>

      <div class="hero-art" aria-hidden="true">
        ${heroZooStageHTML()}
        <div class="art-caption"><b>十二生肖</b><span class="sep">·</span><b>百兽伙伴</b><span class="sep">·</span><b>词条乱斗</b><span class="sep">·</span><b>四人开黑</b></div>
      </div>
    </section>

    <section class="landing-section zoo-section">
      <div class="section-head">
        <div><div class="eyebrow">十二生肖 × 百兽伙伴</div><h2>36 只可爱卡通形象，全员到齐！<span class="zoo-sub-tag">12 生肖 + 24 伙伴</span></h2></div>
        <p>牌背是十二生肖专属图案；大厅、头像、词条卡与结算页都有这些百兽小伙伴陪着开桌。</p>
      </div>
      ${zooShowcaseHTML()}
    </section>

    <section class="landing-section" id="modes">
      <div class="section-head">
        <div><div class="eyebrow">五种玩法 · 一桌全有</div><h2>今天，想打哪一桌？</h2></div>
        <p>经典川麻、推倒胡自由畅打；想整活就选房主的「词条乱斗」，112 条卡通词条每局随机发。</p>
      </div>
      <div class="mode-grid">${modeCards}</div>
    </section>

    <section class="landing-section">
      <div class="section-head">
        <div><div class="eyebrow">三步入座</div><h2>开桌，只要半分钟</h2></div>
      </div>
      <div class="steps-grid">
        <div class="step-card"><div class="step-no">01</div><div><h4>开一桌，喊人</h4><p>填个称呼点「开一桌」，复制房间码或邀请链接发给三位朋友；微信、飞书里点开就能入座。</p></div></div>
        <div class="step-card"><div class="step-no">02</div><div><h4>选玩法，凑四人</h4><p>房主选血战、换三张、血流、推倒胡或词条乱斗。朋友没凑齐？加几位「雀灵」先练手，真人进房可直接顶替雀灵席位。</p></div></div>
        <div class="step-card"><div class="step-no">03</div><div><h4>听牌有提示，结算看得懂</h4><p>换三张、定缺一步步引导；听牌自动提示，番型、分数和查叫明细在每局结束后逐项列出。</p></div></div>
      </div>
    </section>

    <footer class="site-footer">
      <span>麻酱Party · 好友之间的小牌桌</span>
      <button class="link-btn" type="button" data-action="open-rules">${icon('book', 'sm')} 先看看规则与番型</button>
    </footer>
  </div>`;
}

/* ───────────── 通用顶栏 ───────────── */
function topbarDark(st, centerHTML = '', extraClass = '') {
  return `<header class="dark-topbar ${extraClass}">
    <div class="tb-left">
      <a class="brand light mini" href="/" data-action="open-leave" aria-label="麻酱Party">
        <span class="brand-seal">麻</span>
        <span class="brand-text"><span class="brand-name">麻酱Party</span></span>
      </a>
      ${st ? `<button class="gt-room" type="button" data-action="copy-code" title="复制房间码">${esc(st.code)} ${icon('copy')}</button>` : ''}
    </div>
    <div class="tb-center">${centerHTML}</div>
    <div class="tb-right">
      <div class="gt-icon-group">
        <button class="icon-btn light" type="button" data-action="open-rules" title="规则与番型" aria-label="规则与番型">${icon('book')}</button>
        <button class="icon-btn light ${S.music ? '' : 'off'}" type="button" data-action="toggle-music" title="${S.music ? '关闭背景音乐' : '开启背景音乐'}" aria-label="切换背景音乐">${icon('music')}<span class="slash"></span></button>
        <button class="icon-btn light ${S.sound ? '' : 'off'}" type="button" data-action="toggle-sound" title="${S.sound ? '关闭音效与报牌' : '开启音效与报牌'}" aria-label="切换音效与报牌">${icon('sound')}<span class="slash"></span></button>
        <button class="icon-btn light" type="button" data-action="open-leave" title="离开房间" aria-label="离开房间">${icon('exit')}</button>
      </div>
    </div>
  </header>`;
}

/* ───────────── 大厅 ───────────── */
function renderLobby(st) {
  const n = st.players.length;
  const me = playerAt(st, st.youSeat);
  const host = st.isHost;
  const meta = MODE_META[st.mode];

  const seatCards = Array.from({ length: 4 }, (_, i) => {
    const p = st.players[i];
    if (!p) {
      return `<div class="seat-card empty">
        <span class="seat-order">${SEAT_ORDER[i]}号位</span>
        ${icon('plus')}
        <b>${SEAT_ORDER[i]}号位 · 虚位以待</b>
        <span>${i === 0 ? '等待一位雀友入座' : '可邀请好友，或由房主请「雀灵」补位'}</span>
      </div>`;
    }
    const tags = [];
    if (p.isHost) tags.push('<span class="seat-tag host">房主</span>');
    if (p.seat === st.youSeat) tags.push('<span class="seat-tag you">你</span>');
    if (p.isBot) tags.push('<span class="seat-tag bot">雀灵</span>');
    if (!p.isBot && !p.connected) tags.push('<span class="seat-tag offline">离线</span>');
    if (!p.isHost) {
      if (p.ready) tags.push('<span class="seat-tag ready">已准备</span>');
      else tags.push('<span class="seat-tag notready">未准备</span>');
    }
    const removeBtn = host && p.isBot ? `<button class="remove-bot" type="button" data-action="remove-bot" data-seat="${i}" title="移出这位雀灵" aria-label="移出雀灵">${icon('x', 'sm')}</button>` : '';
    return `<div class="seat-card ${p.seat === st.youSeat ? 'me' : ''}">
      <span class="seat-order">${SEAT_ORDER[i]}号位</span>
      ${avatarHTML(p.name, i, p)}
      <div class="seat-info">
        <div class="seat-name-row"><span class="seat-name">${esc(p.name)}</span></div>
        <div class="seat-tags">${tags.join('')}</div>
        ${p.score !== 0 ? `<div class="seat-score">累计 ${fmtScore(p.score)} 分</div>` : ''}
      </div>
      ${removeBtn}
    </div>`;
  }).join('');

  const modeOptions = MODES.map((m) => {
    const mm = MODE_META[m];
    const selected = st.mode === m;
    return `<button class="mode-option ${selected ? 'selected' : ''} ${host ? '' : 'locked'}" type="button" data-action="set-mode" data-mode="${m}" ${host ? '' : 'aria-disabled="true"'}>
      <span class="mo-seal">${MODE_GLYPH[m]}</span>
      <span class="mo-body">
        <span class="mo-name">${esc(mm.name)} <small>${esc(mm.badge)}</small></span>
        <span class="mo-sub">${esc(mm.sub)}</span>
      </span>
    </button>`;
  }).join('');

  let tools = '';
  if (host) {
    tools = `<button class="btn btn-outline-light btn-sm" type="button" data-action="add-bot" ${n >= 4 ? 'disabled' : ''}>${icon('bot', 'sm')} 添加雀灵</button>
      <button class="btn btn-outline-light btn-sm" type="button" data-action="copy-link">${icon('link', 'sm')} 复制邀请链接</button>`;
  } else if (!st.hostOnline) {
    tools = `<button class="btn btn-gold btn-sm" type="button" data-action="claim-host">${icon('crown', 'sm')} 房主离线，接管房主</button>`;
  }

  let cta = '';
  let hint = '';
  let hintCls = '';
  if (host) {
    cta = `<button class="btn btn-gold btn-lg" type="button" data-action="start" ${st.canStart ? '' : 'disabled'}>${icon('sparkle')} 开始对局</button>`;
    if (n < 4) {
      hint = `还差 ${4 - n} 位 · 把房间码发给好友，或点「添加雀灵」补位`;
    } else if (!st.canStart) {
      hint = `还有 ${st.needReady} 位雀友未准备，等他们点「准备好了」就可以开局`;
      hintCls = 'warn';
    } else {
      hint = '四位雀友全部就位，可以开局了';
    }
  } else {
    const ready = me && me.ready;
    cta = `<button class="btn ${ready ? 'btn-outline-light' : 'btn-gold'} btn-lg" type="button" data-action="ready-toggle">${ready ? `${icon('check')} 已准备 · 点击取消` : `${icon('check')} 准备好了`}</button>`;
    hint = ready ? '已准备，等待房主开始对局' : '点一下「准备好了」，房主就能开局';
  }

  return `<div class="lobby-screen">
    ${topbarDark(st, `<span class="gt-pill mode">${esc(meta.name)}</span><span class="gt-pill hide-sm">好友房 · 等你入座</span>`)}
    <main class="lobby-wrap">
      <div class="lobby-head">
        <div>
          <div class="eyebrow">PRIVATE TABLE · ${esc(st.code)}</div>
          <div class="lobby-title-row"><h1>牌桌已开，等雀友入座</h1>${mascotImg('rabbit', 'lobby-title-mascot')}</div>
          <p>把房间码发给三位朋友；人不够时，也可以请「雀灵」来凑一桌。</p>
        </div>
        <div class="room-code-box">
          <button class="room-code-chip" type="button" data-action="copy-code" title="点击复制房间码">
            <span class="rc-label">房间码<small>点击复制</small></span>
            <span class="rc-code">${esc(st.code)}</span>
            ${icon('copy')}
          </button>
          <button class="btn btn-gold btn-lg" type="button" data-action="copy-link">${icon('link')} 复制邀请链接</button>
        </div>
      </div>

      <div class="lobby-layout">
        <section class="lobby-panel" aria-label="入座雀友"><div class="corner-mascot" style="right:14px;bottom:14px;top:auto;width:62px;height:62px;">${mascotImg('capybara')}</div>
          <div class="panel-title-row">
            <div class="panel-title">${icon('users')} 入座雀友 <span class="panel-sub">${n} / 4</span></div>
            <span class="panel-sub">${st.isHost ? '空位可以邀请好友或添加雀灵' : '等待房主凑齐四人'}</span>
          </div>
          <div class="seats-grid">${seatCards}</div>
          <div class="lobby-foot">
            <button class="link-btn" type="button" data-action="open-rules">${icon('book', 'sm')} 规则与番型一览</button>
            <button class="link-btn" type="button" data-action="open-leave">${icon('exit', 'sm')} 离开房间</button>
          </div>
        </section>

        <section class="lobby-panel" aria-label="玩法设置"><div class="corner-mascot" style="left:172px;right:auto;top:-34px;width:56px;height:56px;">${mascotImg(st.mode === 'tiaowen' ? 'fox' : 'duck_crown')}</div>
          <div class="panel-title-row">
            <div class="panel-title">${icon('sparkle')} 选择玩法</div>
            <span class="panel-sub">${host ? '房主点击即可切换' : '由房主选择，当前已锁定'}</span>
          </div>
          <div class="mode-picker">${modeOptions}</div>
          <div class="mode-detail">
            <b>${esc(meta.name)}</b> · ${esc(meta.desc)}
            <div class="tag-row">${meta.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}${st.mode === 'tiaowen' ? '<span class="tag">每局随机抽词条</span>' : '<span class="tag">8 番封顶</span>'}</div>
            <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;"><button class="rule-mini-btn ${st.mode === 'tiaowen' ? 'pink' : 'mint'}" type="button" data-action="open-tiaowen-rules">🃏 翻看 ${RULES.length} 条卡通词条图鉴</button></div>
          </div>
          <div class="lobby-actions">
            <div class="lobby-tools">${tools}</div>
            <div class="lobby-cta">
              ${cta}
              <div class="lobby-hint ${hintCls}">${esc(hint)}</div>
            </div>
          </div>
        </section>
      </div>
    </main>
  </div>`;
}

/* ───────────── 对局界面 ───────────── */
function backRow(count, seat = 0) {
  let out = '';
  const n = Math.max(0, Math.min(14, count | 0));
  for (let i = 0; i < n; i++) out += renderBack('', (i + seat * 3) % 12);
  return out;
}

function seatChipHTML(st, seat, p, nameOverride) {
  const name = nameOverride ?? p.name;
  const rel = ((seat - st.youSeat) + 4) % 4;
  const playing = st.phase === 'playing';
  const active = playing && st.turn === seat && st.stage === 'discard' && !st.pending;
  const tags = [];
  if (seat === st.dealer) tags.push('<span class="chip-tag zhuang">庄</span>');
  if (isSichuan(st.mode) && p.dingque !== null && p.dingque !== undefined && (playing || st.phase === 'finished')) {
    tags.push(`<span class="chip-tag que ${playing ? 'done' : ''}">缺${SUIT_GLYPH[p.dingque]}</span>`);
  }
  if (p.huCount > 0) tags.push(`<span class="chip-tag hu">${p.isHu && p.huCount === 1 ? '已胡' : `已胡×${p.huCount}`}</span>`);
  if (p.isBot) tags.push('<span class="chip-tag bot">托管</span>');
  else if (!p.connected) tags.push('<span class="chip-tag off">离线</span>');
  const delta = p.roundDelta || 0;
  return `<div class="seat-chip ${active ? 'active' : ''}">
    ${avatarHTML(name, seat, p)}
    <div class="chip-main">
      <div class="chip-name-row">
        <span class="chip-name">${esc(name)}</span>
        <span class="chip-rel">${REL_LABEL[rel]}</span>
        ${tags.join('')}
      </div>
      <div class="chip-money">${p.score} 分${delta ? `<span class="delta ${deltaClass(delta)}">${fmtScore(delta)}</span>` : ''}</div>
    </div>
  </div>`;
}

function renderOpponent(st, rel) {
  const seat = (st.youSeat + rel) % 4;
  const p = playerAt(st, seat);
  if (!p) return '';
  const chip = seatChipHTML(st, seat, p);
  const allHand = st.mode === 'tiaowen' && Array.isArray(p.hand) && p.hand.length ? p.hand : null;
  const ruleBox = oppRuleBoxHTML(st, seat, p, allHand);
  if (rel === 2) {
    const won = p.isHu ? `<div class="won-strip">${icon('check', 'sm')} 已胡 · 等待结算</div>` : '';
    const backs = p.isHu ? '' : allHand
      ? `<div class="opp-all-hand">${allHand.map((t) => renderTile(t, { cls: 'tile-mini' })).join('')}</div>`
      : `<div class="hand-backs top-row">${backRow(p.handCount, seat)}</div>`;
    const melds = p.melds && p.melds.length ? `<div class="top-melds">${miniMeldsHTML(p.melds)}</div>` : '';
    return `<div class="pos-top">${chip}${won}${backs}${ruleBox}${melds}</div>`;
  }
  const side = rel === 1 ? 'right' : 'left';
  const backs = p.isHu || allHand ? '' : `<div class="hand-backs side-col">${backRow(p.handCount, seat)}</div>`;
  const won = p.isHu ? `<div class="won-strip">${icon('check', 'sm')} 已胡</div>` : '';
  const melds = p.melds && p.melds.length ? `<div class="side-melds">${miniMeldsHTML(p.melds)}</div>` : '';
  return `<div class="pos-${side}">${backs}<div class="side-info">${chip}${allHand ? `<div class="opp-all-hand">${allHand.map((t) => renderTile(t, { cls: 'tile-mini' })).join('')}</div>` : ''}${ruleBox}${won}${melds}</div></div>`;
}

function renderRiver(st, rel, seat) {
  const p = playerAt(st, seat);
  const discards = (p && p.discards) || [];
  const last = st.lastDiscard;
  const tiles = discards
    .map((d) => {
      const isLatest = last && last.seq === d.seq;
      let cls = 'tile-mini';
      if (isLatest) cls += last.hu ? ' latest hu' : ' latest';
      if (d.fromGang) cls += ' from-gang';
      return renderTile(d.tile, { cls });
    })
    .join('');
  return `<div class="river river-${RIVER_CLASS[rel]}" aria-label="${esc(playerName(st, seat))}的牌河">${tiles}</div>`;
}

function computeHints(st) {
  const me = st.me;
  const p = playerAt(st, st.youSeat);
  const empty = { hints: [], waitMap: new Map(), waits: [], hasQ: false };
  if (!me || !p || st.phase !== 'playing') return empty;
  const hand = me.hand || [];
  const dq = me.dingque;
  const hasQ = isSichuan(st.mode) && hasDingque(hand, dq);
  if (hasQ) return { ...empty, hasQ: true };
  let hints = [];
  let waits = [];
  try {
    if (hand.length % 3 === 2) hints = getTingHints(hand, p.melds || [], st.mode, dq) || [];
    else if (hand.length % 3 === 1) waits = getWaitTiles(hand, p.melds || [], st.mode, dq) || [];
  } catch (err) {
    console.warn('hint error', err);
  }
  const waitMap = new Map();
  for (const h of hints) if (!waitMap.has(h.discard)) waitMap.set(h.discard, h.waits);
  return { hints, waitMap, waits, hasQ: false };
}

function hintBarHTML(st, hintInfo) {
  if (st.phase === 'swap') return '<span class="hint-pill muted">换三张 · 选三张同花色的牌</span>';
  if (st.phase === 'dingque') return '<span class="hint-pill muted">定缺 · 选一门花色先打完</span>';
  if (st.phase === 'finished') return '<span class="hint-pill muted">本局已结束 · 查看结算</span>';
  if (st.mode === 'tiaowen' && st.canDiscard && st.me && st.me.ruleBlockHint) {
    return `<span class="hint-pill rule-hint">🚫 牌型可胡但词条禁止：${esc(st.me.ruleBlockHint)}</span>`;
  }
  const me = st.me;
  if (!me) return '';
  if (hintInfo.hasQ) {
    return `<span class="hint-pill muted">先打完缺门牌（缺${SUIT_GLYPH[me.dingque] ?? ''}）</span>`;
  }
  const { hints, waits, waitMap } = hintInfo;
  if (hints.length) {
    const selTile = S.selectedIndex !== null ? me.hand[S.selectedIndex] : undefined;
    if (selTile !== undefined) {
      const w = waitMap.get(selTile);
      if (w && w.length) return `<span class="hint-pill ting">打 ${esc(tileName(selTile))} → 听 ${esc(waitsText(w))}</span>`;
      return `<span class="hint-pill muted">打 ${esc(tileName(selTile))} 不听牌</span>`;
    }
    if (st.canDiscard) {
      const shown = hints.slice(0, 3);
      const chips = shown.map((h) => `<span class="hint-pill ting">打${esc(tileName(h.discard))} 听${esc(waitsText(h.waits))}</span>`).join('');
      return `${chips}${hints.length > shown.length ? `<span class="hint-pill muted">+${hints.length - shown.length}</span>` : ''}`;
    }
    return `<span class="hint-pill muted">提示：有 ${hints.length} 种打法可听牌</span>`;
  }
  if (waits.length) return `<span class="hint-pill ting">已听：${esc(waitsText(waits))}</span>`;
  if (me.hand.length % 3 === 1) return '<span class="hint-pill muted">未听牌</span>';
  return '<span class="hint-pill muted">暂无听口</span>';
}

function decisionTimerHTML(deadline, total) {
  if (!deadline) return '';
  return `<div class="decision-timer">
    <div class="timer-track"><div class="timer-fill" data-deadline="${deadline}" data-total="${total || 1}"></div></div>
    <span class="timer-num" data-deadline="${deadline}">…</span>
  </div>`;
}

function waitingLine(text, withDots = true) {
  return `<div class="waiting-inline"><span class="pulse-dot"></span> ${esc(text)}${withDots ? ' <span class="dots"></span>' : ''}</div>`;
}

function controlZoneHTML(st, hintInfo) {
  const me = st.me;
  const meP = playerAt(st, st.youSeat);
  if (!me || !meP) return '<div class="control-zone"></div>';
  const timings = st.timings || {};

  /* 换三张 */
  if (st.phase === 'swap') {
    const submitted = me.swapChoice || S.localSwapSent;
    if (submitted) {
      return `<div class="control-zone"><div class="decision-card">
        <div class="decision-main"><div class="decision-title">${icon('swap')} 已提交换三张</div><div class="decision-desc">等待其他雀友选好牌，三张牌会同时交换。</div></div>
        ${decisionTimerHTML(st.phaseDeadline, timings.phase)}
      </div></div>`;
    }
    const indices = [...S.swapSel].filter((i) => i >= 0 && i < me.hand.length);
    const tiles = indices.map((i) => me.hand[i]);
    const count = tiles.length;
    const suits = new Set(tiles.map((t) => suitOf(t)));
    const sameSuit = count > 0 && suits.size === 1;
    const canSubmit = count === 3 && sameSuit;
    let desc = '从手牌中点选三张同一花色（万、筒或条）的牌，开局时与其他雀友同时交换。建议从张数最少的那门花色里选。';
    if (count > 0 && count < 3) desc = `已选 ${count} 张，还需要再选 ${3 - count} 张同花色的牌。`;
    if (count === 3 && !sameSuit) desc = '这三张牌不是同一花色，请取消一张后换成同花色的牌。';
    if (canSubmit) desc = `将用 ${SUIT_GLYPH[[...suits][0]]} 的「${tiles.map((t) => tileName(t)).join('、')}」进行交换。`;
    return `<div class="control-zone"><div class="decision-card prompt">
      <div class="decision-main">
        <div class="decision-title">${icon('swap')} 换三张 · 选三张同花色的牌</div>
        <div class="decision-desc">${esc(desc)}</div>
      </div>
      <div class="swap-progress">${count}<small>/3</small></div>
      ${decisionTimerHTML(st.phaseDeadline, timings.phase)}
      <div class="decision-actions">
        ${count ? `<button class="btn btn-ghost btn-sm" type="button" data-action="clear-swap">清空</button>` : ''}
        <button class="act-btn play" type="button" data-action="confirm-swap" ${canSubmit ? '' : 'disabled'}>确认换牌</button>
      </div>
    </div></div>`;
  }

  /* 定缺 */
  if (st.phase === 'dingque') {
    const chosen = me.dingque !== null ? me.dingque : S.localDingque;
    if (chosen !== null && chosen !== undefined) {
      return `<div class="control-zone"><div class="decision-card">
        <div class="decision-main"><div class="decision-title">${icon('check')} 已定缺：${SUIT_GLYPH[chosen]}</div><div class="decision-desc">这一门的牌要优先全部打出，且不能胡缺门牌。等待其他雀友定缺。</div></div>
        ${decisionTimerHTML(st.phaseDeadline, timings.phase)}
      </div></div>`;
    }
    const counts = [0, 1, 2].map((s) => me.hand.filter((t) => suitOf(t) === s).length);
    const minCount = Math.min(...counts);
    const rec = counts.indexOf(minCount);
    const suitBtns = [0, 1, 2]
      .map(
        (s) => `<button class="suit-btn" type="button" data-action="choose-dingque" data-suit="${s}">
          ${counts[s] === minCount ? '<span class="rec-badge">推荐 · 张数最少</span>' : ''}
          <span class="suit-glyph">${SUIT_GLYPH[s]}</span>
          <span class="suit-count">${counts[s]} 张</span>
        </button>`
      )
      .join('');
    return `<div class="control-zone"><div class="decision-card prompt">
      <div class="decision-main">
        <div class="decision-title">${icon('info')} 定缺 · 选择你要缺的花色</div>
        <div class="decision-desc">定缺后，手里这一门的牌必须全部打出，也不能碰、杠或胡这一门。点击花色立即确定，不可更改。</div>
      </div>
      ${decisionTimerHTML(st.phaseDeadline, timings.phase)}
      <div class="decision-actions"><div class="suit-picker">${suitBtns}</div></div>
    </div></div>`;
  }

  /* 出牌与响应阶段 */
  if (st.phase === 'playing') {
    const prompt = st.prompt;
    const fromP = prompt ? playerAt(st, prompt.from) : null;
    const fromName = fromP ? (prompt.from === st.youSeat ? '你' : fromP.name) : '雀友';

    if (prompt) {
      const isRob = prompt.kind === 'rob';
      const options = prompt.options || [];
      if (S.pendingSent || st.waitingClaim) {
        return `<div class="control-zone"><div class="decision-card ${isRob ? 'rob' : 'prompt'}">
          <div class="decision-main">
            <div class="decision-title">已选择，等待其他雀友响应</div>
            <div class="decision-desc">${isRob ? '抢杠胡按顺序判定，若无人抢胡则补杠生效。' : '若没有其他玩家胡牌或杠碰，将按当前结果处理。'}</div>
          </div>
          ${decisionTimerHTML(prompt.deadline || (st.pending && st.pending.deadline), timings.claim)}
        </div></div>`;
      }
      const btns = options
        .map((opt) => {
          if (opt.type === 'hu') {
            return `<button class="act-btn hu" type="button" data-action="claim" data-claim="hu">${isRob ? '抢杠胡' : '胡'}</button>`;
          }
          if (opt.type === 'gang') return '<button class="act-btn gang" type="button" data-action="claim" data-claim="gang">杠</button>';
          if (opt.type === 'peng') return '<button class="act-btn peng" type="button" data-action="claim" data-claim="peng">碰</button>';
          if (opt.type === 'chi') {
            const label = twoTilesLabel(opt.tiles);
            return `<button class="act-btn chi" type="button" data-action="claim" data-claim="chi" data-tiles="${(opt.tiles || []).join(',')}">吃<small>${esc(label)}</small></button>`;
          }
          return '';
        })
        .join('');
      const desc = isRob
        ? '这张牌可以胡！抢杠胡额外 +1 番；不抢请点「过」。'
        : `可以${options.some((o) => o.type === 'hu') ? '胡牌、' : ''}${options.some((o) => o.type === 'gang') ? '杠、' : ''}${options.some((o) => o.type === 'peng') ? '碰' : ''}${options.some((o) => o.type === 'chi') ? '或吃' : ''}，不需要就点「过」。`;
      return `<div class="control-zone"><div class="decision-card ${isRob ? 'rob' : 'prompt'}">
        <div class="decision-main">
          <div class="decision-title">${isRob ? '抢杠胡' : '请响应'} · ${esc(fromName)}${isRob ? '补杠' : '打出'} ${inlineTile(prompt.tile)}</div>
          <div class="decision-desc">${esc(desc)}</div>
        </div>
        ${decisionTimerHTML(prompt.deadline || (st.pending && st.pending.deadline), timings.claim)}
        <div class="decision-actions">${btns}<button class="act-btn pass" type="button" data-action="pass">过</button></div>
      </div></div>`;
    }

    if (st.waitingClaim) {
      return `<div class="control-zone">${waitingLine('已选择，等待其他玩家响应', false)}</div>`;
    }

    if (st.canDiscard) {
      const actions = st.actions || { hu: false, angang: [], bugang: [] };
      const selTile = S.selectedIndex !== null ? me.hand[S.selectedIndex] : undefined;
      let btns = '';
      if (actions.hu) btns += '<button class="act-btn hu" type="button" data-action="self-hu">胡</button>';
      for (const t of actions.angang || []) {
        btns += `<button class="act-btn gang" type="button" data-action="self-gang" data-gang="angang" data-tile="${t}">暗杠<small>${esc(tileName(t))}</small></button>`;
      }
      for (const t of actions.bugang || []) {
        btns += `<button class="act-btn gang" type="button" data-action="self-gang" data-gang="bugang" data-tile="${t}">补杠<small>${esc(tileName(t))}</small></button>`;
      }
      btns += `<button class="act-btn play" type="button" data-action="discard-selected" ${selTile === undefined ? 'disabled' : ''}>打出${selTile !== undefined ? `<small>${esc(tileName(selTile))}</small>` : ''}</button>`;
      return `<div class="control-zone"><div class="control-bar">
        <div class="turn-status"><span class="pulse-dot"></span> 轮到你出牌${st.mode === 'tiaowen' && meP.ruleId === 'pr_think_5s' ? ' · ⏰ 词条限时5秒！' : ''}${selTile === undefined ? ' · 点手牌选中，再点一次打出' : ` · 已选 ${esc(tileName(selTile))}`}</div>
        <div class="actions">${btns}</div>
      </div></div>`;
    }

    if (meP.isHu) {
      return `<div class="control-zone">${waitingLine('你已胡牌，等待其他雀友继续血战', false)}</div>`;
    }
    let status = '牌局进行中';
    if (st.stage === 'claim') {
      status = st.lastDiscard ? `等待响应 · ${playerName(st, st.lastDiscard.player)} 打出 ${tileName(st.lastDiscard.tile)}` : '等待其他玩家响应';
    } else if (st.stage === 'discard' && st.turn !== undefined) {
      status = `等待 ${st.turn === st.youSeat ? '你' : playerName(st, st.turn)} 出牌`;
    }
    return `<div class="control-zone">${waitingLine(status)}</div>`;
  }

  /* 已结算 */
  if (st.phase === 'finished') {
    return `<div class="control-zone"><div class="control-bar">
      <div class="turn-status"><b>本局已结算</b> · 看看谁胡了、谁要查叫</div>
      <div class="actions"><button class="btn btn-outline-light btn-sm" type="button" data-action="open-result">查看结算</button></div>
    </div></div>`;
  }
  return '<div class="control-zone"></div>';
}

function centerSubText(st) {
  if (st.phase === 'swap') return '等待换牌';
  if (st.phase === 'dingque') return '等待定缺';
  if (st.phase === 'finished') return '查看结算';
  if (st.phase !== 'playing') return '';
  if (st.prompt) return st.prompt.kind === 'rob' ? '抢杠胡判定' : '等待响应';
  if (st.pending) return '等待响应';
  if (st.stage === 'discard' && st.turn !== undefined) {
    return st.turn === st.youSeat ? '轮到你出牌' : `${playerName(st, st.turn)} 出牌`;
  }
  return '牌局进行中';
}

function renderGame(st) {
  const me = st.me;
  const meP = playerAt(st, st.youSeat);
  const meta = MODE_META[st.mode] || { name: '麻将' };
  if (st.phase === 'rule' && st.mode === 'tiaowen') {
    return `<div class="game-screen rule-game-screen">
      ${topbarDark(st, `<span class="gt-pill mode">词条乱斗</span><span class="gt-pill hide-sm">第 <b>${st.round}</b> 局 · 抽取专属词条</span>`)}
      <main class="rule-phase-main">${rulePhaseHTML(st)}</main>
    </div>`;
  }
  const legalSet = st.mode === 'tiaowen' && st.canDiscard && me && Array.isArray(me.legalTiles) && me.legalTiles.length ? new Set(me.legalTiles) : null;
  const hintInfo = computeHints(st);
  const hand = (me && me.hand) || [];
  const canSwapSelect = st.phase === 'swap' && me && !me.swapChoice && !S.localSwapSent;
  const interactive = canSwapSelect || (st.phase === 'playing' && !!st.canDiscard);

  let drawnIndex = -1;
  if (st.phase === 'playing' && me && me.drawn && me.lastDraw !== null && me.lastDraw !== undefined) {
    drawnIndex = hand.lastIndexOf(me.lastDraw);
  }

  const handHTML =
    hand
      .map((t, i) => {
        let cls = '';
        const bannedByRule = !!(legalSet && !legalSet.has(t));
        if (bannedByRule) cls += ' rule-banned';
        if (st.phase === 'playing' && S.selectedIndex === i) cls += ' selected';
        if (canSwapSelect && S.swapSel.has(i)) cls += ' swap-selected';
        if (st.phase === 'playing' && st.canDiscard && S.selectedIndex === i) cls += ' discard-candidate';
        let extra = '';
        if (!hintInfo.hasQ && hintInfo.waitMap.has(t)) extra += '<span class="ting-mark">听</span>';
        if (i === drawnIndex) extra += '<span class="drawn-mark"></span>';
        const banTitle = bannedByRule && st.me.illegalReasons && st.me.illegalReasons[t] ? `词条限制：${st.me.illegalReasons[t]}` : '';
        return renderHandTile(t, i, { cls, extra, title: banTitle });
      })
      .join('') || '<div class="hand-placeholder">手牌整理中…</div>';

  const turnActive = st.phase === 'playing' && st.turn !== undefined && st.stage === 'discard' && !st.pending;
  const turnRel = turnActive ? ((st.turn - st.youSeat) + 4) % 4 : -1;
  const hasCenterTimer = st.phase === 'playing' && st.stage === 'discard' && st.turnDeadline && !st.pending && !st.prompt;

  const centerLabel = st.phase === 'swap' ? '换三张' : st.phase === 'dingque' ? '定缺中' : st.phase === 'finished' ? '本局结束' : '牌墙余牌';

  const center = `<div class="center-disc ${hasCenterTimer ? 'has-timer' : ''}">
    <span class="turn-dot d-top ${turnRel === 2 ? 'active' : ''}"></span>
    <span class="turn-dot d-right ${turnRel === 1 ? 'active' : ''}"></span>
    <span class="turn-dot d-bottom ${turnRel === 0 ? 'active' : ''}"></span>
    <span class="turn-dot d-left ${turnRel === 3 ? 'active' : ''}"></span>
    <div class="cd-label">${centerLabel}</div>
    <div class="cd-num">${st.wallRemaining}</div>
    <div class="cd-sub">张</div>
    <div class="cd-phase">${esc(centerSubText(st))}</div>
    ${hasCenterTimer ? `<div class="seat-timer"><div class="timer-fill" data-deadline="${st.turnDeadline}" data-total="${(st.timings && st.timings.turn) || 1}"></div></div>` : ''}
  </div>`;

  const rivers = [0, 1, 2, 3].map((rel) => renderRiver(st, rel, (st.youSeat + rel) % 4)).join('');

  const emotePop = S.emoteOpen
    ? `<div class="emote-pop">${EMOTES.map((t) => `<button class="emote-opt" type="button" data-action="emote" data-text="${esc(t)}">${esc(t)}</button>`).join('')}</div>`
    : '';

  const topline = `<div class="my-topline">
    ${meP ? seatChipHTML(st, st.youSeat, meP) : ''}
    <div class="hint-bar">${hintBarHTML(st, hintInfo)}</div>
    <div class="my-tools">
      <div class="emote-wrap">
        <button class="icon-btn light" type="button" data-action="toggle-emote" title="发一句快捷语" aria-label="快捷表情">${icon('smile')}</button>
        ${emotePop}
      </div>
    </div>
  </div>`;

  const myArea = `<div class="my-area">
    ${myRuleBarHTML(st)}
    ${topline}
    ${meP && meP.melds && meP.melds.length ? `<div class="my-melds">${miniMeldsHTML(meP.melds)}</div>` : ''}
    <div class="hand ${interactive ? 'interactive' : ''}">${handHTML}</div>
    ${controlZoneHTML(st, hintInfo)}
  </div>`;

  const topCenter = `<span class="gt-pill mode">${esc(meta.name)}</span><span class="gt-pill hide-sm">第 <b>${st.round}</b> 局</span><span class="gt-pill hide-md">余牌 <b>${st.wallRemaining}</b></span>`;

  return `<div class="game-screen">
    ${topbarDark(st, topCenter, 'game-topbar')}
    <main class="game-main">
      <section class="felt" aria-label="牌桌">
        <div class="felt-decos" aria-hidden="true">
          <span class="felt-buddy fb-tl">${mascotImg('panda')}</span>
          <span class="felt-buddy fb-tr">${mascotImg('tiger')}</span>
          <span class="felt-buddy fb-bl">${mascotImg('duck')}</span>
          <span class="felt-buddy fb-br">${mascotImg('pig')}</span>
        </div>
        ${renderOpponent(st, 2)}
        ${renderOpponent(st, 3)}
        ${renderOpponent(st, 1)}
        ${rivers}
        ${center}
      </section>
      ${myArea}
    </main>
  </div>`;
}


/* ───────────── 词条乱斗与百兽卡通辅助函数 ───────────── */
const SKILL_LABEL = {
  dealer_swap: '🔀 指定两人换牌',
  peek_left: '👀 偷看左家1张',
  peek_right: '👀 偷看右家1张',
  peek_wall3: '🀄 看牌墙顶3张',
  designate_show: '👉 指定公开手牌',
  ask_show: '🙋 要求展示手牌',
};

function ruleStyleVars(r) {
  const c = r.catInfo || {};
  return `--rc-bg:${c.bg || '#FFF3D6'};--rc-accent:${c.accent || '#D88A2D'};--rc-ribbon:${c.ribbon || '#FFE3A3'};`;
}

function zodiacInline(zi) {
  return `<img class="mascot-img" src="${zodiacSrc(zi || 0)}" alt="" draggable="false" />`;
}

function ruleCardHTML(ruleId, { compact = false, param = null } = {}) {
  const r = RULE_MAP[ruleId];
  if (!r) return '';
  const idx = RULES.findIndex((x) => x.id === r.id) + 1;
  const isDigit = r.id === 'hr_ban_digit';
  return `<article class="rule-card ${compact ? 'compact' : ''}" style="${ruleStyleVars(r)}">
    <div class="rc-ribbon">
      <span class="rc-cat"><i class="rc-dot"></i>${esc(r.catInfo.short)}</span>
      <span class="rc-no">NO.${String(idx).padStart(3, '0')}</span>
    </div>
    <div class="rc-body">
      <div class="rc-text">${esc(r.text)}</div>
      <div class="rc-zodiac-wrap">${zodiacInline(r.zodiac)}</div>
    </div>
    <div class="rc-foot">
      ${isDigit && param ? `<span class="rc-tag">🎯 本局禁用数字：${esc(param)}</span>` : ''}
      ${r.skill ? `<span class="rc-tag">✨ 带专属技能</span>` : ''}
      ${r.note ? `<div class="rc-note">📌 线上执行：${esc(r.note)}</div>` : ''}
    </div>
  </article>`;
}

function heroZooStageHTML() {
  const bubbles = [
    { key: 'tiger', name: '寅虎', left: 7, top: 10, delay: '0s' },
    { key: 'rabbit', name: '卯兔', left: 39, top: 4, delay: '.3s' },
    { key: 'dragon', name: '辰龙', left: 71, top: 10, delay: '.6s' },
    { key: 'fox', name: '小狐狸', left: 80, top: 38, delay: '.15s' },
    { key: 'corgi', name: '柯基', left: 79, top: 62, delay: '.45s' },
    { key: 'capybara', name: '卡皮巴拉', left: 4, top: 61, delay: '.75s' },
    { key: 'croc', name: '小鳄鱼', left: 5, top: 38, delay: '.2s' },
    { key: 'duck_crown', name: '皇冠鸭', left: 22, top: 73, delay: '.55s' },
    { key: 'cat', name: '橘猫', left: 41, top: 73, delay: '.4s' },
    { key: 'frog', name: '青蛙君', left: 60, top: 73, delay: '.85s' },
  ];
  return `<div class="zoo-stage">
    <div class="zoo-stage-sun"></div>
    ${zodiacSrc && ''}
    ${bubbles.map((b) => `<div class="zoo-bubble" style="left:${b.left}%;top:${b.top}%;animation-delay:${b.delay}">${mascotImg(b.key)}<small>${esc(b.name)}</small></div>`).join('')}
    <div class="zoo-king">${mascotImg('panda', '', '', true)}</div>
  </div>`;
}

function zooShowcaseHTML() {
  const palette = ['#fff2d9', '#ffe7ef', '#e3f6ee', '#e6f2ff', '#f3ebff', '#fff0e2'];
  const items = [
    ...ZODIAC_MASCOTS.map((z, i) => ({ key: z.key, name: z.name, badge: `生肖${z.short}`, bg: palette[i % palette.length] })),
    ...EXTRA_MASCOTS.map((m, i) => ({ key: m.key, name: m.name, badge: '百兽', bg: palette[(i + 3) % palette.length] })),
  ];
  return `<div class="zoo-board">

    <div class="zoo-grid">${items.map((it) => `<div class="zoo-item" style="--zi-bg:${it.bg}" title="${esc(it.name)}"><span class="zi-badge">${esc(it.badge)}</span>${mascotImg(it.key).replace('<img ', '<img loading="lazy" decoding="async" ')}<span>${esc(it.name)}</span></div>`).join('')}</div>
  </div>`;
}

function rulePillHTML(st, seat, p) {
  if (!st || st.mode !== 'tiaowen' || !p || !p.ruleId || !RULE_MAP[p.ruleId]) return '';
  const r = RULE_MAP[p.ruleId];
  const paramTag = r.id === 'hr_ban_digit' && p.ruleParam ? `（禁打${p.ruleParam}）` : '';
  return `<button type="button" class="seat-rule-pill" style="${ruleStyleVars(r)}" data-action="view-rule" data-seat="${seat}" title="${esc(r.text)}${r.note ? '｜' + esc(r.note) : ''}（点击查看词条详情）">${zodiacInline(r.zodiac)}<span>${esc(r.text)}${esc(paramTag)}</span></button>`;
}

function oppRuleBoxHTML(st, seat, p, allHand) {
  if (!st || st.mode !== 'tiaowen') return '';
  const tags = [];
  if (p.handName) tags.push(`<span class="p-mini-tag name">名：${esc(p.handName)}</span>`);
  if (p.wantTile !== null && p.wantTile !== undefined) tags.push(`<span class="p-mini-tag">想打：${esc(tileName(p.wantTile))}</span>`);
  if (Array.isArray(p.publicWaits) && p.publicWaits.length && p.ruleId === 'wn_ting_public') {
    tags.push(`<span class="p-mini-tag wait">听：${esc(waitsText(p.publicWaits))}</span>`);
  }
  const revealed = !allHand && Array.isArray(p.publicTiles) && p.publicTiles.length && !p.isHu
    ? `<div class="opp-revealed" title="公开手牌">${p.publicTiles.map((t) => renderTile(t, { cls: 'tile-mini' })).join('')}</div>`
    : '';
  return `<div class="opp-rule-box">${rulePillHTML(st, seat, p)}${tags.length ? `<div class="opp-extra-tags">${tags.join('')}</div>` : ''}${revealed}</div>`;
}

function myRuleBarHTML(st) {
  if (!st || st.mode !== 'tiaowen') return '';
  const meP = playerAt(st, st.youSeat);
  const me = st.me;
  if (!meP || !meP.ruleId || !RULE_MAP[meP.ruleId]) return '';
  const r = RULE_MAP[meP.ruleId];
  const skillLabel = r.skill && SKILL_LABEL[r.skill];
  const priv = me && me.rulePrivate;
  const peekCount = priv ? (priv.wallPeek && priv.wallPeek.length ? 1 : 0) + (Array.isArray(priv.peeks) ? priv.peeks.length : 0) : 0;
  const myFull = st.players[st.youSeat];
  return `<div class="my-rule-bar mine" style="${ruleStyleVars(r)}">
    ${zodiacInline(r.zodiac)}
    <div class="my-rule-text" data-action="view-rule" data-seat="${st.youSeat}" title="点击查看完整词条与说明">🃏 我的词条｜${esc(r.text)}${r.id === 'hr_ban_digit' && meP.ruleParam ? `（已选禁打数字：${esc(meP.ruleParam)}）` : ''}</div>
    <div class="my-rule-actions">
      ${skillLabel && st.phase === 'playing' ? `<button type="button" class="rule-mini-btn pink" data-action="open-rule-skill">${skillLabel}</button>` : ''}
      ${peekCount ? `<button type="button" class="rule-mini-btn mint" data-action="open-rule-peek">🔍 私密情报(${peekCount})</button>` : ''}
      ${meP.ruleId === 'pr_hand_name' && st.phase === 'playing' ? `<input id="hand-name-input" class="hand-name-input" maxlength="10" placeholder="给手牌取名" value="${esc(S.handNameDraft || meP.handName || '')}" /><button type="button" class="rule-mini-btn" data-action="rule-rename">改名</button>` : ''}
      <button type="button" class="rule-mini-btn" data-action="view-rule" data-seat="${st.youSeat}">详情</button>
    </div>
  </div>`;
}

function rulePhaseHTML(st) {
  const timings = st.timings || {};
  const me = st.me || {};
  const meP = playerAt(st, st.youSeat) || {};
  const myRule = meP.ruleId && RULE_MAP[meP.ruleId];
  const slots = [0, 1, 2, 3].map((seat) => {
    const p = playerAt(st, seat) || {};
    return `<div class="rule-seat-slot">
      <div class="rule-seat-head">${avatarHTML(p.name || '雀友', seat, p)}<span class="rule-seat-name">${esc(p.name || '雀友')}${seat === st.youSeat ? '（你）' : ''}</span><span class="rule-stamp ${p.ruleReady ? 'ok' : ''}">${p.ruleReady ? '已收下 ✅' : '看词条中'}</span></div>
      ${ruleCardHTML(p.ruleId, { param: p.ruleParam })}
    </div>`;
  }).join('');

  const digitBox = myRule && myRule.id === 'hr_ban_digit'
    ? `<div class="rule-digit-box"><span>🎯 选一个小数字禁用（1–9）：</span>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button type="button" class="digit-btn ${meP.ruleParam === d ? 'active' : ''}" data-action="rule-digit" data-digit="${d}">${d}</button>`).join('')}</div>`
    : '';

  return `<div class="rule-stage-card">
    <div class="rule-stage-head">
      <div class="rule-stage-title">${mascotImg('fox')}<div><h2>🃏 词条乱斗 · 抽取你的专属词条！</h2><p>每小局每人一张、全桌公开，只约束抽到它的玩家本人。下一小局重新抽取。</p></div></div>
      <div class="rule-timer-pill"><b class="timer-num" data-deadline="${st.phaseDeadline || 0}">…</b><small>读词条倒计时</small></div>
    </div>
    <div class="rule-grid-4">${slots}</div>
    <div class="rule-ready-bar">
      ${digitBox}
      <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;">
        ${me.canReroll ? `<button type="button" class="btn btn-paper btn-lg" data-action="rule-reroll">🎲 上局最后胡牌特权：重抽一张</button>` : ''}
        <button type="button" class="btn btn-primary btn-lg rule-ready-btn" data-action="rule-ready" ${meP.ruleReady ? 'disabled' : ''}>${meP.ruleReady ? '✅ 已收下词条 · 等待小伙伴…' : '🎉 我读懂啦，收下这张词条！'}</button>
      </div>
      ${myRule && myRule.note ? `<div class="rc-note" style="max-width:680px;text-align:center;">📌 你的词条线上口径：${esc(myRule.note)}</div>` : ''}
    </div>
  </div>`;
}

function tiaowenDexHTML() {
  const filter = S.ruleCatFilter || 'all';
  const shown = filter === 'all' ? RULES : RULES.filter((r) => r.cat === filter);
  const chips = [{ key: 'all', short: `全部 (${RULES.length})` }, ...RULE_CATEGORIES.map((c) => ({ key: c.key, short: `${c.short} (${RULES.filter((r) => r.cat === c.key).length})` }))]
    .map((c) => `<button type="button" class="cat-chip ${filter === c.key ? 'active' : ''}" data-action="rule-cat-filter" data-cat="${c.key}">${esc(c.short)}</button>`)
    .join('');
  return `<div class="rule-dex-intro">
    <b>🃏 词条乱斗怎么玩？</b><br />
    ① 每小局开局四人各随机抽一张专属词条，<b>全桌公开</b>，只约束抽到它的玩家本人；下一小局重新抽。<br />
    ② 共八大类 ${RULES.length} 条线上可判定的词条（纯线下动作类如“闭眼三秒、报水果名”已按你的意见剔除）。<br />
    ③ 少数改变手牌张数的词条按「线上口径」微调（如交出改为互换、多弃配套补摸），保证 13 张手牌框架完整、永不卡死，具体以每张卡上的「线上执行」说明为准。
  </div>
  <div class="rule-cat-bar">${chips}</div>
  <div class="rule-dex-grid">${shown.map((r) => ruleCardHTML(r.id)).join('')}</div>`;
}

function ruleViewModalHTML(st) {
  const seat = Number.isInteger(S.viewRuleSeat) ? S.viewRuleSeat : 0;
  const p = playerAt(st, seat) || {};
  const r = p.ruleId && RULE_MAP[p.ruleId];
  const body = r
    ? `${ruleCardHTML(p.ruleId, { param: p.ruleParam })}<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:6px;">${p.handName ? `<span class="p-mini-tag name">手牌名：${esc(p.handName)}</span>` : ''}${p.publicWaits && p.publicWaits.length ? `<span class="p-mini-tag wait">听牌范围：${esc(waitsText(p.publicWaits))}</span>` : ''}${!Array.isArray(p.hand) && Array.isArray(p.publicTiles) && p.publicTiles.length ? `<div class="opp-revealed">${p.publicTiles.map((t) => renderTile(t, { cls: 'tile-mini' })).join('')}</div>` : ''}</div>`
    : '<p>这位玩家本局还没有词条卡。</p>';
  return `<div class="modal-backdrop" data-action="backdrop-close">
    <div class="modal sm" role="dialog" aria-modal="true" aria-label="玩家词条卡">
      <div class="modal-head"><div><div class="modal-kicker">RULE CARD · 专属词条</div><h2 class="modal-title">${esc(p.name || '雀友')} 的本局词条</h2></div><button class="modal-close" type="button" data-action="close-modal">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><span class="foot-note">点击空白处或「知道了」返回牌桌</span><button class="btn btn-paper" type="button" data-action="close-modal">知道了</button></div>
    </div>
  </div>`;
}

function ruleSkillModalHTML(st) {
  const meP = playerAt(st, st.youSeat) || {};
  const r = meP.ruleId && RULE_MAP[meP.ruleId];
  if (!r || !r.skill) return '';
  const sk = r.skill;
  const needTwo = sk === 'dealer_swap';
  const needOne = sk === 'designate_show' || sk === 'ask_show';
  let desc = '';
  if (sk === 'dealer_swap') desc = '选择两位不同的玩家（可以包含你自己），他们将随机互换 1 张手牌。整局限用 1 次。';
  else if (sk === 'peek_left') desc = '悄悄查看左手边玩家（上家）随机 1 张手牌，只有你自己能看到，结果会放进「私密情报」。';
  else if (sk === 'peek_right') desc = '悄悄查看右手边玩家（下家）随机 1 张手牌，只有你自己能看到，结果会放进「私密情报」。';
  else if (sk === 'peek_wall3') desc = '查看当前牌墙顶部 3 张牌并放回原位，结果仅你本人可见，可在「私密情报」里回看。';
  else if (sk === 'designate_show') desc = '选择一名玩家（可以是任意座位），TA 将随机公开 1 张手牌给全桌看。每轮限 1 次。';
  else if (sk === 'ask_show') desc = '选择一名其他玩家，要求 TA 随机展示 1 张手牌给全桌看。每轮限 1 次。';

  const grid = needTwo || needOne
    ? `<div class="skill-target-grid">${[0, 1, 2, 3].map((s) => {
        if (sk === 'ask_show' && s === st.youSeat) return '';
        const sp = playerAt(st, s) || {};
        const sel = S.skillTargets.includes(s);
        return `<button type="button" class="skill-target-btn ${sel ? 'selected' : ''}" data-action="rule-skill-toggle-seat" data-seat="${s}">${avatarHTML(sp.name, s, sp)}<span>${esc(sp.name || '雀友')}${s === st.youSeat ? '（你）' : ''}</span></button>`;
      }).join('')}</div>`
    : '';

  return `<div class="modal-backdrop" data-action="backdrop-close">
    <div class="modal sm" role="dialog" aria-modal="true" aria-label="发动词条技能">
      <div class="modal-head"><div><div class="modal-kicker">RULE SKILL · 词条技能</div><h2 class="modal-title">✨ ${esc(SKILL_LABEL[sk] || '发动词条技能')}</h2></div><button class="modal-close" type="button" data-action="close-modal">${icon('x')}</button></div>
      <div class="modal-body">
        ${ruleCardHTML(r.id, { compact: true, param: meP.ruleParam })}
        <p style="margin:12px 0 4px;font-size:13.5px;line-height:1.65;color:#5c463d;font-weight:600;">${esc(desc)}</p>
        ${grid}
        ${needTwo && S.skillTargets.length < 2 ? `<div style="font-size:12px;color:#d43d70;font-weight:700;">已选 ${S.skillTargets.length}/2 位，请再点选玩家</div>` : ''}
      </div>
      <div class="modal-foot">
        <button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">取消</button>
        <button class="btn btn-primary" type="button" data-action="rule-skill-confirm">${needTwo || needOne ? '确认发动' : '立即查看'}</button>
      </div>
    </div>
  </div>`;
}

function rulePeekModalHTML(st) {
  const priv = (st.me && st.me.rulePrivate) || {};
  const wall = Array.isArray(priv.wallPeek) && priv.wallPeek.length
    ? `<div class="rule-block" style="margin-bottom:12px;"><h4>🀄 牌墙顶部 3 张（按从先摸到后到后摸到的顺序）</h4><div style="display:flex;gap:8px;margin-top:8px;">${priv.wallPeek.map((t) => renderTile(t)).join('')}</div></div>`
    : '';
  const peeks = Array.isArray(priv.peeks) ? [...priv.peeks].reverse() : [];
  const peekHtml = peeks.length
    ? `<div class="rule-block"><h4>👀 偷看手牌记录（仅你可见）</h4><div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">${peeks.map((pk) => `<div style="display:flex;align-items:center;gap:8px;background:#fff;padding:6px 10px;border-radius:12px;border:1.5px solid rgba(59,43,37,.2);font-size:13px;font-weight:700;color:#3b2b25;"><span>来自 ${esc(pk.name || '')}：</span>${(pk.tiles || []).map((t) => renderTile(t, { cls: 'tile-mini' })).join('')}<b>${esc((pk.tiles || []).map((t) => tileName(t)).join('、'))}</b></div>`).join('')}</div></div>`
    : '';
  return `<div class="modal-backdrop" data-action="backdrop-close">
    <div class="modal sm" role="dialog" aria-modal="true" aria-label="私密情报">
      <div class="modal-head"><div><div class="modal-kicker">SECRET INTEL · 仅本人可见</div><h2 class="modal-title">🔍 你的词条私密情报</h2></div><button class="modal-close" type="button" data-action="close-modal">${icon('x')}</button></div>
      <div class="modal-body">${wall}${peekHtml || '<p style="margin:0;font-size:13px;color:#6d5449;">还没有偷看到手牌情报。</p>'}</div>
      <div class="modal-foot"><span class="foot-note">其他玩家看不到这个面板</span><button class="btn btn-paper" type="button" data-action="close-modal">收起情报</button></div>
    </div>
  </div>`;
}

/* ───────────── 弹层：规则 / 记录 / 结算 / 离开确认 ───────────── */
function fanRow(name, fan) {
  return `<div class="fan-row"><span>${name}</span><span>${fan}</span></div>`;
}

function rulesBodyHTML() {
  if (S.rulesTab === 'tiaowen') return tiaowenDexHTML();
  if (S.rulesTab === 'fan') {
    const scRows = [
      fanRow('平胡', '1 番'),
      fanRow('对对胡', '2 番'),
      fanRow('金钩钓（碰杠到底单钓）', '4 番'),
      fanRow('清一色', '4 番'),
      fanRow('七对', '4 番'),
      fanRow('龙七对（七对含四张）', '8 番'),
      fanRow('清七对', '8 番'),
      fanRow('清龙七对', '12 番'),
      fanRow('根（四张相同牌）', '每根 +1 番'),
      fanRow('自摸', '+1 番'),
      fanRow('杠上开花', '+1 番'),
      fanRow('杠上炮', '+1 番'),
      fanRow('抢杠胡', '+1 番'),
      fanRow('海底捞月', '+1 番'),
      fanRow('天胡', '+8 番'),
      fanRow('封顶', '8 番 · 128 分'),
    ].join('');
    const tdRows = [
      fanRow('平胡', '1 番'),
      fanRow('门清（没有任何副露）', '+1 番'),
      fanRow('对对胡', '2 番'),
      fanRow('混一色', '2 番'),
      fanRow('清一色', '4 番'),
      fanRow('字一色', '8 番'),
      fanRow('七对', '4 番'),
      fanRow('混七对', '6 番'),
      fanRow('清七对', '8 番'),
      fanRow('字一色七对', '12 番'),
      fanRow('龙七对（七对含四张）', '+4 番'),
      fanRow('自摸', '+1 番'),
      fanRow('杠上开花', '+1 番'),
      fanRow('抢杠胡', '+1 番'),
      fanRow('海底捞月', '+1 番'),
      fanRow('天胡', '+8 番'),
    ].join('');
    return `<div class="rule-block">
        <h4>川麻番型（血战到底 / 换三张 / 血流成河）</h4>
        <div class="fan-grid">${scRows}</div>
        <div class="scoring-note">平胡是基础牌型；清一色、对对胡、金钩钓等牌型会替代平胡并彼此叠加。根按四张相同牌计算（杠牌也算），七对系列不再另计根。番数可叠加上不封顶，最终按 8 番封顶。</div>
      </div>
      <div class="rule-block">
        <h4>经典推倒胡番型</h4>
        <div class="fan-grid">${tdRows}</div>
        <div class="scoring-note">门清指没有任何吃、碰、杠（含暗杠）；七对系列不另计门清。字一色不叠加混一色 / 清一色。牌型与附加番相加后按 8 番封顶。</div>
      </div>
      <div class="rule-block">
        <h4>计分与杠分</h4>
        <ul>
          <li><b>胡牌分：</b>1 番 = 1 分，每多 1 番翻倍：1、2、4、8、16、32、64、128 分，8 番封顶为 <b>128 分</b>。</li>
          <li><b>点炮：</b>点炮者付给每位胡牌者对应分数；一炮多响时，点炮者要同时赔付所有胡牌者。</li>
          <li><b>自摸：</b>其余未胡的玩家每家付对应分数（血流成河、血战到底中已胡退场的玩家不再付款）。</li>
          <li><b>杠分（另算，不占番数）：</b>暗杠每家付 2 分；补杠每家付 1 分；直杠由点杠者付 2 分。</li>
        </ul>
      </div>`;
  }

  const modeList = MODES.map((m) => {
    const meta = MODE_META[m];
    return `<div class="rule-mode">
      <h4>${esc(meta.name)} <span class="tag">${esc(meta.badge)}</span>${meta.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</h4>
      <p>${esc(meta.desc)}</p>
    </div>`;
  }).join('');

  return `<p class="rules-intro">五种玩法同在一张牌桌，房主开局前可随时切换。下面是本游戏统一采用的规则口径，开局前看一眼就够。</p>
    <div class="rule-mode-list">${modeList}</div>
    <div class="rule-block">
      <h4>通用流程</h4>
      <ul>
        <li>四人一桌，每人 13 张牌，庄家先摸一张再打出。出牌顺序按座次逆时针轮转（你 → 下家 → 对家 → 上家）。</li>
        <li>轮到你时可摸牌后打出一张；其他玩家打出的牌可以<b>碰、杠、胡</b>，经典推倒胡还能<b>吃上家</b>。</li>
        <li>响应优先级：<b>胡 &gt; 杠 / 碰 &gt; 吃</b>。多人同时响应时，按胡牌 → 杠 / 碰 → 吃的顺序处理；可以胡却选择过，本局后续仍可再胡。</li>
        <li>牌局中掉线或离开，座位由「雀灵」托管；重新打开邀请链接即可回到原座位继续操作。</li>
      </ul>
    </div>
    <div class="rule-block">
      <h4>换三张（仅「换三张 · 血战」）</h4>
      <ul>
        <li>开局每人从手牌中选出 <b>三张同花色</b>（万 / 筒 / 条）的牌，四人同时提交。</li>
        <li>系统随机决定交换方向：<b>顺时针、逆时针或对家互换</b>，然后每人收到三张新牌，再进入定缺与开打。</li>
      </ul>
    </div>
    <div class="rule-block">
      <h4>定缺 · 血战到底 · 血流成河</h4>
      <ul>
        <li><b>定缺：</b>川麻三种玩法都要先选一门缺门。缺门的牌必须全部打出，不能碰、杠缺门牌，也不能胡缺门牌；有缺门牌时不能胡牌。</li>
        <li><b>不吃牌：</b>川麻不能吃上家打出的牌，只能碰、杠、胡。</li>
        <li><b>血战到底：</b>有人胡牌后退出本局（不再摸打），其余玩家继续；直到三家胡牌，或牌墙摸完。</li>
        <li><b>血流成河：</b>胡牌不下桌。点炮胡后本局继续；自摸胡后需要再打出一张继续打。同一局内可以反复胡牌、反复计分，直到牌墙摸完。</li>
        <li><b>一炮多响：</b>打出的牌同时被多人胡时，点炮者要同时赔付所有胡牌者。</li>
        <li><b>天胡：</b>庄家摸第一张牌即自摸胡；<b>海底捞月：</b>摸到牌墙最后一张牌自摸。</li>
      </ul>
    </div>
    <div class="rule-block">
      <h4>🃏 词条乱斗（派对整活）</h4>
      <ul>
        <li>每小局开局，四位玩家各随机抽取 <b>1 张卡通词条卡</b>（共 ${RULES.length} 条，八大类），同局四张不重复。</li>
        <li>词条 <b>全桌公开</b>，只约束抽到它的玩家本人；下一小局重新抽取。</li>
        <li>牌桌两侧与你自己上方都有词条胶囊，点一下就能看清完整词条与线上执行口径；手牌旁被标「禁」的牌表示受词条限制不能打出，点它会提示原因。</li>
        <li>部分词条带「偷看 / 换牌 / 公开」技能，点自己词条栏上的 <b>词条技能</b> 按钮发动；纯线下动作类词条（如闭眼3秒、报水果名）已剔除，不会在牌局里卡你时间。</li>
      </ul>
    </div>
    <div class="rule-block">
      <h4>杠牌与抢杠</h4>
      <ul>
        <li>手里摸到四张相同牌可以<b>暗杠</b>；碰过的三张再摸到第四张可以<b>补杠</b>；别人打出第四张时可以<b>直杠</b>。</li>
        <li>杠后从牌墙末尾补一张牌；如果补牌后胡牌，算「杠上开花」；杠后打出的牌被别人胡，算「杠上炮」。</li>
        <li>别人补杠时，如果你正好能胡这张牌，可以<b>抢杠胡</b>（+1 番）；抢杠优先于补杠生效。</li>
      </ul>
    </div>
    <div class="rule-block">
      <h4>局末结算（川麻）</h4>
      <ul>
        <li><b>查花猪：</b>牌墙摸完时，尚未胡牌且手里仍有缺门牌的玩家是「花猪」，赔给每位非花猪玩家 <b>16 分</b>。</li>
        <li><b>查大叫：</b>未胡牌、非花猪且没有听牌的玩家，赔给每位听牌玩家其当前最大可胡分数；已胡玩家不参与查叫。</li>
        <li><b>经典推倒胡：</b>谁先胡牌谁结束本局；牌墙摸完无人胡牌则流局，不计胡牌分（杠分仍有效）。</li>
      </ul>
    </div>
    <div class="rule-block">
      <h4>超时与托管</h4>
      <ul>
        <li>出牌限时 20 秒，碰杠胡响应限时 9 秒，换三张 / 定缺限时 16 秒；超时后系统自动处理，不用一直盯着屏幕。</li>
        <li>「雀灵」是机器人牌友：能胡必胡、能杠必杠，碰吃有自己的判断；房主可以随时添加或移出。</li>
      </ul>
    </div>`;
}

function resultModalHTML(st) {
  const res = st.result;
  if (!res) return '';
  const meta = MODE_META[st.mode] || { name: '麻将' };
  const rPlayers = res.players || st.players || [];
  const plAt = (seat) => rPlayers.find((p) => p.seat === seat) || playerAt(st, seat) || { name: '雀友', seat };
  const nameOf = (seat) => plAt(seat).name || '雀友';
  const checks = res.checks || [];

  const huCards = (res.huResults || [])
    .map((r) => {
      const rp = plAt(r.seat);
      const name = rp.name || '雀友';
      const tags = [];
      if (r.selfDraw) {
        tags.push('<span class="hu-card-tag">自摸</span>');
      } else if (r.robKong) {
        tags.push('<span class="hu-card-tag">抢杠胡</span>');
      } else if (r.from !== null && r.from !== undefined) {
        tags.push(`<span class="hu-card-tag">点炮 · ${esc(nameOf(r.from))}</span>`);
      }
      if (r.gangFlower) tags.push('<span class="hu-card-tag gang">杠上开花</span>');
      if (r.gangPao) tags.push('<span class="hu-card-tag gang">杠上炮</span>');
      if (r.haidi) tags.push('<span class="hu-card-tag gang">海底捞月</span>');
      if (r.tianhu) tags.push('<span class="hu-card-tag gang">天胡</span>');
      const patterns = (r.patterns || [])
        .filter((p) => p && p.name)
        .map((p) => {
          if (p.name === '封顶') return `<span class="pattern-chip cap">封顶 · ${r.fan} 番</span>`;
          if (p.name === '根') return `<span class="pattern-chip">根 <b>×${p.fan}</b></span>`;
          return `<span class="pattern-chip">${esc(p.name)} <b>${p.fan} 番</b></span>`;
        })
        .join('');
      const hand = [...(r.hand || [])];
      let winIdx = -1;
      for (let i = hand.length - 1; i >= 0; i--) {
        if (hand[i] === r.tile) {
          winIdx = i;
          break;
        }
      }
      const handTiles = hand
        .map((t, i) => renderTile(t, { cls: `tile-mini${i === winIdx ? ' win-tile' : ''}`, title: tileName(t) }))
        .join('');
      const melds = r.melds && r.melds.length ? `<div class="hu-melds">${miniMeldsHTML(r.melds)}</div>` : '';
      const each = r.receiveEach !== undefined && r.received !== r.receiveEach ? ` · 每家 ${r.receiveEach} 分` : '';
      return `<div class="hu-card">
        <div class="hu-card-head">
          ${avatarHTML(name, r.seat, rp)}
          <span class="hu-card-name">${esc(name)}</span>
          ${tags.join('')}
          <span class="hu-card-points">+${r.received} 分<small>${r.fan} 番${each}</small></span>
        </div>
        <div class="pattern-chips">${patterns}</div>
        <div class="hu-tiles-row">
          <div class="hu-hand-tiles">${handTiles}</div>
          ${melds}
        </div>
      </div>`;
    })
    .join('');

  const huSection =
    huCards ||
    `<div class="result-empty">${isSichuan(st.mode) ? '本局无人胡牌，按「查花猪 / 查大叫」结算。' : '本局流局，无人胡牌，不计胡牌分。'}</div>`;

  const noteFor = (rp) => {
    if (rp.huCount > 0) return rp.huCount > 1 ? `胡了 ${rp.huCount} 次` : '胡牌';
    if (checks.some((c) => c.type === 'flowerPig' && c.seat === rp.seat)) return '花猪';
    if (checks.some((c) => c.type === 'ting' && c.seat === rp.seat)) return '听牌';
    if (isSichuan(st.mode)) return '未听牌';
    return '未胡牌';
  };

  const rankRows = [...rPlayers]
    .sort((a, b) => (b.roundDelta || 0) - (a.roundDelta || 0) || (b.score || 0) - (a.score || 0))
    .map((rp) => {
      const delta = rp.roundDelta || 0;
      const isWinner = (rp.huCount || 0) > 0;
      const isMe = rp.seat === st.youSeat;
      return `<div class="rank-row ${isWinner ? 'win' : ''}">
        ${avatarHTML(rp.name, rp.seat, rp)}
        <div class="rank-name">${esc(rp.name)}${isMe ? ' <span class="rank-note">你</span>' : ''} <span class="rank-note">${esc(noteFor(rp))}</span></div>
        <div class="rank-delta ${deltaClass(delta)}">${delta === 0 ? '±0' : fmtScore(delta)}</div>
        <div class="rank-total">总分 ${rp.score}</div>
      </div>`;
    })
    .join('');

  const checkLines = checks
    .map((c) => {
      if (c.type === 'flowerPig') {
        return `<div class="check-item">查花猪：${esc(nameOf(c.seat))} 手里仍有缺门牌，赔给其余非花猪玩家每家 ${c.points} 分</div>`;
      }
      if (c.type === 'noTingPay') {
        return `<div class="check-item">查大叫：${esc(nameOf(c.seat))} 未听牌，赔给 ${esc(nameOf(c.receiver))} ${c.points} 分</div>`;
      }
      if (c.type === 'ting') {
        const waits = c.waits && c.waits.length ? `（听 ${esc(waitsText(c.waits))}）` : '';
        return `<div class="check-item">听牌：${esc(nameOf(c.seat))} 最高可胡 ${c.points} 分${waits}</div>`;
      }
      return '';
    })
    .filter(Boolean)
    .join('');

  let actions = '';
  if (st.isHost) {
    actions = `<span class="wait-text">本局结束 · 可以继续下一局</span>
      <button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">先看看牌桌</button>
      <button class="btn btn-paper" type="button" data-action="return-lobby">返回大厅</button>
      <button class="btn btn-primary" type="button" data-action="next-round">${icon('refresh', 'sm')} 再来一局</button>`;
  } else if (!st.hostOnline) {
    actions = `<span class="wait-text"><span class="pulse-dot"></span> 房主暂时离线</span>
      <button class="btn btn-ghost btn-sm" type="button" data-action="close-modal">查看牌桌</button>
      <button class="btn btn-gold" type="button" data-action="claim-host">${icon('crown', 'sm')} 接管房主</button>`;
  } else {
    actions = `<span class="wait-text"><span class="pulse-dot"></span> 等待房主开始下一局…</span>
      <button class="btn btn-paper btn-sm" type="button" data-action="close-modal">先看看牌桌</button>`;
  }

  return `<div class="modal-backdrop" data-action="backdrop-close">
    <div class="modal result-modal" role="dialog" aria-modal="true" aria-label="本局结算">
      <div class="result-banner">
        <div class="modal-kicker">第 ${st.round} 局 · ${esc(meta.name)} · ROUND SETTLE</div>
        <div class="result-banner-mascot">${mascotImg(st.mode === 'tiaowen' ? 'fox' : 'panda')}</div>
        <h2 class="modal-title">本局结算</h2>
        <p class="result-reason">${esc(res.reasonText || '本局结束')} · 下一局庄家：${esc(nameOf(res.nextDealer))}</p>
        <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭结算">${icon('x')}</button>
      </div>
      <div class="result-body">
        <div class="section-label">胡牌明细</div>
        <div class="hu-cards">${huSection}</div>
        <div class="section-label">分数总览</div>
        <div class="rank-table">${rankRows}</div>
        ${st.mode === 'tiaowen' ? `<div class="section-label">本局词条回顾</div><div class="result-rule-recap">${[0, 1, 2, 3].map((i) => {
          const rp = playerAt(st, i) || {};
          const rr = rp.ruleId && RULE_MAP[rp.ruleId];
          if (!rr) return '';
          return `<div class="recap-pill" style="--rc-bg:${rr.catInfo.bg}">${zodiacInline(rr.zodiac)}<b>${esc(rp.name || '')}</b><span>${esc(rr.text)}</span></div>`;
        }).join('')}</div>` : ''}
        ${checkLines ? `<div class="section-label">查叫与结算说明</div><div class="check-list">${checkLines}</div>` : ''}
        <div class="result-actions">${actions}</div>
      </div>
    </div>
  </div>`;
}

function scrollLogBottom() {
  const list = document.querySelector('.log-list');
  const body = list && list.closest('.modal-body');
  if (body) body.scrollTop = body.scrollHeight;
}

function renderModal(st) {
  if (!S.modal) return '';
  if (S.modal === 'rules') {
    const tabs = `<div class="tabs" role="tablist">
      <button class="tab-btn ${S.rulesTab === 'flow' ? 'active' : ''}" type="button" role="tab" data-action="rules-tab" data-tab="flow">玩法流程</button>
      <button class="tab-btn ${S.rulesTab === 'fan' ? 'active' : ''}" type="button" role="tab" data-action="rules-tab" data-tab="fan">番型与计分</button>
      <button class="tab-btn ${S.rulesTab === 'tiaowen' ? 'active' : ''}" type="button" role="tab" data-action="rules-tab" data-tab="tiaowen">词条图鉴 (${RULES.length})</button>
    </div>`;
    return `<div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal" role="dialog" aria-modal="true" aria-label="规则与番型">
        <div class="modal-head">
          <div class="rule-modal-mascot">${mascotImg('duck_crown')}</div>
          <div><div class="modal-kicker">HOW TO PLAY · 规则说明</div><h2 class="modal-title">规则与番型一览</h2></div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭">${icon('x')}</button>
        </div>
        <div class="modal-body">${tabs}${rulesBodyHTML()}</div>
        <div class="modal-foot">
          <span class="foot-note">牌局中可随时点顶栏的「规则」再次查看</span>
          <button class="btn btn-paper" type="button" data-action="close-modal">知道了</button>
        </div>
      </div>
    </div>`;
  }
  if (S.modal === 'log' && st) {
    const events = st.events || [];
    const items = events
      .map(
        (ev) => `<div class="log-item ${esc(ev.type || '')}">
          <span class="log-time">${formatClock(ev.ts)}</span>
          <span class="log-dot"></span>
          <span>${esc(ev.text || '')}</span>
        </div>`
      )
      .join('');
    return `<div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal" role="dialog" aria-modal="true" aria-label="牌局记录">
        <div class="modal-head">
          <div><div class="modal-kicker">TABLE LOG · 实时动态</div><h2 class="modal-title">第 ${st.round} 局 · 牌局记录</h2></div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭">${icon('x')}</button>
        </div>
        <div class="modal-body">${items ? `<div class="log-list">${items}</div>` : '<div class="log-empty">牌局记录会在开局后出现在这里</div>'}</div>
        <div class="modal-foot"><span class="foot-note">仅保留本局最近 50 条动态</span><button class="btn btn-paper" type="button" data-action="close-modal">关闭</button></div>
      </div>
    </div>`;
  }
  if (S.modal === 'leave') {
    const playing = st && (st.status === 'playing' || st.status === 'roundEnd');
    const bodyText = !st
      ? '确定要离开吗？'
      : st.status === 'lobby'
        ? '离开后你的座位会空出来，其他人仍可以用房间码加入。'
        : playing
          ? '牌局还在进行，离开后你的座位会由「雀灵」托管，本局仍会继续。之后用原邀请链接或房间码重新加入，就能回到自己的座位。'
          : '离开后你的座位会空出来，房间码仍然有效。';
    return `<div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal sm" role="dialog" aria-modal="true" aria-label="离开房间">
        <div class="modal-head">
          <div><div class="modal-kicker">LEAVE TABLE · 离开牌桌</div><h2 class="modal-title">要离开这张牌桌吗？</h2></div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭">${icon('x')}</button>
        </div>
        <div class="modal-body"><p style="margin:0;font-size:13.5px;color:var(--ink-2)">${esc(bodyText)}</p></div>
        <div class="modal-foot">
          <button class="btn btn-paper" type="button" data-action="close-modal">再想想</button>
          <button class="btn btn-danger" type="button" data-action="confirm-leave">${icon('exit', 'sm')} 确认离开</button>
        </div>
      </div>
    </div>`;
  }
  if (S.modal === 'ruleView' && st) return ruleViewModalHTML(st);
  if (S.modal === 'ruleSkill' && st) return ruleSkillModalHTML(st);
  if (S.modal === 'rulePeek' && st) return rulePeekModalHTML(st);
  if (S.modal === 'result' && st && st.result) return resultModalHTML(st);
  return '';
}

function updateTimers() {
  const now = Date.now() + (S.clockOffset || 0);
  const root = document.getElementById('app');
  if (!root) return;
  root.querySelectorAll('[data-deadline]').forEach((el) => {
    const dl = Number(el.dataset.deadline);
    if (!Number.isFinite(dl) || !dl) return;
    let total = Number(el.dataset.total);
    if (!Number.isFinite(total) || total <= 0) total = 1;
    const remain = Math.max(0, dl - now);
    if (el.classList.contains('timer-fill')) {
      const pct = Math.round(Math.max(0, Math.min(100, (remain / total) * 100)) * 2) / 2;
      if (el._lastPct !== pct) {
        el._lastPct = pct;
        el.style.width = pct + '%';
      }
    } else if (el.classList.contains('timer-num')) {
      const txt = Math.ceil(remain / 1000) + 's';
      if (el._lastTxt !== txt) {
        el._lastTxt = txt;
        el.textContent = txt;
      }
    }
  });
}

/* 增量 DOM 差异更新：保留未变化的节点（牌面 SVG、动物头像、输入框焦点不重建） */
function sameDomKind(a, b) {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== 1) return true;
  return a.tagName === b.tagName && a.namespaceURI === b.namespaceURI;
}

function syncDomAttrs(a, b) {
  const attrs = a.attributes;
  for (let i = attrs.length - 1; i >= 0; i--) {
    const name = attrs[i].name;
    if (!b.hasAttribute(name)) a.removeAttribute(name);
  }
  for (let i = 0; i < b.attributes.length; i++) {
    const at = b.attributes[i];
    if (a.getAttribute(at.name) !== at.value) {
      if (a.tagName === 'INPUT' && at.name === 'value' && document.activeElement === a) continue;
      a.setAttribute(at.name, at.value);
    }
  }
  if ((a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && document.activeElement !== a && a.value !== b.value) {
    a.value = b.value;
  }
}

function patchDomNode(a, b) {
  if (a.nodeType === 3) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  if (a.nodeType !== 1 || b.nodeType !== 1) return;
  const isSvg = a.namespaceURI === 'http://www.w3.org/2000/svg';
  if (!isSvg && a.tagName !== 'INPUT' && a.outerHTML === b.outerHTML) return;
  if (isSvg) {
    if (a.parentNode && a.outerHTML !== b.outerHTML) a.parentNode.replaceChild(b, a);
    return;
  }
  syncDomAttrs(a, b);
  patchDomChildren(a, b);
}

function patchDomChildren(oldP, newP) {
  const oldArr = Array.prototype.slice.call(oldP.childNodes);
  const newArr = Array.prototype.slice.call(newP.childNodes);
  let oi = 0;
  for (let ni = 0; ni < newArr.length; ni++) {
    const nc = newArr[ni];
    while (oi < oldArr.length && oldArr[oi].parentNode !== oldP) oi++;
    const oc = oldArr[oi] || null;
    if (!oc) {
      oldP.appendChild(nc);
      continue;
    }
    if (sameDomKind(oc, nc)) {
      patchDomNode(oc, nc);
      oi++;
    } else {
      let matchIdx = -1;
      for (let k = oi + 1; k < Math.min(oldArr.length, oi + 7); k++) {
        if (oldArr[k].parentNode === oldP && sameDomKind(oldArr[k], nc)) {
          matchIdx = k;
          break;
        }
      }
      if (matchIdx !== -1) {
        for (let j = oi; j < matchIdx; j++) {
          if (oldArr[j].parentNode === oldP) oldP.removeChild(oldArr[j]);
        }
        patchDomNode(oldArr[matchIdx], nc);
        oi = matchIdx + 1;
      } else {
        oldP.replaceChild(nc, oc);
        oi++;
      }
    }
  }
  for (let j = oi; j < oldArr.length; j++) {
    if (oldArr[j].parentNode === oldP) oldP.removeChild(oldArr[j]);
  }
}

function normalizeSelections(st) {
  if (!st) {
    S.selectedIndex = null;
    S.swapSel.clear();
    return;
  }
  const me = st.me;
  const hand = (me && me.hand) || [];
  if (S.selectedIndex !== null && (st.phase !== 'playing' || !st.canDiscard || S.selectedIndex >= hand.length)) {
    S.selectedIndex = null;
  }
  if (st.phase === 'swap' && me && !me.swapChoice && !S.localSwapSent) {
    S.swapSel = new Set([...S.swapSel].filter((i) => i >= 0 && i < hand.length));
    if (S.swapSel.size > 3) {
      const trimmed = [...S.swapSel].slice(0, 3);
      S.swapSel = new Set(trimmed);
    }
  } else {
    S.swapSel.clear();
  }
  if (st.phase !== 'swap') S.localSwapSent = false;
  if (me && me.swapChoice) S.localSwapSent = false;
  if (st.phase !== 'dingque') S.localDingque = null;
  if (me && me.dingque !== null && me.dingque !== undefined) S.localDingque = null;
}

function renderApp() {
  const app = document.getElementById('app');
  if (!app) return;
  const prevView = S.view;
  let html = '';
  if (S.state && S.state.status) {
    S.view = S.state.status === 'lobby' ? 'lobby' : 'game';
    html = S.view === 'lobby' ? renderLobby(S.state) : renderGame(S.state);
  } else {
    S.view = 'landing';
    html = renderLanding();
  }
  const nextHTML = html + renderModal(S.state);
  if (app._lastRenderedHTML !== nextHTML) {
    const tpl = document.createElement('div');
    tpl.innerHTML = nextHTML;
    patchDomChildren(app, tpl);
    app._lastRenderedHTML = nextHTML;
  }
  syncBgm();
  updateTimers();
  if (prevView !== S.view) {
    try {
      window.scrollTo(0, 0);
    } catch {
      /* ignore */
    }
  }
  if (S.modal === 'log') requestAnimationFrame(scrollLogBottom);
}

/* ───────────── 连接提示与本地状态清理 ───────────── */
function showConn(title, text) {
  const el = document.getElementById('conn-overlay');
  if (!el) return;
  el.innerHTML = `<div class="conn-card"><div class="conn-spin"></div><b>${esc(title)}</b><span>${esc(text)}</span></div>`;
  el.hidden = false;
}
function hideConn() {
  const el = document.getElementById('conn-overlay');
  if (el) el.hidden = true;
}
function updateNetStatus() {
  const label = document.getElementById('net-label');
  const dot = document.getElementById('net-dot');
  if (label) label.textContent = S.connected ? (window.innerWidth <= 560 ? '服务在线' : '服务在线 · 即开即玩') : (window.innerWidth <= 560 ? '重连中…' : '连接中断，正在重连…');
  if (dot) {
    dot.style.background = S.connected ? '' : '#c4914e';
    dot.style.boxShadow = S.connected ? '' : '0 0 0 3px rgba(196,145,78,.18)';
  }
}

function resetSessionToLanding(errorMsg = '') {
  clearTimeout(S.reconnectTimer);
  clearTimeout(S.entryTimer);
  clearTimeout(S.leaveTimer);
  S.reconnectTimer = null;
  S.reconnectAttempt = 0;
  S.entryToken++;
  S.state = null;
  S.prevState = null;
  S.view = 'landing';
  S.busy = null;
  S.pendingEntry = null;
  S.sentEntry = null;
  S.joining = null;
  S.reconnecting = false;
  S.roomCode = null;
  S.modal = null;
  S.selectedIndex = null;
  S.swapSel = new Set();
  S.emoteOpen = false;
  S.lastRoundKey = null;
  S.lastEventId = 0;
  S.resultRoundKey = null;
  S.promptKey = null;
  S.pendingSent = false;
  S.localSwapSent = false;
  S.localDingque = null;
  S.localLeave = false;
  S.justReconnected = false;
  S.initialAutoResuming = false;
  S.actionLockUntil = 0;
  S.clockOffset = 0;
  S.error = errorMsg || '';
  try {
    localStorage.removeItem('zj_room');
  } catch {
    /* ignore */
  }
  try {
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(null, '', url.pathname + url.search);
  } catch {
    /* ignore */
  }
  hideConn();
  renderApp();
}

/* ───────────── 状态同步 ───────────── */
function onNewEvent(ev, st) {
  const seatName = ev.seat !== undefined && ev.seat !== null && st.players ? playerName(st, ev.seat) : '雀友';
  const text = ev.text || '';
  switch (ev.type) {
    case 'discard': {
      playSound('discard');
      warmVoices();
      const tid = Number(ev.tile);
      if (Number.isFinite(tid) && tid >= 0 && tid < 34) {
        playVoiceClip('tile_' + tid);
        showCalloutBubble(ev.seat !== undefined && ev.seat !== null ? ev.seat : st.turn, spokenTileName(tid), st);
      }
      break;
    }
    case 'chi':
      playSound('chi');
      playVoiceClip('act_chi');
      break;
    case 'peng':
      playSound('peng');
      playVoiceClip('act_peng');
      flashCalligraphy('碰', text, 'peng');
      break;
    case 'gang':
      playSound('gang');
      playVoiceClip('act_gang');
      flashCalligraphy('杠', text, 'gang');
      break;
    case 'hu':
      flashCalligraphy(ev.selfDraw ? '自摸' : '胡', text, 'hu');
      playSound('hu');
      playVoiceClip(ev.selfDraw ? 'act_zimo' : 'act_hu');
      break;
    case 'chat': {
      let msg = text;
      const idx = text.indexOf('：');
      if (idx >= 0) msg = text.slice(idx + 1);
      showEmoteBubble(seatName, msg);
      playSound('emote');
      break;
    }
    case 'settle':
      showToast(text);
      playSound('settle');
      break;
    case 'end':
      playSound('end');
      break;
    case 'swap':
      showToast(text || '换三张完成', 'good');
      playSound('swap');
      break;
    case 'dingque':
      playSound('ding');
      break;
    case 'start':
      playSound('start');
      warmVoices();
      playVoiceClip('ui_start');
      break;
    case 'timeout':
    default:
      break;
  }
}

function handleState(st) {
  if (!st) return;
  clearTimeout(S.entryTimer);
  clearTimeout(S.reconnectTimer);
  const prev = S.state;
  const key = roundKeyOf(st);

  if (prev && prev.code !== st.code) {
    S.modal = null;
    S.resultRoundKey = null;
    S.lastRoundKey = null;
    S.lastEventId = 0;
    S.promptKey = null;
  }

  S.clockOffset = (typeof st.now === 'number' ? st.now : Date.now()) - Date.now();
  S.roomCode = st.code;
  S.state = st;
  S.connected = true;
  S.busy = null;
  S.joining = null;
  S.pendingEntry = null;
  S.sentEntry = null;
  S.reconnecting = false;
  S.localLeave = false;
  S.initialAutoResuming = false;
  S.error = '';
  hideConn();
  updateNetStatus();

  const oldPk = S.promptKey;
  const pk = st.prompt ? `${st.prompt.kind}:${st.prompt.tile}:${st.prompt.from}:${st.prompt.deadline || 0}` : null;
  if (pk !== oldPk) {
    S.promptKey = pk;
    S.pendingSent = false;
  }
  S.actionLockUntil = 0;
  normalizeSelections(st);

  const events = st.events || [];
  if (key !== S.lastRoundKey) {
    S.lastRoundKey = key;
    S.lastEventId = events.reduce((m, e) => Math.max(m, e.id || 0), 0);
    S.selectedIndex = null;
    S.swapSel = new Set();
    S.emoteOpen = false;
  } else {
    const fresh = events.filter((e) => (e.id || 0) > S.lastEventId);
    if (fresh.length) {
      S.lastEventId = fresh.reduce((m, e) => Math.max(m, e.id || 0), S.lastEventId);
      for (const ev of fresh) onNewEvent(ev, st);
    }
  }

  if (st.phase === 'finished' && st.result) {
    if (S.resultRoundKey !== key) {
      S.resultRoundKey = key;
      S.modal = 'result';
    }
  } else if (st.status === 'lobby') {
    if (S.modal === 'result' || S.modal === 'leave') S.modal = null;
  } else if (st.status === 'playing' && S.modal === 'result') {
    S.modal = null;
  }

  const wasMyTurn = prev && prev.code === st.code && prev.status === 'playing' && prev.canDiscard;
  if (st.status === 'playing' && st.phase === 'playing' && st.canDiscard && !wasMyTurn) playSound('turn');
  if (pk && pk !== oldPk) playSound('prompt');

  if (S.justReconnected) {
    S.justReconnected = false;
    showToast(st.status === 'lobby' ? '已回到房间' : '已回到牌桌，继续对局', 'good');
  }

  renderApp();
  if (S.modal === 'log') requestAnimationFrame(scrollLogBottom);
}

/* ───────────── WebSocket ───────────── */
function send(payload, { queue = false } = {}) {
  if (S.ws && S.ws.readyState === WebSocket.OPEN) {
    try {
      S.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      /* fallthrough */
    }
  }
  if (queue && !S.pendingEntry) {
    S.pendingEntry = payload;
    connectWS();
    return true;
  }
  showToast('连接中断，正在自动重连…', 'warn');
  if (!S.localLeave) scheduleReconnect(120);
  return false;
}

function scheduleReconnect(delay) {
  clearTimeout(S.reconnectTimer);
  const wait = delay ?? Math.min(500 * Math.pow(1.6, S.reconnectAttempt), 4000);
  S.reconnectAttempt++;
  S.reconnectTimer = setTimeout(() => {
    S.reconnectTimer = null;
    if (!S.connected) connectWS();
  }, wait);
}

/* ───────────── 实时连接：WebSocket，被代理/隧道拦截时自动降级为 HTTP 长轮询 ───────────── */
function makePollSid() {
  const bytes = new Uint8Array(12);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return `p_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

class PollClient {
  constructor() {
    this.readyState = 0;
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    this.onerror = null;
    this._opened = false;
    this._stopped = false;
    this._sid = S.pollSid || makePollSid();
    S.pollSid = this._sid;
    this._sendQueue = [];
    this._batch = null;
    this._bid = Math.floor(Math.random() * 1000);
    this._sleeper = null;
    this._loop();
  }
  _markOpen() {
    if (this._opened || this._stopped) return;
    this._opened = true;
    this.readyState = 1;
    try {
      this.onopen && this.onopen({});
    } catch (err) {
      console.error(err);
    }
  }
  _sleep(ms) {
    return new Promise((resolve) => {
      this._sleeper = setTimeout(() => {
        this._sleeper = null;
        resolve();
      }, ms);
    });
  }
  send(str) {
    if (this._stopped || this.readyState === 3) throw new Error('poll closed');
    this._sendQueue.push(String(str));
  }
  async _loop() {
    // 单请求串行循环：同一时刻最多一个在途 HTTP 请求，公网免费隧道也不会因并发挂起丢包
    let failures = 0;
    while (!this._stopped) {
      if (!this._batch && this._sendQueue.length) {
        this._batch = { bid: ++this._bid, out: this._sendQueue.splice(0, Math.min(30, this._sendQueue.length)) };
      }
      const batch = this._batch;
      const out = batch ? batch.out : [];
      let ok = false;
      let timerId = null;
      try {
        const ctrl = new AbortController();
        timerId = setTimeout(() => {
          try { ctrl.abort(); } catch { /* ignore */ }
        }, 8000);
        const res = await fetch(`${S.serverBase || ''}/api/poll`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'omit',
          body: JSON.stringify({ sid: this._sid, out, bid: batch ? batch.bid : 0, loop: 1, wait: 0 }),
          cache: 'no-store',
          signal: ctrl.signal,
          priority: 'high',
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok) {
            ok = true;
            if (batch && this._batch === batch) this._batch = null;
            if (data.sid) this._sid = S.pollSid = data.sid;
            this._markOpen();
            for (const payload of data.messages || []) {
              try {
                if (this.onmessage) this.onmessage({ data: typeof payload === 'string' ? payload : JSON.stringify(payload) });
              } catch (err) {
                console.error(err);
              }
            }
          }
        }
      } catch {
        /* 网络瞬时错误或超时中断：保留 _batch 下一拍重发同一批次号 */
      } finally {
        if (timerId) clearTimeout(timerId);
      }
      if (this._stopped) break;
      if (!ok) {
        failures++;
        if (failures >= 8) {
          this._stopped = true;
          this.readyState = 0;
          try {
            this.onclose && this.onclose({ code: 1006 });
          } catch {
            /* ignore */
          }
          break;
        }
      } else {
        failures = 0;
      }
      await this._sleep(out.length ? 40 : failures ? 500 : 280);
    }
  }
  close() {
    if (this._stopped) return;
    this._stopped = true;
    this.readyState = 3;
    clearTimeout(this._sleeper);
    try {
      this.onclose && this.onclose({ code: 1000 });
    } catch {
      /* ignore */
    }
  }
}

function connectWS(opts = {}) {
  const existing = S.ws;
  if (existing && !opts.force) {
    if (existing.readyState === WebSocket.OPEN) return;
    if (existing.readyState === 0 && Date.now() - (existing._connectStart || 0) < 7000) return;
  }
  if (existing) {
    try {
      existing.onopen = null;
      existing.onmessage = null;
      existing.onclose = null;
      existing.onerror = null;
      existing.close();
    } catch {
      /* ignore */
    }
    if (S.ws === existing) S.ws = null;
  }
  let ws;
  if (S.transport === 'poll') {
    ws = new PollClient();
  } else {
    try {
      ws = new WebSocket(S.serverBase ? `${S.serverBase.replace(/^http/, 'ws')}/ws` : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws._isWS = true;
    } catch {
      onWsClosed(null);
      return;
    }
  }
  ws._connectStart = Date.now();
  S.ws = ws;
  S.lastWsMsgAt = Date.now();
  S.lastPingSentAt = 0;

  // 握手 7 秒未完成自动放弃重连，杜绝手机切网络后永远卡在「连接中…」
  if (ws._isWS) {
    ws._connTimer = setTimeout(() => {
      if (S.ws !== ws || ws.readyState !== 0) return;
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {
        /* ignore */
      }
      onWsClosed(ws);
    }, 7000);
  }

  ws.onopen = () => {
    if (ws._connTimer) {
      clearTimeout(ws._connTimer);
      ws._connTimer = null;
    }
    if (S.ws !== ws) return;
    ws._everOpened = true;
    S.connected = true;
    S.reconnectAttempt = 0;
    S.wsFails = 0;
    S.pollFails = 0;
    S.lastWsMsgAt = Date.now();
    updateNetStatus();
    if (S.pendingEntry) {
      const payload = S.pendingEntry;
      S.pendingEntry = null;
      S.sentEntry = payload;
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        S.pendingEntry = payload;
        S.sentEntry = null;
      }
      return;
    }
    if (S.roomCode && !S.localLeave && S.state) {
      S.reconnecting = true;
      try {
        ws.send(JSON.stringify({ type: 'join', clientId: S.clientId, name: S.name, code: S.roomCode }));
      } catch {
        /* close handler will retry */
      }
    }
  };
  ws.onmessage = (ev) => {
    if (S.ws !== ws) return;
    S.lastWsMsgAt = Date.now();
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'state':
        handleState(msg.state);
        break;
      case 'joined':
        handleJoined(msg);
        break;
      case 'left':
        handleLeft();
        break;
      case 'error':
        handleServerError(msg);
        break;
      case 'pong':
      default:
        break;
    }
  };
  ws.onclose = () => {
    if (ws._connTimer) {
      clearTimeout(ws._connTimer);
      ws._connTimer = null;
    }
    if (S.ws !== ws) return;
    onWsClosed(ws);
  };
  ws.onerror = () => {
    /* onclose 会随后触发，统一在那里处理 */
  };
}

function onWsClosed(ws) {
  if (ws && S.ws !== ws) return;
  S.ws = null;
  S.connected = false;
  // WebSocket 在连通前就失败：多半是当前网络/隧道不支持 Upgrade，自动切 HTTP 长轮询
  let switched = false;
  if (ws && ws._isWS && !ws._everOpened) {
    S.wsFails = (S.wsFails || 0) + 1;
    if (S.wsFails >= 4 && S.transport !== 'poll') {
      S.transport = 'poll';
      switched = true;
    }
  } else if (S.transport === 'poll' && !S.forcePollParam) {
    S.pollFails = (S.pollFails || 0) + 1;
    if (S.pollFails >= 4) {
      S.transport = 'ws';
      S.wsFails = 0;
      S.pollFails = 0;
    }
  }
  updateNetStatus();
  if (S.roomCode && !S.localLeave && (S.state || S.joining || S.sentEntry)) {
    if (!S.state && S.sentEntry) S.pendingEntry = S.sentEntry;
    S.reconnecting = true;
    if (S.state) showConn('与牌桌的连接断开了', '正在重新连接，请不要关闭页面…');
    else if (S.busy === 'resume') showConn('正在回到牌桌', '正在为你恢复座位与手牌…');
    scheduleReconnect(switched ? 60 : undefined);
    return;
  }
  if (!S.localLeave && (S.pendingEntry || S.sentEntry)) {
    if (S.pendingEntry) scheduleReconnect(switched ? 60 : undefined);
    else {
      S.pendingEntry = S.sentEntry;
      scheduleReconnect(switched ? 60 : undefined);
    }
    return;
  }
  if (!S.localLeave) scheduleReconnect(switched ? 60 : 1500);
}

function handleJoined(msg) {
  clearTimeout(S.entryTimer);
  S.busy = null;
  S.pendingEntry = null;
  S.sentEntry = null;
  S.joining = null;
  S.reconnecting = false;
  S.error = '';
  S.roomCode = msg.code;
  S.localLeave = false;
  S.justReconnected = !!msg.reconnected;
  try {
    localStorage.setItem('zj_room', msg.code);
  } catch {
    /* ignore */
  }
  try {
    const url = new URL(location.href);
    url.searchParams.set('room', msg.code);
    history.replaceState(null, '', url.pathname + url.search);
  } catch {
    /* ignore */
  }  setTimeout(() => {
    if (S.roomCode === msg.code && (!S.state || S.state.code !== msg.code) && S.ws && S.ws.readyState === 1) {
      try { send({ type: 'sync' }, { queue: false }); } catch { /* ignore */ }
    }
  }, 1200);
}

function handleLeft() {
  clearTimeout(S.leaveTimer);
  resetSessionToLanding();
}

function handleServerError(msg) {
  const message = msg.message || '操作没有成功';
  if (S.reconnecting && S.state) {
    resetSessionToLanding(message);
    return;
  }
  if (S.busy || S.joining || S.pendingEntry || S.sentEntry || !S.state) {
    clearTimeout(S.entryTimer);
    clearTimeout(S.reconnectTimer);
    S.entryToken++;
    S.busy = null;
    S.joining = null;
    S.sentEntry = null;
    S.pendingEntry = null;
    S.reconnecting = false;
    if (!S.state) S.roomCode = null;
    S.error = message;
    hideConn();
    playSound('error');
    renderApp();
    return;
  }
  S.pendingSent = false;
  S.actionLockUntil = 0;
  S.localSwapSent = false;
  S.localDingque = null;
  showToast(message, 'warn');
  playSound('error');
  renderApp();
}

/* ───────────── 进入房间 / 复制 ───────────── */
function setEntryTimeout(token) {
  clearTimeout(S.entryTimer);
  S.entryTimer = setTimeout(() => {
    if (S.entryToken !== token || !S.busy) return;
    S.busy = null;
    S.pendingEntry = null;
    S.sentEntry = null;
    S.joining = null;
    S.reconnecting = false;
    if (!S.state) S.roomCode = null;
    S.error = '连接服务器超时，请确认网络或服务状态后再试';
    hideConn();
    renderApp();
  }, 20000);
}

function validateName() {
  const input = document.getElementById('name-input');
  if (input) S.name = input.value.trim().slice(0, 12);
  if (!S.name) {
    S.error = '先给自己起个称呼吧，牌友才知道怎么喊你';
    renderApp();
    requestAnimationFrame(() => {
      const el = document.getElementById('name-input');
      if (el) el.focus();
    });
    return false;
  }
  try {
    localStorage.setItem('zj_name', S.name);
  } catch {
    /* ignore */
  }
  return true;
}

function submitEntry(payload, busyKind, joiningCode) {
  S.error = '';
  S.busy = busyKind;
  S.sentEntry = null;
  S.pendingEntry = payload;
  S.localLeave = false;
  S.joining = { code: joiningCode || null, auto: busyKind === 'resume' };
  const token = ++S.entryToken;
  setEntryTimeout(token);
  if (S.ws && S.ws.readyState === WebSocket.OPEN) {
    const p = S.pendingEntry;
    S.pendingEntry = null;
    S.sentEntry = p;
    try {
      S.ws.send(JSON.stringify(p));
    } catch {
      S.pendingEntry = p;
      S.sentEntry = null;
    }
  } else {
    connectWS();
  }
  renderApp();
}

function startCreate() {
  if (S.busy) return;
  if (!validateName()) return;
  playSound('click');
  submitEntry({ type: 'create', clientId: S.clientId, name: S.name }, 'create');
}

function startJoin() {
  if (S.busy) return;
  if (!validateName()) return;
  const codeInput = document.getElementById('code-input');
  const code = (codeInput ? codeInput.value : S.landingCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  S.landingCode = code;
  if (code.length < 4) {
    S.error = '请输入好友发来的 4 位房间码';
    renderApp();
    requestAnimationFrame(() => {
      const el = document.getElementById('code-input');
      if (el) el.focus();
    });
    return;
  }
  S.error = '';
  playSound('click');
  S.roomCode = code;
  submitEntry({ type: 'join', clientId: S.clientId, name: S.name, code }, 'join', code);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function copyRoomCode() {
  if (!S.state) return;
  const ok = await copyText(S.state.code);
  if (ok) {
    showToast(`房间码 ${S.state.code} 已复制`, 'good');
    playSound('click');
  } else {
    showToast('复制失败，请手动选择房间码复制', 'warn');
  }
}

async function copyInviteLink() {
  if (!S.state) return;
  const host = location.hostname;
  const isLocalOrLan = host === 'localhost' || host === '127.0.0.1' || /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (isLocalOrLan) {
    if (!S.publicBaseCache || Date.now() - S.publicBaseCache.at > 20000) {
      let pubUrl = '';
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 3500);
        const r = await fetch(`${S.serverBase || ''}/api/public-url`, { signal: ctrl.signal });
        clearTimeout(to);
        const j = await r.json();
        if (j && j.ok && j.url) pubUrl = String(j.url).replace(/\/$/, '');
      } catch { /* ignore */ }
      S.publicBaseCache = { url: pubUrl, at: Date.now() };
    }
    if (S.publicBaseCache && S.publicBaseCache.url) {
      const pubLink = `${S.publicBaseCache.url}/?serveo-skip-browser-warning=true&room=${S.state.code}`;
      const okPub = await copyText(pubLink);
      if (okPub) {
        showToast('公网邀请链接已复制，手机和外网好友点开即可进房', 'good');
        playSound('click');
      } else {
        showToast('复制失败，请手动复制地址栏链接', 'warn');
      }
      return;
    }
  }
  const url = host.endsWith('serveousercontent.com')
    ? `${location.origin}/?serveo-skip-browser-warning=true&room=${S.state.code}`
    : `${location.origin}/?room=${S.state.code}`;
  const ok = await copyText(url);
  if (ok) {
    showToast('邀请链接已复制，发给好友就能入座', 'good');
    playSound('click');
  } else {
    showToast('复制失败，请手动复制地址栏链接', 'warn');
  }
}

/* ───────────── 牌局操作 ───────────── */
function closeModal() {
  S.modal = null;
  S.emoteOpen = false;
  renderApp();
}

function openLeaveModal() {
  if (!S.state) return;
  S.modal = 'leave';
  S.emoteOpen = false;
  renderApp();
}

function leaveRoom() {
  S.modal = null;
  S.emoteOpen = false;
  S.selectedIndex = null;
  S.pendingEntry = null;
  S.sentEntry = null;
  clearTimeout(S.entryTimer);
  clearTimeout(S.reconnectTimer);
  S.localLeave = true;
  let sent = false;
  if (S.ws && S.ws.readyState === WebSocket.OPEN) {
    try {
      S.ws.send(JSON.stringify({ type: 'leave' }));
      sent = true;
    } catch {
      sent = false;
    }
  }
  if (!sent) {
    resetSessionToLanding();
    return;
  }
  clearTimeout(S.leaveTimer);
  S.leaveTimer = setTimeout(() => {
    if (S.localLeave) resetSessionToLanding();
  }, 2500);
}

function confirmSwap() {
  const st = S.state;
  if (!st || st.phase !== 'swap' || !st.me || st.me.swapChoice || S.localSwapSent) return;
  const hand = st.me.hand || [];
  const tiles = [...S.swapSel]
    .sort((a, b) => a - b)
    .map((i) => hand[i])
    .filter((t) => t !== undefined);
  if (tiles.length !== 3 || new Set(tiles.map((t) => suitOf(t))).size !== 1) {
    showToast('请选择三张同一花色的牌', 'warn');
    return;
  }
  S.localSwapSent = true;
  S.swapSel = new Set();
  S.selectedIndex = null;
  if (!send({ type: 'swap', tiles }, { queue: false })) {
    S.localSwapSent = false;
    return;
  }
  playSound('click');
  renderApp();
}

function chooseDingque(suit) {
  const st = S.state;
  if (!st || st.phase !== 'dingque' || !st.me) return;
  if (st.me.dingque !== null && st.me.dingque !== undefined) return;
  if (S.localDingque !== null) return;
  if (![0, 1, 2].includes(suit)) return;
  S.localDingque = suit;
  if (!send({ type: 'dingque', suit }, { queue: false })) {
    S.localDingque = null;
    return;
  }
  playSound('ding');
  renderApp();
}

function claimAction(claim, tilesAttr) {
  const st = S.state;
  if (!st || !st.prompt || S.pendingSent) return;
  const msg = { type: 'game_action', action: claim };
  if (claim === 'chi') {
    const tiles = String(tilesAttr || '')
      .split(',')
      .map((x) => Number(x))
      .filter((x) => Number.isInteger(x));
    if (tiles.length !== 2) return;
    msg.tiles = tiles;
  }
  S.pendingSent = true;
  S.selectedIndex = null;
  S.emoteOpen = false;
  if (!send(msg, { queue: false })) {
    S.pendingSent = false;
    return;
  }
  playSound('click');
  renderApp();
}

function passAction() {
  const st = S.state;
  if (!st || !st.prompt || S.pendingSent) return;
  S.pendingSent = true;
  S.selectedIndex = null;
  S.emoteOpen = false;
  if (!send({ type: 'game_action', action: 'pass' }, { queue: false })) {
    S.pendingSent = false;
    return;
  }
  renderApp();
}

function selfAction(action, tile) {
  const st = S.state;
  if (!st || !st.canDiscard) return;
  if (Date.now() < (S.actionLockUntil || 0)) return;
  const msg = { type: 'game_action', action };
  if (action === 'angang' || action === 'bugang') {
    if (!Number.isInteger(tile)) return;
    msg.tile = tile;
  }
  S.actionLockUntil = Date.now() + 600;
  S.selectedIndex = null;
  S.emoteOpen = false;
  if (!send(msg, { queue: false })) {
    S.actionLockUntil = 0;
    return;
  }
  playSound('click');
  renderApp();
}

function discardSelected() {
  const st = S.state;
  if (!st || !st.canDiscard || !st.me) return;
  if (Date.now() < (S.actionLockUntil || 0)) return;
  const idx = S.selectedIndex;
  const hand = st.me.hand || [];
  if (idx === null || idx < 0 || idx >= hand.length) return;
  const tile = hand[idx];
  if (st.mode === 'tiaowen' && Array.isArray(st.me.legalTiles) && st.me.legalTiles.length && !st.me.legalTiles.includes(tile)) {
    showToast((st.me.illegalReasons && st.me.illegalReasons[tile]) || '词条限制：这张牌本回合不能打出', 'warn');
    return;
  }
  S.actionLockUntil = Date.now() + 700;
  S.selectedIndex = null;
  S.emoteOpen = false;
  if (!send({ type: 'game_action', action: 'discard', tile }, { queue: false })) {
    S.actionLockUntil = 0;
    S.selectedIndex = idx;
    return;
  }
  renderApp();
}

function handleHandClick(idx) {
  const st = S.state;
  if (!st || !st.me || !Number.isInteger(idx)) return;
  const hand = st.me.hand || [];
  if (idx < 0 || idx >= hand.length) return;

  if (st.phase === 'swap' && !st.me.swapChoice && !S.localSwapSent) {
    if (S.swapSel.has(idx)) {
      S.swapSel.delete(idx);
    } else {
      if (S.swapSel.size >= 3) {
        showToast('最多选三张，先取消一张再换', 'warn');
        return;
      }
      const firstIdx = [...S.swapSel][0];
      if (firstIdx !== undefined && suitOf(hand[firstIdx]) !== suitOf(hand[idx])) {
        showToast('三张牌必须是同一花色（万 / 筒 / 条）', 'warn');
        return;
      }
      S.swapSel.add(idx);
    }
    S.emoteOpen = false;
    playSound('click');
    renderApp();
    return;
  }

  if (st.phase === 'playing' && st.canDiscard) {
    if (Date.now() < (S.actionLockUntil || 0)) return;
    if (st.mode === 'tiaowen' && Array.isArray(st.me.legalTiles) && st.me.legalTiles.length && !st.me.legalTiles.includes(hand[idx])) {
      showToast((st.me.illegalReasons && st.me.illegalReasons[hand[idx]]) || '词条限制：这张牌本回合不能打出', 'warn');
      return;
    }
    if (S.selectedIndex === idx) {
      discardSelected();
      return;
    }
    S.selectedIndex = idx;
    S.emoteOpen = false;
    playSound('click');
    renderApp();
    return;
  }

  if (st.phase === 'playing' && !st.prompt && !st.waitingClaim) {
    showToast('还没轮到你出牌，先看看牌势');
  }
}

/* ───────────── 事件委托 ───────────── */
function onRootClick(e) {
  const handEl = e.target.closest('[data-hand-index]');
  if (handEl) {
    handleHandClick(Number(handEl.dataset.handIndex));
    return;
  }
  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) {
    if (S.emoteOpen && !e.target.closest('.emote-wrap')) {
      S.emoteOpen = false;
      renderApp();
    }
    return;
  }
  const action = actionEl.dataset.action;

  if (action === 'backdrop-close') {
    if (e.target === actionEl) {
      const hadModal = S.modal;
      S.modal = null;
      renderApp();
      if (hadModal) playSound('click');
    }
    return;
  }

  if (S.emoteOpen && action !== 'toggle-emote' && action !== 'emote') S.emoteOpen = false;

  switch (action) {
    case 'go-home': {
      e.preventDefault();
      if (S.view === 'landing') {
        try {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {
          window.scrollTo(0, 0);
        }
      } else {
        openLeaveModal();
      }
      break;
    }
    case 'open-rules':
      if (S.modal !== 'rules') S.rulesTab = 'flow';
      S.modal = 'rules';
      S.emoteOpen = false;
      playSound('click');
      renderApp();
      break;
    case 'rules-tab':
      if (S.modal === 'rules') {
        S.rulesTab = ['fan', 'tiaowen'].includes(actionEl.dataset.tab) ? actionEl.dataset.tab : 'flow';
        renderApp();
      }
      break;
    case 'open-tiaowen-rules':
      S.rulesTab = 'tiaowen';
      S.modal = 'rules';
      S.emoteOpen = false;
      playSound('click');
      renderApp();
      break;
    case 'rule-cat-filter':
      S.ruleCatFilter = actionEl.dataset.cat || 'all';
      renderApp();
      break;
    case 'rule-ready':
      playSound('click');
      send({ type: 'game_action', action: 'rule_ready' }, { queue: false });
      break;
    case 'rule-digit':
      playSound('click');
      send({ type: 'game_action', action: 'rule_param', digit: Number(actionEl.dataset.digit) }, { queue: false });
      break;
    case 'rule-reroll':
      playSound('click');
      send({ type: 'game_action', action: 'rule_reroll' }, { queue: false });
      break;
    case 'view-rule':
      S.viewRuleSeat = Number(actionEl.dataset.seat);
      S.modal = 'ruleView';
      playSound('click');
      renderApp();
      break;
    case 'open-rule-skill':
      S.skillTargets = [];
      S.modal = 'ruleSkill';
      playSound('click');
      renderApp();
      break;
    case 'rule-skill-toggle-seat': {
      const st2 = S.state;
      const meP2 = st2 && playerAt(st2, st2.youSeat);
      const sk = meP2 && RULE_MAP[meP2.ruleId] && RULE_MAP[meP2.ruleId].skill;
      const t = Number(actionEl.dataset.seat);
      if (sk === 'dealer_swap') {
        if (S.skillTargets.includes(t)) S.skillTargets = S.skillTargets.filter((x) => x !== t);
        else S.skillTargets = [...S.skillTargets.slice(-1), t];
      } else {
        S.skillTargets = [t];
      }
      playSound('click');
      renderApp();
      break;
    }
    case 'rule-skill-confirm': {
      const st3 = S.state;
      const meP3 = st3 && playerAt(st3, st3.youSeat);
      const sk3 = meP3 && RULE_MAP[meP3.ruleId] && RULE_MAP[meP3.ruleId].skill;
      if (!sk3) { S.modal = null; renderApp(); break; }
      if (sk3 === 'dealer_swap' && (S.skillTargets.length !== 2 || S.skillTargets[0] === S.skillTargets[1])) {
        showToast('请选两位不同的玩家来交换手牌', 'warn');
        break;
      }
      send({ type: 'game_action', action: 'rule_skill', op: sk3, targets: S.skillTargets }, { queue: false });
      S.modal = null;
      playSound('click');
      renderApp();
      break;
    }
    case 'open-rule-peek':
      S.modal = 'rulePeek';
      renderApp();
      break;
    case 'rule-rename': {
      const input = document.getElementById('hand-name-input');
      const val = String((input && input.value) || S.handNameDraft || '').trim().slice(0, 10);
      if (!val) { showToast('先给手牌取一个好听的名字吧', 'warn'); break; }
      send({ type: 'game_action', action: 'rule_rename', name: val }, { queue: false });
      showToast(`手牌已命名为「${val}」`, 'ok');
      break;
    }
    case 'open-log':
      if (S.state) {
        S.modal = 'log';
        S.emoteOpen = false;
        playSound('click');
        renderApp();
      }
      break;
    case 'open-result':
      if (S.state && S.state.result) {
        S.modal = 'result';
        S.emoteOpen = false;
        renderApp();
      }
      break;
    case 'close-modal':
      closeModal();
      playSound('click');
      break;
    case 'open-leave':
      openLeaveModal();
      break;
    case 'confirm-leave':
      leaveRoom();
      break;
    case 'toggle-sound':
      S.sound = !S.sound;
      try {
        localStorage.setItem('zj_sound', S.sound ? '1' : '0');
      } catch {
        /* ignore */
      }
      if (S.sound) {
        unlockAudioGesture();
        playSound('click');
      } else {
        stopVoiceAll();
      }
      renderApp();
      break;
    case 'toggle-music':
      S.music = !S.music;
      try {
        localStorage.setItem('zj_music', S.music ? '1' : '0');
      } catch {
        /* ignore */
      }
      syncBgm();
      showToast(S.music ? '🎵 背景音乐已开启' : '背景音乐已关闭');
      renderApp();
      break;
    case 'create':
      startCreate();
      break;
    case 'join':
      startJoin();
      break;
    case 'copy-code':
      copyRoomCode();
      break;
    case 'copy-link':
      copyInviteLink();
      break;
    case 'set-mode': {
      const st = S.state;
      const mode = actionEl.dataset.mode;
      if (!st || !st.isHost || st.status !== 'lobby' || !MODES.includes(mode) || mode === st.mode) return;
      playSound('click');
      send({ type: 'set_mode', mode }, { queue: false });
      break;
    }
    case 'add-bot': {
      const st = S.state;
      if (!st || !st.isHost || st.status !== 'lobby' || st.players.length >= 4) return;
      playSound('click');
      send({ type: 'add_bot' }, { queue: false });
      break;
    }
    case 'remove-bot': {
      const st = S.state;
      if (!st || !st.isHost) return;
      const seat = Number(actionEl.dataset.seat);
      if (![0, 1, 2, 3].includes(seat)) return;
      playSound('click');
      send({ type: 'remove_bot', seat }, { queue: false });
      break;
    }
    case 'ready-toggle': {
      const st = S.state;
      if (!st || st.isHost || st.status !== 'lobby') return;
      const me = playerAt(st, st.youSeat);
      playSound('click');
      send({ type: 'ready', ready: !(me && me.ready) }, { queue: false });
      break;
    }
    case 'claim-host':
      playSound('click');
      send({ type: 'claim_host' }, { queue: false });
      break;
    case 'start': {
      const st = S.state;
      if (!st || !st.isHost || !st.canStart) return;
      playSound('click');
      send({ type: 'start' }, { queue: false });
      break;
    }
    case 'next-round': {
      const st = S.state;
      if (!st || !st.isHost || st.status !== 'roundEnd') return;
      S.modal = null;
      playSound('click');
      send({ type: 'next_round' }, { queue: false });
      renderApp();
      break;
    }
    case 'return-lobby': {
      const st = S.state;
      if (!st || !st.isHost) return;
      S.modal = null;
      playSound('click');
      send({ type: 'return_lobby' }, { queue: false });
      renderApp();
      break;
    }
    case 'toggle-emote':
      if (!S.state || S.state.status === 'lobby') return;
      S.emoteOpen = !S.emoteOpen;
      renderApp();
      break;
    case 'emote': {
      const st = S.state;
      if (!st || st.status === 'lobby') return;
      const text = actionEl.dataset.text || '';
      S.emoteOpen = false;
      playSound('click');
      send({ type: 'emote', text }, { queue: false });
      renderApp();
      break;
    }
    case 'clear-swap':
      S.swapSel = new Set();
      renderApp();
      break;
    case 'confirm-swap':
      confirmSwap();
      break;
    case 'choose-dingque':
      chooseDingque(Number(actionEl.dataset.suit));
      break;
    case 'claim':
      claimAction(actionEl.dataset.claim, actionEl.dataset.tiles);
      break;
    case 'pass':
      passAction();
      break;
    case 'self-hu':
      selfAction('hu');
      break;
    case 'self-gang':
      selfAction(actionEl.dataset.gang || 'angang', Number(actionEl.dataset.tile));
      break;
    case 'discard-selected':
      discardSelected();
      break;
    default:
      break;
  }
}

function onRootInput(e) {
  if (!e.target) return;
  if (e.target.id === 'name-input') {
    S.name = e.target.value.slice(0, 12);
  } else if (e.target.id === 'hand-name-input') {
    S.handNameDraft = e.target.value.slice(0, 10);
  } else if (e.target.id === 'code-input') {
    const clean = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    S.landingCode = clean;
    if (e.target.value !== clean) e.target.value = clean;
  }
}

function onRootKeydown(e) {
  if (!e.target) return;
  if (e.key === 'Enter') {
    if (e.target.id === 'hand-name-input') {
      e.preventDefault();
      const val = String(e.target.value || '').trim().slice(0, 10);
      if (val) {
        send({ type: 'game_action', action: 'rule_rename', name: val }, { queue: false });
        showToast(`手牌已命名为「${val}」`, 'ok');
      }
      return;
    }
    if (e.target.id === 'name-input') {
      e.preventDefault();
      startCreate();
    } else if (e.target.id === 'code-input') {
      e.preventDefault();
      startJoin();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (S.modal) {
      S.modal = null;
      renderApp();
    } else if (S.emoteOpen) {
      S.emoteOpen = false;
      renderApp();
    }
  }
}

/* ───────────── 启动 ───────────── */
function wakeReconnect() {
  if (S.localLeave) return;
  const ws = S.ws;
  const now = Date.now();
  if (S.connected && ws && ws.readyState === 1 && (!ws._isWS || now - (S.lastWsMsgAt || 0) < 20000)) {
    if (ws._isWS && S.roomCode && S.state) {
      try {
        ws.send(JSON.stringify({ type: 'sync' }));
        S.lastPingSentAt = now;
      } catch {
        /* ignore */
      }
    }
    return;
  }
  clearTimeout(S.reconnectTimer);
  S.reconnectTimer = null;
  connectWS({ force: true });
}

function heartbeatWatchdog() {
  if (document.hidden || S.localLeave) return;
  const ws = S.ws;
  if (!ws || !ws._isWS || ws.readyState !== 1) return;
  const now = Date.now();
  if (now - (S.lastWsMsgAt || now) > 32000) {
    // 32 秒没有任何服务端下行（含 pong），判定为手机休眠/切网留下的僵尸 socket
    try {
      ws.onclose = null;
      ws.close();
    } catch {
      /* ignore */
    }
    onWsClosed(ws);
    return;
  }
  if (now - (S.lastPingSentAt || 0) >= 12000) {
    S.lastPingSentAt = now;
    try {
      ws.send(JSON.stringify({ type: 'ping' }));
    } catch {
      /* ignore */
    }
  }
}

function init() {
  const bootTransport = bootParams.get('transport');
  if (bootTransport === 'poll' || (!bootTransport && location.hostname.endsWith('.tunnelmole.net'))) S.transport = 'poll';
  if (bootTransport === 'poll') S.forcePollParam = true;
  S.serverBase = String(bootParams.get('server') || '').trim().replace(/\/$/, '');
  const root = document.getElementById('app');
  if (root) {
    root.addEventListener('click', onRootClick);
    root.addEventListener('input', onRootInput);
    root.addEventListener('keydown', onRootKeydown);
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.modal) {
      S.modal = null;
      renderApp();
    }
  });
  window.addEventListener('online', () => {
    S.wsFails = 0;
    wakeReconnect();
  });
  document.addEventListener('pointerdown', unlockAudioGesture, { passive: true });
  document.addEventListener('touchstart', unlockAudioGesture, { passive: true });
  document.addEventListener('keydown', unlockAudioGesture);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (bgmAudio && !bgmAudio.paused) bgmAudio.pause();
      stopVoiceAll();
      updateBgmFlag();
    } else {
      syncBgm();
      wakeReconnect();
    }
  });
  window.addEventListener('pageshow', () => {
    syncBgm();
    wakeReconnect();
  });
  window.addEventListener('focus', () => wakeReconnect());
  setInterval(heartbeatWatchdog, 4000);

  if (S.initialAutoResuming) {
    showConn('正在回到牌桌', '正在为你恢复座位与手牌…');
  }
  S.view = 'landing';
  renderApp();
  connectWS();
  setInterval(updateTimers, 200);
}

init();

})();
