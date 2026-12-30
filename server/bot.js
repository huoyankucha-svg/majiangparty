// 机器人 / 托管玩家的决策逻辑，纯函数，便于测试
import {
  countTileKinds,
  getWaitTiles,
  hasDingque,
  hasSuit,
  isSichuan,
  maxWaitScore,
  suitOf,
} from '../shared/engine.js';

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function tileLocalValue(t, counts) {
  let v = counts[t] * 4;
  if (t < 27) {
    const r = t % 9;
    if (r > 0 && counts[t - 1]) v += 3;
    if (r > 1 && counts[t - 2]) v += 1.5;
    if (r < 8 && counts[t + 1]) v += 3;
    if (r < 7 && counts[t + 2]) v += 1.5;
    // 中张比边张更灵活
    v += 2 - Math.abs(r - 4) * 0.35;
  }
  return v;
}

export function botChooseSwap(hand) {
  const bySuit = [[], [], []];
  for (const t of hand) if (t < 27) bySuit[suitOf(t)].push(t);
  const candidates = [0, 1, 2].filter((s) => bySuit[s].length >= 3);
  candidates.sort((a, b) => bySuit[a].length - bySuit[b].length || Math.random() - 0.5);
  const counts = countTileKinds(hand);
  const suit = candidates[0];
  const sorted = shuffle(bySuit[suit]).sort((a, b) => tileLocalValue(a, counts) - tileLocalValue(b, counts));
  return sorted.slice(0, 3);
}

export function botChooseDingque(hand) {
  const counts = [0, 0, 0];
  for (const t of hand) if (t < 27) counts[suitOf(t)]++;
  let best = 0;
  for (let s = 1; s < 3; s++) if (counts[s] < counts[best]) best = s;
  const tied = [0, 1, 2].filter((s) => counts[s] === counts[best]);
  return tied[Math.floor(Math.random() * tied.length)];
}

function keepValue(hand, mode, dingque, melds) {
  let value = 0;
  const counts = countTileKinds(hand);
  if (isSichuan(mode) && dingque !== null && dingque !== undefined) {
    let bad = 0;
    for (let r = 0; r < 9; r++) bad += counts[dingque * 9 + r];
    if (bad > 0) value -= 4000 + bad * 300;
  }
  for (let t = 0; t < 34; t++) {
    const c = counts[t];
    if (!c) continue;
    if (c >= 3) value += 72 + (c - 3) * 24;
    else if (c === 2) value += 26;
    if (t < 27) {
      const r = t % 9;
      if (r <= 7 && counts[t + 1] > 0) value += 11;
      if (r <= 6 && counts[t + 2] > 0) value += 5;
      if (r >= 1 && counts[t - 1] > 0) value += 0; // 避免相邻对重复计算
      if (c >= 1) value += 3 - Math.abs(r - 4) * 0.5;
    } else if (c === 1) {
      value -= 8; // 孤张字牌优先打
    }
  }
  // 花色越集中越好
  const suitCounts = [0, 0, 0];
  for (const t of hand) if (t < 27) suitCounts[suitOf(t)]++;
  const nonzero = suitCounts.filter((x) => x > 0).length;
  if (nonzero <= 1) value += 25;
  else if (nonzero === 2) value += 10;
  void melds;
  return value;
}

export function botChooseDiscard(hand, melds, mode, dingque, allowedTiles = null) {
  const candidates = [...new Set(allowedTiles && allowedTiles.length ? allowedTiles : hand)].filter((t) => hand.includes(t)).sort((a, b) => a - b);
  if (!candidates.length) return hand[0];
  let bestTile = candidates[0];
  let bestValue = -Infinity;
  const useHeuristic = candidates.length > 13;
  for (const t of candidates) {
    const idx = hand.indexOf(t);
    const rest = [...hand.slice(0, idx), ...hand.slice(idx + 1)];
    const waits = getWaitTiles(rest, melds, mode, dingque);
    let value;
    if (waits.length) {
      const mw = maxWaitScore(rest, melds, mode, dingque);
      value = 1_000_000 + waits.length * 1000 + mw.points * 5;
      if (isSichuan(mode) && dingque !== null && dingque !== undefined) {
        // 先打缺门牌，尽量不拆好牌；但如果打缺门牌不能听牌，仍以听牌优先
        void hasDingque(rest, dingque);
      }
    } else {
      value = keepValue(rest, mode, dingque, melds);
      // 已有一组副露/接近听牌时，稍微重视搭子
      if (useHeuristic && hasSuit(rest, suitOf(t) < 3 ? suitOf(t) : 0)) value += 0;
    }
    value += Math.random() * 0.01;
    if (value > bestValue) {
      bestValue = value;
      bestTile = t;
    }
  }
  return bestTile;
}

// 轮到自己时：能胡就胡，能杠就杠（暗杠优先，避免被抢）
export function botSelfAction(actions) {
  if (!actions) return null;
  if (actions.hu) return { type: 'hu' };
  if (actions.angang && actions.angang.length) return { type: 'angang', tile: actions.angang[0] };
  if (actions.bugang && actions.bugang.length) return { type: 'bugang', tile: actions.bugang[0] };
  return null;
}

// 响应别人打出的牌（或抢杠）
export function botClaim(options, player, pending) {
  if (!options || !options.length) return { type: 'pass' };
  const has = (type) => options.find((o) => o.type === type);
  if (has('hu')) return { type: 'hu' };
  const gang = has('gang');
  if (gang) return { type: 'gang', tiles: gang.tiles };
  const dingqueCount = isSichuan(pending.mode) && player.dingque !== null
    ? player.hand.filter((t) => suitOf(t) === player.dingque).length
    : 0;
  const peng = has('peng');
  if (peng && Math.random() < (dingqueCount > 0 ? 0.72 : 0.46)) return { type: 'peng' };
  const chis = options.filter((o) => o.type === 'chi');
  if (chis.length && Math.random() < (dingqueCount > 0 ? 0.35 : 0.58)) {
    const choice = chis[Math.floor(Math.random() * chis.length)];
    return { type: 'chi', tiles: choice.tiles };
  }
  return { type: 'pass' };
}