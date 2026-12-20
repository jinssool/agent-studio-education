-- One private row for the current class. A separate server-only key is required.
-- Populate the verifier from server provisioning, outside source control.
begin;
create schema if not exists agent_studio;
revoke all on schema agent_studio from public, anon, authenticated;
create table if not exists agent_studio.session_state (
  singleton boolean primary key default true check (singleton),
  verifier text not null,
  rev bigint not null default 0,
  payload text,
  expires_at timestamptz
);
alter table agent_studio.session_state enable row level security;
revoke all on agent_studio.session_state from public, anon, authenticated;
create or replace function public.agent_studio_session_v1(
  access_token text, expected_rev text default null, next_value text default null,
  keep_ms integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare item agent_studio.session_state%rowtype;
begin
  if not exists (select 1 from agent_studio.session_state
    where singleton and verifier=encode(sha256(convert_to(access_token, 'UTF8')), 'hex'))
    then raise insufficient_privilege; end if;
  if expected_rev is not null then
    if next_value is null or octet_length(next_value)>3000000 or keep_ms not between 1 and 7200000 then
      raise invalid_parameter_value;
    end if;
    update agent_studio.session_state set payload=next_value, rev=rev+1,
      expires_at=clock_timestamp()+keep_ms*interval '1 millisecond'
      where singleton and rev=expected_rev::bigint;
    return jsonb_build_object('saved', found);
  end if;
  select * into item from agent_studio.session_state where singleton;
  if item.expires_at <= clock_timestamp() then
    update agent_studio.session_state set payload=null,expires_at=null,rev=rev+1
    where singleton and rev=item.rev;
    select * into item from agent_studio.session_state where singleton;
  end if;
  return jsonb_build_object('rev',item.rev::text,'payload',item.payload);
end
$fn$;
revoke all on function public.agent_studio_session_v1(text,text,text,integer) from public, anon, authenticated;
grant execute on function public.agent_studio_session_v1(text,text,text,integer) to anon;
notify pgrst,'reload schema';
commit;
