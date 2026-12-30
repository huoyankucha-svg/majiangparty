// 十二生肖与百兽伙伴卡通素材索引
export const ZODIAC_MASCOTS = [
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

export const EXTRA_MASCOTS = [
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

export function zodiacSrc(indexOrKey) {
  const z = typeof indexOrKey === 'string'
    ? ZODIAC_MASCOTS.find((x) => x.key === indexOrKey) || ZODIAC_MASCOTS[0]
    : ZODIAC_MASCOTS[((indexOrKey % 12) + 12) % 12];
  return `/assets/zodiac/${z.key}.png`;
}

export function mascotSrc(key) {
  return `/assets/mascots/${key}.png`;
}

function thumbFrom(fullSrc) {
  return fullSrc.replace('/assets/mascots/', '/assets/thumbs/').replace('/assets/zodiac/', '/assets/thumbs/');
}

export function mascotImg(key, cls = '', alt = '', full = false) {
  const found = EXTRA_MASCOTS.find((m) => m.key === key) || ZODIAC_MASCOTS.find((m) => m.key === key);
  const orig = found && found.short !== undefined ? zodiacSrc(key) : mascotSrc(key);
  const src = full ? orig : thumbFrom(orig);
  const fb = full ? '' : ` onerror="this.onerror=null;this.src='${orig}'"`;
  return `<img class="mascot-img ${cls}" src="${src}" alt="${alt || (found ? found.name : '')}" draggable="false" decoding="async"${fb} />`;
}

export function zodiacImg(indexOrKey, cls = '', label = '') {
  const orig = zodiacSrc(indexOrKey);
  return `<img class="mascot-img zodiac-img ${cls}" src="${thumbFrom(orig)}" alt="${label}" draggable="false" decoding="async" onerror="this.onerror=null;this.src='${orig}'" />`;
}
