-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
-- The privacy notice now says where data is kept (Supabase, Ireland). Members and admins who accepted the
-- earlier notice ('2026-11') are asked to accept the new one once.
update public.docs
set data = jsonb_set(data, '{popiaVersion}', '"2026-11-20"'), version = version + 1, updated_at = now()
where parent = 'societies' and data->>'popiaVersion' = '2026-11';
