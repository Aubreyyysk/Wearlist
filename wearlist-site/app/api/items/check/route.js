import { createClient } from '@supabase/supabase-js';
import { findDupes, findColors, variantOf } from '../../../../lib/dupes';

// 插件收藏之前先问一下:这件是不是已经有了(衣橱里或心愿单里);同一款别的颜色也告诉插件
export const dynamic = 'force-dynamic';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type,x-wearlist-key',
  'Access-Control-Allow-Methods': 'POST,OPTIONS',
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

const ownFirst = (a, c) => (a.status === 'own' ? -1 : 1) - (c.status === 'own' ? -1 : 1);
const brief = (x) => ({ id: x.id, name: x.name, status: x.status, qty: x.qty || 1, variant: (x.attrs && x.attrs.variant) || null });

export async function POST(req) {
  const key = req.headers.get('x-wearlist-key');
  if (!key) return json({ error: '缺少插件密钥' }, 401);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: k } = await db.from('ext_keys').select('user_id').eq('key', key).maybeSingle();
  if (!k) return json({ error: '密钥无效' }, 401);
  let b;
  try { b = await req.json(); } catch { return json({ error: '数据格式不对' }, 400); }
  // 数据库还没加 qty / attrs 列时,少读几列
  let items = null;
  for (const cols of ['id,name,brand,url,image,status,attrs,qty', 'id,name,brand,url,image,status,attrs', 'id,name,brand,url,image,status']) {
    const r = await db.from('items').select(cols).eq('user_id', k.user_id);
    if (!r.error) { items = r.data; break; }
  }
  const me = { id: null, name: b.name, brand: b.brand, url: b.url, image: b.image, variant: b.variant ? String(b.variant) : '' };
  const dupes = findDupes(me, items || []).sort(ownFirst).slice(0, 3).map(brief);
  const colors = variantOf(me) ? findColors(me, items || []).sort(ownFirst).slice(0, 5).map(brief) : [];
  return json({ dupes, colors });
}
