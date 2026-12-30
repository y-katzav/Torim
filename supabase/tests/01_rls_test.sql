\set ON_ERROR_STOP 1
-- Harness: expect(sql, should_succeed) runs as current role inside a savepoint
create or replace function public.t_try(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return 'ERR: ' || sqlerrm; end $$;
grant execute on function public.t_try(text) to anon, authenticated;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','p1@x.com',now(),'{"role":"provider","full_name":"מורה דנה"}'),
 ('00000000-0000-0000-0000-0000000000a2','p2@x.com',now(),'{"role":"provider","full_name":"קוסמטיקאית"}'),
 ('00000000-0000-0000-0000-0000000000c1','C1@X.com',now(),'{"role":"client","full_name":"לקוח 1"}'),
 ('00000000-0000-0000-0000-0000000000c2','c2@x.com',null,'{"role":"client"}'),
 ('00000000-0000-0000-0000-0000000000c3','c1@x.com.evil',now(),'{}');
update public.providers set tranzila_pw_encrypted='ENC', tranzila_supplier='p1term' where id='00000000-0000-0000-0000-0000000000a1';

\echo '--- profiles/roles created'
select p.email, p.role, (select count(*) from providers v where v.id=p.id) prov, (select count(*) from clients c where c.id=p.id) cli from profiles p order by email;

-- ===== provider P1
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false); set role authenticated;
insert into services(provider_id,title,price,duration_minutes) values
 ('00000000-0000-0000-0000-0000000000a1','שיעור פרטי',100,60),
 ('00000000-0000-0000-0000-0000000000a1','שיעור VIP',3000,60);
insert into provider_clients(provider_id,invited_email) values ('00000000-0000-0000-0000-0000000000a1',' C1@x.com ');
insert into provider_clients(provider_id,invited_name) values ('00000000-0000-0000-0000-0000000000a1','לקוח 2');
reset role;
update services set id='00000000-0000-0000-0000-00000000005a' where title='שיעור פרטי';
update services set id='00000000-0000-0000-0000-00000000005b' where title='שיעור VIP';
update provider_clients set id='00000000-0000-0000-0000-0000000000b1' where invited_email='c1@x.com';
update provider_clients set id='00000000-0000-0000-0000-0000000000b2' where invited_name='לקוח 2';
select invited_email, status, client_id from provider_clients order by created_at;
set role authenticated;
\echo 'P1 insert invite forcing active+client_id (guard should neutralise):'
insert into provider_clients(provider_id,invited_name) values ('00000000-0000-0000-0000-0000000000a1','x');
select t_try($q$insert into provider_clients(provider_id,client_id,status) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c3','active')$q$) as "insert client_id (expect ERR perm)";
select t_try('select tranzila_pw_encrypted from providers') as "P1 read own pw (expect ERR)";
select t_try('select tranzila_token from provider_clients') as "P1 read token (expect ERR)";
select t_try('select * from providers') as "select * providers (expect ERR)";
select has_tranzila_password, tranzila_supplier from providers;
select t_try($q$insert into services(provider_id,title,price,duration_minutes) values ('00000000-0000-0000-0000-0000000000a2','x',1,10)$q$) as "insert service for P2 (expect ERR)";
reset role;

-- ===== P2
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false); set role authenticated;
insert into services(provider_id,title,price,duration_minutes) values ('00000000-0000-0000-0000-0000000000a2','טיפול פנים',250,45);
reset role; update services set id='00000000-0000-0000-0000-00000000005c' where title='טיפול פנים'; set role authenticated;
select concat_ws(',', (select count(*) from services), (select count(*) from provider_clients), (select count(*) from profiles)) as "P2 sees (expect 1,0,1)";
select t_try($q$update provider_clients set status='blocked' where id='00000000-0000-0000-0000-0000000000b1'$q$) as "P2 update P1 row (ok but 0 rows)";
reset role;

-- ===== C1 before claim
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false); set role authenticated;
select concat_ws(',', (select count(*) from providers), (select count(*) from services), (select count(*) from provider_clients)) as "C1 pre-claim (expect 0,0,0)";
select t_try($q$insert into services(provider_id,title,price,duration_minutes) values ('00000000-0000-0000-0000-0000000000c1','x',1,10)$q$) as "client creates service (expect ERR)";
select claim_pending_invites() as "C1 claims (expect 1)";
select concat_ws(',', (select count(*) from providers), (select count(*) from services), (select string_agg(full_name,',') from profiles)) as "C1 post-claim (expect 1,2)";
select status, has_payment_method, invite_token from provider_clients;
select t_try('select tranzila_token from provider_clients') as "C1 read token (expect ERR)";
select t_try($q$update provider_clients set card_last4='1234'$q$) as "C1 write card (expect ERR)";
select t_try($q$update provider_clients set status='active'$q$) as "C1 update status (ok, 0 rows - no policy)";
reset role;

-- ===== C3 (email that only looks similar) should not claim
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c3',false); set role authenticated;
select claim_pending_invites() as "C3 claims (expect 0)";
reset role;

-- ===== P1 hides VIP from C1; tries to hide P2's service
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false); set role authenticated;
update provider_clients set hidden_service_ids='{00000000-0000-0000-0000-00000000005b}' where id='00000000-0000-0000-0000-0000000000b1';
select t_try($q$update provider_clients set hidden_service_ids='{00000000-0000-0000-0000-00000000005c}' where id='00000000-0000-0000-0000-0000000000b1'$q$) as "hide foreign service (expect ERR)";
select t_try($q$update provider_clients set status='active' where id='00000000-0000-0000-0000-0000000000b2'$q$) as "invited->active by provider (expect ERR)";
select invite_token is not null as token_present from provider_clients where id='00000000-0000-0000-0000-0000000000b2' \gset
reset role;
select invite_token as tok from provider_clients where id='00000000-0000-0000-0000-0000000000b2' \gset

-- ===== anon preview + C2 accepts token
set role anon;
select * from get_invite_preview(:'tok');
select t_try('select * from providers') as "anon providers (expect ERR)";
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c2',false); set role authenticated;
select accept_invite(:'tok') as "C2 accept";
select t_try(format('select accept_invite(%L)', :'tok')) as "reuse token (expect ERR)";
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-00000000005a', now()+interval '6 days')$q$) as "book w/o card+terms (expect ERR)";
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false); set role authenticated;
select t_try(format('select accept_invite(%L)', 'abc')) as "provider accept (expect ERR)";
reset role;

-- ===== C1 views & bookings
reset role;
update provider_clients set tranzila_token='TOK1', card_expiry='1229', card_last4='4242', terms_accepted_at=now(), terms_pct_snapshot=5, terms_cap_snapshot=100, terms_free_hours_snapshot=24 where id='00000000-0000-0000-0000-0000000000b1';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false); set role authenticated;
select string_agg(title, ',') as "C1 sees services (expect only שיעור פרטי)" from services;
insert into bookings(client_id,service_id,scheduled_at,provider_id) values
 ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005a', now()+interval '3 days','00000000-0000-0000-0000-0000000000a2');
reset role; update bookings set id='00000000-0000-0000-0000-0000000000e1'; set role authenticated;
select provider_id, service_price_snapshot, cancellation_fee_pct_snapshot, cancellation_fee_cap_snapshot, ends_at-scheduled_at dur from bookings;
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005b', now()+interval '5 days')$q$) as "book hidden (expect ERR)";
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005c', now()+interval '5 days')$q$) as "book unlinked provider (expect ERR)";
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005a', now()+interval '3 days 30 minutes')$q$) as "overlap (expect ERR)";
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-00000000005a', now()+interval '9 days')$q$) as "book for other client (expect ERR)";
select t_try($q$update bookings set status='cancelled_charged'$q$) as "client sets charged (expect ERR)";
select t_try($q$update bookings set charged_amount=0$q$) as "client edits amount (expect ERR)";
select * from get_cancellation_quote('00000000-0000-0000-0000-0000000000e1');
update bookings set status='cancelled_free' where id='00000000-0000-0000-0000-0000000000e1';
select status, cancelled_at is not null as has_cancelled_at from bookings;
select t_try($q$select * from lock_booking_for_charge('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c1')$q$) as "client calls server fn (expect ERR)";
reset role;

-- ===== late bookings created server-side; card token saved by server
set role service_role;
insert into bookings(id,client_id,service_id,scheduled_at,provider_id) values
 ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005a', now()+interval '2 hours','00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000e3','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005b', now()+interval '5 hours','00000000-0000-0000-0000-0000000000a1');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false); set role authenticated;
select t_try($q$update bookings set status='cancelled_free' where id='00000000-0000-0000-0000-0000000000e2'$q$) as "late free cancel (expect ERR)";
reset role;
set role service_role;
update provider_clients set terms_accepted_at=null, terms_pct_snapshot=null where id='00000000-0000-0000-0000-0000000000b1';
select t_try($q$select * from lock_booking_for_charge('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000c1')$q$) as "charge w/o terms (expect ERR TERMS)";
update provider_clients set tranzila_token='TOK1', card_expiry='1229', card_last4='4242', terms_accepted_at=now(), terms_pct_snapshot=5, terms_cap_snapshot=100, terms_free_hours_snapshot=24 where id='00000000-0000-0000-0000-0000000000b1';
select amount, supplier, password_encrypted, token, expdate from lock_booking_for_charge('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000c1');
select t_try($q$select * from lock_booking_for_charge('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000a1')$q$) as "double lock (expect ERR)";
select status, charged_amount, tranzila_confirmation_code from finalize_booking_charge('00000000-0000-0000-0000-0000000000e2', true, 5, '000', 'MOCK-1');
insert into bookings(id,client_id,service_id,scheduled_at,provider_id) values
 ('00000000-0000-0000-0000-0000000000e4','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005a', now()+interval '3 days','00000000-0000-0000-0000-0000000000a1');
select t_try($q$select * from lock_booking_for_charge('00000000-0000-0000-0000-0000000000e4','00000000-0000-0000-0000-0000000000a1')$q$) as "provider early charge (expect ERR WITHIN_FREE)";
select amount as "VIP fee capped (expect 100)" from lock_booking_for_charge('00000000-0000-0000-0000-0000000000e3','00000000-0000-0000-0000-0000000000a1');
select t_try($q$select * from finalize_booking_charge('00000000-0000-0000-0000-0000000000e3', true, 999, '000', 'X')$q$) as "finalize wrong amount (expect ERR)";
select status from finalize_booking_charge('00000000-0000-0000-0000-0000000000e3', false, 100, '004', null);
-- Policy raised after booking: the old booking is still charged at its own 5% snapshot.
insert into bookings(id,client_id,service_id,scheduled_at,provider_id) values
 ('00000000-0000-0000-0000-0000000000e5','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005a', now()+interval '2 hours','00000000-0000-0000-0000-0000000000a1');
update providers set default_cancellation_pct=10 where id='00000000-0000-0000-0000-0000000000a1';
select amount as "old booking after policy change (expect 5)" from lock_booking_for_charge('00000000-0000-0000-0000-0000000000e5','00000000-0000-0000-0000-0000000000a1');
select status from finalize_booking_charge('00000000-0000-0000-0000-0000000000e5', true, 5, '000', 'MOCK-2');
update providers set default_cancellation_pct=5 where id='00000000-0000-0000-0000-0000000000a1';
reset role;

-- ===== provider waives failed charge, then blocks C1
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false); set role authenticated;
update bookings set status='cancelled_free' where id='00000000-0000-0000-0000-0000000000e3';
select has_payment_method, card_last4 from provider_clients where id='00000000-0000-0000-0000-0000000000b1';
update provider_clients set status='blocked' where id='00000000-0000-0000-0000-0000000000b1';
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false); set role authenticated;
select concat_ws(',', (select count(*) from providers), (select count(*) from services), (select count(*) from bookings), (select count(*) from profiles)) as "C1 blocked (expect 0,0,5,1)";
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false); set role authenticated;
select string_agg(coalesce(nullif(full_name,''),email),',') as "P1 sees profiles" from profiles;
select t_try($q$update profiles set role='client' where id=auth.uid()$q$) as "change own role (expect ERR)";
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false) \g /dev/null
set role authenticated;
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-00000000005a', now()+interval '10 days')$q$) as "P1 books active C2 (expect ok)";
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000005a', now()+interval '11 days')$q$) as "P1 books blocked C1 (expect ERR)";
select t_try($q$insert into bookings(client_id,service_id,scheduled_at) values ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-00000000005c', now()+interval '12 days')$q$) as "P1 books P2 service (expect ERR)";
select t_try($q$update bookings set status='completed' where client_id='00000000-0000-0000-0000-0000000000c2'$q$) as "P1 completes (expect ok)";
select t_try($q$update bookings set status='scheduled' where client_id='00000000-0000-0000-0000-0000000000c2'$q$) as "reopen completed (expect ERR)";

-- ===== phone invite matching: provider typed 050-..., auth phone is +972...
reset role;
insert into auth.users(id,email,phone,phone_confirmed_at,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000c4','c4@x.com','+972501234567',now(),'{"role":"client"}');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false); set role authenticated;
insert into provider_clients(provider_id,invited_phone) values ('00000000-0000-0000-0000-0000000000a1','050-1234567');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c4',false); set role authenticated;
select claim_pending_invites() as "C4 claims by phone (expect 1)";
reset role;
