-- Run after the free-audit migration, as postgres/admin, in one execution.
-- Uses only synthetic .invalid inputs, sends no email, and rolls back every row.
-- This deliberately exercises the real rate boundaries. Run while intake is quiet;
-- it briefly holds the same advisory lock as intake and needs fewer than 90 recent requests.
begin;
set local statement_timeout = '15s';
set local lock_timeout = '5s';

do $$
declare
  role_name text;
  privilege_name text;
begin
  if not (select relrowsecurity from pg_catalog.pg_class
    where oid = 'public.website_free_audit_requests'::regclass) then
    raise exception 'free audit table must have RLS enabled';
  end if;
  if (select prosecdef from pg_catalog.pg_proc
    where oid = 'public.submit_website_free_audit(uuid,text,text,text,text)'::regprocedure) then
    raise exception 'free audit RPC must be security invoker';
  end if;
  foreach role_name in array array['anon', 'authenticated'] loop
    foreach privilege_name in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
      if pg_catalog.has_table_privilege(role_name, 'public.website_free_audit_requests', privilege_name) then
        raise exception 'unexpected free audit table privilege for %: %', role_name, privilege_name;
      end if;
    end loop;
    if pg_catalog.has_function_privilege(role_name,
      'public.submit_website_free_audit(uuid,text,text,text,text)', 'EXECUTE') then
      raise exception 'unexpected free audit RPC permission for %', role_name;
    end if;
  end loop;
  foreach privilege_name in array array['SELECT','INSERT','UPDATE'] loop
    if not pg_catalog.has_table_privilege('service_role', 'public.website_free_audit_requests', privilege_name) then
      raise exception 'missing service privilege: %', privilege_name;
    end if;
  end loop;
  foreach privilege_name in array array['DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
    if pg_catalog.has_table_privilege('service_role', 'public.website_free_audit_requests', privilege_name) then
      raise exception 'unneeded service privilege: %', privilege_name;
    end if;
  end loop;
  if not pg_catalog.has_function_privilege('service_role',
    'public.submit_website_free_audit(uuid,text,text,text,text)', 'EXECUTE') then
    raise exception 'missing service RPC permission';
  end if;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform request_id from public.website_free_audit_requests limit 0;
    raise exception 'anon unexpectedly read the audit table';
  exception when insufficient_privilege then null; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), 'https://audit.example.invalid/',
      'Example City', 'anon@example.invalid', repeat('a',64));
    raise exception 'anon unexpectedly called the audit RPC';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

set local role authenticated;
do $$
begin
  begin
    perform request_id from public.website_free_audit_requests limit 0;
    raise exception 'authenticated unexpectedly read the audit table';
  exception when insufficient_privilege then null; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), 'https://audit.example.invalid/',
      'Example City', 'authenticated@example.invalid', repeat('a',64));
    raise exception 'authenticated unexpectedly called the audit RPC';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

set local role service_role;
do $$
declare
  test_id uuid := gen_random_uuid();
  test_url text := 'https://audit.example.invalid/inventory/';
  test_email text := 'audit-' || test_id::text || '@example.invalid';
  result jsonb;
  saved public.website_free_audit_requests%rowtype;
  network_value text := repeat('a',64);
  unique_tag text := replace(gen_random_uuid()::text, '-', '');
  loop_id integer;
  current_count integer;
begin
  if (select count(*) from public.website_free_audit_requests
    where created_at > now() - interval '1 hour') >= 90 then
    raise exception 'Run rollback test during quiet intake: 90 or more recent requests';
  end if;

  result := public.submit_website_free_audit(test_id, test_url,
    '  Example City, SC  ', upper(test_email), network_value);
  if result <> jsonb_build_object('request_id',test_id,'notification_sent',false,'confirmation_sent',false) then
    raise exception 'first audit insert returned an unexpected receipt';
  end if;
  select * into strict saved from public.website_free_audit_requests where request_id = test_id;
  if saved.dealer_website <> test_url or saved.dealership_location <> 'Example City, SC'
    or saved.email <> test_email then raise exception 'audit normalization mismatch'; end if;
  result := public.submit_website_free_audit(test_id, test_url,
    'Example City, SC', test_email, repeat('b',64));
  if result ->> 'request_id' <> test_id::text
    or result ->> 'notification_sent' <> 'false' or result ->> 'confirmation_sent' <> 'false'
    or (select count(*) from public.website_free_audit_requests where request_id = test_id) <> 1 then
    raise exception 'identical replay did not preserve one request';
  end if;

  begin
    perform public.submit_website_free_audit(test_id, test_url || 'changed', 'Example City, SC', test_email, network_value);
    raise exception 'changed URL unexpectedly replayed';
  exception when raise_exception then if sqlerrm <> 'request_conflict' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(test_id, test_url, 'Different City', test_email, network_value);
    raise exception 'changed location unexpectedly replayed';
  exception when raise_exception then if sqlerrm <> 'request_conflict' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(test_id, test_url, 'Example City, SC', 'changed@example.invalid', network_value);
    raise exception 'changed email unexpectedly replayed';
  exception when raise_exception then if sqlerrm <> 'request_conflict' then raise; end if; end;

  update public.website_free_audit_requests
    set notification_sent_at = now(), notification_id = 'fixture-support-id'
    where request_id = test_id;
  result := public.submit_website_free_audit(test_id, test_url, 'Example City, SC', test_email, network_value);
  if result ->> 'notification_sent' <> 'true' or result ->> 'confirmation_sent' <> 'false' then
    raise exception 'support receipt changed the independent customer receipt';
  end if;
  update public.website_free_audit_requests
    set confirmation_sent_at = now(), confirmation_id = 'fixture-customer-id'
    where request_id = test_id;
  result := public.submit_website_free_audit(test_id, test_url, 'Example City, SC', test_email, network_value);
  if result ->> 'notification_sent' <> 'true' or result ->> 'confirmation_sent' <> 'true' then
    raise exception 'completed email receipts were not retained on replay';
  end if;

  begin
    perform public.submit_website_free_audit(null, test_url, 'Example City', test_email, network_value);
    raise exception 'null request UUID unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), 'javascript:alert(1)', 'Example City', test_email, network_value);
    raise exception 'non-HTTP URL unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), 'https://user:pass@audit.example.invalid/', 'Example City', test_email, network_value);
    raise exception 'URL with credentials unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), test_url || chr(10), 'Example City', test_email, network_value);
    raise exception 'URL control character unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), test_url || repeat('x',2048), 'Example City', test_email, network_value);
    raise exception 'oversized URL unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), test_url, '   ', test_email, network_value);
    raise exception 'blank location unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), test_url, repeat('x',121), test_email, network_value);
    raise exception 'oversized location unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(), test_url, 'Example City', 'one@example.invalid' || chr(10), network_value);
    raise exception 'email control character unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_request' then raise; end if; end;

  -- Four synthetic reservations plus one RPC reach the network limit exactly.
  for loop_id in 1..4 loop
    insert into public.website_free_audit_requests
      (request_id,dealer_website,dealership_location,email,network_hash)
    values (gen_random_uuid(),test_url,'Network fixture',
      'net-' || unique_tag || '-' || loop_id || '@example.invalid',repeat('c',64));
  end loop;
  perform public.submit_website_free_audit(gen_random_uuid(),test_url,'Network fixture',
    'net-' || unique_tag || '-5@example.invalid',repeat('c',64));
  begin
    perform public.submit_website_free_audit(gen_random_uuid(),test_url,'Network fixture',
      'net-' || unique_tag || '-6@example.invalid',repeat('c',64));
    raise exception 'sixth hourly network request unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'rate_limited' then raise; end if; end;

  -- Two older same-day rows avoid consuming the hourly network/global quotas.
  for loop_id in 1..2 loop
    insert into public.website_free_audit_requests
      (request_id,dealer_website,dealership_location,email,network_hash,created_at)
    values (gen_random_uuid(),test_url,'Email fixture',
      'daily-' || unique_tag || '@example.invalid',repeat('d',64),now() - interval '2 hours');
  end loop;
  perform public.submit_website_free_audit(gen_random_uuid(),test_url,'Email fixture',
    'DAILY-' || upper(unique_tag) || '@EXAMPLE.INVALID',repeat('d',64));
  begin
    perform public.submit_website_free_audit(gen_random_uuid(),test_url,'Email fixture',
      'daily-' || unique_tag || '@example.invalid',repeat('e',64));
    raise exception 'fourth daily email request unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'rate_limited' then raise; end if; end;

  select count(*) into current_count from public.website_free_audit_requests
    where created_at > now() - interval '1 hour';
  for loop_id in 1..(100 - current_count) loop
    insert into public.website_free_audit_requests
      (request_id,dealer_website,dealership_location,email,network_hash)
    values (gen_random_uuid(),test_url,'Global fixture',
      'global-' || unique_tag || '-' || loop_id || '@example.invalid',lpad(loop_id::text,64,'0'));
  end loop;
  begin
    perform public.submit_website_free_audit(gen_random_uuid(),test_url,'Global fixture',
      'over-global-' || unique_tag || '@example.invalid',repeat('f',64));
    raise exception '101st hourly global request unexpectedly accepted';
  exception when raise_exception then if sqlerrm <> 'rate_limited' then raise; end if; end;
  result := public.submit_website_free_audit(test_id,test_url,'Example City, SC',test_email,network_value);
  if result ->> 'notification_sent' <> 'true' or result ->> 'confirmation_sent' <> 'true' then
    raise exception 'recorded replay must remain available when rate limits are full';
  end if;
end;
$$;
reset role;
rollback;
