-- 心愿单:优先级和备注(整段运行一次)
alter table items add column if not exists priority text;   -- must=必买 / want=想要 / maybe=再看看
alter table items add column if not exists note text;       -- 备注,比如“等黑五”
notify pgrst, 'reload schema';
