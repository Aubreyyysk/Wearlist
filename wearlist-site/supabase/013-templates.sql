-- 商店:用户自己做的衣橱模板(整段运行一次,可以重复运行)
create table if not exists templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author text,                                  -- 显示的作者名(默认邮箱 @ 前面那段)
  name text not null,
  description text,
  tags text[] not null default '{}',
  labels jsonb not null,                        -- 模板的分类设置(和衣橱的 labels 一样)
  price numeric not null default 0,             -- 0 = 免费;付费功能以后再开
  public boolean not null default false,        -- true = 分享到商店
  uses int not null default 0,                  -- 被使用了几次
  created_at timestamptz not null default now()
);
alter table templates enable row level security;
drop policy if exists "看公开的和自己的模板" on templates;
drop policy if exists "管理自己的模板" on templates;
create policy "看公开的和自己的模板" on templates for select using (public or auth.uid() = user_id);
create policy "管理自己的模板" on templates for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- 使用次数 +1(谁都可以给公开模板加,不能改别的)
create or replace function use_template(tid uuid) returns void language sql security definer set search_path = public as $$
  update templates set uses = uses + 1 where id = tid and public;
$$;
grant execute on function use_template(uuid) to authenticated;
notify pgrst, 'reload schema';
