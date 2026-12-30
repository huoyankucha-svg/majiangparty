// 房间与牌局状态机：大厅、换三张、定缺、摸打、吃碰杠胡、抢杠、血战/血流/推倒胡结算
import crypto from 'node:crypto';
import {
  MODE_META,
  buildWall,
  canWinHand,
  countTileKinds,
  getWaitTiles,
  hasDingque,
  isBloodFlow,
  isSichuan,
  isTenpai,
  maxWaitScore,
  scoreWin,
  sortTiles,
  suitOf,
  tileName,
  validateSwapTiles,
} from '../shared/engine.js';
import { botChooseDingque, botChooseDiscard, botChooseSwap, botClaim, botSelfAction } from './bot.js';
import {
  RULE_MAP,
  checkDiscardRule,
  checkHuRule,
  drawRuleIds,
  getRuleWaits,
  initRuleState,
  isWindTile,
  suitCountsOf,
} from '../shared/tiaowen.js';

export class RoomError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const BOT_NAMES = ['雀灵·青竹', '雀灵·白露', '雀灵·松风', '雀灵·明月', '雀灵·听雨', '雀灵·南枝'];
const SUIT_NAMES = ['万', '筒', '条'];
const DIR_LABEL = { next: '顺时针', prev: '逆时针', opposite: '对家互换' };

export const DEFAULT_TIMINGS = {
  turn: 20000,
  claim: 9000,
  phase: 16000,
  rule: 30000,
  botDelay: 620,
  autoDelay: 200,
  step: 360,
};

function cloneMelds(melds) {
  return melds.map((m) => ({ ...m, tiles: [...m.tiles] }));
}

function patternsLabel(patterns) {
  return patterns.map((p) => (p.name === '根' ? `根×${p.fan}` : p.name)).join(' + ');
}

function cleanName(raw, fallback = '雀友') {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 12);
  return s || fallback;
}

function chiCombos(hand, tile) {
  if (tile >= 27) return [];
  const base = Math.floor(tile / 9) * 9;
  const r = tile % 9;
  const counts = countTileKinds(hand);
  const out = [];
  for (const [da, db] of [[-2, -1], [-1, 1], [1, 2]]) {
    const a = r + da;
    const b = r + db;
    if (a < 0 || a > 8 || b < 0 || b > 8) continue;
    if (counts[base + a] > 0 && counts[base + b] > 0) {
      out.push({ type: 'chi', tiles: sortTiles([base + a, base + b]) });
    }
  }
  return out;
}

export class Room {
  constructor(code, { timings = {}, rng = Math.random } = {}) {
    this.code = code;
    this.hostId = null;
    this.players = []; // {id, name, isBot, connected, score, ready}
    this.status = 'lobby'; // lobby | playing | roundEnd
    this.mode = 'xuezhan';
    this.round = 0;
    this.nextDealer = 0;
    this.game = null;
    this.createdAt = Date.now();
    this.updatedAt = Date.now();
    this.onUpdate = () => {};
    this.onError = () => {};
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.rng = rng;
    this._timers = new Map();
    this.favoredSeat = -1; // 上局“最后一位胡牌者指定下局规则”的免费重抽特权席位
  }

  // ───────────────────────── 基础与大厅 ─────────────────────────

  _setTimer(key, ms, fn) {
    this._clearTimer(key);
    const t = setTimeout(() => {
      this._timers.delete(key);
      try {
        fn();
      } catch (err) {
        console.error(`[room ${this.code}] timer ${key} failed:`, err);
      }
    }, Math.max(0, ms));
    this._timers.set(key, t);
  }

  _clearTimer(key) {
    const t = this._timers.get(key);
    if (t) {
      clearTimeout(t);
      this._timers.delete(key);
    }
  }

  _clearAllTimers() {
    for (const t of this._timers.values()) clearTimeout(t);
    this._timers.clear();
  }

  _clearAllAuto() {
    for (const key of [...this._timers.keys()]) {
      if (key.startsWith('auto:')) this._clearTimer(key);
    }
  }

  _clearAuto(seat) {
    const prefix = `auto:${seat}:`;
    for (const key of [...this._timers.keys()]) {
      if (key.startsWith(prefix)) this._clearTimer(key);
    }
  }

  _sync() {
    this.updatedAt = Date.now();
    this.driveBots();
    this.onUpdate(this);
  }

  _player(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  _seatOf(id) {
    return this.players.findIndex((p) => p.id === id);
  }

  _hostSeat() {
    return this.players.findIndex((p) => p.id === this.hostId);
  }

  _needsAuto(seat) {
    const p = this.players[seat];
    return !!p && (p.isBot || !p.connected);
  }

  _requireHost(clientId) {
    if (this.hostId !== clientId) throw new RoomError('NOT_HOST', '只有房主可以执行这个操作');
  }

  join(rawName, clientId) {
    if (!clientId || typeof clientId !== 'string') throw new RoomError('BAD_CLIENT', '无效的连接标识');
    const name = cleanName(rawName);
    const existing = this._player(clientId);
    if (existing) {
      existing.connected = true;
      if (name && name !== '雀友') existing.name = name;
      this._sync();
      return { seat: this._seatOf(clientId), reconnected: true };
    }
    if (this.status !== 'lobby') {
      throw new RoomError('IN_PROGRESS', this.status === 'playing' ? '牌局正在进行，只有本房间的玩家可以重连' : '本局已结束，等待房主回到大厅后再加入');
    }
    const p = { id: clientId, name, isBot: false, connected: true, score: 0, ready: false };
    if (this.players.length >= 4) {
      // 有雀灵补位时，真人朋友凭房间码可直接顶替一个雀灵席位开黑
      const botIdx = this.players.findIndex((x) => x.isBot && !String(x.name).includes('（托管）'));
      if (botIdx < 0) throw new RoomError('FULL', '房间已经坐满四位玩家');
      this.players[botIdx] = p;
      this._sync();
      return { seat: botIdx, reconnected: false };
    }
    this.players.push(p);
    if (!this.hostId) this.hostId = clientId;
    this._sync();
    return { seat: this.players.length - 1, reconnected: false };
  }

  disconnect(clientId) {
    const p = this._player(clientId);
    if (!p) return;
    p.connected = false;
    this._sync();
  }

  claimHost(clientId) {
    const me = this._player(clientId);
    if (!me || me.isBot) throw new RoomError('NOT_IN_ROOM', '你不在这个房间里');
    const host = this._player(this.hostId);
    if (host && host.connected) throw new RoomError('HOST_ONLINE', '房主在线，无需接管');
    if (this.status === 'playing') throw new RoomError('IN_PROGRESS', '牌局进行中，暂时不能更换房主');
    this.hostId = clientId;
    this._sync();
  }

  setReady(clientId, ready) {
    if (this.status !== 'lobby') return;
    const p = this._player(clientId);
    if (!p || p.isBot) throw new RoomError('NOT_IN_ROOM', '你不在这个房间里');
    p.ready = !!ready;
    this._sync();
  }

  setMode(clientId, mode) {
    this._requireHost(clientId);
    if (this.status !== 'lobby') throw new RoomError('IN_PROGRESS', '牌局开始后不能更换玩法');
    if (!MODE_META[mode]) throw new RoomError('BAD_MODE', '未知的玩法');
    this.mode = mode;
    this._sync();
  }

  addBot(clientId) {
    this._requireHost(clientId);
    if (this.status !== 'lobby') throw new RoomError('IN_PROGRESS', '牌局开始后不能添加机器人');
    if (this.players.length >= 4) throw new RoomError('FULL', '房间已经坐满');
    const used = new Set(this.players.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) || `雀灵·${this.players.length + 1}`;
    this.players.push({ id: `bot:${this.code}:${crypto.randomUUID().slice(0, 8)}`, name, isBot: true, connected: true, score: 0, ready: true });
    this._sync();
  }

  removeBot(clientId, seat) {
    this._requireHost(clientId);
    if (this.status !== 'lobby') throw new RoomError('IN_PROGRESS', '牌局开始后不能移除机器人');
    const idx = Number(seat);
    const p = this.players[idx];
    if (!p || !p.isBot) throw new RoomError('NOT_BOT', '只能移除机器人座位');
    this.players.splice(idx, 1);
    this._sync();
  }

  leave(clientId) {
    const seat = this._seatOf(clientId);
    if (seat < 0) return { empty: this._humanCount() === 0 };
    if (this.status === 'lobby') {
      const wasHost = this.hostId === clientId;
      this.players.splice(seat, 1);
      if (wasHost) {
        const next = this.players.find((p) => !p.isBot);
        this.hostId = next ? next.id : null;
      }
      const empty = this._humanCount() === 0;
      if (empty) this._clearAllTimers();
      else this._sync();
      return { empty };
    }
    // 牌局中或结算阶段离开：座位转交给托管机器人，牌局继续
    const p = this.players[seat];
    if (p) {
      if (!p.name.includes('托管')) p.name = `${p.name}（托管）`;
      p.isBot = true;
      p.connected = false;
      p.ready = true;
      p.id = `left:${this.code}:${seat}:${crypto.randomUUID().slice(0, 8)}`;
      if (this.game && this.game.result) {
        const rp = this.game.result.players && this.game.result.players[seat];
        if (rp) {
          rp.name = p.name;
          rp.isBot = true;
        }
      }
    }
    if (this.hostId === clientId) {
      const next = this.players.find((x) => !x.isBot && x.connected) || this.players.find((x) => !x.isBot);
      this.hostId = next ? next.id : null;
    }
    const empty = this._humanCount() === 0;
    if (empty) {
      this._clearAllTimers();
      return { empty: true };
    }
    this._sync();
    return { empty: false };
  }

  _humanCount() {
    return this.players.filter((p) => !p.isBot && p.connected).length;
  }

  _canStart() {
    if (this.status !== 'lobby' || this.players.length !== 4) return false;
    return this.players.every((p, i) => p.id === this.hostId || p.isBot || p.ready);
  }

  startGame(clientId) {
    this._requireHost(clientId);
    if (this.status !== 'lobby') throw new RoomError('BAD_STATUS', '当前不在大厅');
    if (this.players.length !== 4) throw new RoomError('NOT_FULL', `还差 ${4 - this.players.length} 位玩家才能开局`);
    if (!this._canStart()) throw new RoomError('NOT_READY', '还有玩家没有点击准备');
    this.round += 1;
    this._startRound(this.nextDealer);
  }

  nextRound(clientId) {
    this._requireHost(clientId);
    if (this.status !== 'roundEnd') throw new RoomError('BAD_STATUS', '当前没有可开始的下一局');
    if (this.players.length !== 4) throw new RoomError('NOT_FULL', '人数不足四人');
    this.round += 1;
    this._startRound(this.nextDealer);
  }

  returnLobby(clientId) {
    this._requireHost(clientId);
    if (this.status !== 'roundEnd') throw new RoomError('BAD_STATUS', '只有一局结束后才能回到大厅');
    this._clearAllTimers();
    this.game = null;
    this.status = 'lobby';
    this.players.forEach((p, i) => {
      p.ready = p.isBot || p.id === this.hostId;
      if (p.isBot && p.name.endsWith('（托管）')) {
        // 托管席位在大厅中仍是可移除的机器人
      }
      void i;
    });
    this.nextDealer = 0;
    this._sync();
  }

  // ───────────────────────── 对局初始化 ─────────────────────────

  _startRound(dealer) {
    this._clearAllTimers();
    this.status = 'playing';
    const mode = this.mode;
    const wall = buildWall(mode, this.rng);
    const g = {
      mode,
      round: this.round,
      dealer: dealer % 4,
      wall,
      players: [],
      turn: dealer % 4,
      phase: mode === 'tiaowen' ? 'rule' : mode === 'huansan' ? 'swap' : isSichuan(mode) ? 'dingque' : 'playing',
      stage: null,
      turnSeq: 0,
      pending: null,
      lastDiscard: null,
      events: [],
      eventSeq: 0,
      actionSeq: 0,
      totalDiscards: 0,
      discardCounts: [0, 0, 0, 0],
      huResults: [],
      settlements: [],
      checks: [],
      phaseDeadline: null,
      turnDeadline: null,
      endedAt: null,
      result: null,
      swapDirection: null,
      lastAction: null,
    };
    for (let i = 0; i < 4; i++) {
      g.players.push({
        seat: i,
        hand: sortTiles(wall.splice(0, 13)),
        melds: [],
        discards: [],
        dingque: null,
        swapChoice: null,
        swapGave: null,
        swapGot: null,
        isHu: false,
        huCount: 0,
        huResults: [],
        lastDraw: null,
        drawn: false,
        drawnFromGang: false,
        roundDelta: 0,
        actions: null,
        ruleId: null,
        rs: null,
        wantTile: null,
      });
    }
    this.game = g;
    this._pushEvent(g, 'start', `第 ${this.round} 局开始 · ${MODE_META[mode].name} · 庄家 ${this.players[g.dealer].name}`);
    if (g.phase === 'rule') {
      const ids = drawRuleIds(this.rng, 4);
      for (let i = 0; i < 4; i++) {
        g.players[i].ruleId = ids[i];
        g.players[i].rs = initRuleState(ids[i], this.rng);
        if (this.players[i].isBot || !this.players[i].connected) g.players[i].rs.ready = true;
      }
      this._pushEvent(g, 'rule', '词条乱斗：四人专属词条已抽取，本小局各自必须遵守！');
      this._startPhaseTimer('rule', this.timings.rule || 30000);
    } else if (g.phase === 'swap') {
      this._startPhaseTimer('swap', this.timings.phase);
      this._pushEvent(g, 'swap', '开局换三张，请选出三张同花色的牌');
    } else if (g.phase === 'dingque') {
      this._startPhaseTimer('dingque', this.timings.phase);
      this._pushEvent(g, 'dingque', '请选择你要定缺的花色，缺门牌不能留在手里胡牌');
    } else {
      this._beginTurn(g.dealer);
    }
    this._sync();
  }

  _startPhaseTimer(kind, ms) {
    const g = this.game;
    this._clearTimer('turn');
    this._clearTimer('claim');
    this._clearTimer('advance');
    this._clearAllAuto();
    this._clearTimer('phase');
    g.phaseDeadline = Date.now() + ms;
    this._setTimer('phase', ms, () => {
      if (!this.game || this.game.phase !== kind) return;
      this._timeoutPhase(kind);
      this._sync();
    });
  }

  _timeoutPhase(kind) {
    const g = this.game;
    if (!g) return;
    if (kind === 'rule') {
      for (let i = 0; i < 4; i++) {
        if (g.players[i].rs) g.players[i].rs.ready = true;
      }
      this._completeRulePhase();
    } else if (kind === 'swap') {
      let filled = 0;
      for (let i = 0; i < 4; i++) {
        const p = g.players[i];
        if (!p.swapChoice) p.swapChoice = sortTiles(botChooseSwap(p.hand));
        filled++;
      }
      void filled;
      this._completeSwap();
    } else if (kind === 'dingque') {
      for (let i = 0; i < 4; i++) {
        const p = g.players[i];
        if (p.dingque === null) p.dingque = botChooseDingque(p.hand);
      }
      this._completeDingque();
    }
  }

  _pushEvent(g, type, text, extra = {}) {
    const ev = { id: ++g.eventSeq, type, text, ts: Date.now(), ...extra };
    g.events.push(ev);
    if (g.events.length > 120) g.events.splice(0, g.events.length - 120);
    return ev;
  }

  // ───────────────────────── 换三张 / 定缺 ─────────────────────────

  submitSwap(clientId, tiles) {
    const g = this.game;
    const seat = this._seatOf(clientId);
    if (!g || g.phase !== 'swap') throw new RoomError('BAD_PHASE', '现在不是换三张阶段');
    if (seat < 0) throw new RoomError('NOT_IN_ROOM', '你不在这个房间里');
    const p = g.players[seat];
    if (p.swapChoice) throw new RoomError('ALREADY_DONE', '你已经选好换牌了');
    if (!validateSwapTiles(p.hand, tiles)) throw new RoomError('BAD_SWAP', '请选择三张相同花色的手牌');
    p.swapChoice = sortTiles(tiles);
    this._clearAuto(seat);
    if (g.players.every((x) => x.swapChoice)) this._completeSwap();
    this._sync();
  }

  _autoSwap(seat) {
    const g = this.game;
    if (!g || g.phase !== 'swap') return;
    const p = g.players[seat];
    if (!p || p.swapChoice) return;
    p.swapChoice = sortTiles(botChooseSwap(p.hand));
    if (g.players.every((x) => x.swapChoice)) this._completeSwap();
  }

  _completeSwap() {
    const g = this.game;
    if (!g || g.phase !== 'swap') return;
    const dir = ['next', 'prev', 'opposite'][Math.floor(this.rng() * 3)];
    g.swapDirection = dir;
    const outgoing = g.players.map((p) => [...p.swapChoice]);
    // 先从所有手牌中移除要换出的牌
    for (let i = 0; i < 4; i++) {
      for (const t of outgoing[i]) {
        const idx = g.players[i].hand.indexOf(t);
        if (idx >= 0) g.players[i].hand.splice(idx, 1);
      }
      g.players[i].swapGave = sortTiles(outgoing[i]);
      g.players[i].swapChoice = null;
    }
    const sourceOf = (i) => {
      if (dir === 'next') return (i + 3) % 4;
      if (dir === 'prev') return (i + 1) % 4;
      return (i + 2) % 4;
    };
    for (let i = 0; i < 4; i++) {
      const incoming = sortTiles(outgoing[sourceOf(i)]);
      g.players[i].swapGot = incoming;
      g.players[i].hand = sortTiles([...g.players[i].hand, ...incoming]);
    }
    this._pushEvent(g, 'swap', `换三张完成 · ${DIR_LABEL[dir]}，手牌已交换`);
    g.phase = 'dingque';
    g.stage = null;
    this._startPhaseTimer('dingque', this.timings.phase);
    this._pushEvent(g, 'dingque', '请选择定缺花色');
  }

  submitDingque(clientId, suit) {
    const g = this.game;
    const seat = this._seatOf(clientId);
    if (!g || g.phase !== 'dingque') throw new RoomError('BAD_PHASE', '现在不是定缺阶段');
    if (seat < 0) throw new RoomError('NOT_IN_ROOM', '你不在这个房间里');
    const p = g.players[seat];
    if (p.dingque !== null) throw new RoomError('ALREADY_DONE', '你已经定缺了');
    const s = Number(suit);
    if (![0, 1, 2].includes(s)) throw new RoomError('BAD_SUIT', '无效的定缺花色');
    p.dingque = s;
    this._clearAuto(seat);
    if (g.players.every((x) => x.dingque !== null)) this._completeDingque();
    this._sync();
  }

  _autoDingque(seat) {
    const g = this.game;
    if (!g || g.phase !== 'dingque') return;
    const p = g.players[seat];
    if (!p || p.dingque !== null) return;
    p.dingque = botChooseDingque(p.hand);
    if (g.players.every((x) => x.dingque !== null)) this._completeDingque();
  }

  _completeDingque() {
    const g = this.game;
    if (!g || g.phase !== 'dingque') return;
    g.phase = 'playing';
    g.phaseDeadline = null;
    this._clearTimer('phase');
    this._clearAllAuto();
    const text = g.players.map((p, i) => `${this.players[i].name} 缺${SUIT_NAMES[p.dingque]}`).join('，');
    this._pushEvent(g, 'dingque', `定缺完成：${text}`);
    this._beginTurn(g.dealer);
  }

  _shuffleWall(g) {
    for (let i = g.wall.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [g.wall[i], g.wall[j]] = [g.wall[j], g.wall[i]];
    }
  }

  _randomOtherSeat(seat, activeOnly = false) {
    const g = this.game;
    const pool = [0, 1, 2, 3].filter((s) => s !== seat && g.players[s].hand.length > 0 && (!activeOnly || !g.players[s].isHu));
    if (!pool.length) return (seat + 1) % 4;
    return pool[Math.floor(this.rng() * pool.length)];
  }

  _takeRandomTile(p) {
    if (!p.hand.length) return null;
    const idx = Math.floor(this.rng() * p.hand.length);
    return p.hand.splice(idx, 1)[0];
  }

  _swapCardsBetween(aSeat, bSeat, count = 1) {
    const a = this.game.players[aSeat];
    const b = this.game.players[bSeat];
    const n = Math.min(count, a.hand.length, b.hand.length);
    const fromA = [];
    for (let k = 0; k < n; k++) fromA.push(this._takeRandomTile(a));
    const fromB = [];
    for (let k = 0; k < n; k++) fromB.push(this._takeRandomTile(b));
    a.hand.push(...fromB);
    b.hand.push(...fromA);
    a.hand = sortTiles(a.hand);
    b.hand = sortTiles(b.hand);
    return n;
  }

  _giveCards(aSeat, bSeat, count = 1) {
    const a = this.game.players[aSeat];
    const b = this.game.players[bSeat];
    const n = Math.min(count, a.hand.length);
    const moved = [];
    for (let k = 0; k < n; k++) moved.push(this._takeRandomTile(a));
    b.hand.push(...moved);
    a.hand = sortTiles(a.hand);
    b.hand = sortTiles(b.hand);
    return n;
  }

  _revealRandomTile(p, count = 1) {
    if (!p.rs) return [];
    const shown = [];
    for (let k = 0; k < count && p.hand.length; k++) {
      const t = p.hand[Math.floor(this.rng() * p.hand.length)];
      p.rs.revealTiles.push(t);
      shown.push(t);
    }
    p.rs.revealTiles = p.rs.revealTiles.slice(-10);
    return shown;
  }

  _completeRulePhase() {
    const g = this.game;
    if (!g || g.phase !== 'rule') return;
    for (const gp of g.players) if (gp.rs) gp.rs.ready = true;
    g.phase = 'playing';
    g.phaseDeadline = null;
    this._clearTimer('phase');
    this._clearAllAuto();
    this._pushEvent(g, 'rule', '四张词条卡正式生效！请遵守各自的专属词条出牌与胡牌');

    const names = this.players.map((p) => p.name);
    for (let seat = 0; seat < 4; seat++) {
      const gp = g.players[seat];
      const id = gp.ruleId;
      const right = (seat + 1) % 4;
      const left = (seat + 3) % 4;
      switch (id) {
        case 'ex_swap_opp_1': {
          const t = this._randomOtherSeat(seat, true);
          this._swapCardsBetween(seat, t, 1);
          this._pushEvent(g, 'rule', `词条触发｜${names[seat]} 随机抽取并交换了 ${names[t]} 的1张手牌`);
          break;
        }
        case 'ex_give_right_1':
          this._swapCardsBetween(seat, right, 1);
          this._pushEvent(g, 'rule', `词条触发｜${names[seat]} 与右手边 ${names[right]} 互换1张牌`);
          break;
        case 'ex_give_left_2':
          this._swapCardsBetween(seat, left, 2);
          this._pushEvent(g, 'rule', `词条触发｜${names[seat]} 与左手边 ${names[left]} 互换2张牌`);
          break;
        case 'ex_random_swap_3': {
          const t = this._randomOtherSeat(seat, true);
          this._swapCardsBetween(seat, t, 3);
          this._pushEvent(g, 'rule', `词条触发｜${names[seat]} 与 ${names[t]} 随机交换了3张手牌`);
          break;
        }
        case 'ex_return_2_wall': {
          for (let k = 0; k < 2 && gp.hand.length; k++) g.wall.push(this._takeRandomTile(gp));
          this._shuffleWall(g);
          for (let k = 0; k < 2 && g.wall.length; k++) gp.hand.push(g.wall.shift());
          gp.hand = sortTiles(gp.hand);
          this._pushEvent(g, 'rule', `词条触发｜${names[seat]} 将2张手牌洗回牌墙并重新补摸2张`);
          break;
        }
        case 'ex_extra_draw_discard': {
          if (g.wall.length) gp.hand.push(g.wall.shift());
          for (let k = 0; k < 2 && gp.hand.length; k++) g.wall.push(this._takeRandomTile(gp));
          this._shuffleWall(g);
          if (g.wall.length) gp.hand.push(g.wall.shift());
          gp.hand = sortTiles(gp.hand);
          this._pushEvent(g, 'rule', `词条触发｜${names[seat]} 额外摸牌后随机洗回手牌并补齐`);
          break;
        }
        default:
          break;
      }
    }

    for (let seat = 0; seat < 4; seat++) {
      const gp = g.players[seat];
      const rs = gp.rs;
      gp.hand = sortTiles(gp.hand);
      const sc = suitCountsOf(gp.hand);
      rs.initSuitCounts = sc.slice(0, 3);
      let maxS = 0, minS = 0;
      for (let s = 1; s < 3; s++) {
        if (sc[s] > sc[maxS]) maxS = s;
        if (sc[s] < sc[minS]) minS = s;
      }
      rs.maxSuit = maxS;
      rs.minSuit = minS;
      if (gp.ruleId === 'op_pub_2') rs.revealedCount = Math.max(rs.revealedCount, 2);
      if (gp.ruleId === 'op_pub_4') rs.revealedCount = Math.max(rs.revealedCount, 4);
      if (gp.ruleId === 'op_pub_all') rs.revealedAll = true;
      if (gp.ruleId === 'op_announce_want') {
        const t = botChooseDiscard(gp.hand, gp.melds, g.mode, null);
        gp.wantTile = t;
        this._pushEvent(g, 'rule', `开局公布｜${names[seat]} 最想打出的牌是：${tileName(t)}`);
      }
    }
    this._beginTurn(g.dealer);
  }

  _handleRuleAction(seat, msg) {
    const g = this.game;
    if (!g || g.mode !== 'tiaowen' || !g.players[seat]) throw new RoomError('NO_RULE', '当前不在词条乱斗中');
    const p = g.players[seat];
    const rs = p.rs;
    if (!rs) throw new RoomError('NO_RULE', '你还没有词条卡');

    if (msg.action === 'rule_ready') {
      if (g.phase !== 'rule') return;
      rs.ready = true;
      if (g.players.every((x) => x.rs && x.rs.ready)) this._completeRulePhase();
      return;
    }
    if (msg.action === 'rule_param') {
      if (g.phase !== 'rule' || p.ruleId !== 'hr_ban_digit') return;
      const n = Number(msg.digit);
      if (Number.isInteger(n) && n >= 1 && n <= 9) rs.param = n;
      return;
    }
    if (msg.action === 'rule_reroll') {
      if (g.phase !== 'rule' || this.favoredSeat !== seat || rs.rerolled) throw new RoomError('NO_REROLL', '当前不能重抽词条');
      const others = g.players.filter((x, i) => i !== seat).map((x) => x.ruleId);
      const next = drawRuleIds(this.rng, 1, others)[0];
      p.ruleId = next;
      p.rs = initRuleState(next, this.rng);
      p.rs.rerolled = true;
      if (this.players[seat].isBot || !this.players[seat].connected) p.rs.ready = true;
      this.favoredSeat = -1;
      this._pushEvent(g, 'rule', `${this.players[seat].name} 行使上局最后胡牌特权，重抽了一张新词条`);
      return;
    }
    if (msg.action === 'rule_rename') {
      if (p.ruleId !== 'pr_hand_name') return;
      const clean = String(msg.name || '').replace(/[<>"'`]/g, '').trim().slice(0, 10);
      if (clean) rs.handName = clean;
      return;
    }
    if (msg.action === 'rule_skill') {
      const op = String(msg.op || (RULE_MAP[p.ruleId] && RULE_MAP[p.ruleId].skill) || '');
      this._useRuleSkill(seat, op, Array.isArray(msg.targets) ? msg.targets.map(Number) : [], false);
    }
  }

  _useRuleSkill(seat, op, targets = [], auto = false) {
    const g = this.game;
    const p = g.players[seat];
    const r = p && RULE_MAP[p.ruleId];
    if (!r || r.skill !== op) throw new RoomError('SKILL_MISMATCH', '你的词条没有这项能力');
    if (g.phase !== 'playing') throw new RoomError('SKILL_PHASE', '牌局进行中才能发动词条能力');
    const rs = p.rs;
    const names = this.players.map((x) => x.name);
    const validOther = (t) => Number.isInteger(t) && t >= 0 && t < 4 && t !== seat;
    const validAny = (t) => Number.isInteger(t) && t >= 0 && t < 4;

    if (op === 'dealer_swap') {
      if (rs.skillUsed) throw new RoomError('SKILL_USED', '该词条换牌能力每局只能使用一次');
      let [a, b] = targets;
      if (!(validAny(a) && validAny(b) && a !== b)) {
        a = Math.floor(this.rng() * 4);
        b = (a + 1 + Math.floor(this.rng() * 3)) % 4;
      }
      rs.skillUsed = true;
      this._swapCardsBetween(a, b, 1);
      this._pushEvent(g, 'rule', `${names[seat]} 发动词条，指定 ${names[a]} 与 ${names[b]} 随机交换1张手牌`);
      return true;
    }

    if (rs.lastSkillTurn === (g.turnSeq || 0)) throw new RoomError('SKILL_CD', '本轮已经发动过词条能力啦，下一轮再用吧');
    rs.lastSkillTurn = g.turnSeq || 0;

    if (op === 'peek_left' || op === 'peek_right') {
      const t = op === 'peek_left' ? (seat + 3) % 4 : (seat + 1) % 4;
      const target = g.players[t];
      const tile = target.hand.length ? target.hand[Math.floor(this.rng() * target.hand.length)] : null;
      rs.peeks.push({ seat: t, name: names[t], tiles: tile !== null ? [tile] : [], ts: Date.now() });
      rs.peeks = rs.peeks.slice(-8);
      this._pushEvent(g, 'rule', `${names[seat]} 发动词条，悄悄查看了 ${names[t]} 的一张手牌`, { seat });
      return true;
    }
    if (op === 'peek_wall3') {
      rs.wallPeek = g.wall.slice(0, 3);
      this._pushEvent(g, 'rule', `${names[seat]} 查看了牌墙顶部3张牌（已放回原位，仅本人可见）`, { seat });
      return true;
    }
    if (op === 'designate_show' || op === 'ask_show') {
      const t = (op === 'designate_show' ? validAny(targets[0]) : validOther(targets[0])) ? targets[0] : this._randomOtherSeat(seat, true);
      const shown = this._revealRandomTile(g.players[t], 1);
      this._pushEvent(g, 'rule', `${names[seat]} ${op === 'ask_show' ? '要求' : '指定'} ${names[t]} 展示一张手牌：${shown.length ? tileName(shown[0]) : '无'}`);
      return true;
    }
    throw new RoomError('SKILL_UNKNOWN', '未知的词条能力');
  }

  _legalDiscards(seat) {
    const g = this.game;
    const p = g && g.players[seat];
    if (!p) return [];
    if (!p.ruleId || !p.rs) return [...p.hand];
    let allowed = p.hand.filter((t) => checkDiscardRule(p, t, g).ok);
    if (!allowed.length) {
      allowed = [...p.hand];
      const key = `${g.turnSeq || 0}:${p.rs.bonusDiscardsLeft}`;
      if (p.rs.lastFallbackKey !== key) {
        p.rs.lastFallbackKey = key;
        this._pushEvent(g, 'rule', `词条兜底｜${this.players[seat].name} 的牌暂无可出的合规牌，本次自动解禁`);
      }
    }
    return allowed;
  }

  _canRuleClaim(seat, type, tile) {
    const p = this.game && this.game.players[seat];
    if (!p || !p.rs) return true;
    switch (p.ruleId) {
      case 'cl_no_peng': return type !== 'peng';
      case 'cl_no_gang': return type !== 'gang';
      case 'cl_no_chi': return type !== 'chi';
      case 'cl_only_peng': return type !== 'chi';
      case 'cl_only_chi': return type !== 'peng';
      case 'cl_peng_honor': return type !== 'peng' || tile >= 27;
      case 'cl_peng_5': return type !== 'peng' || (tile < 27 && tile % 9 === 4);
      case 'cl_peng_once': return type !== 'peng' || p.rs.pengCount < 1;
      case 'cl_claim_once': return p.rs.claimCount < 1;
      default: return true;
    }
  }

  _canHuWithRule(seat, winTiles, melds, ctx = {}) {
    const g = this.game;
    const p = g.players[seat];
    if (!canWinHand(winTiles, melds, { mode: g.mode, dingque: p.dingque })) return false;
    if (!p.ruleId) return true;
    return checkHuRule(p, winTiles, melds, ctx).ok;
  }

  _huBlockReason(seat, winTiles, melds, ctx = {}) {
    const g = this.game;
    const p = g.players[seat];
    if (!canWinHand(winTiles, melds, { mode: g.mode, dingque: p.dingque })) return '';
    if (!p.ruleId) return '';
    const res = checkHuRule(p, winTiles, melds, ctx);
    return res.ok ? '' : res.reason;
  }

  _afterAnyGang(gangSeat) {
    const g = this.game;
    const gangP = g.players[gangSeat];
    if (gangP.rs) {
      gangP.rs.gangCount++;
      gangP.rs.claimCount++;
      if (gangP.ruleId === 'cl_gang_open_all') {
        gangP.rs.revealedAll = true;
        this._pushEvent(g, 'rule', `词条触发｜${this.players[gangSeat].name} 杠后亮出全部手牌！`);
      }
    }
    if (g.players.some((x) => x.ruleId === 'cl_gang_others_show')) {
      for (let j = 0; j < 4; j++) {
        if (j !== gangSeat && !g.players[j].isHu) this._revealRandomTile(g.players[j], 1);
      }
      this._pushEvent(g, 'rule', `词条触发｜有人杠牌，其他玩家各展示一张手牌！`);
    }
  }

  _afterHuEffects(seat, winTiles, wasFirstHu) {
    const g = this.game;
    const p = g.players[seat];
    if (!p.rs) return;
    const names = this.players.map((x) => x.name);
    if (p.ruleId === 'wn_report_max') {
      const nums = winTiles.filter((t) => t < 27).map((t) => (t % 9) + 1);
      const mx = nums.length ? Math.max(...nums) : 0;
      this._pushEvent(g, 'rule', `词条报数｜${names[seat]} 胡牌报出最大数字：${mx || '无数字牌'}`);
    }
    if (p.ruleId === 'wn_first_open3' && wasFirstHu) {
      this._revealRandomTile(p, 3);
      this._pushEvent(g, 'rule', `词条亮牌｜${names[seat]} 是本局首位胡牌者，额外公开3张手牌`);
    }
    if (p.ruleId === 'wn_hu_swap' && p.hand.length) {
      const t = this._randomOtherSeat(seat, true);
      this._swapCardsBetween(seat, t, 1);
      this._pushEvent(g, 'rule', `词条换牌｜${names[seat]} 胡牌后与 ${names[t]} 交换1张手牌再结算（分数已锁定）`);
    }
  }

  _armTurnTimer(seat, extraMs = 0) {
    const g = this.game;
    const is5s = g.players[seat] && g.players[seat].ruleId === 'pr_think_5s' && g.mode === 'tiaowen';
    const ms = is5s ? 5000 : this.timings.turn + Math.max(0, extraMs);
    g.turnDeadline = Date.now() + ms;
    this._setTimer('turn', ms, () => {
      if (this.game && this.game === g && g.phase === 'playing' && g.stage === 'discard' && g.turn === seat) {
        this._autoTurn(seat, true);
        this._sync();
      }
    });
  }

  _registerDraw(seat, tile) {
    const g = this.game;
    const p = g.players[seat];
    const rs = p.rs;
    if (!rs) return;
    const names = this.players.map((x) => x.name);
    rs.drawCount++;
    if (rs.firstDrawTile === null) rs.firstDrawTile = tile;
    rs.shownTile = null;
    rs.tempReveal = [];

    if (p.ruleId === 'ex_first_draw_show' && rs.drawCount === 1) {
      rs.shownTile = tile;
      this._pushEvent(g, 'rule', `词条亮牌｜${names[seat]} 第一次摸牌立即亮出：${tileName(tile)}`);
    }
    if (p.ruleId === 'ex_draw_show_all') {
      rs.shownTile = tile;
      this._pushEvent(g, 'rule', `词条展示｜${names[seat]} 本回合摸到：${tileName(tile)}`);
    }
    if (p.ruleId === 'ex_draw_feng_show' && isWindTile(tile) && !rs.shownFeng) {
      rs.shownFeng = true;
      rs.shownTile = tile;
      this._pushEvent(g, 'rule', `词条展示｜${names[seat]} 首次摸到风牌，立即亮出：${tileName(tile)}`);
    }
    if (p.ruleId === 'hr_draw_match_show' && g.lastDiscard && g.lastDiscard.tile === tile) {
      rs.shownTile = tile;
      this._pushEvent(g, 'rule', `词条展示｜${names[seat]} 摸到与上一张弃牌相同的 ${tileName(tile)}，立即公开`);
    }
    if ((p.ruleId === 'ex_draw_give_1' || p.ruleId === 'hr_draw_give_random') && p.hand.length) {
      const t = this._randomOtherSeat(seat, true);
      this._swapCardsBetween(seat, t, 1);
      if (!p.hand.includes(tile)) p.lastDraw = null;
      this._pushEvent(g, 'rule', `词条换牌｜${names[seat]} 与 ${names[t]} 随机交换1张手牌`);
    }

    if (p.ruleId === 'op_turn_show_1' || p.ruleId === 'hr_desk_show') {
      const pick = p.hand.length ? p.hand[Math.floor(this.rng() * p.hand.length)] : null;
      if (pick !== null && pick !== undefined) {
        rs.tempReveal = [pick];
        rs.tempRevealKeep = p.ruleId === 'hr_desk_show';
      }
    } else {
      rs.tempRevealKeep = false;
    }

    const rObj = RULE_MAP[p.ruleId];
    if (rObj && rObj.skill && this._needsAuto(seat) && this.rng() < 0.4) {
      try { this._useRuleSkill(seat, rObj.skill, [], true); } catch { /* 冷却或已用次数忽略 */ }
    }
  }

  _publicTilesOf(p, revealAll = false) {
    if (!p.rs || !p.hand.length) return [];
    if (revealAll || p.rs.revealedAll || p.ruleId === 'op_pub_all') return [...p.hand];
    const baseCount = p.ruleId === 'op_pub_4' ? Math.max(4, p.rs.revealedCount) : p.ruleId === 'op_pub_2' ? Math.max(2, p.rs.revealedCount) : p.rs.revealedCount;
    const out = p.hand.slice(0, Math.min(p.hand.length, baseCount));
    const avail = countTileKinds(p.hand);
    for (const t of out) avail[t]--;
    const extras = [...(p.rs.revealTiles || []), ...(p.rs.tempReveal || [])];
    if (p.rs.shownTile !== null && p.rs.shownTile !== undefined) extras.push(p.rs.shownTile);
    for (const t of extras) {
      if (out.length >= 8) break;
      if (t >= 0 && avail[t] > 0) {
        avail[t]--;
        out.push(t);
      }
    }
    return out.sort((a, b) => a - b);
  }

  _trackTenpai() {
    const g = this.game;
    if (!g || g.mode !== 'tiaowen') return;
    let newTenpai = false;
    for (let i = 0; i < 4; i++) {
      const p = g.players[i];
      if (!p.rs || p.isHu) continue;
      const now = p.hand.length % 3 === 1 && getRuleWaits({ ...p, seat: i }, g).length > 0;
      if (now && !p.rs.tenpaiNow) newTenpai = true;
      p.rs.tenpaiNow = now;
    }
    if (!newTenpai) return;
    for (let i = 0; i < 4; i++) {
      const p = g.players[i];
      if (p.ruleId === 'hr_tenpai_give' && p.rs.tenpaiNow && !p.rs.tenpaiGave) {
        p.rs.tenpaiGave = true;
        const opp = (i + 2) % 4;
        this._swapCardsBetween(i, opp, 1);
        this._pushEvent(g, 'rule', `词条听牌｜${this.players[i].name} 听牌，按词条与对家 ${this.players[opp].name} 互换1张`);
      }
    }
    if (g.players.some((x) => x.ruleId === 'hr_tenpai_swap')) {
      const a = Math.floor(this.rng() * 4);
      const b = (a + 1 + Math.floor(this.rng() * 3)) % 4;
      this._swapCardsBetween(a, b, 1);
      this._pushEvent(g, 'rule', `词条听牌｜有人听牌，触发随机换牌：${this.players[a].name} 与 ${this.players[b].name} 互换1张`);
    }
    for (let i = 0; i < 4; i++) {
      const p = g.players[i];
      if (p.rs && !p.isHu) p.rs.tenpaiNow = p.hand.length % 3 === 1 && getRuleWaits({ ...p, seat: i }, g).length > 0;
    }
  }

  // ───────────────────────── 摸牌与出牌 ─────────────────────────

  _nextActiveAfter(seat) {
    const g = this.game;
    for (let k = 1; k <= 4; k++) {
      const s = (seat + k) % 4;
      if (!g.players[s].isHu) return s;
    }
    return null;
  }

  _activeCount() {
    return this.game.players.filter((p) => !p.isHu).length;
  }

  _beginTurn(seat) {
    const g = this.game;
    if (!g || g.phase !== 'playing') return;
    this._clearTimer('turn');
    this._clearTimer('claim');
    this._clearTimer('advance');
    this._clearAllAuto();
    g.pending = null;
    g.turn = seat;
    if (g.players[seat].isHu) {
      const next = this._nextActiveAfter(seat);
      if (next === null) {
        this._finishRound('wall');
        return;
      }
      seat = next;
      g.turn = seat;
    }
    const p = g.players[seat];
    // 吃后跳过下一次摸牌：线上按整轮休整（不摸不打）处理
    if (p.rs && p.rs.skipTurn) {
      p.rs.skipTurn = false;
      this._pushEvent(g, 'rule', `词条触发｜${this.players[seat].name} 吃牌后按词条跳过本轮摸牌`, { seat });
      this._scheduleNextTurn(seat);
      return;
    }
    if (g.wall.length === 0) {
      g.stage = 'resolving';
      this._finishRound('wall');
      return;
    }
    g.turnSeq = (g.turnSeq || 0) + 1;
    // 其他玩家的“每轮展示”随新回合刷新
    for (const gp of g.players) {
      if (gp.rs && !gp.rs.tempRevealKeep) gp.rs.tempReveal = [];
    }
    const useEnd = p.ruleId === 'ex_first_draw_end' && p.rs.drawCount === 0;
    const tile = useEnd ? g.wall.pop() : g.wall.shift();
    p.hand.push(tile);
    p.hand = sortTiles(p.hand);
    p.lastDraw = tile;
    p.drawn = true;
    p.drawnFromGang = false;
    g.stage = 'discard';
    this._registerDraw(seat, tile);
    const extraMs = Math.max(0, (p.rs?.lockUntil || 0) - Date.now());
    this._armTurnTimer(seat, extraMs);
  }

  _selfActions(seat) {
    const g = this.game;
    const p = g.players[seat];
    const empty = { hu: false, angang: [], bugang: [] };
    if (!p || !p.drawn || g.stage !== 'discard' || g.turn !== seat || g.pending) return empty;
    const hu = this._canHuWithRule(seat, p.hand, p.melds, { selfDraw: true, from: null, tile: p.lastDraw });
    const angang = [];
    const bugang = [];
    if (g.wall.length > 0) {
      const counts = countTileKinds(p.hand);
      for (let t = 0; t < 34; t++) {
        if (counts[t] === 4 && !(isSichuan(g.mode) && suitOf(t) === p.dingque) && this._canRuleClaim(seat, 'gang', t)) angang.push(t);
      }
      for (const m of p.melds) {
        if (m.type !== 'peng') continue;
        const t = m.tiles[0];
        if (p.hand.includes(t) && !(isSichuan(g.mode) && suitOf(t) === p.dingque) && this._canRuleClaim(seat, 'gang', t)) bugang.push(t);
      }
    }
    return { hu, angang, bugang };
  }

  _scheduleNextTurn(afterSeat, delay = this.timings.step, allowExtra = false) {
    const g = this.game;
    if (!g || g.phase !== 'playing') return;
    this._clearTimer('turn');
    this._clearTimer('claim');
    this._clearAllAuto();
    g.pending = null;
    // 若九万词条在弃牌后无人接走，触发全员换牌
    if (g.pendingNineWan) {
      g.pendingNineWan = false;
      if (g.players.some((x) => x.ruleId === 'hr_nine_wan_discard')) {
        for (let j = 0; j < 4; j++) {
          const gp = g.players[j];
          if (j === afterSeat || gp.isHu || !gp.hand.length || !g.wall.length) continue;
          const back = this._takeRandomTile(gp);
          const pos = Math.floor(this.rng() * (g.wall.length + 1));
          g.wall.splice(pos, 0, back);
          gp.hand.push(g.wall.shift());
          gp.hand = sortTiles(gp.hand);
        }
        this._pushEvent(g, 'rule', `词条触发｜有人打出九万，其他玩家各换1张手牌！`);
      }
    }
    // 连打补摸：碰后额外弃牌或“摸后额外打出一张”
    if (allowExtra && g.wall.length > 0) {
      const p = g.players[afterSeat];
      const rs = p.rs;
      let bonus = false;
      let label = '';
      if (rs && rs.bonusDiscardsLeft > 0) {
        rs.bonusDiscardsLeft--;
        bonus = true;
        label = '碰牌词条追加';
      } else if (p.ruleId === 'ex_extra_discard' && rs && rs.extraUsedTurn !== (g.turnSeq || 0)) {
        rs.extraUsedTurn = g.turnSeq || 0;
        bonus = true;
        label = '额外摸打词条';
      }
      if (bonus) {
        const tile = g.wall.shift();
        p.hand.push(tile);
        p.hand = sortTiles(p.hand);
        p.lastDraw = tile;
        p.drawn = true;
        p.drawnFromGang = false;
        g.turn = afterSeat;
        g.stage = 'discard';
        this._pushEvent(g, 'rule', `${this.players[afterSeat].name} 触发「${label}」：补摸1张，再打出1张`, { seat: afterSeat });
        this._registerDraw(afterSeat, tile);
        const extraMs = Math.max(0, (p.rs?.lockUntil || 0) - Date.now());
        this._armTurnTimer(afterSeat, extraMs);
        return;
      }
    }
    const next = this._nextActiveAfter(afterSeat);
    if (next === null) {
      this._finishRound('wall');
      return;
    }
    g.stage = 'resolving';
    this._clearTimer('advance');
    this._setTimer('advance', delay, () => {
      if (!this.game || this.game !== g || g.phase !== 'playing' || g.stage !== 'resolving') return;
      this._beginTurn(next);
      this._sync();
    });
  }

  _handleDiscard(seat, tile) {
    const g = this.game;
    const p = g.players[seat];
    if (g.stage !== 'discard' || g.turn !== seat || g.pending) throw new RoomError('NOT_YOUR_TURN', '当前不能出牌');
    if (p.rs && p.rs.lockUntil && Date.now() < p.rs.lockUntil) {
      const left = Math.ceil((p.rs.lockUntil - Date.now()) / 1000);
      throw new RoomError('RULE_LOCK', `词条限制：闭眼倒计时还剩 ${left} 秒，结束后再出牌`);
    }
    const idx = p.hand.lastIndexOf(tile);
    if (idx < 0) throw new RoomError('NO_TILE', '手牌中没有这张牌');
    if (p.rs) {
      const legal = this._legalDiscards(seat);
      if (!legal.includes(tile)) {
        const chk = checkDiscardRule(p, tile, g);
        throw new RoomError('RULE_FORBID', chk.reason || '这张牌不符合你的词条限制');
      }
    }
    const restCheck = [...p.hand];
    restCheck.splice(idx, 1);
    const beforeWaits = p.ruleId === 'pr_wrong_open' ? getRuleWaits({ ...p, seat, hand: restCheck }, g).length : 0;

    const fromGang = p.drawnFromGang;
    p.hand.splice(idx, 1);
    p.hand = sortTiles(p.hand);
    p.lastDraw = null;
    p.drawn = false;
    p.drawnFromGang = false;
    g.totalDiscards++;
    g.discardCounts[seat]++;
    g.actionSeq++;
    const rec = { tile, seq: g.actionSeq, fromGang };
    p.discards.push(rec);
    g.lastDiscard = { player: seat, tile, seq: g.actionSeq, fromGang };
    g.lastAction = { type: 'discard', seat, tile, ts: Date.now() };
    this._clearTimer('turn');
    this._clearAuto(seat);

    if (p.rs) {
      p.rs.myDiscards.push(tile);
      p.rs.nextSuit = tile < 27 ? suitOf(tile) : null;
      if (isWindTile(tile)) p.rs.discardedWind = true;
      p.rs.shownTile = null;
      if (!p.rs.tempRevealKeep) p.rs.tempReveal = [];
    }
    const countSuffix = p.ruleId === 'op_report_count' ? `（报：剩余 ${p.hand.length} 张手牌）` : '';
    this._pushEvent(g, 'discard', `${this.players[seat].name} 打出 ${tileName(tile)}${countSuffix}`, { seat, tile });
    if (beforeWaits > 0) {
      const nowWaits = getRuleWaits({ ...p, seat }, g).length;
      if (nowWaits === 0) {
        this._revealRandomTile(p, 1);
        this._pushEvent(g, 'rule', `词条打错判定｜${this.players[seat].name} 这一打拆掉了听口，公开1张手牌`, { seat });
      }
    }
    if (tile === 33 && g.players.some((x) => x.ruleId === 'hr_bai_all_show')) {
      for (const gp of g.players) this._revealRandomTile(gp, 1);
      this._pushEvent(g, 'rule', `词条触发｜有人打出白板，所有玩家各展示一张手牌！`);
    }
    if (tile === 8) g.pendingNineWan = true;
    this._trackTenpai();
    this._startClaims(seat, tile, fromGang);
  }

  _startClaims(discarder, tile, fromGang) {
    const g = this.game;
    this._clearAllAuto();
    const pending = {
      kind: 'discard',
      mode: g.mode,
      tile,
      from: discarder,
      robKong: false,
      afterGang: fromGang,
      responses: {},
      options: {},
      deadline: 0,
    };
    for (let offset = 1; offset <= 3; offset++) {
      const seat = (discarder + offset) % 4;
      const p = g.players[seat];
      if (p.isHu) continue;
      const opts = [];
      const sameCount = p.hand.filter((t) => t === tile).length;
      const isQue = isSichuan(g.mode) && suitOf(tile) === p.dingque;
      if (this._canHuWithRule(seat, [...p.hand, tile], p.melds, { selfDraw: false, from: discarder, tile })) {
        opts.push({ type: 'hu' });
      }
      if (!isQue) {
        if (g.wall.length > 0 && sameCount >= 3 && this._canRuleClaim(seat, 'gang', tile)) opts.push({ type: 'gang', tiles: [tile] });
        if (sameCount >= 2 && this._canRuleClaim(seat, 'peng', tile)) opts.push({ type: 'peng', tiles: [tile] });
        if (!isSichuan(g.mode) && offset === 1 && this._canRuleClaim(seat, 'chi', tile)) opts.push(...chiCombos(p.hand, tile));
      }
      if (opts.length) pending.options[seat] = opts;
    }
    if (Object.keys(pending.options).length === 0) {
      g.stage = 'resolving';
      g.pending = null;
      this._scheduleNextTurn(discarder, this.timings.step, true);
      return;
    }
    let claimMs = this.timings.claim;
    for (const sKey of Object.keys(pending.options)) {
      const sp = g.players[Number(sKey)];
      if (sp && sp.ruleId === 'pr_claim_10s') claimMs = Math.min(claimMs, 10000);
    }
    pending.deadline = Date.now() + claimMs;
    g.pending = pending;
    g.stage = 'claim';
    this._clearTimer('claim');
    this._setTimer('claim', claimMs, () => {
      if (!this.game || this.game !== g || g.pending !== pending) return;
      this._timeoutPending();
      this._sync();
    });
  }

  _timeoutPending() {
    const g = this.game;
    if (!g || !g.pending) return;
    const pending = g.pending;
    for (const seat of Object.keys(pending.options)) {
      const s = Number(seat);
      if (!pending.responses[s]) pending.responses[s] = { type: 'pass' };
    }
    this._resolvePending();
  }

  _acceptClaim(seat, action) {
    const g = this.game;
    const pending = g.pending;
    if (!pending) throw new RoomError('NO_PENDING', '当前没有需要响应的牌');
    const opts = pending.options[seat];
    if (!opts) throw new RoomError('NO_OPTION', '你不能响应这张牌');
    if (pending.responses[seat]) throw new RoomError('ALREADY_ACTED', '你已经响应过了');
    let normalized;
    if (!action || action.type === 'pass') {
      normalized = { type: 'pass' };
    } else if (action.type === 'chi') {
      const sorted = sortTiles(action.tiles || []);
      const match = opts.find((o) => o.type === 'chi' && o.tiles.length === sorted.length && o.tiles.every((t, i) => t === sorted[i]));
      if (!match) throw new RoomError('BAD_ACTION', '无效的吃牌组合');
      normalized = { type: 'chi', tiles: [...match.tiles] };
    } else if (['hu', 'gang', 'peng'].includes(action.type)) {
      const match = opts.find((o) => o.type === action.type);
      if (!match) throw new RoomError('BAD_ACTION', '当前不能执行这个操作');
      normalized = { type: action.type, ...(match.tiles ? { tiles: [...match.tiles] } : {}) };
    } else {
      throw new RoomError('BAD_ACTION', '未知的操作');
    }
    pending.responses[seat] = normalized;
    this._clearAuto(seat);
    if (Object.keys(pending.options).every((s) => pending.responses[s])) {
      this._resolvePending();
    }
  }

  _resolvePending() {
    const g = this.game;
    if (!g || !g.pending) return;
    const pending = g.pending;
    this._clearTimer('claim');
    this._clearAllAuto();
    g.pending = null;
    if (pending.kind === 'discard') this._resolveDiscardClaims(pending, pending.responses);
    else this._resolveRobKong(pending, pending.responses);
  }

  _resolveDiscardClaims(pending, responses) {
    const g = this.game;
    const discarder = pending.from;
    const tile = pending.tile;
    const order = [];
    for (let offset = 1; offset <= 3; offset++) {
      const s = (discarder + offset) % 4;
      if (responses[s]) order.push(s);
    }
    let huSeats = order.filter((s) => responses[s].type === 'hu');
    if (g.mode === 'tuidao') huSeats = huSeats.slice(0, 1);
    if (huSeats.length) {
      this._settleDiscardHu(huSeats, discarder, tile, { robKong: false, afterGang: pending.afterGang });
      return;
    }
    for (const type of ['gang', 'peng', 'chi']) {
      const winner = order.find((s) => responses[s].type === type);
      if (!winner) continue;
      const resp = responses[winner];
      const p = g.players[winner];
      const disc = g.players[discarder];
      if (type === 'gang') {
        for (let k = 0; k < 3; k++) {
          const idx = p.hand.indexOf(tile);
          if (idx >= 0) p.hand.splice(idx, 1);
        }
        p.hand = sortTiles(p.hand);
        const meld = { type: 'gang', tiles: [tile, tile, tile, tile], from: discarder };
        p.melds.push(meld);
        if (disc.discards.length && disc.discards[disc.discards.length - 1].tile === tile) disc.discards.pop();
        g.lastDiscard = null;
        this._clearTimer('turn');
        this._clearAllAuto();
        const paid = this._payGang(winner, 'ming', discarder);
        g.lastAction = { type: 'gang', seat: winner, tile, gangType: 'ming', ts: Date.now() };
        this._pushEvent(g, 'gang', `${this.players[winner].name} 直杠 ${tileName(tile)}（${this.players[discarder].name} 付 ${paid} 分）`, { seat: winner, tile, gangType: 'ming', points: paid });
        this._afterAnyGang(winner);
        this._beginGangDraw(winner);
        return;
      }
      if (type === 'peng') {
        for (let k = 0; k < 2; k++) {
          const idx = p.hand.indexOf(tile);
          if (idx >= 0) p.hand.splice(idx, 1);
        }
        p.hand = sortTiles(p.hand);
        p.melds.push({ type: 'peng', tiles: [tile, tile, tile], from: discarder });
        disc.discards.pop();
        g.lastDiscard = null;
        this._clearTimer('turn');
        this._clearTimer('claim');
        this._clearTimer('advance');
        this._clearAllAuto();
        g.lastAction = { type: 'peng', seat: winner, tile, ts: Date.now() };
        this._pushEvent(g, 'peng', `${this.players[winner].name} 碰 ${tileName(tile)}`, { seat: winner, tile });
        if (p.rs) {
          p.rs.pengCount++;
          p.rs.claimCount++;
          if (p.ruleId === 'cl_peng_steal') {
            this._swapCardsBetween(winner, discarder, 1);
            this._pushEvent(g, 'rule', `词条触发｜${this.players[winner].name} 碰牌时与 ${this.players[discarder].name} 随机换1张手牌`);
          }
          if (p.ruleId === 'cl_peng_extra_discard') p.rs.bonusDiscardsLeft = 1;
          if (p.ruleId === 'cl_first_peng_open' || p.ruleId === 'op_peng_public') {
            this._revealRandomTile(p, 1);
            this._pushEvent(g, 'rule', `词条公开｜${this.players[winner].name} 碰牌后额外公开1张手牌`);
          }
        }
        this._enterClaimedDiscard(winner);
        return;
      }
      // 吃
      const meldTiles = sortTiles([tile, ...resp.tiles]);
      for (const t of resp.tiles) {
        const idx = p.hand.indexOf(t);
        if (idx >= 0) p.hand.splice(idx, 1);
      }
      p.hand = sortTiles(p.hand);
      p.melds.push({ type: 'chi', tiles: meldTiles, from: discarder });
      disc.discards.pop();
      g.lastDiscard = null;
      this._clearTimer('turn');
      this._clearTimer('claim');
      this._clearTimer('advance');
      this._clearAllAuto();
      g.lastAction = { type: 'chi', seat: winner, tile, ts: Date.now() };
      this._pushEvent(g, 'chi', `${this.players[winner].name} 吃 ${meldTiles.map(tileName).join('、')}`, { seat: winner, tile });
      if (p.rs) {
        p.rs.chiCount++;
        p.rs.claimCount++;
        if (p.ruleId === 'cl_after_chi_skip') p.rs.skipTurn = true;
      }
      this._enterClaimedDiscard(winner);
      return;
    }
    // 全部过
    this._scheduleNextTurn(discarder, this.timings.step, true);
  }

  _enterClaimedDiscard(seat) {
    const g = this.game;
    const p = g.players[seat];
    p.drawn = false;
    p.lastDraw = null;
    p.drawnFromGang = false;
    g.turn = seat;
    g.stage = 'discard';
    g.pending = null;
    g.turnDeadline = Date.now() + this.timings.turn;
    this._clearTimer('turn');
    this._setTimer('turn', this.timings.turn, () => {
      if (!this.game || this.game !== g || g.phase !== 'playing' || g.stage !== 'discard' || g.turn !== seat) return;
      this._autoTurn(seat, true);
      this._sync();
    });
  }

  // ───────────────────────── 杠与抢杠 ─────────────────────────

  _payGang(winner, kind, from = null) {
    const g = this.game;
    let amount = 0;
    let total = 0;
    if (kind === 'ming') {
      amount = 2;
      this._adjustScore(from, -amount, '直杠', winner);
      this._adjustScore(winner, amount, '直杠', from);
      total = amount;
    } else {
      amount = kind === 'angang' ? 2 : 1;
      for (let i = 0; i < 4; i++) {
        if (i === winner || g.players[i].isHu) continue;
        this._adjustScore(i, -amount, kind === 'angang' ? '暗杠' : '补杠', winner);
        this._adjustScore(winner, amount, kind === 'angang' ? '暗杠' : '补杠', i);
        total += amount;
      }
    }
    return total;
  }

  _handleSelfGang(seat, type, tile) {
    const g = this.game;
    const p = g.players[seat];
    if (g.wall.length === 0) throw new RoomError('NO_WALL', '牌墙已空，不能再杠牌');
    if (type === 'angang') {
      if (!this._canRuleClaim(seat, 'gang', tile)) throw new RoomError('RULE_FORBID', '你的词条限制当前不能杠牌');
      const count = p.hand.filter((t) => t === tile).length;
      if (count < 4) throw new RoomError('BAD_ACTION', '手牌不足四张，不能暗杠');
      if (isSichuan(g.mode) && suitOf(tile) === p.dingque) throw new RoomError('BAD_ACTION', '不能杠缺门牌');
      for (let k = 0; k < 4; k++) p.hand.splice(p.hand.indexOf(tile), 1);
      p.hand = sortTiles(p.hand);
      p.melds.push({ type: 'angang', tiles: [tile, tile, tile, tile], from: seat });
      p.lastDraw = null;
      p.drawn = false;
      p.drawnFromGang = false;
      this._clearTimer('turn');
      this._clearTimer('advance');
      this._clearAllAuto();
      const total = this._payGang(seat, 'angang');
      g.lastAction = { type: 'gang', seat, tile, gangType: 'angang', ts: Date.now() };
      this._pushEvent(g, 'gang', `${this.players[seat].name} 暗杠 · 每家 2 分`, { seat, tile, gangType: 'angang', points: total });
      this._afterAnyGang(seat);
      this._beginGangDraw(seat);
      return;
    }
    if (type === 'bugang') {
      if (!this._canRuleClaim(seat, 'gang', tile)) throw new RoomError('RULE_FORBID', '你的词条限制当前不能杠牌');
      const meldIndex = p.melds.findIndex((m) => m.type === 'peng' && m.tiles[0] === tile);
      if (meldIndex < 0 || !p.hand.includes(tile)) throw new RoomError('BAD_ACTION', '没有可以补杠的碰牌');
      if (isSichuan(g.mode) && suitOf(tile) === p.dingque) throw new RoomError('BAD_ACTION', '不能杠缺门牌');
      // 先检查抢杠胡
      const pending = {
        kind: 'rob',
        mode: g.mode,
        tile,
        from: seat,
        meldIndex,
        robKong: true,
        afterGang: false,
        responses: {},
        options: {},
        deadline: 0,
      };
      for (let offset = 1; offset <= 3; offset++) {
        const s = (seat + offset) % 4;
        const other = g.players[s];
        if (other.isHu) continue;
        if (this._canHuWithRule(s, [...other.hand, tile], other.melds, { selfDraw: false, from: seat, tile })) {
          pending.options[s] = [{ type: 'hu' }];
        }
      }
      this._clearTimer('turn');
      this._clearAllAuto();
      if (Object.keys(pending.options).length === 0) {
        this._completeBugang(seat, tile, meldIndex);
        return;
      }
      pending.deadline = Date.now() + this.timings.claim;
      g.pending = pending;
      g.stage = 'claim';
      this._clearTimer('claim');
      this._setTimer('claim', this.timings.claim, () => {
        if (!this.game || this.game !== g || g.pending !== pending) return;
        this._timeoutPending();
        this._sync();
      });
    }
  }

  _resolveRobKong(pending, responses) {
    const g = this.game;
    const from = pending.from;
    let huSeats = [];
    for (let offset = 1; offset <= 3; offset++) {
      const s = (from + offset) % 4;
      if (responses[s] && responses[s].type === 'hu') huSeats.push(s);
    }
    if (g.mode === 'tuidao') huSeats = huSeats.slice(0, 1);
    if (huSeats.length) {
      const p = g.players[from];
      const idx = p.hand.lastIndexOf(pending.tile);
      if (idx >= 0) p.hand.splice(idx, 1);
      p.hand = sortTiles(p.hand);
      p.lastDraw = null;
      p.drawn = false;
      p.drawnFromGang = false;
      g.actionSeq++;
      g.totalDiscards++;
      const rec = { tile: pending.tile, seq: g.actionSeq, robbed: true };
      p.discards.push(rec);
      g.lastDiscard = { player: from, tile: pending.tile, seq: g.actionSeq, robbed: true };
      this._settleDiscardHu(huSeats, from, pending.tile, { robKong: true, afterGang: false });
      return;
    }
    this._completeBugang(from, pending.tile, pending.meldIndex);
  }

  _completeBugang(seat, tile, meldIndex) {
    const g = this.game;
    const p = g.players[seat];
    const idx = p.hand.indexOf(tile);
    if (idx < 0) return;
    p.hand.splice(idx, 1);
    p.hand = sortTiles(p.hand);
    const meld = p.melds[meldIndex];
    meld.type = 'bugang';
    meld.tiles = [tile, tile, tile, tile];
    p.lastDraw = null;
    p.drawn = false;
    p.drawnFromGang = false;
    this._clearTimer('turn');
    this._clearTimer('claim');
    this._clearAllAuto();
    const total = this._payGang(seat, 'bugang');
    g.lastAction = { type: 'gang', seat, tile, gangType: 'bugang', ts: Date.now() };
    this._pushEvent(g, 'gang', `${this.players[seat].name} 补杠 ${tileName(tile)}（每家 1 分）`, { seat, tile, gangType: 'bugang', points: total });
    this._afterAnyGang(seat);
    this._beginGangDraw(seat);
  }

  _beginGangDraw(seat) {
    const g = this.game;
    if (!g || g.phase !== 'playing') return;
    this._clearTimer('turn');
    this._clearTimer('claim');
    this._clearTimer('advance');
    this._clearAllAuto();
    g.pending = null;
    if (g.wall.length === 0) {
      this._finishRound('wall');
      return;
    }
    const p = g.players[seat];
    const tile = g.wall.pop();
    p.hand.push(tile);
    p.hand = sortTiles(p.hand);
    p.lastDraw = tile;
    p.drawn = true;
    p.drawnFromGang = true;
    g.turn = seat;
    g.stage = 'discard';
    this._registerDraw(seat, tile);
    const extraMs = Math.max(0, (p.rs?.lockUntil || 0) - Date.now());
    this._armTurnTimer(seat, extraMs);
  }

  // ───────────────────────── 胡牌与计分 ─────────────────────────

  _adjustScore(seat, delta, reason, to = null) {
    const g = this.game;
    g.players[seat].roundDelta += delta;
    this.players[seat].score += delta;
    g.settlements.push({ seat, delta, reason, to, seq: g.settlements.length + 1 });
  }

  _resolveSelfHu(seat) {
    const g = this.game;
    const p = g.players[seat];
    const acts = this._selfActions(seat);
    if (!acts.hu) throw new RoomError('BAD_ACTION', '当前不能胡牌');
    const tile = p.lastDraw;
    const rest = [...p.hand];
    const idx = rest.lastIndexOf(tile);
    rest.splice(idx, 1);
    const winTiles = [...rest, tile];
    const flags = {
      selfDraw: true,
      gangFlower: p.drawnFromGang,
      haidi: g.wall.length === 0,
      tianhu: g.totalDiscards === 0 && seat === g.dealer,
    };
    const score = scoreWin({ tiles: winTiles, melds: p.melds, mode: g.mode, dingque: p.dingque, flags });
    if (!score) throw new RoomError('BAD_ACTION', '当前不能胡牌');
    this._clearTimer('turn');
    this._clearTimer('advance');
    this._clearAllAuto();
    g.pending = null;
    const payers = [];
    for (let i = 0; i < 4; i++) if (i !== seat && !g.players[i].isHu) payers.push(i);
    for (const i of payers) {
      this._adjustScore(i, -score.points, '自摸', seat);
      this._adjustScore(seat, score.points, '自摸', i);
    }
    const result = {
      seat,
      from: null,
      tile,
      selfDraw: true,
      robKong: false,
      gangFlower: !!flags.gangFlower,
      gangPao: false,
      haidi: !!flags.haidi,
      tianhu: !!flags.tianhu,
      fan: score.fan,
      rawFan: score.rawFan,
      capped: score.capped,
      points: score.points,
      receiveEach: score.points,
      received: score.points * payers.length,
      payers,
      patterns: score.patterns,
      hand: sortTiles(winTiles),
      melds: cloneMelds(p.melds),
      ts: Date.now(),
    };
    const wasFirstHu = g.huResults.length === 0;
    p.huCount++;
    p.huResults.push(result);
    g.huResults.push(result);
    g.lastAction = { type: 'hu', seat, selfDraw: true, ts: Date.now() };
    if (!isBloodFlow(g.mode)) p.isHu = true;
    const label = `${score.patterns.some((x) => x.name === '天胡') ? '天胡！' : ''}${score.selfDraw ? '' : ''}`;
    this._pushEvent(
      g,
      'hu',
      `${label}${this.players[seat].name} 自摸 ${tileName(tile)}｜${patternsLabel(score.patterns)} · ${score.fan}番 ${score.points}分 × ${payers.length}家`,
      { seat, tile, points: score.points, received: result.received, selfDraw: true }
    );
    this._afterHuEffects(seat, winTiles, wasFirstHu);
    if (g.mode === 'tuidao') {
      this._finishRound('hu');
      return;
    }
    if (g.mode === 'xueliu') {
      if (g.wall.length === 0) {
        this._finishRound('wall');
        return;
      }
      // 血流成河：自摸后不下桌，打出一张继续
      p.drawn = false;
      p.lastDraw = null;
      p.drawnFromGang = false;
      g.stage = 'discard';
      g.turn = seat;
      g.turnDeadline = Date.now() + this.timings.turn;
      this._setTimer('turn', this.timings.turn, () => {
        if (!this.game || this.game !== g || g.phase !== 'playing' || g.stage !== 'discard' || g.turn !== seat) return;
        this._autoTurn(seat, true);
        this._sync();
      });
      return;
    }
    // 血战到底：自摸后退出，若牌墙已空或只剩一人则结束
    if (g.wall.length === 0 || this._activeCount() <= 1) {
      this._finishRound('hu');
      return;
    }
    this._scheduleNextTurn(seat, Math.max(this.timings.step, 450));
  }

  _settleDiscardHu(huSeats, discarder, tile, { robKong = false, afterGang = false } = {}) {
    const g = this.game;
    const flow = isBloodFlow(g.mode);
    let ended = false;
    const winnerNames = [];
    for (const seat of huSeats) {
      const p = g.players[seat];
      const winTiles = [...p.hand, tile];
      const flags = {
        selfDraw: false,
        robKong: !!robKong,
        gangPao: !robKong && !!afterGang,
        haidi: g.wall.length === 0,
      };
      const score = scoreWin({ tiles: winTiles, melds: p.melds, mode: g.mode, dingque: p.dingque, flags });
      if (!score) continue;
      const r = scoreWin({ tiles: winTiles, melds: p.melds, mode: g.mode, dingque: p.dingque, flags });
      void r;
      this._adjustScore(discarder, -score.points, robKong ? '抢杠胡' : afterGang ? '杠上炮' : '点炮', seat);
      this._adjustScore(seat, score.points, robKong ? '抢杠胡' : afterGang ? '杠上炮' : '点炮', discarder);
      const result = {
        seat,
        from: discarder,
        tile,
        selfDraw: false,
        robKong: !!robKong,
        gangFlower: false,
        gangPao: !!afterGang,
        haidi: g.wall.length === 0,
        tianhu: false,
        fan: score.fan,
        rawFan: score.rawFan,
        capped: score.capped,
        points: score.points,
        receiveEach: score.points,
        received: score.points,
        payers: [discarder],
        patterns: score.patterns,
        hand: sortTiles(winTiles),
        melds: cloneMelds(p.melds),
        ts: Date.now(),
      };
      const wasFirstHu = g.huResults.length === 0;
      p.huCount++;
      p.huResults.push(result);
      g.huResults.push(result);
      winnerNames.push(this.players[seat].name);
      if (!flow) p.isHu = true;
      const tag = robKong ? '抢杠胡' : afterGang ? '杠上炮' : '胡牌';
      this._pushEvent(
        g,
        'hu',
        `${this.players[seat].name} ${tag} ${tileName(tile)}｜${patternsLabel(score.patterns)} · ${score.fan}番 ${score.points}分`,
        { seat, tile, points: score.points, received: result.received, selfDraw: false, from: discarder, robKong: !!robKong }
      );
      this._afterHuEffects(seat, winTiles, wasFirstHu);
    }
    if (huSeats.length > 1) {
      this._pushEvent(g, 'hu', `一炮多响！${winnerNames.join('、')} 同时胡牌`, { multi: true });
    }
    g.lastAction = { type: 'hu', seat: huSeats[0], selfDraw: false, ts: Date.now() };
    g.lastDiscard = { ...(g.lastDiscard || { player: discarder, tile }), hu: true };
    if (g.mode === 'tuidao') {
      this._finishRound('hu');
      return;
    }
    if (flow) {
      if (g.wall.length === 0) {
        this._finishRound('wall');
        return;
      }
      this._scheduleNextTurn(discarder);
      return;
    }
    if (this._activeCount() <= 1) {
      this._finishRound('hu');
      return;
    }
    this._scheduleNextTurn(discarder, Math.max(this.timings.step, 480));
  }

  // ───────────────────────── 自动出牌 / 超时 ─────────────────────────

  _autoTurn(seat, byTimeout = false) {
    const g = this.game;
    if (!g || g.phase !== 'playing' || g.stage !== 'discard' || g.turn !== seat || g.pending) return;
    const p = g.players[seat];
    if (byTimeout && p.ruleId === 'pr_think_5s') {
      const legal = this._legalDiscards(seat);
      const pick = legal.length ? legal[Math.floor(this.rng() * legal.length)] : p.hand[0];
      this._pushEvent(g, 'timeout', `${this.players[seat].name} 超过5秒思考时间，按词条随机弃牌`, { seat });
      this._handleDiscard(seat, pick);
      return;
    }
    if (byTimeout) {
      this._pushEvent(g, 'timeout', `${this.players[seat].name} 超时，已自动处理`, { seat });
      this._autoTurn(seat, false);
      return;
    }
    const actions = this._selfActions(seat);
    const decision = botSelfAction(actions);
    if (decision && decision.type === 'hu') {
      this._resolveSelfHu(seat);
      return;
    }
    if (decision && decision.type === 'angang') {
      this._handleSelfGang(seat, 'angang', decision.tile);
      return;
    }
    if (decision && decision.type === 'bugang') {
      this._handleSelfGang(seat, 'bugang', decision.tile);
      return;
    }
    const tile = botChooseDiscard(p.hand, p.melds, g.mode, p.dingque, this._legalDiscards(seat));
    this._handleDiscard(seat, tile);
  }

  // ───────────────────────── 对外动作入口 ─────────────────────────

  handleGameAction(clientId, msg) {
    const g = this.game;
    const seat = this._seatOf(clientId);
    if (['rule_ready', 'rule_param', 'rule_skill', 'rule_rename', 'rule_reroll'].includes(msg.action)) {
      if (seat < 0) throw new RoomError('NOT_IN_ROOM', '你不在这个房间里');
      this._handleRuleAction(seat, msg);
      this._sync();
      return;
    }
    if (!g || g.phase !== 'playing') throw new RoomError('BAD_PHASE', '牌局不在进行中');
    if (seat < 0) throw new RoomError('NOT_IN_ROOM', '你不在这个房间里');
    if (g.pending) {
      this._acceptClaim(seat, { type: msg.action, tiles: msg.tiles });
      this._sync();
      return;
    }
    if (g.turn !== seat) throw new RoomError('NOT_YOUR_TURN', '还没轮到你');
    if (g.stage !== 'discard') throw new RoomError('BAD_STAGE', '现在不能操作');
    const action = msg.action;
    if (action === 'discard') {
      if (typeof msg.tile !== 'number') throw new RoomError('BAD_ACTION', '缺少要打出的牌');
      this._handleDiscard(seat, msg.tile);
    } else if (action === 'hu') {
      this._resolveSelfHu(seat);
    } else if (action === 'angang') {
      const acts = this._selfActions(seat);
      if (!acts.angang.includes(msg.tile)) throw new RoomError('BAD_ACTION', '当前不能暗杠这张牌');
      this._handleSelfGang(seat, 'angang', msg.tile);
    } else if (action === 'bugang') {
      const acts = this._selfActions(seat);
      if (!acts.bugang.includes(msg.tile)) throw new RoomError('BAD_ACTION', '当前不能补杠这张牌');
      this._handleSelfGang(seat, 'bugang', msg.tile);
    } else {
      throw new RoomError('BAD_ACTION', '未知的操作');
    }
    this._sync();
  }

  // 机器人 / 断线托管的统一驱动
  driveBots() {
    const g = this.game;
    if (!g) return;
    const delay = () => this.timings.botDelay + Math.floor(this.rng() * Math.min(260, this.timings.botDelay));
    const autoDelay = () => this.timings.autoDelay + Math.floor(this.rng() * Math.min(120, this.timings.autoDelay));
    const schedule = (seat, tag, ms, fn) => {
      const key = `auto:${seat}:${tag}`;
      if (this._timers.has(key)) return;
      this._setTimer(key, ms, () => {
        const cur = this.game;
        if (!cur || cur !== g) return;
        const pl = this.players[seat];
        if (!pl) return;
        if (!pl.isBot && pl.connected) return; // 玩家已重连，取消托管
        try {
          fn();
        } catch (err) {
          console.error(`[room ${this.code}] auto action failed:`, err);
        }
      });
    };
    if (g.phase === 'rule') {
      for (let i = 0; i < 4; i++) {
        if (this._needsAuto(i) && g.players[i].rs && !g.players[i].rs.ready) {
          schedule(i, 'rule', 600, () => {
            if (!this.game || this.game !== g || g.phase !== 'rule') return;
            this._handleRuleAction(i, { action: 'rule_ready' });
            this._sync();
          });
        }
      }
      return;
    }
    if (g.phase === 'swap') {
      for (let i = 0; i < 4; i++) {
        if (this._needsAuto(i) && !g.players[i].swapChoice) {
          const offline = !this.players[i].isBot;
          schedule(i, 'swap', offline ? autoDelay() : delay(), () => {
            if (!this.game || this.game !== g || g.phase !== 'swap') return;
            this._autoSwap(i);
            this._sync();
          });
        }
      }
      return;
    }
    if (g.phase === 'dingque') {
      for (let i = 0; i < 4; i++) {
        if (this._needsAuto(i) && g.players[i].dingque === null) {
          const offline = !this.players[i].isBot;
          schedule(i, 'ding', offline ? autoDelay() : delay(), () => {
            if (!this.game || this.game !== g || g.phase !== 'dingque') return;
            this._autoDingque(i);
            this._sync();
          });
        }
      }
      return;
    }
    if (g.phase !== 'playing' || g.stage === 'resolving') return;
    if (g.pending) {
      for (const key of Object.keys(g.pending.options)) {
        const i = Number(key);
        if (g.pending.responses[i]) continue;
        if (!this._needsAuto(i)) continue;
        const offline = !this.players[i].isBot;
        schedule(i, 'claim', offline ? autoDelay() : delay(), () => {
          if (!this.game || this.game !== g || g.pending === null) return;
          if (g.pending.responses[i]) return;
          const action = botClaim(g.pending.options[i], g.players[i], g.pending);
          this._acceptClaim(i, action);
          this._sync();
        });
      }
      return;
    }
    if (g.stage === 'discard' && this._needsAuto(g.turn)) {
      const seat = g.turn;
      const offline = !this.players[seat].isBot;
      const lockWait = Math.max(0, (g.players[seat].rs?.lockUntil || 0) - Date.now()) + 80;
      schedule(seat, 'turn', Math.max(offline ? autoDelay() : delay(), lockWait), () => {
        if (!this.game || this.game !== g || g.phase !== 'playing' || g.stage !== 'discard' || g.turn !== seat) return;
        this._autoTurn(seat, false);
        this._sync();
      });
    }
  }

  // ───────────────────────── 局末结算 ─────────────────────────

  _finishRound(reason) {
    const g = this.game;
    if (!g || g.phase === 'finished') return;
    this._clearAllTimers();
    g.pending = null;
    g.stage = null;
    g.turnDeadline = null;
    g.phaseDeadline = null;
    if (isSichuan(g.mode)) this._applyEndSettlements(g);
    g.phase = 'finished';
    g.endedAt = Date.now();
    const firstHu = g.huResults[0];
    this.nextDealer = firstHu ? firstHu.seat : (g.dealer + 1) % 4;
    const lastHu = g.huResults[g.huResults.length - 1];
    this.favoredSeat = lastHu && g.players[lastHu.seat].ruleId === 'wn_last_choose' ? lastHu.seat : -1;
    const reasonText =
      reason === 'hu'
        ? g.mode === 'tuidao'
          ? '有人胡牌，本局结束'
          : g.mode === 'tiaowen'
            ? '词条血战收官，本局结束'
            : '血战收官，本局结束'
        : g.mode === 'tuidao' || g.mode === 'tiaowen'
          ? '牌墙摸完，本局流局'
          : '牌墙摸完，查叫结算';
    this._pushEvent(g, 'end', `${reasonText}${firstHu ? '' : ' · 无人胡牌'}`, { reason });
    g.result = {
      reason,
      reasonText,
      finishedAt: g.endedAt,
      nextDealer: this.nextDealer,
      huResults: g.huResults,
      checks: g.checks,
      settlements: g.settlements,
      players: this.players.map((rp, i) => ({
        seat: i,
        name: rp.name,
        isBot: rp.isBot,
        score: rp.score,
        roundDelta: g.players[i].roundDelta,
        isHu: g.players[i].isHu,
        huCount: g.players[i].huCount,
        dingque: g.players[i].dingque,
        hand: g.players[i].hand,
        melds: cloneMelds(g.players[i].melds),
        huResults: g.players[i].huResults,
        swapGave: g.players[i].swapGave,
        swapGot: g.players[i].swapGot,
        ruleId: g.players[i].ruleId || null,
      })),
    };
    this.status = 'roundEnd';
  }

  _applyEndSettlements(g) {
    const candidates = [];
    for (let i = 0; i < 4; i++) {
      if (g.players[i].huCount === 0) candidates.push(i);
    }
    if (candidates.length === 0) return;
    const flower = new Set();
    for (const i of candidates) {
      const p = g.players[i];
      if (hasDingque(p.hand, p.dingque)) flower.add(i);
    }
    // 查花猪：每个花猪赔给其他非花猪玩家 16 分
    for (const i of flower) {
      const receivers = [];
      for (let j = 0; j < 4; j++) {
        if (j !== i && !flower.has(j)) receivers.push(j);
      }
      if (!receivers.length) continue;
      for (const j of receivers) {
        this._adjustScore(i, -16, '查花猪', j);
        this._adjustScore(j, 16, '查花猪', i);
      }
      g.checks.push({ type: 'flowerPig', seat: i, receivers, points: 16 });
      this._pushEvent(g, 'settle', `查花猪：${this.players[i].name} 缺${SUIT_NAMES[g.players[i].dingque]}未打完，赔每家 16 分`, { seat: i, points: 16, check: 'flowerPig' });
    }
    // 查大叫：未听牌的非花猪玩家，赔给听牌玩家其最大可胡分
    const clean = candidates.filter((i) => !flower.has(i));
    const tingInfo = new Map();
    for (const i of clean) {
      const p = g.players[i];
      const info = maxWaitScore(p.hand, p.melds, g.mode, p.dingque);
      tingInfo.set(i, { ting: info.points > 0, points: info.points, tile: info.tile, waits: info.waits });
    }
    for (const i of clean) {
      const info = tingInfo.get(i);
      if (info.ting) continue;
      for (const j of clean) {
        if (i === j) continue;
        const recv = tingInfo.get(j);
        if (!recv.ting) continue;
        this._adjustScore(i, -recv.points, '查大叫', j);
        this._adjustScore(j, recv.points, '查大叫', i);
        g.checks.push({ type: 'noTingPay', seat: i, receiver: j, points: recv.points, waitTile: recv.tile });
        this._pushEvent(g, 'settle', `查大叫：${this.players[i].name} 未听牌，赔给 ${this.players[j].name} ${recv.points} 分`, { seat: i, receiver: j, points: recv.points, check: 'noTingPay' });
      }
    }
    for (const i of clean) {
      const info = tingInfo.get(i);
      if (info.ting) {
        g.checks.push({ type: 'ting', seat: i, points: info.points, waitTile: info.tile, waits: info.waits });
      }
    }
  }

  sendEmote(clientId, text) {
    const seat = this._seatOf(clientId);
    if (seat < 0) throw new RoomError('NOT_IN_ROOM', '你不在这个房间里');
    const clean = String(text || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
    if (!clean) return;
    if (!this.game) return;
    this._pushEvent(this.game, 'chat', `${this.players[seat].name}：${clean}`, { seat, text: clean });
    this._sync();
  }

  // ───────────────────────── 生成给客户端的视图 ─────────────────────────

  getPublicState(viewerId) {
    const youSeat = this._seatOf(viewerId);
    const isHost = viewerId === this.hostId;
    const host = this._player(this.hostId);
    const g = this.game;
    const base = {
      code: this.code,
      status: this.status,
      mode: this.mode,
      round: this.round,
      youSeat,
      isHost,
      hostSeat: this._hostSeat(),
      hostOnline: !!(host && host.connected),
      timings: this.timings,
      now: Date.now(),
    };
    if (!g || this.status === 'lobby') {
      return {
        ...base,
        players: this.players.map((p, i) => ({
          seat: i,
          name: p.name,
          isBot: p.isBot,
          connected: p.connected,
          score: p.score,
          ready: p.isBot || p.id === this.hostId ? true : !!p.ready,
          isHost: p.id === this.hostId,
        })),
        canStart: this._canStart(),
        needReady: this.players.filter((p, i) => p.id !== this.hostId && !p.isBot && !p.ready).length,
      };
    }

    const me = youSeat >= 0 ? g.players[youSeat] : null;
    const revealAll = g.phase === 'finished';
    const players = g.players.map((p, i) => {
      const rp = this.players[i];
      const showDingque = (g.phase === 'playing' || g.phase === 'finished') && p.dingque !== null;
      const huList = p.huResults.map((r) => ({
        seat: r.seat,
        from: r.from,
        tile: r.tile,
        selfDraw: r.selfDraw,
        robKong: r.robKong,
        gangPao: r.gangPao,
        haidi: r.haidi,
        tianhu: r.tianhu,
        fan: r.fan,
        rawFan: r.rawFan,
        capped: r.capped,
        points: r.points,
        received: r.received,
        patterns: r.patterns,
        hand: r.hand,
        melds: r.melds,
      }));
      return {
        seat: i,
        name: rp.name,
        isBot: rp.isBot,
        connected: rp.connected,
        score: rp.score,
        roundDelta: p.roundDelta,
        handCount: p.hand.length,
        hand: revealAll || (p.rs && p.rs.revealedAll) || p.ruleId === 'op_pub_all' ? p.hand : undefined,
        ruleId: p.ruleId || null,
        ruleReady: !!(p.rs && p.rs.ready),
        ruleParam: p.rs ? p.rs.param : null,
        handName: p.rs ? p.rs.handName : '',
        wantTile: p.wantTile ?? null,
        publicTiles: this._publicTilesOf(p, revealAll),
        publicWaits: p.ruleId === 'wn_ting_public' && g.phase === 'playing' && !p.isHu ? getRuleWaits({ ...p, seat: i }, g) : undefined,
        melds: cloneMelds(p.melds),
        discards: p.discards,
        dingque: showDingque ? p.dingque : null,
        dingqueChosen: p.dingque !== null,
        swapSubmitted: !!p.swapChoice,
        swapGave: p.swapGave,
        swapGot: p.swapGot,
        isHu: p.isHu,
        huCount: p.huCount,
        huResults: huList,
        lastDraw: null,
      };
    });

    const state = {
      ...base,
      modeMeta: MODE_META[g.mode],
      phase: g.phase,
      stage: g.stage,
      dealer: g.dealer,
      turn: g.turn,
      wallRemaining: g.wall.length,
      swapDirection: g.swapDirection,
      players,
      events: g.events.slice(-50),
      lastDiscard: g.lastDiscard,
      lastAction: g.lastAction,
      phaseDeadline: g.phaseDeadline,
      turnDeadline: g.turnDeadline,
      pending: g.pending
        ? {
            kind: g.pending.kind,
            tile: g.pending.tile,
            from: g.pending.from,
            deadline: g.pending.deadline,
            count: Object.keys(g.pending.options).length,
          }
        : null,
      prompt: null,
      actions: null,
      canDiscard: false,
      waitingClaim: false,
      me: null,
      result: g.result || null,
    };

    if (me) {
      state.me = {
        seat: youSeat,
        hand: me.hand,
        lastDraw: me.lastDraw,
        drawn: me.drawn,
        dingque: me.dingque,
        swapChoice: me.swapChoice,
        swapGave: me.swapGave,
        swapGot: me.swapGot,
        drawnFromGang: me.drawnFromGang,
        publicTiles: this._publicTilesOf(me, revealAll),
        legalTiles: [],
        illegalReasons: {},
        lockUntil: me.rs ? me.rs.lockUntil || 0 : 0,
        canReroll: g.phase === 'rule' && this.favoredSeat === youSeat && !!(me.rs && !me.rs.rerolled),
        rulePrivate: me.rs ? { peeks: me.rs.peeks || [], wallPeek: me.rs.wallPeek || null } : null,
        ruleBlockHint: '',
      };
      if (g.phase === 'playing') {
        if (g.pending) {
          const opts = g.pending.options[youSeat];
          if (opts && !g.pending.responses[youSeat]) {
            state.prompt = {
              kind: g.pending.kind,
              tile: g.pending.tile,
              from: g.pending.from,
              options: opts,
              deadline: g.pending.deadline,
            };
          } else if (opts && g.pending.responses[youSeat]) {
            state.waitingClaim = true;
          }
        } else if (g.stage === 'discard' && g.turn === youSeat) {
          state.canDiscard = true;
          state.me.legalTiles = this._legalDiscards(youSeat);
          if (me.rs) {
            const legalSet = new Set(state.me.legalTiles);
            const reasons = {};
            for (const t of me.hand) {
              if (!legalSet.has(t)) {
                reasons[t] = checkDiscardRule(me, t, g).reason || '词条限制本回合不能打出';
              }
            }
            state.me.illegalReasons = reasons;
          }
          if (me.drawn) {
            state.actions = this._selfActions(youSeat);
            state.me.ruleBlockHint = this._huBlockReason(youSeat, me.hand, me.melds, { selfDraw: true, from: null, tile: me.lastDraw });
          }
        }
      }
    }
    return state;
  }
}