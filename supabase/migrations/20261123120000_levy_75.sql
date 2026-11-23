-- The contribution (levy) for each bereavement call is now R75. The registration fee stays R65. Calls already opened
-- keep the amount they were opened with.
update public.docs
set data = jsonb_set(data, '{levy}', '75'::jsonb)
where path = 'societies/busizwe-phuthuma';
