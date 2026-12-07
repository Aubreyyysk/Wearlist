import { createClient } from '@supabase/supabase-js';
import { fetchProduct, toNum } from '../../../lib/price';
import { guessCategory } from '../../../lib/category';
import { cleanLabels, seasonOptions } from '../../../lib/labels';
import { guessAttrs, colorFromName } from '../../../lib/attrs';

export const dynamic = 'force-dynamic';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type,x-wearlist-key',
  'Access-Control-Allow-Methods': 'POST,OPTIONS',
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

const pathOf = (u) => { try { return decodeURIComponent(new URL(u).pathname); } catch { return null; } };

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

// 插件把右键收藏的衣服发到这里,服务器用插件密钥找到是哪位用户
export async function POST(req) {
  const key = req.headers.get('x-wearlist-key');
  if (!key) return json({ error: '缺少插件密钥' }, 401);

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: k } = await db.from('ext_keys').select('user_id').eq('key', key).maybeSingle();
  if (!k) return json({ error: '密钥无效,请重新打开 Wearlist 网站' }, 401);

  let b;
  try { b = await req.json(); } catch { return json({ error: '数据格式不对' }, 400); }
  // 这位用户自己定义的分类标签
  const { data: st } = await db.from('user_settings').select('labels').eq('user_id', k.user_id).maybeSingle();
  const L = cleanLabels(st && st.labels);
  const catNames = L.categories.map((c) => c.name);
  const url = b.url ? String(b.url).slice(0, 2000) : null;

  // 先用插件在页面里读到的价格,再让服务器打开商品链接读一次(读到就以服务器为准)
  let price = toNum(b.price);
  let currency = b.currency ? String(b.currency).toUpperCase().slice(0, 8) : null;
  let checkedAt = null;
  const s = url ? await fetchProduct(url) : null;
  if (s) {
    price = s.price;
    currency = s.currency || currency;
    checkedAt = new Date().toISOString();
  }

  const row = {
    user_id: k.user_id,
    name: String(b.name || (s && s.name) || '未命名').slice(0, 200),
    brand: b.brand ? String(b.brand).slice(0, 60) : null,
    image: String(b.image || (s && s.image) || '').slice(0, 2000) || null,
    // 商品页的所有图片(插件在页面里读的 + 服务器读的),抠图时从里面挑一张没有模特的
    images: [...new Set([b.image, ...(Array.isArray(b.images) ? b.images : []), ...((s && s.images) || [])].filter((x) => typeof x === 'string' && /^https?:\/\//.test(x)).map((x) => x.slice(0, 2000)))].slice(0, 10),
    url,
    price,
    orig_price: price,
    currency,
    checked_at: checkedAt,
    status: b.status === 'own' ? 'own' : 'want',
    // 右键时选好的品类和季节(没选就留空,网站里显示“待分类”)
    // 没选品类时,按衣服名字和链接,用每个品类的“识别关键词”自动猜
    category: catNames.includes(b.category) ? b.category : guessCategory(L.categories, b.name, s && s.name, pathOf(url)),
    season: seasonOptions(L).includes(b.season) ? b.season : null,
  };
  // 资料卡:从名字和商品描述里猜材质、厚薄、版型、风格(颜色等抠完图在浏览器里识别)
  const g = guessAttrs(`${row.name} ${(s && s.description) || ''} ${b.description || ''}`);
  // 官网上可以选颜色的衣服:插件读到用户选的那个颜色(比如 Olive),每个颜色算一件
  const variant = b.variant ? String(b.variant).replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  if (variant) {
    g.variant = variant;
    const c = colorFromName(variant);
    if (c) g.color = c; // 官网写明的颜色,比看图认的准,不算“自动”
  } else {
    const c = colorFromName(row.name);
    if (c) { g.color = c; g.auto.push('color'); }
  }
  // 官网上所有的颜色,以及套装里的其它单品(网站上列了啥,这里也记下来;图片和选中的还是用户选的那个)
  const url2 = (u) => (typeof u === 'string' && /^https?:\/\//.test(u) ? u.slice(0, 1000) : null);
  const txt = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const colors = (Array.isArray(b.colors) ? b.colors : []).slice(0, 30)
    .map((c) => ({ name: txt(c && c.name, 40), swatch: url2(c && c.swatch), image: url2(c && c.image), url: url2(c && c.url) }))
    .filter((c) => c.name);
  if (colors.length >= 2) g.colors = colors;
  const set = (Array.isArray(b.set) ? b.set : []).slice(0, 12)
    .map((x) => ({ name: txt(x && x.name, 80), image: url2(x && x.image), url: url2(x && x.url), price: toNum(x && x.price) }))
    .filter((x) => x.name && x.url);
  if (set.length) g.set = set;
  if (g.auto.length || g.variant || g.colors || g.set) row.attrs = g;
  // 用户在提示里确认“还要再添加”时,记下是哪一件的重复(数据库还没加这一列时就不记)
  if (typeof b.dup_of === 'string' && /^[0-9a-f-]{36}$/i.test(b.dup_of)) row.dup_of = b.dup_of;
  // 数据库还没加新列(没运行对应的 SQL)时,去掉这些列再存一次
  let { data: item, error } = await db.from('items').insert(row).select('id').single();
  for (const col of ['dup_of', 'attrs']) {
    if (error && row[col] !== undefined && new RegExp(col).test(error.message)) {
      delete row[col];
      ({ data: item, error } = await db.from('items').insert(row).select('id').single());
    }
  }
  if (error) return json({ error: error.message }, 500);

  // 价格历史的第一条记录
  if (price) await db.from('price_history').insert({ item_id: item.id, user_id: k.user_id, price });
  return json({ ok: true, id: item.id, category: row.category || null, price, source: s ? 'server' : 'extension', labels: L });
}
