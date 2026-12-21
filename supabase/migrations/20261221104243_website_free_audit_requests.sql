create table public.website_free_audit_requests (
  request_id uuid primary key,
  dealer_website text not null check (
    char_length(dealer_website) between 1 and 2048
    and dealer_website = btrim(dealer_website)
    and dealer_website ~ '^https?://[^[:space:]@/?#]+([/?#][^[:space:]]*)?$'
    and dealer_website !~ '[[:cntrl:]]'
  ),
  dealership_location text not null check (
    char_length(dealership_location) between 1 and 120
    and dealership_location = btrim(dealership_location)
    and dealership_location !~ '[[:cntrl:]]'
  ),
  email text not null check (
    char_length(email) between 3 and 254
    and email = lower(btrim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    and email !~ '[[:cntrl:]]'
  ),
  network_hash text not null check (network_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  notification_sent_at timestamptz,
  notification_id text check (notification_id is null or notification_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  confirmation_sent_at timestamptz,
  confirmation_id text check (confirmation_id is null or confirmation_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  check ((notification_sent_at is null) = (notification_id is null)),
  check ((confirmation_sent_at is null) = (confirmation_id is null))
);

comment on table public.website_free_audit_requests is
  'Free dealership audit intake only. Private to service_role; submitted URLs are not fetched by the intake service.';
comment on column public.website_free_audit_requests.dealer_website is
  'Canonical public HTTP(S) URL validated by website-free-audit before insertion; SQL performs basic shape checks only.';
alter table public.website_free_audit_requests enable row level security;
revoke all on table public.website_free_audit_requests from public, anon, authenticated, service_role;
grant select, insert, update on table public.website_free_audit_requests to service_role;

create index website_free_audit_requests_created_idx
  on public.website_free_audit_requests (created_at);
create index website_free_audit_requests_network_idx
  on public.website_free_audit_requests (network_hash, created_at);
create index website_free_audit_requests_email_idx
  on public.website_free_audit_requests (email, created_at);

create function public.submit_website_free_audit(
  p_request_id uuid,
  p_dealer_website text,
  p_dealership_location text,
  p_email text,
  p_network_hash text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing public.website_free_audit_requests%rowtype;
  location_value text := pg_catalog.btrim(p_dealership_location);
  email_value text := pg_catalog.lower(pg_catalog.btrim(p_email));
begin
  if p_request_id is null
    or p_dealer_website is null
    or pg_catalog.char_length(p_dealer_website) not between 1 and 2048
    or p_dealer_website <> pg_catalog.btrim(p_dealer_website)
    or p_dealer_website !~ '^https?://[^[:space:]@/?#]+([/?#][^[:space:]]*)?$'
    or p_dealer_website ~ '[[:cntrl:]]'
    or location_value is null or pg_catalog.char_length(location_value) not between 1 and 120
    or p_dealership_location ~ '[[:cntrl:]]'
    or email_value is null or pg_catalog.char_length(email_value) not between 3 and 254
    or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_email ~ '[[:cntrl:]]'
    or p_network_hash is null or p_network_hash !~ '^[a-f0-9]{64}$'
  then raise exception 'invalid_request'; end if;

  -- One short transaction reserves intake capacity; provider calls happen outside SQL.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('website_free_audit_intake', 0));
  select * into existing
  from public.website_free_audit_requests
  where request_id = p_request_id;
  if found then
    if existing.dealer_website <> p_dealer_website
      or existing.dealership_location <> location_value
      or existing.email <> email_value
    then raise exception 'request_conflict'; end if;
    return pg_catalog.jsonb_build_object(
      'request_id', existing.request_id,
      'notification_sent', existing.notification_sent_at is not null,
      'confirmation_sent', existing.confirmation_sent_at is not null
    );
  end if;

  if (select count(*) from public.website_free_audit_requests where created_at > now() - interval '1 hour') >= 100
    or (select count(*) from public.website_free_audit_requests
      where network_hash = p_network_hash and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.website_free_audit_requests
      where email = email_value and created_at > now() - interval '1 day') >= 3
  then raise exception 'rate_limited'; end if;

  insert into public.website_free_audit_requests
    (request_id, dealer_website, dealership_location, email, network_hash)
  values (p_request_id, p_dealer_website, location_value, email_value, p_network_hash);
  return pg_catalog.jsonb_build_object(
    'request_id', p_request_id, 'notification_sent', false, 'confirmation_sent', false
  );
end;
$$;

revoke all on function public.submit_website_free_audit(uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_website_free_audit(uuid, text, text, text, text) to service_role;
