create table public.website_appointment_requests (
  request_id uuid primary key,
  dealership_name text not null check (char_length(dealership_name) between 1 and 120),
  phone text not null check (char_length(phone) between 7 and 40),
  email text not null check (char_length(email) between 3 and 254),
  network_hash text not null check (network_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  notification_sent_at timestamptz,
  notification_id text check (notification_id is null or char_length(notification_id) <= 128)
);
comment on table public.website_appointment_requests is 'Website callback requests. Private to service_role; no public Data API access.';
alter table public.website_appointment_requests enable row level security;
revoke all on table public.website_appointment_requests from public, anon, authenticated;
grant select, insert, update on table public.website_appointment_requests to service_role;
create index website_appointment_requests_created_idx on public.website_appointment_requests (created_at);
create index website_appointment_requests_network_idx on public.website_appointment_requests (network_hash, created_at);
create index website_appointment_requests_email_idx on public.website_appointment_requests (lower(email), created_at);

create function public.submit_website_appointment(
  p_request_id uuid,
  p_dealership_name text,
  p_phone text,
  p_email text,
  p_network_hash text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing public.website_appointment_requests%rowtype;
begin
  if p_request_id is null
    or p_dealership_name is null or char_length(btrim(p_dealership_name)) not between 1 and 120
    or p_phone is null or char_length(p_phone) not between 7 and 40
    or p_email is null or char_length(p_email) not between 3 and 254
    or p_network_hash is null or p_network_hash !~ '^[a-f0-9]{64}$'
  then raise exception 'invalid_request'; end if;

  -- Serialize intake counts so concurrent public requests cannot skip the limits.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('website_appointment_intake', 0));
  select * into existing from public.website_appointment_requests where request_id = p_request_id;
  if found then
    if existing.dealership_name <> btrim(p_dealership_name)
      or existing.phone <> p_phone or existing.email <> lower(p_email)
    then raise exception 'request_conflict'; end if;
    return jsonb_build_object('request_id', existing.request_id, 'notification_sent', existing.notification_sent_at is not null);
  end if;

  if (select count(*) from public.website_appointment_requests where created_at > now() - interval '1 hour') >= 100
    or (select count(*) from public.website_appointment_requests where network_hash = p_network_hash and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.website_appointment_requests where lower(email) = lower(p_email) and created_at > now() - interval '1 day') >= 3
  then raise exception 'rate_limited'; end if;

  insert into public.website_appointment_requests (request_id, dealership_name, phone, email, network_hash)
  values (p_request_id, btrim(p_dealership_name), p_phone, lower(p_email), p_network_hash);
  return jsonb_build_object('request_id', p_request_id, 'notification_sent', false);
end;
$$;
revoke all on function public.submit_website_appointment(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_website_appointment(uuid, text, text, text, text) to service_role;
