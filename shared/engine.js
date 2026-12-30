// 竹间雀局 · 共享规则引擎（浏览器与服务端共用，无任何平台依赖）
// 牌编号：0-8 万，9-17 筒，18-26 条，27-33 字（东南西北中发白）

export const SUITS = ['m', 'p', 's', 'z'];
export const SUIT_LABELS = ['万', '筒', '条', '字'];
export const HONOR_NAMES = ['东', '南', '西', '北', '中', '发', '白'];
export const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

export const MODE_META = {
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

export function isSichuan(mode) {
  return mode === 'xuezhan' || mode === 'huansan' || mode === 'xueliu';
}

export function isBloodFlow(mode) {
  return mode === 'xueliu';
}

export function tileCode(t) {
  if (t < 27) return SUITS[Math.floor(t / 9)] + (t % 9 + 1);
  return 'z' + (t - 26);
}

export function tileName(t) {
  if (t < 27) return CN_NUMS[t % 9] + SUIT_LABELS[Math.floor(t / 9)];
  return HONOR_NAMES[t - 27];
}

export function suitOf(t) {
  return t < 27 ? Math.floor(t / 9) : 3;
}

export function rankOf(t) {
  return t < 27 ? t % 9 + 1 : t - 26;
}

export function sortTiles(tiles) {
  return [...tiles].sort((a, b) => a - b);
}

export function buildWall(mode = 'xuezhan', rng = Math.random) {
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

export function countTileKinds(tiles) {
  const counts = new Array(34).fill(0);
  for (const t of tiles) counts[t]++;
  return counts;
}

export function hasSuit(tiles, suit) {
  for (const t of tiles) if (t < 27 && Math.floor(t / 9) === suit) return true;
  return false;
}

export function hasDingque(tiles, dingque) {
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
export function isWinningShape(tiles, melds = []) {
  const needed = 4 - melds.length;
  if (needed < 0) return false;
  const counts = countTileKinds(tiles);
  const len = tiles.length;
  if (len === needed * 3 + 2 && isRegularCounts(counts, needed)) return true;
  if (melds.length === 0 && len === 14 && isSevenPairsCounts(counts)) return true;
  return false;
}

export function canWinHand(tiles, melds = [], { mode = 'xuezhan', dingque = null } = {}) {
  if (isSichuan(mode) && hasDingque(tiles, dingque)) return false;
  return isWinningShape(tiles, melds);
}

export function analyzeWin(tiles, melds = []) {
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
export function scoreWin({ tiles, melds = [], mode = 'xuezhan', dingque = null, flags = {}, maxFan } = {}) {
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

export function allowedDrawTiles(mode, dingque) {
  if (!isSichuan(mode)) return Array.from({ length: 34 }, (_, i) => i);
  const res = [];
  for (let s = 0; s < 3; s++) {
    if (s === dingque) continue;
    for (let r = 0; r < 9; r++) res.push(s * 9 + r);
  }
  return res;
}

// 13 张（考虑已有副露）听哪些牌
export function getWaitTiles(hand, melds = [], mode = 'xuezhan', dingque = null) {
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
export function getTingHints(hand, melds = [], mode = 'xuezhan', dingque = null) {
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

export function isTenpai(hand, melds = [], mode = 'xuezhan', dingque = null) {
  return getWaitTiles(hand, melds, mode, dingque).length > 0;
}

// 查大叫用：当前听牌可胡到的最大分数（不含自摸）
export function maxWaitScore(hand, melds = [], mode = 'xuezhan', dingque = null) {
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
export function waitsText(waits) {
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

export function validateSwapTiles(hand, tiles) {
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