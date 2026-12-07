-- 自定义分类标签(整段运行一次)
-- 1) 季节和品类不再限制只能是固定的几个值
alter table items drop constraint if exists items_season_check;
alter table items drop constraint if exists items_category_check;

-- 2) 每个用户自己的分类设置
create table if not exists user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  labels jsonb not null,
  updated_at timestamptz not null default now()
);
alter table user_settings enable row level security;
drop policy if exists "读写自己的设置" on user_settings;
create policy "读写自己的设置" on user_settings for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

notify pgrst, 'reload schema';
