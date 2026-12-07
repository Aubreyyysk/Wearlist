-- 通用设置(主题、墙面颜色、语言),跟着账号走(整段运行一次)
alter table user_settings add column if not exists prefs jsonb not null default '{}'::jsonb;
notify pgrst, 'reload schema';
