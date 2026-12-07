// 购物日历:每年固定的大促日子 + 从官网文字里认出「要搞活动了」
// 网站和服务器(价格检查、插件通知)都用这一份。

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };

// 11 月第 4 个星期四(感恩节)的第二天 = 黑五
function blackFriday(y) {
  const d = new Date(y, 10, 1);
  const firstThu = 1 + ((4 - d.getDay() + 7) % 7);
  return new Date(y, 10, firstThu + 21 + 1);
}

// [id, 名字, 年份 → 日期]
const RULES = [
  ['618', '618 年中大促', (y) => new Date(y, 5, 18)],
  ['summer', '夏季清仓', (y) => new Date(y, 6, 1)],
  ['d11', '双11', (y) => new Date(y, 10, 11)],
  ['bf', '黑五', blackFriday],
  ['cm', '网络星期一', (y) => { const b = blackFriday(y); return new Date(y, 10, b.getDate() + 3); }],
  ['d12', '双12', (y) => new Date(y, 11, 12)],
  ['boxing', '圣诞后清仓', (y) => new Date(y, 11, 26)],
  ['newyear', '新年大促', (y) => new Date(y, 0, 1)],
];
export const EVENT_NAME = Object.fromEntries(RULES.map(([id, n]) => [id, n]));

// 从 from 开始往后 days 天里的大促(按日期排好)
export function upcomingEvents(from = new Date(), days = 365) {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(start.getTime() + days * 86400000);
  const out = [];
  for (const y of [start.getFullYear(), start.getFullYear() + 1]) {
    for (const [id, name, fn] of RULES) {
      const d = fn(y);
      if (d >= start && d <= end) out.push({ id, name, date: ymd(d) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
// 某个大促下一次是哪天
export const nextEventDate = (id, from = new Date()) => (upcomingEvents(from, 400).find((e) => e.id === id) || {}).date || null;

// 官网页面上的文字 → 是不是在预告大促(只认很明确的说法)
const HINTS = [
  ['bf', /black\s*friday|黑色星期五|黑五/i],
  ['cm', /cyber\s*monday|网络星期一/i],
  ['d11', /双\s*(11|十一)|11\.11|singles'?\s*day/i],
  ['d12', /双\s*(12|十二)|12\.12/i],
  ['boxing', /boxing\s*day|after[-\s]christmas/i],
  ['618', /618\s*(大促|年中|购物节)|年中大促/],
];
export function detectSale(html) {
  if (!html) return null;
  // 只看页面上能读到的文字,去掉脚本和标签
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400000);
  for (const [id, re] of HINTS) {
    const m = text.match(re);
    if (m) {
      const at = Math.max(0, m.index - 40);
      return { event: id, text: text.slice(at, m.index + m[0].length + 60).trim() };
    }
  }
  return null;
}

// 一件想买的衣服打算什么时候买:
// 用户设过(attrs.when)就用用户的;没设就系统猜:到目标价/降价了 → 现在;官网提到大促 → 等那个大促
// 返回 { kind: 'now' | 'event' | 'date' | null, date, event, auto }
export function whenOf(i, from = new Date()) {
  const w = (i.attrs && i.attrs.when) || null;
  if (w && w.kind) {
    if (w.kind === 'event') return { kind: 'event', event: w.event, date: nextEventDate(w.event, from), auto: false };
    if (w.kind === 'date') return { kind: 'date', date: w.date, auto: false };
    if (w.kind === 'now') return { kind: 'now', auto: false };
    if (w.kind === 'none') return { kind: null, auto: false };
  }
  const hit = i.target_price && i.price && Number(i.price) <= Number(i.target_price);
  const drop = i.price && i.orig_price && Number(i.price) < Number(i.orig_price);
  if (hit || drop) return { kind: 'now', auto: true, why: hit ? '到目标价了' : '降价了' };
  const h = i.attrs && i.attrs.saleHint;
  if (h && h.event) {
    const date = nextEventDate(h.event, from);
    if (date) return { kind: 'event', event: h.event, date, auto: true, why: '官网提到了' + (EVENT_NAME[h.event] || '大促') };
  }
  return { kind: null, auto: true };
}
export const daysUntil = (date, from = new Date()) => {
  if (!date) return null;
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((parseYmd(date) - a) / 86400000);
};
