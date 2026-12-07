import { detectSale } from './sales';
// 服务器端读取商品页的价格。
// 顺序:网页里的标准商品数据(JSON-LD) → meta 价格标签 → Shopify 店铺的 .js 接口。
// 有些大牌官网会拦截服务器访问,这时返回 null,就沿用插件在页面里读到的价格。

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';

// 把 "$1,299.00" "59,99 €" "USD 59" 之类的文字变成数字
export function toNum(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  let s = String(v).replace(/[^\d.,]/g, '');
  if (!s) return null;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc > -1) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

const types = (n) => [].concat(n['@type'] || []);

// 从一个 Product 节点里收集所有报价(含变体),取最低价
function offersOf(product) {
  const found = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const spec = [].concat(n.priceSpecification || [])[0] || {};
    const p = toNum(n.price ?? n.lowPrice ?? spec.price);
    if (p && (types(n).some((t) => /Offer/.test(t)) || n.price != null)) {
      found.push({ price: p, currency: n.priceCurrency || spec.priceCurrency || null });
    }
    if (n.offers) walk(n.offers);
  };
  walk(product.offers);
  [].concat(product.hasVariant || []).forEach((v) => v && walk(v.offers));
  if (!found.length) return null;
  return found.reduce((a, b) => (b.price < a.price ? b : a));
}

export function priceFromHtml(html) {
  const out = { price: null, currency: null, name: null, image: null, images: [] };
  const imgs = [];
  const addImg = (u) => { const v = typeof u === 'string' ? u : u && (u.url || u.contentUrl); if (v && /^(https?:)?\/\//.test(v)) imgs.push(v.startsWith('//') ? 'https:' + v : v.replace(/&amp;/g, '&')); };

  // 1) JSON-LD:只看页面里的第一个商品,避免把“推荐商品”的价格算进来
  const products = [];
  const find = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(find);
    if (types(n).some((t) => t === 'Product' || t === 'ProductGroup')) { products.push(n); return; }
    Object.values(n).forEach(find);
  };
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try { find(JSON.parse(m[1].trim())); } catch {}
  }
  if (products[0]) {
    const p = products[0];
    out.name = p.name ? String(p.name) : null;
    if (p.description) out.description = String(p.description).replace(/<[^>]+>/g, ' ').slice(0, 1500);
    const im = [].concat(p.image || [])[0];
    out.image = typeof im === 'string' ? im : (im && im.url) || null;
    // 商品的所有图片(很多网站会有一张“只有衣服”的平铺图,抠图时优先用它)
    [].concat(p.image || []).forEach(addImg);
    [].concat(p.hasVariant || []).slice(0, 3).forEach((v) => v && [].concat(v.image || []).slice(0, 2).forEach(addImg));
    const o = offersOf(p);
    if (o) { out.price = o.price; out.currency = o.currency; }
  }

  // 2) meta 标签 / itemprop
  const attr = (names, attrName = 'content') => {
    for (const nm of names) {
      const tag = html.match(new RegExp(`<[^>]+(?:property|name|itemprop)=["']${nm}["'][^>]*>`, 'i'));
      const c = tag && tag[0].match(new RegExp(`${attrName}=["']([^"']*)["']`, 'i'));
      if (c && c[1]) return c[1];
    }
    return null;
  };
  if (!out.price) out.price = toNum(attr(['product:price:amount', 'og:price:amount', 'price']));
  if (!out.currency) out.currency = attr(['product:price:currency', 'og:price:currency', 'priceCurrency']);
  if (!out.name) out.name = attr(['og:title']);
  if (!out.description) out.description = (attr(['og:description', 'description']) || '').slice(0, 1500) || null;
  if (!out.image) out.image = attr(['og:image']);
  // 最后一招:商品详情页里,标题(h1)后面第一个标着 price 的地方(跳过划线的原价)
  if (!out.price && /product/i.test(attr(['og:type']) || '')) {
    const start = html.search(/<h1[\s>]/i);
    if (start >= 0) {
      const part = html.slice(start, start + 30000);
      const re = /<([a-z0-9]+)([^>]*(?:class|id|data-testid|data-test|itemprop)=["'][^"']*price[^"']*["'][^>]*)>([^<]{1,60})</gi;
      const pr = /(?:US\$|C\$|A\$|HK\$|[¥￥$€£₩]|USD|CNY|RMB|EUR|GBP|CAD)\s?\d[\d,.]*|\d[\d,.]*\s?(?:[€元]|USD|EUR|CNY|GBP|CAD)/;
      let m;
      while ((m = re.exec(part))) {
        if (/^(s|del|strike)$/i.test(m[1]) || /original|was|compare|strike|regular|list-?price|before/i.test(m[2])) continue;
        const t = m[3].match(pr);
        if (!t) continue;
        out.price = toNum(t[0]);
        if (!out.currency) out.currency = /€|EUR/.test(t[0]) ? 'EUR' : /£|GBP/.test(t[0]) ? 'GBP' : /C\$|CAD/.test(t[0]) ? 'CAD' : /\$|USD/.test(t[0]) ? 'USD' : /[¥￥元]|CNY|RMB/.test(t[0]) ? 'CNY' : null;
        if (out.price) break;
      }
    }
  }
  if (out.currency) out.currency = String(out.currency).toUpperCase().slice(0, 8);
  // og:image 可能有好几张
  for (const t of html.match(/<meta[^>]+property=["']og:image(?::url)?["'][^>]*>/gi) || []) {
    const c = t.match(/content=["']([^"']+)["']/i);
    if (c) addImg(c[1]);
  }
  if (out.image) imgs.unshift(out.image);
  out.images = [...new Set(imgs)].slice(0, 8);
  return out;
}

// 不允许访问本机或内网地址
function safeUrl(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname;
  if (/^(localhost|0\.0\.0\.0|\[?::1\]?)$/i.test(h) || /^(127|10)\./.test(h) || /^192\.168\./.test(h) ||
      /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.endsWith('.local')) return null;
  return u;
}

async function get(u, accept) {
  return fetch(u, {
    headers: { 'user-agent': UA, accept, 'accept-language': 'en-US,en;q=0.9,zh-CN;q=0.8' },
    redirect: 'follow',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
}

// Shopify 店铺:商品链接后面加 .js 能拿到商品数据(价格单位是“分”)
async function shopify(u) {
  if (!/\/products\/[^/]+/.test(u.pathname)) return null;
  try {
    const j = new URL(u);
    j.pathname = j.pathname.replace(/\/$/, '') + '.js';
    j.search = '';
    const r = await get(j, 'application/json');
    if (!r.ok) return null;
    const d = await r.json();
    const cents = d.price_min ?? d.price;
    const price = typeof cents === 'number' && cents > 0 ? Math.round(cents) / 100 : null;
    const abs = (x) => { try { return new URL(x, u).href; } catch { return null; } };
    const images = (d.images || []).map(abs).filter(Boolean).slice(0, 8);
    return price ? { price, name: d.title || null, image: d.featured_image ? abs(d.featured_image) : images[0] || null, images } : null;
  } catch {
    return null;
  }
}

// 读取一个商品链接的当前价格。成功返回 { price, currency, name, image },失败返回 null
export async function fetchProduct(url) {
  const u = safeUrl(url);
  if (!u) return null;
  let r = null, hint = null;
  try {
    const res = await get(u, 'text/html,application/xhtml+xml');
    if (res.ok) {
      const html = (await res.text()).slice(0, 3_000_000);
      r = priceFromHtml(html);
      hint = detectSale(html); // 官网有没有预告大促(黑五、双11…)
    }
  } catch {}
  if (!r || !r.price) {
    const s = await shopify(u);
    if (s) r = { ...(r || {}), ...s, currency: (r && r.currency) || null, images: [...new Set([...((r && r.images) || []), ...(s.images || [])])].slice(0, 8) };
  }
  return r && r.price ? { ...r, saleHint: hint } : null;
}

// 读一个商品链接(比如某个颜色的链接)的主图;读不到返回 null
export async function fetchPageImage(url) {
  const u = safeUrl(url);
  if (!u) return null;
  try {
    const res = await get(u, 'text/html,application/xhtml+xml');
    if (res.ok) {
      const r = priceFromHtml((await res.text()).slice(0, 3_000_000));
      if (r && r.image) return { image: r.image, images: r.images || [] };
    }
  } catch {}
  const s = await shopify(u);
  return s && s.image ? { image: s.image, images: s.images || [] } : null;
}
