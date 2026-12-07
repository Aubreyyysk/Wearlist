// 购物方案(免费规则版):看预算、衣橱缺什么、购物计划,生成「省钱 / 均衡 / 理想」三个方案。
// 不用花钱的大模型,全部按规则在浏览器里算。
import { NEUTRAL } from './attrs';
import { PALETTES, colorScore } from './style';
import { seasonOptions, allName } from './labels';

// 每一类建议有几件:[匹配规则, {冷天, 暖天, 平时}]
const TARGETS = [
  [/内衣|袜|睡衣|家居|泳/i, { base: 0 }],
  [/外套|大衣|夹克|风衣|羽绒|coat|jacket|outer/i, { cold: 3, warm: 1, base: 2 }],
  [/针织|毛衣|卫衣|knit|sweater|hood/i, { cold: 3, warm: 0, base: 2 }],
  [/连衣裙|dress/i, { cold: 1, warm: 3, base: 2 }],
  [/裙|skirt/i, { cold: 1, warm: 3, base: 2 }],
  [/裤|下装|bottom|pant|jean|trouser/i, { base: 4 }],
  [/上衣|T恤|衬衫|内搭|top|shirt|tee|blouse/i, { cold: 5, warm: 7, base: 6 }],
  [/鞋|靴|shoe|boot|sneaker/i, { base: 3 }],
  [/包|bag/i, { base: 2 }],
  [/配饰|饰品|帽|围巾|首饰|acc/i, { base: 2 }],
];
// 没有自己的价格可参考时,每类大概多少钱
const PRICE = [
  [/外套|大衣|夹克|风衣|羽绒|coat|jacket/i, 120], [/针织|毛衣|knit|sweater/i, 70], [/连衣裙|dress/i, 80],
  [/裙|skirt/i, 50], [/裤|下装|pant|jean|bottom/i, 60], [/上衣|T恤|衬衫|top|shirt|tee/i, 40],
  [/鞋|靴|shoe|boot/i, 90], [/包|bag/i, 80],
];
const BIG = /外套|大衣|夹克|风衣|裤|下装|鞋|靴|包|coat|jacket|pant|shoe|boot|bag/i;

// 第一次使用时问的「购物习惯」
export const GOALS = [
  ['less', '少买精买', '衣服够穿就好,只买真正需要的'],
  ['basics', '补齐基础款', '先把百搭的基础款买齐'],
  ['new', '尝试新风格', '想多试试不一样的衣服'],
  ['season', '换季添置', '每到换季添几件当季的'],
];
export const OCCASIONS_SHOP = [
  ['work', '上班'], ['school', '上学'], ['date', '约会聚会'], ['sport', '运动'], ['home', '在家'], ['travel', '旅行'],
];
// 场合 → 哪些品类要多备一件
const OCC_BOOST = {
  work: /衬衫|西装|外套|大衣|裤|下装|皮鞋|包/i,
  school: /上衣|T恤|卫衣|裤|下装|鞋|包/i,
  date: /裙|连衣裙|鞋|包/i,
  sport: /运动|卫衣|鞋/i,
  travel: /外套|鞋|包/i,
};
export const goalName = (g) => (GOALS.find((x) => x[0] === g) || [])[1] || '';
export const occNames = (o) => (o || []).map((v) => (OCCASIONS_SHOP.find((x) => x[0] === v) || [])[1]).filter(Boolean);

// 现在是什么季节(按月份),再找衣橱里叫这个名字的季节标签
export const SEASON_NAMES = ['春', '夏', '秋', '冬'];
export function nowSeason(d = new Date()) {
  const m = d.getMonth() + 1;
  return m >= 3 && m <= 5 ? '春' : m >= 6 && m <= 8 ? '夏' : m >= 9 && m <= 11 ? '秋' : '冬';
}
const heatOf = (s) => (s === '冬' ? 'cold' : s === '夏' ? 'warm' : 'mid');
export const nextSeason = (s) => SEASON_NAMES[(SEASON_NAMES.indexOf(s) + 1) % 4];
const seasonLabel = (L, s) => seasonOptions(L).find((n) => n.includes(s)) || null;

const ruleTarget = (cat, heat, noDress) => {
  const hit = TARGETS.find(([re]) => re.test(cat));
  const t = hit ? hit[1] : { base: 2 };
  if (noDress && /裙|dress|skirt/i.test(cat)) return 0;
  if (heat === 'cold' && t.cold != null) return t.cold;
  if (heat === 'warm' && t.warm != null) return t.warm;
  return t.base;
};

const prioScore = { must: 3, want: 1.5, maybe: 0.3 };
const dropOf = (i) => (i.price && i.orig_price ? (i.price - i.orig_price) / i.orig_price : 0);
const hitTarget = (i) => i.target_price && i.price && Number(i.price) <= Number(i.target_price);
const cost = (i) => Number(i.price) * (i.qty || 1);
const round10 = (v) => Math.max(10, Math.round(v / 10) * 10);

// 衣橱每一类:已经有几件、建议几件、还缺几件
export function gapsOf(items, L, season, rule, habit = {}) {
  const own = items.filter((i) => i.status === 'own');
  const sl = season ? seasonLabel(L, season) : null;
  const all = allName(L);
  const fits = (i) => !sl || !i.season || i.season === sl || i.season === all;
  return L.categories.map((c) => {
    const have = own.filter((i) => i.category === c.name && fits(i)).reduce((n, i) => n + (i.qty || 1), 0);
    let want = ruleTarget(c.name, heatOf(season), rule && rule.noDress);
    if (want > 0) (habit.occasions || []).forEach((o) => { if (OCC_BOOST[o] && OCC_BOOST[o].test(c.name)) want += 1; });
    if (habit.goal === 'less') want = Math.max(want ? 1 : 0, Math.round(want * 0.7)); // 少买精买:建议件数少一些
    return { cat: c.name, icon: c.icon || '', have, want, need: Math.max(0, want - have) };
  });
}

// 这一类大概多少钱:先看你自己同一类衣服的价格,没有就用常见价
function priceOf(items, cat, cur) {
  const same = items.filter((i) => i.category === cat && i.price && (i.currency || '') === cur);
  if (same.length) return same.reduce((n, i) => n + Number(i.price), 0) / same.length;
  const hit = PRICE.find(([re]) => re.test(cat));
  const v = hit ? hit[1] : 50;
  return cur === 'CNY' || cur === 'RMB' ? v * 6 : cur === 'JPY' ? v * 140 : cur === 'KRW' ? v * 1300 : v;
}

// 建议补什么颜色:按你的配色原则,挑这一类里还没有的颜色;外套、裤子、鞋、包先用中性色
function colorFor(items, cat, rule, n, goal) {
  const pal = (PALETTES.find((p) => p[0] === (rule && rule.palette)) || PALETTES[1])[3];
  const owned = new Set(items.filter((i) => i.status === 'own' && i.category === cat).map((i) => i.attrs && i.attrs.color).filter(Boolean));
  let list = [...pal];
  if (goal === 'basics') list = list.filter((c) => NEUTRAL.has(c)).concat(['黑色', '白色', '灰色', '藏青']); // 基础款:只建议中性色
  else if (goal === 'new') list = [...list.filter((c) => !NEUTRAL.has(c)), ...list.filter((c) => NEUTRAL.has(c))]; // 新风格:先建议有颜色的
  else if (BIG.test(cat)) list = [...list.filter((c) => NEUTRAL.has(c)), ...list.filter((c) => !NEUTRAL.has(c))];
  // 先用衣橱里这一类还没有的颜色,用完了再用别的;同一类建议多件时不重复
  const pick = [...new Set([...list.filter((c) => !owned.has(c)), ...[...NEUTRAL].filter((c) => !owned.has(c)), ...list])];
  return pick[n % pick.length] || '';
}

// 一件衣服能和衣橱里几件别的类的衣服搭
function matchCount(color, cat, items, rule) {
  const others = items.filter((x) => x.status === 'own' && x.category && x.category !== cat);
  if (!color || !rule) return Math.round(others.length / 2);
  return others.filter((x) => !(x.attrs && x.attrs.color) || colorScore(color, [x.attrs.color], rule, false)[0] >= 0).length;
}

// 生成三个方案
export function makePlans({ items, L, budget, cur, season, rule, gaps, look, habit = {} }) {
  const goal = habit.goal;
  const B = Number(budget) || 0;
  const want = items.filter((i) => i.status === 'want');
  const cand = want.filter((i) => i.price && (i.currency || '') === cur);
  const otherCur = want.filter((i) => i.price && (i.currency || '') !== cur).length;
  const noPrice = want.filter((i) => !i.price).length;
  const need = Object.fromEntries(gaps.map((g) => [g.cat, g.need]));
  const owned = items.filter((i) => i.status === 'own');

  const itemLine = (i) => {
    const color = i.attrs && i.attrs.color;
    const m = matchCount(color, i.category, items, rule);
    const twin = owned.some((x) => x.name === i.name && (x.brand || '') === (i.brand || ''));
    const why = [];
    if ((i.priority || 'want') === 'must') why.push('你标了必买');
    if (hitTarget(i)) why.push('到目标价了');
    else if (dropOf(i) < 0) why.push(`降了 ${Math.round(-dropOf(i) * 100)}%`);
    if (need[i.category] > 0) why.push(`补上${i.category}`);
    if (m) why.push(`能和 ${m} 件搭`);
    if (twin) why.push('衣橱里有一件很像的');
    let s = prioScore[i.priority || 'want'] + (hitTarget(i) ? 1.5 : dropOf(i) < 0 ? 1 : 0) + Math.min(m, 10) * 0.15 - (twin ? 2 : 0);
    if (goal === 'new' && color && !NEUTRAL.has(color)) s += 0.5; // 想尝试新风格:有颜色的加分
    if (goal === 'less' && twin) s -= 1;
    return { type: 'item', id: i.id, name: i.name, brand: i.brand || '', cat: i.category, price: cost(i), score: s, why: why.slice(0, 2).join(' · '), prio: i.priority || 'want', deal: hitTarget(i) || dropOf(i) < 0 };
  };
  const lines = cand.map(itemLine);

  // 建议补的(虚线):每缺一件一行
  const sugFor = (left) => {
    const out = [];
    gaps.forEach((g) => {
      const n = left[g.cat] || 0;
      for (let k = 0; k < n; k++) {
        const color = colorFor(items, g.cat, rule, k, goal);
        const p = priceOf(items, g.cat, cur);
        const m = matchCount(color, g.cat, items, rule);
        out.push({
          type: 'sug', key: `${g.cat}:${color}:${k}`, cat: g.cat, color, name: `${color}${g.cat}`,
          lo: round10(p * 0.7), hi: round10(p * 1.3), price: round10(p), score: 2.2 + Math.min(m, 10) * 0.005, // 购物计划里能补缺口的衣服(≥2.3)总是排在建议前面
          why: `衣橱缺${g.cat}${m ? ` · 能和 ${m} 件搭` : ''}`, q: `${color} ${g.cat}${look ? ' ' + look : ''}`,
        });
      }
    });
    return out;
  };

  // 往预算里装:按分数从高到低,装得下就放
  const fill = (pool, cap, gapAware) => {
    const left = { ...need };
    const out = []; let tot = 0;
    [...pool].sort((a, b) => b.score - a.score).forEach((l) => {
      if (l.type === 'sug' && !(left[l.cat] > 0)) return;
      if (cap != null && tot + l.price > cap) return;
      out.push(l); tot += l.price;
      if (gapAware && left[l.cat] > 0) left[l.cat] -= 1;
    });
    return out;
  };

  // 购物计划里的衣服先占缺口,剩下的缺口才给建议
  const leftAfter = (chosen) => {
    const left = { ...need };
    chosen.filter((l) => l.type === 'item').forEach((l) => { if (left[l.cat] > 0) left[l.cat] -= 1; });
    return left;
  };

  const saveLines = fill(lines.filter((l) => l.prio === 'must' || (l.deal && l.prio !== 'maybe')), B || null, false);
  // 均衡:① 必买的 ② 补缺口(购物计划里能补的先用,不够再给建议)③ 剩下的钱再按分数买想要的
  const balLines = (() => {
    const left = { ...need };
    const out = []; let tot = 0;
    const take = (l) => {
      if (B && tot + l.price > B) return false;
      out.push(l); tot += l.price;
      if (left[l.cat] > 0) left[l.cat] -= 1;
      return true;
    };
    const byScore = (a, b) => b.score - a.score;
    const used = new Set();
    lines.filter((l) => l.prio === 'must').sort(byScore).forEach((l) => take(l) && used.add(l.id));
    lines.filter((l) => !used.has(l.id) && left[l.cat] > 0).sort(byScore)
      .forEach((l) => left[l.cat] > 0 && take(l) && used.add(l.id));
    sugFor(left).forEach((l) => left[l.cat] > 0 && take(l));
    if (goal !== 'less') lines.filter((l) => !used.has(l.id) && l.prio !== 'maybe').sort(byScore).forEach((l) => take(l)); // 少买精买:缺口补完就停
    return out;
  })();
  const idealItems = lines.filter((l) => l.prio !== 'maybe' || need[l.cat] > 0);
  const idealLines = [...idealItems.sort((a, b) => b.score - a.score), ...sugFor(leftAfter(idealItems))];

  const sum = (ls) => ls.reduce((n, l) => n + l.price, 0);
  const plans = [
    { id: 'save', name: '省钱方案', desc: '只买必买的和已经降价的', lines: saveLines, best: goal === 'less' },
    { id: 'balance', name: '均衡方案', desc: goal === 'less' ? '只补衣橱真正缺的' : '预算内,先把衣橱缺的补上', lines: balLines, best: goal !== 'less' },
    { id: 'ideal', name: '理想衣橱', desc: '想要的 + 缺的一次列全', lines: idealLines },
  ].map((p) => ({ ...p, total: sum(p.lines), months: B ? Math.max(1, Math.ceil(sum(p.lines) / B)) : 1 }));
  return { plans, otherCur, noPrice };
}

// 搜一下:购物网站 / 小红书
export const shopSearch = (q) => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}`;
export const xhsSearch = (q) => `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(q + ' 穿搭')}`;

// ---------- 衣橱还缺什么:跟着当前衣橱自己的分类走 ----------
// dims = [{ id, title, opts: [{name, icon}], primary }](主分类在第一个)
// 主分类的选项做成上面的切换(像 春/夏/秋/冬);别的分类每个一行,显示「有几件 / 缺几件」
const heatOfName = (n) => (/冬|寒|冷/.test(n || '') ? 'cold' : /夏|热|暑/.test(n || '') ? 'warm' : 'mid');
const valOf = (i, id) => (id === 'season' ? i.season : id === 'category' ? i.category : (i.x || {})[id]);
// 现在这个季节在衣橱里叫什么(找名字里带「秋」的那个)
export function nowSeasonName(L) {
  const s = nowSeason();
  return (L.seasons || []).map((x) => x.name).find((n) => n.includes(s)) || null;
}

// 某一个格子:主分类 = pv,分类 dim = opt
export function gapRows({ items, L, dims, pv, rule, habit = {}, adj = {} }) {
  const all = allName(L);
  const own = items.filter((i) => i.status === 'own' && !i.hidden);
  const prim = dims[0];
  const fits = (i, id, v) => (id === 'season' ? i.season === v || (!!all && i.season === all) : valOf(i, id) === v);
  const inP = own.filter((i) => fits(i, prim.id, pv));
  const nowS = nowSeasonName(L);
  const nPrim = prim.opts.filter((o) => o.name !== all).length || 1;
  const target = (dimId, opt) => {
    let t = null;
    if (dimId === 'category') {
      const heat = prim.id === 'season' ? heatOfName(pv) : heatOfName(nowS || nowSeason());
      t = ruleTarget(opt, heat, rule && rule.noDress);
      if (t > 0) (habit.occasions || []).forEach((o) => { if (OCC_BOOST[o] && OCC_BOOST[o].test(opt)) t += 1; });
      if (prim.id !== 'season' && prim.id !== 'category') t = Math.ceil(t / nPrim); // 主分类是自定义的(比如场合):每个场合分一点
    } else if (dimId === 'season' && prim.id === 'category') {
      t = ruleTarget(pv, heatOfName(opt), rule && rule.noDress);
      if (t > 0) (habit.occasions || []).forEach((o) => { if (OCC_BOOST[o] && OCC_BOOST[o].test(pv)) t += 1; });
    }
    if (t != null && habit.goal === 'less') t = Math.max(t ? 1 : 0, Math.round(t * 0.7));
    return t; // null = 没有规则可算,用户自己定
  };
  return dims.slice(1).map((d) => ({
    id: d.id, title: d.title,
    cells: d.opts.filter((o) => o.name !== all).map((o) => {
      const have = inP.filter((i) => fits(i, d.id, o.name)).reduce((n, i) => n + (i.qty || 1), 0);
      const t = target(d.id, o.name);
      const key = `${d.id}:${o.name}`;
      const auto = t == null ? 0 : Math.max(0, t - have);
      const need = adj[key] != null ? adj[key] : auto;
      return { key, opt: o.name, icon: o.icon || '', have, need, edited: adj[key] != null, ruled: t != null };
    }),
  }));
}

// 给购物方案用:每个品类还缺几件
export function planGaps({ items, L, dims, pv, rule, habit, adjAll = {} }) {
  const prim = dims[0];
  const catDim = dims.find((d) => d.id === 'category');
  if (!catDim) return [];
  if (prim.id !== 'category') {
    const rows = gapRows({ items, L, dims, pv, rule, habit, adj: adjAll[pv] || {} });
    const r = rows.find((x) => x.id === 'category');
    return r ? r.cells.map((c) => ({ cat: c.opt, icon: c.icon, have: c.have, need: c.need })) : [];
  }
  // 主分类是品类:每个品类看「现在这个季节」那一格(没有季节就按全年)
  const sName = nowSeasonName(L);
  return catDim.opts.map((c) => {
    const rows = gapRows({ items, L, dims, pv: c.name, rule, habit, adj: adjAll[c.name] || {} });
    const sr = rows.find((x) => x.id === 'season');
    const cell = sr && sName ? sr.cells.find((x) => x.opt === sName) : null;
    if (cell) return { cat: c.name, icon: c.icon || '', have: cell.have, need: cell.need };
    const have = items.filter((i) => i.status === 'own' && !i.hidden && i.category === c.name).reduce((n, i) => n + (i.qty || 1), 0);
    return { cat: c.name, icon: c.icon || '', have, need: Math.max(0, ruleTarget(c.name, 'mid', rule && rule.noDress) - have) };
  });
}
