import { createClient } from '@supabase/supabase-js';

// 插件用:右键收藏时发现已经有这一件了 ——
//   action = 'qty':件数 +1(“再添加第二件”)
//   action = 'own':心愿单里的这件买到了,改成已拥有
//   action = 'category':收藏后的小提示里改品类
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

export async function POST(req) {
  const key = req.headers.get('x-wearlist-key');
  if (!key) return json({ error: '缺少插件密钥' }, 401);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: k } = await db.from('ext_keys').select('user_id').eq('key', key).maybeSingle();
  if (!k) return json({ error: '密钥无效' }, 401);
  let b;
  try { b = await req.json(); } catch { return json({ error: '数据格式不对' }, 400); }
  if (typeof b.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.id)) return json({ error: '缺少衣服 id' }, 400);
  if (b.action === 'own') {
    const { error } = await db.from('items').update({ status: 'own' }).eq('id', b.id).eq('user_id', k.user_id);
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  if (b.action === 'qty') {
    const { data: it, error } = await db.from('items').select('qty').eq('id', b.id).eq('user_id', k.user_id).maybeSingle();
    if (error || !it) return json({ error: error ? error.message : '找不到这件衣服' }, error ? 500 : 404); // 没有 qty 列时插件会改成另存一件
    const { error: e2 } = await db.from('items').update({ qty: Math.min(99, (it.qty || 1) + 1) }).eq('id', b.id).eq('user_id', k.user_id);
    return e2 ? json({ error: e2.message }, 500) : json({ ok: true, qty: Math.min(99, (it.qty || 1) + 1) });
  }
  if (b.action === 'category') {
    // 收藏后的小提示里改品类
    const category = typeof b.category === 'string' ? b.category.trim().slice(0, 40) : '';
    if (!category) return json({ error: '缺少品类' }, 400);
    const { error } = await db.from('items').update({ category }).eq('id', b.id).eq('user_id', k.user_id);
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  return json({ error: '不认识的操作' }, 400);
}
