// The endpoint for the "Report a mistake" and "Suggest an activity or source"
// forms: a Cloudflare Worker that turns each into a public GitHub issue labelled
// "report" or "suggestion", so the sender needs no account. Each is also labelled
// HOLD_LABEL. Setup and privacy notes: worker/README.md.
//
// The issue is public, so contact details never go in it. They are kept in the
// REPORT_CONTACTS KV namespace, under the reference the issue shows.
//
// The same Worker counts the page's events, at /count and /counts (count.mjs).
import { count, summary } from './count.mjs';

const LIMITS = { what: 2000, activity: 200, suggestion: 2000, where: 200, link: 500, contact: 200, body: 16000 };
// The options of .github/ISSUE_TEMPLATE/suggestion.yml.
const AUDIENCES = ['Babies and toddlers', 'Children', 'Teens', 'Adults', 'Seniors', 'Not sure'];
const CONTACT_DAYS = 90;
// Tori starts no agent on an issue with this label: the text is a stranger's.
const HOLD_LABEL = 'tori-hold';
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

// The last lines of every issue: it is unverified, and where the rest is kept.
function footer(form, reference, contact) {
  const lines = ['', '---', `Sent with the ${form} form on VancouverRec. It is unverified: check the publisher’s own page before changing anything.`];
  if (reference) lines.push(`${contact ? 'The sender left contact details' : 'Parts that looked like contact details were removed'}. Reference: \`${reference}\` (kept privately for ${CONTACT_DAYS} days).`);
  return lines;
}

const oneLine = (text) => text.replace(/\s+/g, ' ');

// The public issue. page is kept only as this site's address and the day shown.
export function issueFor({ what, activity, contact, page }, reference, origins) {
  const safeWhat = redact(what, contact);
  const safeActivity = oneLine(redact(activity, contact));
  const lines = ['**What is wrong**', '', fenced(safeWhat), '', '**Which activity**', '', fenced(safeActivity || 'Not given')];
  const url = URL.canParse(page) ? new URL(page) : null;
  // The URL parser leaves [ ] ( ) ! @ in a path, so only a plain one is printed:
  // this line is outside the code blocks.
  if (url && origins.includes(url.origin) && /^\/[\w./-]{0,100}$/.test(url.pathname)) {
    const day = url.searchParams.get('day');
    const query = /^\d{8}$/.test(day ?? '') ? `?day=${day}` : '';
    lines.push('', `Page: ${url.origin}${url.pathname}${query}`);
  }
  lines.push(...footer('Report a mistake', reference, contact));
  return {
    title: `Mistake: ${safeActivity.slice(0, 100) || 'this page'}`,
    body: lines.join('\n'),
    labels: ['report', HOLD_LABEL],
  };
}

// An address inside a link may have its @ written as %40.
const readable = (link) => link.replace(/%40/gi, '@');

export function suggestionFor({ suggestion, where, link, who, contact }, reference) {
  const safe = redact(suggestion, contact);
  const lines = [
    '**What is the activity or source?**', '', fenced(safe), '',
    '**Where is it?**', '', fenced(oneLine(redact(where, contact))), '',
    '**Link**', '', fenced(redact(readable(link), contact) || 'Not given'), '',
    '**Who is it for?**', '', who.join(', '),
    ...footer('Suggest an activity or source', reference, contact),
  ];
  return { title: `Suggestion: ${oneLine(safe).slice(0, 100)}`, body: lines.join('\n'), labels: ['suggestion', HOLD_LABEL] };
}

// What each form sends. The suggestion form has no "what", so a Worker that only
// knows reports refuses it instead of filing it as a mistake.
const KINDS = {
  report: { fields: ['what', 'activity'], extra: ['page'], required: ['what'], issue: issueFor },
  suggestion: { fields: ['suggestion', 'where', 'link'], extra: [], required: ['suggestion', 'where'], issue: suggestionFor },
};

const field = (value) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '');

async function passesTurnstile(token, ip, env) {
  if (!token) return false;
  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) form.set('remoteip', ip);
  const res = await fetch(SITEVERIFY, { method: 'POST', body: form });
  return res.ok && (await res.json()).success === true;
}

// Creates the issue and checks it is held: GitHub drops labels without an error
// when the token may not set them. An issue without the label is closed.
async function fileIssue(content, env) {
  const api = `https://api.github.com/repos/${env.GITHUB_REPO}/issues`;
  const send = (url, method, body) => fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'vancouverrec-report',
    },
    body: JSON.stringify(body),
  });
  const res = await send(api, 'POST', content);
  // Statuses only, here and below: a response or request can hold what was sent.
  if (!res.ok) {
    console.error(`GitHub answered ${res.status}`);
    return { filed: false, held: false };
  }
  const created = await res.json().catch(() => null);
  if (created?.labels?.some((label) => label.name === HOLD_LABEL)) return { filed: true, held: true };
  console.error(`The new issue ${created?.number ?? '(unknown)'} lacks ${HOLD_LABEL}`);
  if (created?.number) {
    const closed = await send(`${api}/${created.number}`, 'PATCH', { state: 'closed', state_reason: 'not_planned' });
    if (!closed.ok) console.error(`Closing it failed: GitHub answered ${closed.status}`);
  }
  return { filed: true, held: false };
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
  // The report form names no kind.
  const kind = data?.kind ?? 'report';
  if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) return reply(400, { ok: false, error: 'kind' });
  const { fields, extra, required, issue } = KINDS[kind];
  const sent = Object.fromEntries([...fields, ...extra, 'contact'].map((k) => [k, field(data?.[k])]));
  const missing = required.find((k) => !sent[k]);
  if (missing) return reply(400, { ok: false, error: missing });
  if (kind === 'suggestion') {
    // Only the listed options, so nothing typed reaches this line of the issue.
    sent.who = AUDIENCES.filter((a) => Array.isArray(data.who) && data.who.includes(a));
    if (!sent.who.length) return reply(400, { ok: false, error: 'who' });
  }
  if ([...fields, 'contact'].some((k) => sent[k].length > LIMITS[k])) return reply(413, { ok: false, error: 'too-long' });
  if (!(await passesTurnstile(field(data.token), request.headers.get('CF-Connecting-IP'), env))) return reply(403, { ok: false, error: 'spam-check' });

  // Keep the private part first, so a filed issue never points at nothing.
  const original = (k) => (k === 'link' ? readable(sent[k]) : sent[k]);
  const removed = fields.some((k) => redact(original(k), sent.contact) !== original(k));
  const reference = sent.contact || removed ? crypto.randomUUID() : '';
  if (reference) {
    const kept = { contact: sent.contact, ...(removed && Object.fromEntries(fields.map((k) => [k, sent[k]]))) };
    await env.REPORT_CONTACTS.put(reference, JSON.stringify(kept), { expirationTtl: CONTACT_DAYS * 86400 });
  }
  const { filed, held } = await fileIssue(issue(sent, reference, origins), env);
  // A closed issue still shows its reference, so only a refused one drops it.
  if (!filed && reference) await env.REPORT_CONTACTS.delete(reference);
  if (!held) return reply(502, { ok: false, error: 'github' });
  return reply(201, { ok: true });
}

export default {
  async fetch(request, env) {
    try {
      const { pathname } = new URL(request.url);
      if (pathname === '/count') return await count(request, env);
      if (pathname === '/counts') return await summary(request, env);
      return await handle(request, env);
    } catch (e) {
      console.error(e.name);
      // No CORS headers here: the page treats it as a failed send.
      return new Response(null, { status: 500 });
    }
  },
};
