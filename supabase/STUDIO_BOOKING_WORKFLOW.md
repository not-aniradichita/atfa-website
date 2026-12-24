# Studio booking workflow

```
visitor requests a slot  ->  you approve  ->  availability checked  ->  payment received, team confirms  ->  slot shows as unavailable
        pending                approved            (by the database)              confirmed
```

| Status | Meaning | Blocks the time for visitors? |
|--------|---------|-------------------------------|
| `pending` | Request received, nothing decided. Several requests may overlap. | No |
| `approved` | Approved and availability verified; waiting for payment. | **Yes** (held) |
| `confirmed` | Payment received (payment reference recorded). | **Yes** |
| `declined` | Request refused. | No |
| `cancelled` | Cancelled after approval/confirmation, or by the guest. | No (time is freed) |

> Design choice to review: visitors see **approved** time as unavailable too (not only confirmed), so nobody
> requests a slot you have already promised to someone else. To make only *confirmed* time unavailable, change
> `status in ('approved','confirmed')` to `status in ('confirmed')` in `get_studio_availability`.
> (Approval still checks against other approved/confirmed bookings either way.)

## Rules the database enforces (whoever or whatever changes the status)
- Allowed moves only: pending -> approved/declined/cancelled; approved -> confirmed/cancelled; confirmed -> cancelled.
- **Approve** re-checks availability and refuses if the time overlaps another approved/confirmed booking (`SLOT_TAKEN`),
  or if the date has passed (`DATE_PASSED`).
- **Confirm** requires a payment reference (`PAYMENT_REQUIRED`).
- Once approved/confirmed, the date/time is frozen (`SCHEDULE_FROZEN`): cancel and create a new booking instead.
- A human can do all of this in Supabase > Table Editor > `studio_bookings` (edit `status`, and `payment_ref` when confirming).

## Handing the routine to an AI staff member (AI Staff Command Hub)
The routine steps (watch new requests, check conflicts, prepare the decision and the guest emails, apply the
decision, chase unpaid holds) belong to an AI staff member. The human gates stay human, matching the Hub's rules
(AI may not approve, pay, or send on its own).

### Interface (already built, inert until a key is issued)
Calls go to the **thespians-tribe** project (`https://qgxgvyoosvbwmnnxggqz.supabase.co`), not the ORBIT project,
using PostgREST RPC with the publishable key in the `apikey` header and the ops key as a function argument.

- `studio_ops_issue_key(label)`: run once in the Supabase SQL editor as owner: `select studio_ops_issue_key('ai-staff-hub');`
  It returns the key ONCE (only a hash is stored). Keep it in the Hub runner's server-side environment
  (e.g. `STUDIO_OPS_KEY`), never in browser code or `VITE_` variables. To revoke: set `revoked_at` on its row in `studio_ops_keys`.
- `studio_ops_queue(p_key)` -> open requests (pending + approved, upcoming), each with `blocking_booking_ids`
  (approved/confirmed overlaps) and `competing_pending_ids` (other pending requests for overlapping time).
- `studio_ops_set_status(p_key, p_id, p_status, p_approval_ref, p_payment_ref, p_note)`: status one of
  `approved | confirmed | declined | cancelled`. `approved` and `confirmed` need `p_approval_ref` (the Hub approval id,
  kept for the audit trail); `confirmed` also needs `p_payment_ref`. Errors come back as `{ok:false, error:'SLOT_TAKEN'|...}`.

### Suggested staff member: "Studio Bookings Coordinator" (to be added to the Hub's workforce by the Hub's owner)
1. **Watch** `studio_ops_queue` (every few minutes, or each morning briefing). For each `pending` request decide a
   recommendation: *approve* (no `blocking_booking_ids`), *decline / offer another time* (blocked), or *needs a choice*
   (competing pending requests: earliest request first unless the CEO says otherwise).
2. **Raise a Hub approval** for the CEO with: guest, time, price, availability verdict, competing requests, and two
   drafted guest emails (payment request if approved; polite alternative if declined). The CEO is the approver (**human gate 1**).
3. On CEO approval, call `studio_ops_set_status(... 'approved', <approval id>)`. If the database says `SLOT_TAKEN`, stop and
   report; never retry around it.
4. Draft the payment-request email; it goes out only through the Hub's email approval/send gate.
5. **Payment is a human gate 2**: the team records "payment received" with a reference in the Hub. Only then call
   `studio_ops_set_status(... 'confirmed', <approval id>, <payment ref>)`. The AI never decides payment has arrived.
6. Draft the confirmation email (approval-gated).
7. **Chase unpaid holds**: approved > 24 h without payment -> draft a reminder; > 48 h -> escalate to the CEO with a recommendation
   to cancel (which frees the slot). Cancellation is the CEO's call.
8. Daily: add a studio section to the morning briefing (new requests, awaiting approval, awaiting payment, confirmed this week).

Suggested KPIs: median minutes from request to a decision recommendation; share of requests with a recommendation within
4 working hours; approved-but-unpaid older than 48 h (target 0); double bookings (target 0, database-enforced);
guest emails sent without approval (target 0).

Everything here must follow the Hub's own rules (entity separation ATFA vs AVPL, approval gates, no secrets in the browser).
