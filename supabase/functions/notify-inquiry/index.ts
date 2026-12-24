// Instant email alert for every website inquiry (studio booking, contact form,
// quote request, script-generator lead). Called by AFTER INSERT triggers via pg_net
// (see migration "instant_inquiry_alerts"). Sends through Resend.
//
// Secrets: RESEND_API_KEY (required), WA_INTERNAL_SECRET (shared with the DB trigger),
// optional NOTIFY_TO (default aniket@aniradichita.com) and NOTIFY_FROM
// (default "Aniradichita Alerts <onboarding@resend.dev>" — Resend's shared test sender,
// which can only deliver to the email the Resend account was created with. Verify the
// aniradichita.com domain in Resend and set NOTIFY_FROM to use your own address.)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const TO = Deno.env.get("NOTIFY_TO") || "aniket@aniradichita.com";
const FROM = Deno.env.get("NOTIFY_FROM") || "Aniradichita Alerts <onboarding@resend.dev>";
const MAX_PER_HOUR = 30; // flood guard: beyond this, alerts are logged as suppressed

const TABLES: Record<string, string> = {
  studio_booking: "studio_bookings",
  contact: "contact_inquiries",
  quote: "quote_requests",
  script_lead: "script_leads",
};

type Row = Record<string, unknown>;
type Built = { subject: string; fields: [string, string][]; replyTo?: string; footer?: string };

const clean = (s: unknown) => String(s ?? "").replace(/[\r\n\t]+/g, " ").trim();
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

function hourLabel(h: number): string {
  const ampm = h < 12 ? "AM" : "PM";
  let hh = h % 12;
  if (hh === 0) hh = 12;
  return `${hh}:00 ${ampm}`;
}

function build(kind: string, r: Row): Built {
  if (kind === "studio_booking") {
    const start = Number(r.start_hour), dur = Number(r.duration);
    const addons = Array.isArray(r.addons) && r.addons.length
      ? (r.addons as { name?: string }[]).map((a) => a.name).join(", ") : "None";
    return {
      subject: `New studio booking request — ${clean(r.booking_date)} ${hourLabel(start)} (${clean(r.guest_name)})`,
      replyTo: clean(r.guest_email),
      fields: [
        ["Date", clean(r.booking_date)],
        ["Time", `${hourLabel(start)} to ${hourLabel(start + dur)} (${dur} hr)`],
        ["Purpose", clean(r.purpose)],
        ["Name", clean(r.guest_name)],
        ["Phone", clean(r.guest_phone)],
        ["Email", clean(r.guest_email)],
        ["Add-ons", addons],
        ["Notes", clean(r.notes) || "-"],
        ["Total", `Rs ${r.total_price}`],
        ["Status", `${clean(r.status).toUpperCase()} — the slot is NOT blocked yet`],
      ],
      footer:
        "Next steps: approve (the system checks the slot is free) -> collect payment -> confirm with the payment reference. " +
        "The slot only shows as unavailable to visitors once it is approved/confirmed. " +
        "Replying to this email goes to the guest.",
    };
  }
  if (kind === "contact") {
    return {
      subject: `New contact inquiry — ${clean(r.name)}`,
      replyTo: clean(r.email),
      fields: [
        ["Name", clean(r.name)], ["Email", clean(r.email)], ["Phone", clean(r.phone) || "-"],
        ["Company", clean(r.company) || "-"], ["Service of interest", clean(r.service) || "-"],
        ["Message", String(r.message ?? "")],
      ],
      footer: "Replying to this email goes to the sender.",
    };
  }
  if (kind === "quote") {
    const det = (r.details ?? {}) as Record<string, unknown>;
    const detail: [string, string][] = Object.entries(det).map(([k, v]) => [clean(k), String(v ?? "") || "-"]);
    return {
      subject: `New quote request — ${clean(r.service)} (${clean(r.name)})`,
      replyTo: clean(r.email),
      fields: [
        ["Service", clean(r.service)], ["Vertical", clean(r.vertical) || "-"],
        ["Name", clean(r.name)], ["Email", clean(r.email)], ["Phone", clean(r.phone)],
        ...detail,
      ],
      footer: "Replying to this email goes to the sender.",
    };
  }
  // script_lead
  return {
    subject: `New AI script lead — ${clean(r.name)}`,
    replyTo: clean(r.email),
    fields: [
      ["Name", clean(r.name)], ["Phone", clean(r.phone)], ["Email", clean(r.email)],
      ["Company / brand", clean(r.company) || "-"], ["Audience", clean(r.audience)],
      ["Art form", clean(r.art_form)], ["Genre", clean(r.genre)], ["Language", clean(r.language)],
      ["Duration", clean(r.duration)], ["Idea / goal", String(r.idea ?? "")],
      ["Generated script", String(r.script ?? "")],
    ],
    footer: "Replying to this email goes to the lead.",
  };
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("WA_INTERNAL_SECRET");
  if (!secret || req.headers.get("x-internal-secret") !== secret) {
    return new Response("forbidden", { status: 403 });
  }
  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const log = async (kind: string, id: string | null, status: string, detail = "") => {
    await supa.from("notification_log").insert({ kind, row_id: id, status, detail: detail.slice(0, 300) });
  };

  let kind = "", id = "";
  try {
    ({ kind, id } = await req.json());
    const table = TABLES[kind];
    if (!table || !id) return new Response(JSON.stringify({ error: "bad_request" }), { status: 400 });

    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) {
      await log(kind, id, "not_configured", "RESEND_API_KEY is not set");
      return new Response(JSON.stringify({ error: "not_configured" }), { status: 200 });
    }

    const { data: row, error } = await supa.from(table).select("*").eq("id", id).single();
    if (error || !row) {
      await log(kind, id, "failed", "row not found");
      return new Response(JSON.stringify({ error: "not_found" }), { status: 200 });
    }

    // flood guard
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await supa.from("notification_log").select("id", { count: "exact", head: true })
      .eq("status", "sent").gte("created_at", since);
    if ((count ?? 0) >= MAX_PER_HOUR) {
      await log(kind, id, "suppressed", `more than ${MAX_PER_HOUR} alerts in the last hour`);
      return new Response(JSON.stringify({ suppressed: true }), { status: 200 });
    }

    const b = build(kind, row as Row);
    const text = b.fields.map(([k, v]) => `${k}: ${v}`).join("\n") + (b.footer ? `\n\n${b.footer}` : "");
    const html =
      `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">` +
      b.fields.map(([k, v]) =>
        `<tr><td style="padding:6px 14px 6px 0;color:#666;vertical-align:top;white-space:nowrap"><b>${esc(k)}</b></td>` +
        `<td style="padding:6px 0;white-space:pre-wrap">${esc(v)}</td></tr>`).join("") +
      `</table>` + (b.footer ? `<p style="color:#666;font-size:12px;margin-top:18px">${esc(b.footer)}</p>` : "");

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM, to: [TO], subject: b.subject.slice(0, 200), text, html,
        ...(b.replyTo && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.replyTo) ? { reply_to: b.replyTo } : {}),
      }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      await log(kind, id, "failed", `Resend ${res.status}: ${JSON.stringify(out)}`);
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }
    await log(kind, id, "sent", `resend id ${out?.id ?? ""}`);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  } catch (e) {
    try { await log(kind || "unknown", id || null, "failed", String(e)); } catch { /* ignore */ }
    return new Response(JSON.stringify({ ok: false }), { status: 200 });
  }
});
