// The "Report a mistake" endpoint: a Cloudflare Worker that turns the page's
// form into a public GitHub issue labelled "report", so the reporter needs no
// account. Setup and privacy notes: worker/README.md.
//
// The issue is public, so contact details never go in it. They are kept in the
// REPORT_CONTACTS KV namespace, under the reference the issue shows.

const LIMITS = { what: 2000, activity: 200, contact: 200, body: 16000 };
const CONTACT_DAYS = 90;
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

// \p{Nd} also catches Persian and full-width digits. The part before the @ is
// capped at an address's 64 characters: unbounded, a long run of unspaced text
// (Chinese) takes quadratic time, more than a Worker's CPU limit allows.
const EMAIL_RE = /[\p{L}\p{N}._%+-]{1,64}\s?[@＠]\s?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
// Numbers written with a country code, or in the North American forms.
const PHONE_RE = /\+\p{Nd}[\p{Nd}\s().\p{Pd}]{6,}\p{Nd}|(?<!\p{Nd})(?:(?:1[\s.\p{Pd}]?)?(?:\(\p{Nd}{3}\)|\p{Nd}{3})(?:\s?[.\p{Pd}]\s?|\s)?)?\p{Nd}{3}(?:\s?[.\p{Pd}]\s?|\s)?\p{Nd}{4}(?!\p{Nd})/gu;

// Removes email addresses, phone numbers and the contact the reporter gave.
export function redact(text, contact = '') {
  let out = String(text);
  if (contact.length > 2) out = out.replaceAll(contact, '[removed]');
  return out.replace(EMAIL_RE, '[removed]').replace(PHONE_RE, '[removed]');
}

// Visitor text goes in a code block: no @mentions, links, images or HTML.
function fenced(text) {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

// The public issue. page is kept only as this site's address and the day shown.
export function issueFor({ what, activity, contact, page }, reference, origins) {
  const safeWhat = redact(what, contact);
  const safeActivity = redact(activity, contact).replace(/\s+/g, ' ');
  const lines = ['**What is wrong**', '', fenced(safeWhat), '', '**Which activity**', '', fenced(safeActivity || 'Not given')];
  const url = URL.canParse(page) ? new URL(page) : null;
  // The URL parser leaves [ ] ( ) ! @ in a path, so only a plain one is printed:
  // this line is outside the code blocks.
  if (url && origins.includes(url.origin) && /^\/[\w./-]{0,100}$/.test(url.pathname)) {
    const day = url.searchParams.get('day');
    const query = /^\d{8}$/.test(day ?? '') ? `?day=${day}` : '';
    lines.push('', `Page: ${url.origin}${url.pathname}${query}`);
  }
  lines.push('', '---', 'Sent with the form on VancouverRec. It is unverified: check the publisher’s own page before changing anything.');
  if (reference) lines.push(`${contact ? 'The reporter left contact details' : 'Parts that looked like contact details were removed'}. Reference: \`${reference}\` (kept privately for ${CONTACT_DAYS} days).`);
  return {
    title: `Mistake: ${safeActivity.slice(0, 100) || 'this page'}`,
    body: lines.join('\n'),
    labels: ['report'],
  };
}

const field = (value) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '');

async function passesTurnstile(token, ip, env) {
  if (!token) return false;
  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) form.set('remoteip', ip);
  const res = await fetch(SITEVERIFY, { method: 'POST', body: form });
  return res.ok && (await res.json()).success === true;
}

export async function handle(request, env) {
  const origins = String(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get('Origin') ?? '';
  const allowed = origins.includes(origin);
  const reply = (status, data) => new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      Vary: 'Origin',
      ...(allowed && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' }),
    },
  });
  if (!allowed) return reply(403, { ok: false, error: 'origin' });
  if (request.method === 'OPTIONS') return reply(204, null);
  if (request.method !== 'POST') return reply(405, { ok: false, error: 'method' });
  if (!env.TURNSTILE_SECRET || !env.GITHUB_TOKEN || !env.GITHUB_REPO || !env.REPORT_CONTACTS) return reply(500, { ok: false, error: 'setup' });

  const raw = await request.text();
  if (raw.length > LIMITS.body) return reply(413, { ok: false, error: 'too-long' });
  let data;
  try { data = JSON.parse(raw); } catch { return reply(400, { ok: false, error: 'invalid' }); }
  // Honeypot: people never see this field. Tell the bot it worked.
  if (field(data?.website)) return reply(200, { ok: true });
  const report = { what: field(data?.what), activity: field(data?.activity), contact: field(data?.contact), page: field(data?.page) };
  if (!report.what) return reply(400, { ok: false, error: 'what' });
  if (['what', 'activity', 'contact'].some((k) => report[k].length > LIMITS[k])) return reply(413, { ok: false, error: 'too-long' });
  if (!(await passesTurnstile(field(data.token), request.headers.get('CF-Connecting-IP'), env))) return reply(403, { ok: false, error: 'spam-check' });

  // Keep the private part first, so a filed issue never points at nothing.
  const removed = ['what', 'activity'].some((k) => redact(report[k], report.contact) !== report[k]);
  const reference = report.contact || removed ? crypto.randomUUID() : '';
  if (reference) {
    const kept = { contact: report.contact, ...(removed && { what: report.what, activity: report.activity }) };
    await env.REPORT_CONTACTS.put(reference, JSON.stringify(kept), { expirationTtl: CONTACT_DAYS * 86400 });
  }
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'vancouverrec-report',
    },
    body: JSON.stringify(issueFor(report, reference, origins)),
  });
  if (!res.ok) {
    // The status only: the response and the request can hold the report.
    console.error(`GitHub answered ${res.status}`);
    if (reference) await env.REPORT_CONTACTS.delete(reference);
    return reply(502, { ok: false, error: 'github' });
  }
  return reply(201, { ok: true });
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      console.error(e.name);
      // No CORS headers here: the page treats it as a failed send.
      return new Response(null, { status: 500 });
    }
  },
};
