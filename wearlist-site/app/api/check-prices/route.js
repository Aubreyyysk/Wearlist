import { createClient } from '@supabase/supabase-js';
import { fetchProduct } from '../../../lib/price';

// 价格追踪:重新打开每件“想买”的衣服的链接,读当前价格;价格变了就记一条历史
// - GET:每天由 Vercel 定时任务调用(需要 CRON_SECRET),检查所有用户
// - POST:网站上点“立即检查价格”时调用,只检查当前登录用户自己的衣服

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function run(db, userId) {
  let q = db.from('items').select('id,user_id,url,price,orig_price,attrs').eq('status', 'want').not('url', 'is', null);
  if (userId) q = q.eq('user_id', userId);
  const { data: items, error } = await q;
  if (error) throw new Error(error.message);

  const res = { total: items.length, checked: 0, changed: 0, failed: 0 };
  // 每次同时检查 5 件,避免太慢也避免对同一网站请求过猛
  for (let i = 0; i < items.length; i += 5) {
    await Promise.all(items.slice(i, i + 5).map(async (it) => {
      const p = await fetchProduct(it.url);
      if (!p) { res.failed++; return; }
      res.checked++;
      const now = new Date().toISOString();
      const upd = { price: p.price, checked_at: now };
      if (p.currency) upd.currency = p.currency;
      if (!it.orig_price) upd.orig_price = p.price; // 收藏时没读到价格的,第一次读到就当作“收藏时价格”
      // 官网预告了大促:记下来(网站上会自动标成「等黑五」之类);预告没了就清掉
      const oldHint = it.attrs && it.attrs.saleHint;
      const newHint = p.saleHint ? { ...p.saleHint, at: now } : null;
      if ((oldHint && oldHint.event) !== (newHint && newHint.event)) upd.attrs = { ...(it.attrs || {}), saleHint: newHint };
      await db.from('items').update(upd).eq('id', it.id);
      if (Number(it.price) !== p.price) {
        res.changed++;
        await db.from('price_history').insert({ item_id: it.id, user_id: it.user_id, price: p.price, checked_at: now });
      }
    }));
  }
  return res;
}

export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: '无权限' }, 401);
  try { return json(await run(admin(), null)); } catch (e) { return json({ error: e.message }, 500); }
}

export async function POST(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return json({ error: '请先登录' }, 401);
  const db = admin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return json({ error: '登录已过期,请刷新页面' }, 401);
  try { return json(await run(db, data.user.id)); } catch (e) { return json({ error: e.message }, 500); }
}
