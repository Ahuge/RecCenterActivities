// The move from the site's earlier name: saved picks and settings go from the
// old storage keys to the new ones. The build inlines this file into the page
// and into the page left at the old address (stripping the exports), so keep
// it dependency-free.

// Each is stored as `ppgt-<name>` before the move and `vancouverrec-<name>` after.
export const MOVED_KEYS = ['picks-v1', 'filters-v1', 'area-v1', 'lang-v1', 'text-v1', 'install-dismissed', 'follows-v1'];
export const HANDOFF = '#moved=';
// What has been taken over, so that a pick removed (or a setting cleared) since
// the move does not come back from the old copy.
const TAKEN_KEY = 'vancouverrec-moved-v1';

const parsed = (json, fallback) => {
  try { return JSON.parse(json) ?? fallback; } catch (_e) { return fallback; }
};

export function oldValues(storage) {
  const out = {};
  for (const name of MOVED_KEYS) {
    const value = storage.getItem(`ppgt-${name}`);
    if (value !== null) out[name] = value;
  }
  return out;
}

/* What to carry to another origin: what is saved now, after taking over the
   earlier keys. If that cannot be written, the earlier values as they are. */
function savedValues(storage) {
  try { takeSaved(storage); } catch (_e) { return oldValues(storage); }
  const out = {};
  for (const name of MOVED_KEYS) {
    const value = storage.getItem(`vancouverrec-${name}`);
    if (value !== null) out[name] = value;
  }
  return out;
}

/* Where the old address sends a visitor: the same query and fragment at the new
   one. Storage belongs to an origin, so when the new address is on another one
   the saved values travel in the fragment, which is never sent to a server. A
   link that already has a fragment keeps it; the values go on a later visit. */
export function forwardAddress(newUrl, { origin, search, hash }, storage) {
  let fragment = hash;
  if (!fragment && new URL(newUrl).origin !== origin) {
    let values = {};
    try { values = savedValues(storage); } catch (_e) {}
    if (Object.keys(values).length) fragment = HANDOFF + encodeURIComponent(JSON.stringify(values));
  }
  return `${newUrl}${search}${fragment}`;
}

/* The fragment, when the old address sent the visitor here, else ''. Anyone can
   write a link with a handoff fragment, and it must not put made-up activities
   in a plan. Only the host is compared: the old page may be on http. */
export function handoffFrom(oldUrl, referrer, hash) {
  try { return new URL(referrer).hostname === new URL(oldUrl).hostname ? hash : ''; } catch (_e) { return ''; }
}

/* Take over old values from this origin's storage and from a handoff fragment.
   Old keys are left as they are, and nothing already saved is overwritten. */
export function takeSaved(storage, hash = '') {
  const sent = hash.startsWith(HANDOFF) ? parsed(decodeSafe(hash.slice(HANDOFF.length)), {}) : {};
  const taken = parsed(storage.getItem(TAKEN_KEY), {});
  const keys = new Set(taken.keys), picks = new Set(taken.picks);
  const before = keys.size + picks.size;
  for (const values of [oldValues(storage), sent]) {
    for (const name of MOVED_KEYS) {
      const value = values[name];
      if (typeof value !== 'string') continue;
      if (name === 'picks-v1') takePicks(storage, parsed(value, []), picks);
      else if (!keys.has(name)) {
        if (storage.getItem(`vancouverrec-${name}`) === null) storage.setItem(`vancouverrec-${name}`, value);
        keys.add(name);
      }
    }
  }
  if (keys.size + picks.size > before) storage.setItem(TAKEN_KEY, JSON.stringify({ keys: [...keys], picks: [...picks] }));
}

function decodeSafe(text) {
  try { return decodeURIComponent(text); } catch (_e) { return ''; }
}

function takePicks(storage, old, taken) {
  const saved = storage.getItem('vancouverrec-picks-v1');
  const mine = saved === null ? [] : parsed(saved, null);
  // A list that cannot be read is left for the page to report.
  if (!Array.isArray(mine) || !Array.isArray(old)) return;
  const id = (p) => `${p?.id}|${p?.dateStr}`;
  const have = new Set(mine.map(id));
  const fresh = old.filter((p) => typeof p?.id === 'string' && !taken.has(id(p)));
  const added = fresh.filter((p) => !have.has(id(p)));
  // Saved before it is marked as taken, so a failed write is tried again.
  if (added.length) storage.setItem('vancouverrec-picks-v1', JSON.stringify([...mine, ...added]));
  for (const p of fresh) taken.add(id(p));
}
