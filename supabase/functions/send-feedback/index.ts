// =====================================================================
//  send-feedback  -  the Supabase Edge Function behind every "Send feedback" form
// ---------------------------------------------------------------------
//  The home page (index.html) and World of Theaya's start menu send bug reports, problems and ideas here
//  through MALOnline's feedback module (male/onlineServices.js: online.feedback.send). For each report it:
//    1. checks it again (the same limits as the feedback table in male/onlineFeedback.sql),
//    2. works out who sent it: a signed-in account (from its token) or a guest,
//    3. refuses a sender who sent too many lately (per account, or per network address for guests) and
//       stops everything past a total per hour, so nobody can flood the mailbox,
//    4. stores it in public.feedback,
//    5. emails it to FEEDBACK_TO (malenginegames@gmail.com), with Reply-To set to the sender's address when they
//       gave one, so answering is just "Reply".
//  A report that's stored but couldn't be emailed still counts as sent: its row keeps email_error, and the answer
//  says { emailed: false }.
//
//  ---- Setting it up (once) ----------------------------------------
//  1. Run male/onlineFeedback.sql in the SQL Editor (the table).
//  2. Deploy this file as the function "send-feedback", with JWT verification OFF. The pages use the publishable
//     key, which isn't a JWT, so Supabase's own check would turn every guest away; this function reads a
//     signed-in player's token itself.
//       Dashboard: Edge Functions > Deploy a new function > Via Editor. Name it send-feedback, paste this file,
//                  deploy, then in the function's Details turn JWT verification off and save.
//       or the CLI: supabase functions deploy send-feedback --no-verify-jwt
//  3. Edge Functions > Secrets: how it sends the email. One of:
//       Gmail (the account Supabase Auth's custom SMTP already sends from):
//         SMTP_USER = malenginegames@gmail.com
//         SMTP_PASS = a Gmail app password (Google Account > Security > 2-Step Verification > App passwords),
//                     the same one Auth's SMTP settings use
//         SMTP_HOST / SMTP_PORT default to smtp.gmail.com / 465 (Edge Functions can't use ports 25 and 587).
//       or Resend:
//         RESEND_API_KEY = re_...
//         FEEDBACK_FROM  defaults to "MAL Engine feedback <onboarding@resend.dev>", which Resend only delivers to
//                        the Resend account's own address: sign up to Resend with FEEDBACK_TO, or verify a domain.
//     Optional: FEEDBACK_TO (default malenginegames@gmail.com).
//     SUPABASE_URL and the service key are given to every function by Supabase.
//  Without mail settings, reports are still stored (email_error says why none was sent).
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6';

const TO = Deno.env.get('FEEDBACK_TO') || 'malenginegames@gmail.com';

// the same rules as the feedback table's CHECKs (male/onlineFeedback.sql) and MALOnline's LIMITS
const KINDS: Record<string, string> = { bug: 'Bug report', problem: 'Problem', idea: 'Idea', other: 'Feedback' };
const ABOUT: Record<string, string> = { world_of_theaya: 'World of Theaya', shooter_demo: 'Shooter Demo', engine: 'the MAL Engine / website' };
const LIMITS = { min: 10, message: 5000, email: 254, context: 4000 };
const ABOUT_ID = /^[a-z0-9_]{2,64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// how many reports are taken: per sender (an account, or a guest's network address), and from everyone together
const RATE = { perSender: 5, senderMinutes: 10, total: 60, totalMinutes: 60 };

// ---- answers --------------------------------------------------------

function corsHeaders(req: Request): Record<string, string> {
    return {
        'Access-Control-Allow-Origin': '*',   // the games also run from file:// (origin "null") and from copies on other sites
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers') || 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Max-Age': '86400',
    };
}
function answer(req: Request, status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } });
}
/** A refusal: `error` is the onlineError code the page shows (feedbackErrorCode in male/onlineServices.js). */
function refuse(req: Request, status: number, error: string, message: string): Response {
    return answer(req, status, { error, message });
}

// ---- helpers ----------------------------------------------------------

/** The service key: the legacy service_role key, else the first of the new secret keys. */
function serviceKey(): string {
    const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (legacy) return legacy;
    try {
        const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
        return keys.default || Object.values(keys)[0] || '';
    } catch { return ''; }
}

async function sha256(text: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A table or column the function needs is missing: male/onlineFeedback.sql hasn't been run. */
function missingTable(error: { code?: string } | null): boolean {
    return !!error && ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(String(error.code));
}

type DbError = { code?: string; message?: string; details?: string; hint?: string } | null;

/** The answer for a failed query on the feedback table, saying why (also in the function's Logs). */
function dbFailed(req: Request, what: string, error: DbError, status: number): Response {
    console.error(`send-feedback: ${what} failed (HTTP ${status})`, error);
    if (missingTable(error) || status === 404) return refuse(req, 503, 'not_set_up', 'Run male/onlineFeedback.sql in the SQL Editor');
    const code = String(error?.code || '');
    const why = `${what} failed (HTTP ${status}${code ? ', ' + code : ''}${error?.message ? ': ' + error.message : ''})`;
    if (code === '42501' || status === 403)   // the service role has no rights on the table
        return refuse(req, 500, 'server', `${why}. Run male/onlineFeedback.sql again: it gives service_role access to the feedback table`);
    if (status === 401)   // the key the function got isn't accepted
        return refuse(req, 500, 'server', `${why}. The function's service key was refused (SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEYS)`);
    return refuse(req, 500, 'server', why);
}

/** One line for a mail header: no line breaks or control characters. */
function oneLine(text: string, max: number): string {
    const s = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

// ---- the email ----------------------------------------------------------

type Report = { kind: string; about: string; message: string; email: string; context: Record<string, unknown> };
type Sender = { id: string; username: string | null; displayName: string | null; role: string | null } | null;

function letter(id: number, r: Report, who: Sender): { subject: string; text: string } {
    const about = ABOUT[r.about] || r.about;
    const name = who ? (who.username ? '@' + who.username : 'an account') : 'a guest';
    const subject = oneLine(`[MAL ${KINDS[r.kind]}] ${about}: ${r.message}`, 110);
    const from = who
        ? `${who.displayName || who.username || 'No screen name'} (${name}${who.role && who.role !== 'user' ? ', ' + who.role : ''}), account ${who.id}`
        : 'a guest (not signed in)';
    const lines = [
        `${KINDS[r.kind]} about ${about}, from ${name}  (report #${id})`,
        '',
        r.message,
        '',
        '----------------------------------------',
        `From:      ${from}`,
        `Reply to:  ${r.email || 'no address given'}`,
        `Sent:      ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC`,
    ];
    for (const [k, v] of Object.entries(r.context)) {
        lines.push(`${(k + ':').padEnd(10)} ${typeof v === 'string' ? v : JSON.stringify(v)}`);
    }
    return { subject, text: lines.join('\n') };
}

/** Sends the email with Resend (RESEND_API_KEY) or SMTP (SMTP_USER / SMTP_PASS). false: no mail settings. */
async function sendMail(mail: { subject: string; text: string; replyTo: string }): Promise<boolean> {
    const resendKey = Deno.env.get('RESEND_API_KEY');
    if (resendKey) {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: Deno.env.get('FEEDBACK_FROM') || 'MAL Engine feedback <onboarding@resend.dev>',
                to: [TO], subject: mail.subject, text: mail.text,
                ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
            }),
            signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
        return true;
    }
    const user = Deno.env.get('SMTP_USER'), pass = Deno.env.get('SMTP_PASS');
    if (!user || !pass) return false;
    const port = Number(Deno.env.get('SMTP_PORT') || 465);
    const transport = nodemailer.createTransport({
        host: Deno.env.get('SMTP_HOST') || 'smtp.gmail.com', port, secure: port === 465, auth: { user, pass },
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    });
    await transport.sendMail({
        from: Deno.env.get('FEEDBACK_FROM') || `MAL Engine feedback <${user}>`,   // Gmail only sends from its own address
        to: TO, subject: mail.subject, text: mail.text, replyTo: mail.replyTo || undefined,
    });
    return true;
}

// ---- the function ---------------------------------------------------------

Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
    if (req.method !== 'POST') return refuse(req, 405, 'invalid_input', 'Send the report with POST');

    // 1. the report
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return refuse(req, 400, 'invalid_input', 'The report must be JSON'); }
    if (!body || typeof body !== 'object') return refuse(req, 400, 'invalid_input', 'The report must be a JSON object');
    const kind = String(body.kind ?? '');
    if (!(kind in KINDS)) return refuse(req, 400, 'invalid_input', 'Unknown kind of feedback');
    const about = String(body.about ?? '');
    if (!ABOUT_ID.test(about)) return refuse(req, 400, 'invalid_input', 'What the feedback is about is not valid');
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (message.length < LIMITS.min) return refuse(req, 400, 'invalid_input', `The message is too short (at least ${LIMITS.min} characters)`);
    if (message.length > LIMITS.message) return refuse(req, 413, 'too_big', `The message is longer than ${LIMITS.message} characters`);
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (email && (email.length > LIMITS.email || !EMAIL.test(email))) return refuse(req, 400, 'invalid_input', 'That email address is not valid');
    const raw = body.context;
    const context = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    if (JSON.stringify(context).length > LIMITS.context) return refuse(req, 413, 'too_big', 'The report\'s details are too big');
    const report: Report = { kind, about, message, email, context };

    const url = Deno.env.get('SUPABASE_URL'), key = serviceKey();
    if (!url || !key) return refuse(req, 500, 'server', 'The function has no SUPABASE_URL or service key');
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

    // 2. who sent it: a signed-in player's token (a guest's request carries the publishable key, which isn't a JWT)
    let who: Sender = null;
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (token.split('.').length === 3) {
        const { data } = await db.auth.getUser(token);
        if (data && data.user) {
            const { data: p, error } = await db.from('profiles').select('username, display_name, role').eq('id', data.user.id).maybeSingle();
            if (error) console.error('send-feedback: could not read the profile of the sender (run male/onlineFeedback.sql again)', error);
            who = { id: data.user.id, username: p?.username ?? null, displayName: p?.display_name ?? null, role: p?.role ?? null };
        }
    }

    // 3. too many lately? (a guest is told apart by a keyed hash of their network address, never the address itself)
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || '';
    const ipHash = ip ? await sha256(key + '|' + ip) : null;
    // (a GET with limit 1, not a HEAD: a HEAD's error comes back without its body, so it couldn't say what went wrong)
    const recent = (minutes: number) => db.from('feedback').select('id', { count: 'exact' })
        .gte('created_at', new Date(Date.now() - minutes * 60000).toISOString()).limit(1);
    const all = await recent(RATE.totalMinutes);
    if (all.error) return dbFailed(req, 'Checking recent reports', all.error, all.status);
    if ((all.count ?? 0) >= RATE.total) return refuse(req, 429, 'rate_limited', 'Too many reports lately: try again later');
    if (who || ipHash) {
        const mine = await (who ? recent(RATE.senderMinutes).eq('user_id', who.id) : recent(RATE.senderMinutes).eq('ip_hash', ipHash as string));
        if (!mine.error && (mine.count ?? 0) >= RATE.perSender)
            return refuse(req, 429, 'rate_limited', `You sent ${RATE.perSender} reports in the last ${RATE.senderMinutes} minutes: try again in a few minutes`);
    }

    // 4. store it
    const stored = await db.from('feedback').insert({
        user_id: who ? who.id : null, username: who ? who.username : null, reply_to: email || null,
        kind, about, message, context, ip_hash: ipHash,
    }).select('id').single();
    if (stored.error || !stored.data) return dbFailed(req, 'Storing the report', stored.error, stored.status);
    const id = stored.data.id as number;

    // 5. email it
    let emailed = false, emailError: string | null = null;
    try {
        emailed = await sendMail({ ...letter(id, report, who), replyTo: email });
        if (!emailed) emailError = 'No mail settings: set the SMTP_USER and SMTP_PASS secrets (or RESEND_API_KEY)';
    } catch (e) {
        emailError = String((e as Error)?.message || e).slice(0, 500);
        console.error('send-feedback: the email failed', e);
    }
    await db.from('feedback').update(emailed ? { emailed_at: new Date().toISOString() } : { email_error: emailError }).eq('id', id);

    return answer(req, 200, { ok: true, id, emailed });
});
