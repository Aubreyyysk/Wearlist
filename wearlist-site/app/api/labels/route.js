import { createClient } from '@supabase/supabase-js';
import { cleanLabels } from '../../../lib/labels';

// 插件用:拿当前用户的分类标签,用来生成右键菜单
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
  const { data: st } = await db.from('user_settings').select('labels').eq('user_id', k.user_id).maybeSingle();
  return json({ labels: cleanLabels(st && st.labels) });
}
