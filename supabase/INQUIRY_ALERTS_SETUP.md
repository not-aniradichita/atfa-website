# Instant inquiry alerts (email via Resend)

Every time someone submits one of these, an email arrives at **aniket@aniradichita.com** within seconds:

| Form | Saved in table |
|------|----------------|
| Studio booking request (studio.html) | `studio_bookings` |
| Contact form (contact.html) | `contact_inquiries` |
| "Request a Quote" pop-ups (all pages) | `quote_requests` |
| AI script generator (services.html) | `script_leads` |

Replying to the alert email replies to the visitor (their address is set as Reply-To).

## What is already built and live
- The forms save to the database (contact form and quotes no longer open the visitor's own email app).
- A database trigger fires on every new row and calls the `notify-inquiry` edge function.
- Every attempt is recorded in `notification_log` (`sent`, `failed`, `not_configured`, `suppressed`),
  so a silent failure is visible: `select * from notification_log order by created_at desc;`
- Anti-spam: a hidden honeypot field, per-IP and per-email rate limits, and a cap of 30 alert emails per hour.

## The one thing you must do: give the function a Resend key (~5 minutes)

Until this is done, submissions are still saved but **no email is sent** (the log shows `not_configured`).

1. Create a free account at <https://resend.com>. **Sign up with aniket@aniradichita.com.**
   (Resend's shared test sender can only deliver to the email the account was created with. Using your
   own address means no DNS setup is needed to get started.)
2. In Resend: **API Keys > Create API key** (permission: "Sending access"). Copy the key.
3. In Supabase (project `thespians-tribe`): **Edge Functions > Secrets > Add** `RESEND_API_KEY` = the key. Save.
4. Test: submit the contact form on the live site. The email should arrive in a few seconds.
   If not, check `notification_log` for the reason.

## Optional later: send from your own address
Verify `aniradichita.com` in Resend (it gives you DNS records to add), then add the secret
`NOTIFY_FROM` = `Aniradichita Alerts <alerts@aniradichita.com>`. To change who receives alerts, set `NOTIFY_TO`.

## Notes
- The alert email contains the visitor's details and, for script leads, the full generated script.
  Resend therefore processes those details; see Resend's privacy terms.
- The old WhatsApp alert is retired (its trigger was removed); the WhatsApp functions are still deployed but unused.
