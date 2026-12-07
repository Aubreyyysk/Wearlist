-- 衣服资料卡:颜色、材质、厚薄、版型、风格(整段运行一次)
-- 格式:{ "color": "驼色", "material": "羊毛", "warmth": "厚", "fit": "宽松", "style": "通勤", "auto": ["material","warmth"] }
-- auto 里记的是自动识别的项(用户改过的就不在里面)
alter table items add column if not exists attrs jsonb not null default '{}'::jsonb;
notify pgrst, 'reload schema';
