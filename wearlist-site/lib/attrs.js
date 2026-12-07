// 衣服“资料卡”:颜色、材质、厚薄、版型、风格。
// 免费方案:颜色从图片识别(lib/cutout.js),其余从商品名字和描述里的关键词猜。猜错了用户可以在详情里改。

export const COLORS = ['黑色', '白色', '浅灰', '灰色', '米色', '卡其', '驼色', '棕色', '红色', '酒红', '粉色', '橙色', '黄色', '绿色', '军绿', '浅蓝', '蓝色', '牛仔蓝', '藏青', '紫色'];
export const COLOR_HEX = {
  黑色: '#1a1a1a', 白色: '#f2f2f0', 浅灰: '#c8c8c6', 灰色: '#878787', 米色: '#e8dcc4', 卡其: '#c3b091', 驼色: '#b8865b', 棕色: '#6f4e37',
  红色: '#c0282d', 酒红: '#722f37', 粉色: '#f0aabe', 橙色: '#e8772e', 黄色: '#f0cd3c', 绿色: '#4a7c59', 军绿: '#59603b',
  浅蓝: '#9ec5e8', 蓝色: '#2f6db5', 牛仔蓝: '#4a6a8a', 藏青: '#1f2a44', 紫色: '#7a4fa3',
};
// 中性色:和什么都好搭
export const NEUTRAL = new Set(['黑色', '白色', '浅灰', '灰色', '米色', '卡其', '驼色', '棕色', '藏青', '牛仔蓝']);
export const MATERIALS = ['棉', '麻', '羊毛', '羊绒', '真丝', '牛仔', '皮革', '针织', '羽绒', '灯芯绒', '抓绒', '化纤'];
export const WARMTH = ['薄', '常规', '厚', '加绒'];
export const FITS = ['修身', '常规', '宽松'];
export const STYLES = ['休闲', '通勤', '运动', '正式', '街头', '度假'];
export const ATTR_FIELDS = [
  ['color', '颜色', COLORS], ['material', '材质', MATERIALS], ['warmth', '厚薄', WARMTH], ['fit', '版型', FITS], ['style', '风格', STYLES],
];

// 只认官网名字 / 描述里“明明白白写着”的词,不靠衣服类型去猜(比如不会因为是卫衣就猜“街头风”)
const MAT = [
  ['羊绒', /cashmere|羊绒/i], ['羊毛', /\bwool|merino|alpaca|mohair|羊毛|毛呢/i], ['真丝', /\bsilk\b|mulberry silk|真丝|桑蚕丝/i],
  ['麻', /\blinen\b|亚麻|苎麻/i], ['牛仔', /denim|牛仔布/i], ['皮革', /leather|suede|皮革|真皮|麂皮/i],
  ['羽绒', /down[- ]filled|goose down|duck down|down jacket|羽绒/i], ['灯芯绒', /corduroy|灯芯绒/i], ['抓绒', /fleece|sherpa|抓绒|摇粒绒/i],
  ['针织', /\bknit(ted)?\b|针织/i], ['棉', /cotton|poplin|纯棉|棉质|全棉/i],
  ['化纤', /polyester|nylon|spandex|elastane|涤纶|锦纶|氨纶/i],
];
const WARM = [
  ['加绒', /fleece[- ]lined|sherpa[- ]lined|thermal[- ]lined|brushed[- ]lining|加绒|内里绒/i],
  ['厚', /heavyweight|padded|quilted|insulated|down[- ]filled|加厚|厚款|厚实/i],
  ['薄', /lightweight|sheer|ultra[- ]light|薄款|轻薄|透气款/i],
];
const FIT = [
  ['宽松', /relaxed[- ]fit|loose[- ]fit|oversized?|baggy|boxy|slouchy|宽松|落肩|廓形/i],
  ['修身', /slim[- ]fit|skinny|fitted|bodycon|修身|紧身|收腰/i],
];
const STY = [
  ['运动', /activewear|athletic|sportswear|workout|运动款|运动风/i],
  ['正式', /formal|evening wear|tuxedo|正装|礼服/i],
  ['街头', /streetwear|街头/i],
  ['度假', /resort wear|resortwear|beachwear|vacation|度假风/i],
  ['通勤', /workwear|office wear|business casual|通勤/i],
];
// 成分表(比如 “80% Cotton, 20% Polyester”):用占比最大的那个
// 英文写法 “80% Cotton”;中文写法 “棉 80%”
const PCT_EN = /(\d{1,3})\s*%\s*([a-z]+)/gi;
const PCT_CN = /([一-龥]{1,4})\s*[:：]?\s*(\d{1,3}(?:\.\d+)?)\s*%/g;
function fromComposition(t) {
  let best = null;
  const CN = [['羊绒', /羊绒/], ['羊毛', /羊毛|绵羊毛/], ['真丝', /真丝|桑蚕丝/], ['麻', /麻/], ['棉', /棉/], ['化纤', /涤纶|聚酯|氨纶|锦纶|尼龙|粘纤|粘胶|腈纶|莫代尔|天丝/]];
  const take = (n, word) => {
    const mat = (/[\u4e00-\u9fa5]/.test(word) ? CN : MAT).find(([, re]) => re.test(word));
    if (mat && (!best || n > best.n)) best = { n, v: mat[0] };
  };
  for (const m of String(t).matchAll(PCT_EN)) take(Number(m[1]), m[2]);
  for (const m of String(t).matchAll(PCT_CN)) take(Number(m[2]), m[1]);
  return best && best.v;
}

// 官网颜色名 → 我们的颜色(先比具体的词,比如 light blue 要排在 blue 前面)
const COLOR_WORDS = [
  ['浅蓝', /light blue|sky blue|baby blue|powder blue|ice blue|浅蓝|天蓝|淡蓝/i],
  ['牛仔蓝', /denim|indigo|(light|medium|mid|dark|vintage|stone|rinse)[- ]?wash|牛仔蓝|水洗蓝/i],
  ['藏青', /\bnavy|midnight|marine|藏青|海军蓝|深蓝/i],
  ['浅灰', /light gr[ae]y|heather gr[ae]y|silver|\bash\b|浅灰|麻灰|银灰/i],
  ['灰色', /\bgr[ae]y|charcoal|graphite|slate|灰/i],
  ['军绿', /olive|army|khaki green|moss|military|军绿|橄榄/i],
  ['绿色', /green|sage|mint|forest|emerald|绿/i],
  ['酒红', /burgundy|wine|maroon|oxblood|bordeaux|merlot|酒红|枣红/i],
  ['粉色', /pink|rose|blush|fuchsia|magenta|粉/i],
  ['红色', /\bred\b|scarlet|crimson|cherry|红/i],
  ['橙色', /orange|rust|terracotta|coral|橙|橘/i],
  ['黄色', /yellow|mustard|lemon|butter|黄/i],
  ['紫色', /purple|lilac|lavender|violet|plum|mauve|紫/i],
  ['驼色', /camel|caramel|toffee|cognac|驼|焦糖/i],
  ['卡其', /khaki|\btan\b|\bsand\b|\bstone\b|卡其|沙色/i],
  ['米色', /beige|oatmeal|ecru|cream|ivory|off[- ]?white|\bbone\b|taupe|natural|米色|米白|奶白|杏/i],
  ['棕色', /brown|chocolate|mocha|coffee|espresso|chestnut|棕|咖啡|咖色/i],
  ['蓝色', /blue|cobalt|royal|azure|蓝/i],
  ['黑色', /black|noir|onyx|\bjet\b|ebony|黑/i],
  ['白色', /white|optic|\bsnow\b|白/i],
];
export function colorFromName(t) {
  const s = String(t || '');
  for (const [c, re] of COLOR_WORDS) if (re.test(s)) return c;
  return null;
}

const first = (rules, t) => { for (const [v, re] of rules) if (re.test(t)) return v; return null; };

// 从文字(名字 + 商品描述)猜资料;只返回猜到的那几项,并在 auto 里记下哪些是自动识别的
export function guessAttrs(text) {
  const t = String(text || '');
  const out = {};
  const m = fromComposition(t) || first(MAT, t); if (m) out.material = m;
  const w = first(WARM, t); if (w) out.warmth = w;
  const f = first(FIT, t); if (f) out.fit = f;
  const s = first(STY, t); if (s) out.style = s;
  out.auto = Object.keys(out);
  return out;
}

// 把自动识别的结果合并进已有资料:用户自己改过的那几项不动
export function mergeAuto(attrs, guess) {
  const a = { ...(attrs || {}) };
  const auto = new Set(a.auto || []);
  for (const [k, v] of Object.entries(guess || {})) {
    if (k === 'auto' || v == null) continue;
    if (a[k] == null || auto.has(k)) { a[k] = v; auto.add(k); }
  }
  a.auto = [...auto];
  return a;
}
