-- 实时更新:插件 / 收藏按钮 / 别的设备上加了衣服,网页不用刷新就会出现(整段运行一次)
-- 让 items 表的变化推送给网页(每个人只会收到自己的衣服,和读取时的权限一样)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items') then
    alter publication supabase_realtime add table public.items;
  end if;
end $$;
