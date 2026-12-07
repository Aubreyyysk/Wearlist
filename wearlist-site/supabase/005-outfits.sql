-- 搭配:每套搭配记下包含哪几件衣服(整段运行一次)
create table if not exists outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text,
  item_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table outfits enable row level security;
drop policy if exists "只能操作自己的搭配" on outfits;
create policy "只能操作自己的搭配" on outfits for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

notify pgrst, 'reload schema';
