-- Applied to Supabase project "thespians-tribe" (qgxgvyoosvbwmnnxggqz) on 25 Dec 2026 as four migrations:
--   studio_booking_lifecycle, inquiry_forms_and_rate_limits, instant_inquiry_alerts,
--   studio_ops_interface_for_ai_staff.
-- This file is a readable record of them. It is NOT meant to be re-run as-is on top of the live database.
-- The shared internal secret used by the alert trigger is NOT stored in the repo: wherever you see
-- <WA_INTERNAL_SECRET> the live function uses the same value as the edge-function secret of that name.

-- ========================================================================================
-- 1. STUDIO BOOKING LIFECYCLE
--    pending -> approved -> confirmed (payment received)   |  declined / cancelled
--    Only APPROVED and CONFIRMED bookings make a time unavailable to visitors.
-- ========================================================================================
alter table public.studio_bookings drop constraint if exists studio_bookings_status_chk;
alter table public.studio_bookings add constraint studio_bookings_status_chk
  check (status in ('pending','approved','confirmed','declined','cancelled'));

alter table public.studio_bookings
  add column if not exists approved_at          timestamptz,
  add column if not exists payment_ref          text,
  add column if not exists payment_received_at  timestamptz,
  add column if not exists confirmed_at         timestamptz,
  add column if not exists status_changed_at    timestamptz,
  add column if not exists status_note          text,
  add column if not exists approval_ref         text;

create or replace function public.studio_bookings_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if TG_OP <> 'UPDATE' then return new; end if;

  if old.status in ('approved','confirmed') and new.status in ('approved','confirmed')
     and (new.booking_date, new.start_hour, new.duration)
         is distinct from (old.booking_date, old.start_hour, old.duration) then
    raise exception 'SCHEDULE_FROZEN: cannot change the date or time of an approved or confirmed booking; cancel it and create a new one.';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'pending'   and new.status in ('approved','declined','cancelled')) or
      (old.status = 'approved'  and new.status in ('confirmed','cancelled')) or
      (old.status = 'confirmed' and new.status = 'cancelled')
    ) then
      raise exception 'ILLEGAL_TRANSITION: % -> % is not allowed.', old.status, new.status;
    end if;
    new.status_changed_at := now();

    if new.status = 'approved' then
      if new.booking_date < (now() at time zone 'Asia/Kolkata')::date then
        raise exception 'DATE_PASSED: cannot approve a booking whose date (%) has passed.', new.booking_date;
      end if;
      perform pg_advisory_xact_lock(hashtext(new.booking_date::text));
      if exists (
        select 1 from public.studio_bookings b
        where b.id <> new.id and b.booking_date = new.booking_date
          and b.status in ('approved','confirmed')
          and b.start_hour < new.start_hour + new.duration
          and b.start_hour + b.duration > new.start_hour
      ) then
        raise exception 'SLOT_TAKEN: this time overlaps another approved or confirmed booking.';
      end if;
      new.approved_at := now();
    elsif new.status = 'confirmed' then
      if coalesce(trim(new.payment_ref), '') = '' then
        raise exception 'PAYMENT_REQUIRED: a payment reference is needed to confirm a booking.';
      end if;
      new.payment_received_at := coalesce(new.payment_received_at, now());
      new.confirmed_at := now();
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists trg_studio_bookings_guard on public.studio_bookings;
create trigger trg_studio_bookings_guard before update on public.studio_bookings
  for each row execute function public.studio_bookings_guard();

create or replace function public.get_studio_availability(p_from date, p_to date)
returns table(booking_date date, hour int) language sql security definer set search_path = public as $$
  select b.booking_date, gs.hour
  from public.studio_bookings b
  cross join lateral generate_series(b.start_hour, b.start_hour + b.duration - 1) as gs(hour)
  where b.status in ('approved','confirmed') and b.booking_date between p_from and p_to;
$$;
revoke all on function public.get_studio_availability(date,date) from public;
grant execute on function public.get_studio_availability(date,date) to anon, authenticated;

-- ========================================================================================
-- 2. CONTACT FORM + QUOTE REQUESTS + RATE LIMITER
--    Tables have RLS on and no policies; the public only reaches them through these functions.
--    (full function bodies: see the live database / supabase "Database > Functions")
-- ========================================================================================
-- tables:    rate_limit_log, contact_inquiries, quote_requests
-- helpers:   _rl_allow(bucket,key,max,window), _caller_ip_hash()
-- public:    submit_contact_inquiry(name,email,phone,company,service,message,website[honeypot])
--            submit_quote_request(service,vertical,name,email,phone,details jsonb,website[honeypot])
--            create_studio_booking(...)  -- now rate-limited, blocks only on approved/confirmed overlap,
--                                           and uses India time for the "date has passed" check.
-- limits:    per IP hash 8-10/hour, per email 3-5/hour; honeypot field silently discards bots.

-- ========================================================================================
-- 3. INSTANT ALERTS (email via Resend)
-- ========================================================================================
-- table:     notification_log(kind,row_id,status[sent|failed|not_configured|suppressed],detail)
-- function:  notify_inquiry()  -> net.http_post to edge function notify-inquiry with header
--            x-internal-secret: <WA_INTERNAL_SECRET>, body {kind, id}; never blocks the visitor's submit.
-- triggers:  AFTER INSERT on studio_bookings ('studio_booking'), contact_inquiries ('contact'),
--            quote_requests ('quote'), script_leads ('script_lead').
-- removed:   the old WhatsApp alert trigger/function (WhatsApp is paused).

-- ========================================================================================
-- 4. KEY-PROTECTED INTERFACE FOR THE AI STAFF HUB
-- ========================================================================================
-- table:     studio_ops_keys(label, key_hash, revoked_at)   -- only a SHA-256 hash is stored
-- issue:     studio_ops_issue_key(label) -> returns the key ONCE; owner-only (not granted to anon/authenticated)
-- read:      studio_ops_queue(key)  -> open requests (pending + approved, upcoming) with
--            blocking_booking_ids (approved/confirmed overlaps) and competing_pending_ids
-- write:     studio_ops_set_status(key, id, status, approval_ref, payment_ref, note)
--            status in approved|confirmed|declined|cancelled; approved/confirmed require approval_ref;
--            confirmed also requires payment_ref; availability + transition rules re-checked by the DB trigger.
