// 个人资料 → 配色原则(智能搭配用)
// 资料都可以跳过;跳过就用默认的「三色原则」。
// 参考的常见穿搭原则:
//   · 三色原则:全身不超过 3 种颜色,中性色(黑白灰、米、驼、藏青、牛仔蓝)打底,最多一个亮色做点缀;
//   · 冷暖肤色:暖皮更衬大地色、暖色,冷皮更衬黑白灰、蓝紫粉这类冷色(主要影响靠近脸的上衣、外套、连衣裙)。
import { NEUTRAL } from './attrs';

export const GENDERS = [['female', '女'], ['male', '男'], ['other', '不方便透露']];
export const UNDERTONES = [['warm', '暖', '手腕血管偏绿、戴金色首饰更好看'], ['cool', '冷', '手腕血管偏蓝紫、戴银色首饰更好看'], ['unsure', '不确定', '']];

// 小红书上常见的穿搭风格:[名字, 一句话, 对应资料卡里的风格标签(智能搭配按它挑衣服), 这种风格常用的配色]
export const LOOKS = [
  ['韩系简约', '基础款叠穿,干净利落', ['休闲', '通勤'], 'cream'],
  ['日系盐系', '棉麻宽松,低饱和', ['休闲'], 'morandi'],
  ['法式慵懒', '条纹衫、风衣,松弛感', ['休闲', '通勤'], 'three'],
  ['老钱风', '羊绒针织、驼色大衣,静奢', ['正式', '通勤'], 'oldmoney'],
  ['极简通勤', '西装衬衫,黑白灰', ['通勤', '正式'], 'mono'],
  ['美式复古', '牛仔、卫衣、印花T', ['休闲', '街头'], 'earth'],
  ['街头潮流', 'oversize、工装、球鞋', ['街头'], 'three'],
  ['学院风', '针织背心、衬衫、百褶', ['休闲', '通勤'], 'oldmoney'],
  ['山系户外', '冲锋衣、抓绒、工装裤', ['运动', '休闲'], 'earth'],
  ['运动休闲', '卫衣、运动裤、跑鞋', ['运动'], 'three'],
  ['新中式', '盘扣、真丝、马面裙', ['正式', '度假'], 'tonal'],
  ['甜酷 Y2K', '短上衣、亮色、辣妹感', ['街头'], 'bold'],
  ['度假风', '亚麻、碎花、长裙', ['度假'], 'cream'],
];
// 配色:[id, 名字, 说明, 预览色块]
export const PALETTES = [
  ['auto', '让系统决定', '按你喜欢的风格自动选', []],
  ['three', '三色原则', '全身不超过 3 种颜色,中性色打底 + 一个亮色', ['白色', '牛仔蓝', '红色']],
  ['mono', '黑白灰极简', '只用黑、白、灰这类中性色,利落高级', ['黑色', '白色', '灰色']],
  ['earth', '美拉德色系', '焦糖、棕、驼、卡其,温暖有质感', ['棕色', '驼色', '卡其', '米色']],
  ['morandi', '莫兰迪低饱和', '灰调的柔和色,安静不扎眼', ['浅灰', '卡其', '军绿', '牛仔蓝']],
  ['cream', '奶油色系', '奶白、米色、浅色系,温柔干净', ['白色', '米色', '浅蓝', '粉色']],
  ['oldmoney', '老钱风配色', '驼色、藏青、白、棕,不要亮色', ['驼色', '藏青', '白色', '棕色']],
  ['tonal', '同色系', '同一个色系深浅叠穿,比如全身驼色到米色', ['棕色', '驼色', '米色']],
  ['bold', '多巴胺撞色', '敢穿亮色,两个亮色互相呼应', ['粉色', '黄色', '蓝色', '绿色']],
];
export const DEFAULT_PALETTE = 'three';
const palName = (id) => (PALETTES.find((x) => x[0] === id) || PALETTES[1]);

const EARTH = new Set(['米色', '卡其', '驼色', '棕色', '军绿', '白色', '橙色']);
const MONO = new Set(['黑色', '白色', '浅灰', '灰色', '藏青']);
const MORANDI = new Set(['浅灰', '灰色', '米色', '卡其', '军绿', '牛仔蓝', '浅蓝', '白色']);
const CREAM = new Set(['白色', '米色', '卡其', '浅灰', '浅蓝', '粉色']);
const OLDMONEY = new Set(['驼色', '藏青', '白色', '米色', '棕色', '卡其', '灰色', '浅灰', '黑色', '酒红']);
const SETS = { earth: EARTH, mono: MONO, morandi: MORANDI, cream: CREAM, oldmoney: OLDMONEY };
const WARM_C = new Set(['米色', '卡其', '驼色', '棕色', '橙色', '黄色', '军绿', '酒红', '红色']);
const COOL_C = new Set(['黑色', '白色', '灰色', '浅灰', '藏青', '蓝色', '浅蓝', '紫色', '粉色', '酒红']);
// 同一个色系(同色系搭配用)
const FAMILY = {
  黑色: 'mono', 白色: 'mono', 浅灰: 'mono', 灰色: 'mono',
  米色: 'brown', 卡其: 'brown', 驼色: 'brown', 棕色: 'brown', 橙色: 'brown', 黄色: 'brown',
  红色: 'red', 酒红: 'red', 粉色: 'red',
  绿色: 'green', 军绿: 'green',
  浅蓝: 'blue', 蓝色: 'blue', 牛仔蓝: 'blue', 藏青: 'blue', 紫色: 'blue',
};
// 以前的风格名(休闲/通勤…)也认得
const OLD_STYLE = { 休闲: '韩系简约', 通勤: '极简通勤', 正式: '老钱风', 运动: '运动休闲', 街头: '街头潮流', 度假: '度假风' };
const lookOf = (n) => LOOKS.find((l) => l[0] === n) || LOOKS.find((l) => l[0] === OLD_STYLE[n]);

// 根据资料算出这个人的配色原则
export function ruleOf(profile) {
  const p = profile || {};
  const looks = (p.styles || []).map(lookOf).filter(Boolean);
  let palette = p.palette && p.palette !== 'auto' ? p.palette : null;
  let why;
  if (palette) why = '你自己选的';
  else if (!looks.length) { palette = DEFAULT_PALETTE; why = p.skipped ? '你跳过了资料,用最通用的默认原则' : '默认原则'; }
  else {
    // 选了好几种风格:用出现最多的那种配色(一样多就用第一个风格的)
    const n = {};
    looks.forEach((l) => { n[l[3]] = (n[l[3]] || 0) + 1; });
    palette = looks.map((l) => l[3]).sort((a, b) => n[b] - n[a])[0];
    // 暖皮选了黑白灰/莫兰迪,冷皮选了美拉德:提醒一下,但还是尊重风格
    why = `${looks.map((l) => l[0]).join('、')}常用这种配色`;
    if (p.undertone === 'warm' && palette === 'mono') why += ';你是暖皮,靠近脸的地方会优先米色、驼色';
    if (p.undertone === 'cool' && palette === 'earth') why += ';你是冷皮,靠近脸的地方会优先白色、灰色';
  }
  const [, name, desc] = palName(palette);
  return {
    palette, name, desc, why,
    undertone: p.undertone === 'warm' || p.undertone === 'cool' ? p.undertone : null,
    style: looks.length ? looks[0][2][0] : 'any',
    looks: looks.map((l) => l[0]),
    noDress: p.gender === 'male',
  };
}

// 按配色原则给一件衣服的颜色打分:colors 是这一套里已经选好的颜色;nearFace 表示上衣/外套/连衣裙
export function colorScore(color, colors, rule, nearFace) {
  if (!color) return [0, null];
  const accents = [...new Set(colors.filter((c) => !NEUTRAL.has(c)))];
  const isAcc = !NEUTRAL.has(color);
  let sc = 0, why = null;
  switch (rule.palette) {
    case 'mono': case 'earth': case 'morandi': case 'cream': case 'oldmoney': {
      const set = SETS[rule.palette];
      if (set.has(color)) sc += 2; else if (rule.palette !== 'mono' && NEUTRAL.has(color)) sc += 0.5; else sc -= 4;
      if (isAcc && accents.length && !accents.includes(color)) sc -= 2; // 色系里也最多一个亮色
      break;
    }
    case 'tonal': {
      const fams = colors.map((c) => FAMILY[c]).filter((f) => f && f !== 'mono');
      if (!fams.length) sc += isAcc || FAMILY[color] !== 'mono' ? 1 : 0.5;
      else if (fams.includes(FAMILY[color])) { sc += 3; why = '同色系'; } else if (FAMILY[color] === 'mono') sc += 0.5; else sc -= 3;
      break;
    }
    case 'bold':
      if (isAcc && accents.length < 2 && !accents.includes(color)) { sc += 2; why = `${color}撞色`; }
      else if (isAcc && accents.length >= 2 && !accents.includes(color)) sc -= 3;
      else sc += 0.5;
      break;
    default: // three:中性色打底,最多一个亮色,全身不超过 3 种颜色
      if (new Set([...colors, color]).size > 3) sc -= 2;
      if (!isAcc) sc += 1;
      else if (accents.length && !accents.includes(color)) sc -= 3;
      else if (!accents.length) { sc += 0.5; why = `${color}做亮点`; }
  }
  if (nearFace && rule.undertone) {
    const fit = rule.undertone === 'warm' ? WARM_C : COOL_C;
    if (fit.has(color)) { sc += 1; if (!why && isAcc) why = `${color}衬${rule.undertone === 'warm' ? '暖' : '冷'}皮`; }
  }
  return [sc, why];
}

// 搭配完以后,用一句话总结配色
export function colorSummary(colors, rule) {
  if (!colors.length) return '这些衣服还没识别颜色,配色没法帮你把关';
  const all = [...new Set(colors)];
  const acc = all.filter((c) => !NEUTRAL.has(c));
  const head = `按「${rule.name}」:`;
  if (rule.palette === 'mono') return head + (acc.length ? `混进了 ${acc.join('、')},想更极简可以换掉` : '全身中性色,干净利落');
  if (SETS[rule.palette]) {
    const off = all.filter((c) => !SETS[rule.palette].has(c) && !NEUTRAL.has(c));
    return head + `用了 ${all.join('、')}` + (off.length ? `,其中 ${off.join('、')} 不太属于这个色系` : '');
  }
  if (rule.palette === 'tonal') return head + `${all.join('、')} 深浅叠穿`;
  if (rule.palette === 'bold') return head + (acc.length ? `${acc.join(' + ')} 撞色` : '这次没找到合适的亮色,可以换一件颜色鲜艳的');
  if (acc.length === 0) return head + `全身中性色(${all.join('、')}),安全又耐看`;
  if (acc.length === 1) return head + `中性色打底,${acc[0]}做唯一的亮点`;
  return head + `用了 ${acc.join('、')} 几种亮色,可以换掉一件更稳`;
}
