import { createClient } from '@supabase/supabase-js';

// 插件用:问一下“想买”的衣服里有没有降价的(插件拿到后在电脑上弹通知)
// 降价 = 最近一次查到的价格比上一次低,或者已经降到了目标价
export const dynamic = 'force-dynamic';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'x-wearlist-key',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function GET(req) {
  const key = req.headers.get('x-wearlist-key');
  if (!key) return json({ error: '缺少插件密钥' }, 401);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: k } = await db.from('ext_keys').select('user_id').eq('key', key).maybeSingle();
  if (!k) return json({ error: '密钥无效' }, 401);
  const { data: items, error } = await db.from('items')
    .select('id,name,brand,price,orig_price,target_price,currency,image,cutout,use_cutout,price_history(price,checked_at)')
    .eq('user_id', k.user_id).eq('status', 'want');
  if (error) return json({ error: error.message }, 500);
  const alerts = [];
  for (const i of items || []) {
    if (!i.price) continue;
    const pts = [...(i.price_history || [])].sort((a, b) => new Date(a.checked_at) - new Date(b.checked_at));
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    const dropped = last && prev && Number(last.price) < Number(prev.price);
    const hit = i.target_price && Number(i.price) <= Number(i.target_price);
    if (!dropped && !hit) continue;
    alerts.push({
      id: i.id, name: i.name, brand: i.brand, currency: i.currency,
      price: Number(i.price), prev: dropped ? Number(prev.price) : null, orig: i.orig_price ? Number(i.orig_price) : null,
      target: i.target_price ? Number(i.target_price) : null, hit: !!hit,
      image: (i.cutout && i.use_cutout !== false ? i.cutout : i.image) || null,
      at: last ? last.checked_at : null,
    });
  }
  return json({ alerts });
}
