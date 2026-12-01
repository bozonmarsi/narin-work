-- Кузница сетов: промт для генерации фото "сет в вазах" (пишет set-forge, action vase_prompt).
alter table public.forge_candidates add column if not exists vase_prompt text;
