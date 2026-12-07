// 判断两件衣服是不是“同一件”:商品链接一样、商品图一样、或者品牌 + 名字一样
// 链接只比网站 + 路径(颜色、尺码之类的参数不算),但像 ?id=123 这种商品编号参数要算进去
// 同一款衣服的不同颜色:sameProduct 为真,但 sameItem 为假(每个颜色算一件)
const ID_KEYS = /^(id|pid|productid|product_id|product|sku|item|itemid|item_id|goods_id|style|styleid)$/i;
export function normUrl(u) {
  try {
    const x = new URL(u);
    const keep = [...x.searchParams.entries()].filter(([k]) => ID_KEYS.test(k)).map(([k, v]) => `${k.toLowerCase()}=${v}`).sort();
    return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + (keep.length ? '?' + keep.join('&') : '')).toLowerCase();
  } catch {
    return null;
  }
}
const normText = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
// 官网上选的颜色(插件读到的,存在 attrs.variant)
export const variantOf = (i) => normText((i && (i.variant || (i.attrs && i.attrs.variant))) || '');

export function sameProduct(a, b) {
  const ua = a.url && normUrl(a.url), ub = b.url && normUrl(b.url);
  if (ua && ub && ua === ub) return true;
  const ia = a.image && normUrl(a.image), ib = b.image && normUrl(b.image);
  if (ia && ib && ia === ib) return true;
  const na = normText(a.name);
  if (na.length >= 4 && na === normText(b.name) && normText(a.brand) === normText(b.brand)) return true;
  return false;
}
// 两件都知道颜色、而且颜色不一样 → 是同一款的不同颜色
export const otherColor = (a, b) => !!(variantOf(a) && variantOf(b) && variantOf(a) !== variantOf(b));
export const sameItem = (a, b) => sameProduct(a, b) && !otherColor(a, b);

// 在 list 里找和 item 是同一件的其它衣服
export const findDupes = (item, list) => list.filter((x) => x.id !== item.id && sameItem(item, x));
// 同一款、别的颜色
export const findColors = (item, list) => list.filter((x) => x.id !== item.id && sameProduct(item, x) && otherColor(item, x));
