// 词条乱斗：八大类词条池与纯函数判定（浏览器与服务端共用）
import { countTileKinds, getWaitTiles, rankOf, suitOf, tileName } from './engine.js';

export const ZODIAC_LIST = [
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

export const RULE_CATEGORIES = [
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

export const RULES = rawRules.map(([cat, id, text, opts = {}], i) => ({
  ...opts,
  id,
  cat,
  text,
  zodiac: opts.zodiac !== undefined ? opts.zodiac : (i * 7 + 3) % 12,
  catInfo: CAT_MAP[cat],
}));
export const RULE_MAP = Object.fromEntries(RULES.map((r) => [r.id, r]));

export function isTiaowen(mode) {
  return mode === 'tiaowen';
}

export function ruleCatInfo(ruleId) {
  const r = RULE_MAP[ruleId];
  return r ? CAT_MAP[r.cat] : CAT_MAP.exchange;
}

export function drawRuleIds(rng = Math.random, count = 4, exclude = []) {
  const blocked = new Set(exclude);
  const pool = RULES.filter((r) => !blocked.has(r.id)).map((r) => r.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

const HAND_NAMES = ['闪电旋风手', '雀神附体中', '低调发育牌', '今天不吃炮', '摸啥都来牌', '翻倍快乐手', '稳住别点炮', '天选锦鲤牌'];


export function pickRandom(arr, rng = Math.random) {
  if (!arr || !arr.length) return undefined;
  return arr[Math.floor(rng() * arr.length)];
}

export function makeHandName(rng = Math.random) {
  return pickRandom(HAND_NAMES, rng);
}



export function isWindTile(t) {
  return t >= 27 && t <= 30;
}

export function initRuleState(ruleId, rng = Math.random) {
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
export function isolatedSet(hand) {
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

export function suitCountsOf(hand) {
  const c = [0, 0, 0, 0];
  for (const t of hand) c[suitOf(t)]++;
  return c;
}

function numRank(t) {
  return t < 27 ? t % 9 + 1 : 0;
}

// 出牌合法性判定（单规则内判定；外层会做“无合法牌时兜底”保证绝不卡死）
export function checkDiscardRule(gp, tile, g) {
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
export function checkHuRule(gp, winTiles, melds, ctx = {}) {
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
export function getRuleWaits(gp, g) {
  const hand = gp.hand;
  const melds = gp.melds || [];
  if (gp.isHu || !hand || hand.length % 3 !== 1) return [];
  const base = getWaitTiles(hand, melds, g.mode, gp.dingque);
  return base.filter((t) => checkHuRule({ ...gp, seat: gp.seat ?? 0 }, [...hand, t], melds, { selfDraw: false, from: (gp.seat ?? 0) + 1, tile: t }).ok);
}
