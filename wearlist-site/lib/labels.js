// 分类标签:网站、服务器、插件共用同一份。
// 用户可以自己改:两个大类的名字(默认“季节”“品类”)、每个大类下面的标签和表情图标。
// allSeason 是一个特殊的季节(默认“通用”),会算进每个季节,可以关掉或改名。
// 常见品类的“识别关键词”:收藏时没选品类,就用这些词按衣服名字自动归类。用户可以自己改。
const KW = {
  鞋: 'shoe, sneaker, boot, loafer, sandal, heel, pump, trainer, slipper, mule, clog, espadrille, oxford, 鞋, 靴, 拖鞋',
  外套: 'coat, jacket, parka, blazer, trench, puffer, bomber, windbreaker, anorak, gilet, overcoat, outerwear, shacket, 外套, 夹克, 大衣, 风衣, 羽绒, 棉服, 冲锋衣, 西装',
  裤子: 'pants, trousers, jeans, shorts, leggings, joggers, chinos, sweatpants, culottes, cargo, 裤',
  上衣: 'shirt, t-shirt, tee, top, blouse, sweater, hoodie, sweatshirt, polo, tank, cardigan, pullover, jumper, turtleneck, camisole, knitwear, henley, crewneck, 衬衫, 衬衣, T恤, 卫衣, 毛衣, 上衣, 针织, 背心, 打底, 开衫',
  裙: 'skirt, dress, gown, 裙',
  包: 'bag, tote, backpack, clutch, purse, handbag, crossbody, wallet, 包',
  配饰: 'hat, cap, beanie, scarf, belt, gloves, sunglasses, jewelry, necklace, earring, bracelet, ring, watch, 帽, 围巾, 腰带, 手套, 墨镜, 项链, 耳环, 手链, 戒指, 手表, 配饰, 饰品',
  袜: 'socks, 袜',
  内衣: 'bra, underwear, lingerie, briefs, boxers, 内衣, 内裤',
};
const ALIAS = {
  tops: '上衣', top: '上衣', shirts: '上衣', 衣服: '上衣', bottoms: '裤子', pants: '裤子', trousers: '裤子',
  outerwear: '外套', coats: '外套', jackets: '外套', shoes: '鞋', footwear: '鞋', dresses: '裙', skirts: '裙',
  bags: '包', accessories: '配饰', 饰品: '配饰', 首饰: '配饰', 帽子: '配饰',
};
export const splitKeywords = (v) => String(v || '').split(/[,，、;；\n]/).map((k) => k.trim()).filter(Boolean);
// 按品类名字找一组默认关键词(找不到就是空的)
export function knownKeywords(name) {
  const n = String(name || '').trim().toLowerCase();
  const key = ALIAS[n] || Object.keys(KW).find((k) => n === k || n.includes(k)) || Object.keys(ALIAS).find((a) => n.includes(a)) && ALIAS[Object.keys(ALIAS).find((a) => n.includes(a))];
  return key && KW[key] ? splitKeywords(KW[key]) : [];
}
// 默认放隔板的品类(鞋、包、配饰这类不挂衣架)
export const guessDisplay = (name) => (/鞋|靴|shoe|boot|sneaker|footwear|包|bag|配饰|饰品|首饰|accessor|帽|hat/i.test(String(name)) ? 'shelf' : 'hang');

export const DEFAULT_LABELS = {
  seasonTitle: '季节',
  categoryTitle: '品类',
  seasons: [
    { name: '春', icon: '' },
    { name: '夏', icon: '' },
    { name: '秋', icon: '' },
    { name: '冬', icon: '' },
  ],
  allSeason: { name: '通用', icon: '' },
  categories: [
    { name: '上衣', icon: '👕', display: 'hang', keywords: splitKeywords(KW.上衣) },
    { name: '裤子', icon: '👖', display: 'hang', keywords: splitKeywords(KW.裤子) },
    { name: '外套', icon: '🧥', display: 'hang', keywords: splitKeywords(KW.外套) },
    { name: '鞋', icon: '👟', display: 'shelf', keywords: splitKeywords(KW.鞋) },
  ],
  extras: [], // 用户自己再加的大类,比如“场合”“颜色”:[{ id, title, options: [{name, icon}] }]
};

const str = (v, n = 20) => String(v ?? '').trim().slice(0, n);
const ico = (v) => Array.from(str(v, 8)).slice(0, 2).join('');
// 兼容旧格式:季节以前只存名字(字符串)
const item = (x) => (typeof x === 'string' ? { name: str(x), icon: '' } : { name: str(x && x.name), icon: ico(x && x.icon) });
const list = (arr, max) => {
  const seen = new Set();
  const out = [];
  for (const x of Array.isArray(arr) ? arr : []) {
    const it = item(x);
    if (!it.name || seen.has(it.name)) continue;
    seen.add(it.name);
    out.push(it);
    if (out.length >= max) break;
  }
  return out;
};

// 整理用户提交的标签:去空、去重、限制长度和数量。数据不对时用默认值
export function cleanLabels(x) {
  if (!x || typeof x !== 'object') return DEFAULT_LABELS;
  const seasons = list(x.seasons, 12);
  let allSeason = x.allSeason ? item(x.allSeason) : null;
  if (allSeason && (!allSeason.name || seasons.some((s) => s.name === allSeason.name))) allSeason = null;
  const ids = new Set();
  const extras = (Array.isArray(x.extras) ? x.extras : []).slice(0, 8).map((e) => {
    let id = str(e && e.id, 20).replace(/[^\w-]/g, '');
    if (!id || ids.has(id)) id = 'x' + Math.random().toString(36).slice(2, 8);
    ids.add(id);
    return { id, title: str(e && e.title, 10) || '新大类', options: list(e && e.options, 30) };
  });
  // 主分类:衣柜按哪个大类一层一层排('season' / 'category' / 自己加的大类 id),默认按品类
  const primary = x.primary === 'season' || (typeof x.primary === 'string' && extras.some((e) => e.id === x.primary)) ? x.primary : 'category';
  return {
    primary,
    extras,
    seasonTitle: str(x.seasonTitle, 10) || '季节',
    categoryTitle: str(x.categoryTitle, 10) || '品类',
    seasons,
    allSeason,
    // 品类还带:display(挂起来 hang / 放隔板 shelf)和 keywords(自动识别关键词)。旧数据没有就自动补上
    categories: list(x.categories, 20).map((c, k) => {
      const raw = (Array.isArray(x.categories) ? x.categories : []).find((r) => r && (r.name || r) && item(r).name === c.name) || {};
      const kws = Array.isArray(raw.keywords) ? raw.keywords : typeof raw.keywords === 'string' ? splitKeywords(raw.keywords) : knownKeywords(c.name);
      return {
        ...c,
        display: raw.display === 'shelf' || raw.display === 'hang' ? raw.display : guessDisplay(c.name),
        keywords: [...new Set(kws.map((w) => String(w).trim().slice(0, 30)).filter(Boolean))].slice(0, 60),
      };
    }),
  };
}

// 所有可选的季节(包括“通用”):seasonItems 带图标,seasonOptions 只要名字
export const seasonItems = (L) => [...L.seasons, ...(L.allSeason ? [L.allSeason] : [])];
export const seasonOptions = (L) => seasonItems(L).map((s) => s.name);
export const allName = (L) => (L.allSeason ? L.allSeason.name : null);
// 显示用:“❄️ 冬”
export const withIcon = (x) => (x.icon ? x.icon + ' ' : '') + x.name;

// 新建衣橱时可以选的模板(只是先帮你把分类建好,之后都能改)
const C = (name, icon, display = 'hang') => ({ name, icon, display });
export const WARDROBE_TEMPLATES = [
  { id: 'season', name: '四季衣橱', desc: '按春夏秋冬分,最常用', labels: { seasonTitle: '季节', categoryTitle: '品类', seasons: ['春', '夏', '秋', '冬'].map((n) => ({ name: n, icon: '' })), allSeason: { name: '通用', icon: '' }, categories: [C('上衣', '👕'), C('裤子', '👖'), C('裙子', '👗'), C('外套', '🧥'), C('鞋', '👟', 'shelf'), C('包', '👜', 'shelf')] } },
  { id: 'work', name: '通勤衣橱', desc: '按场合分:上班、开会、周五', labels: { seasonTitle: '场合', categoryTitle: '品类', seasons: ['日常上班', '开会见客户', '周五休闲'].map((n) => ({ name: n, icon: '' })), allSeason: null, categories: [C('衬衫', '👔'), C('针织', '🧶'), C('西装', '🧥'), C('裤子', '👖'), C('半身裙', '👗'), C('鞋', '👞', 'shelf')] } },
  { id: 'trip', name: '旅行打包', desc: '出门前清点要带什么', labels: { seasonTitle: '场景', categoryTitle: '品类', seasons: ['路上', '白天逛', '晚上吃饭'].map((n) => ({ name: n, icon: '' })), allSeason: { name: '都能穿', icon: '' }, categories: [C('上衣', '👕'), C('下装', '👖'), C('外套', '🧥'), C('鞋', '👟', 'shelf'), C('配饰', '🕶', 'shelf')] } },
  { id: 'capsule', name: '胶囊衣橱', desc: '少而精,按颜色分好互相搭', labels: { seasonTitle: '色系', categoryTitle: '品类', seasons: ['黑白灰', '大地色', '亮色'].map((n) => ({ name: n, icon: '' })), allSeason: null, categories: [C('上衣', '👕'), C('下装', '👖'), C('外套', '🧥'), C('鞋', '👟', 'shelf')] } },
  { id: 'blank', name: '空白', desc: '什么都没有,自己从头设', labels: { seasonTitle: '场合', categoryTitle: '类型', seasons: [], allSeason: null, categories: [] } },
];

// 商店里的官方免费模板(比“新建衣橱”里的多几个)
const O = (n) => ({ name: n, icon: '' });
export const SHOP_TEMPLATES = [
  ...WARDROBE_TEMPLATES.filter((t) => t.id !== 'blank').map((t) => ({ ...t, tags: { season: ['入门', '最常用'], work: ['上班族'], trip: ['旅行'], capsule: ['极简'] }[t.id] || [] })),
  { id: 'occasion', name: '场合衣橱', desc: '按要去哪儿分,出门前一眼挑好', tags: ['实用'], labels: { seasonTitle: '场合', categoryTitle: '品类', seasons: ['上班', '约会', '运动', '在家'].map(O), allSeason: { name: '都可以', icon: '' }, categories: [C('上衣', '👕'), C('下装', '👖'), C('裙子', '👗'), C('外套', '🧥'), C('鞋', '👟', 'shelf')], primary: 'season' } },
  { id: 'declutter', name: '断舍离', desc: '常穿、偶尔、闲置、待出,清理衣柜好帮手', tags: ['整理'], labels: { seasonTitle: '状态', categoryTitle: '品类', seasons: ['常穿', '偶尔穿', '闲置', '准备送出'].map(O), allSeason: null, categories: [C('上衣', '👕'), C('下装', '👖'), C('外套', '🧥'), C('鞋', '👟', 'shelf'), C('包', '👜', 'shelf')], primary: 'season' } },
  { id: 'color', name: '按颜色挂', desc: '同一个颜色挂在一起,像买手店一样好看', tags: ['好看'], labels: { seasonTitle: '颜色', categoryTitle: '品类', seasons: ['黑', '白', '灰', '大地色', '蓝', '亮色'].map(O), allSeason: null, categories: [C('上衣', '👕'), C('下装', '👖'), C('外套', '🧥'), C('鞋', '👟', 'shelf')], primary: 'season' } },
];
