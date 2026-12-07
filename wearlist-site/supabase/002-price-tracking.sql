-- 价格追踪(在已经运行过 schema.sql 的数据库上,整段运行一次)
alter table items add column if not exists currency text;
alter table items add column if not exists checked_at timestamptz;

create table if not exists price_history (
  id bigint generated always as identity primary key,
  item_id uuid not null references items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  price numeric not null,
  checked_at timestamptz not null default now()
);
create index if not exists price_history_item on price_history(item_id, checked_at);
alter table price_history enable row level security;
drop policy if exists "读自己的价格记录" on price_history;
create policy "读自己的价格记录" on price_history for select using (auth.uid() = user_id);

notify pgrst, 'reload schema';
