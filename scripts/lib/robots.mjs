// Pure robots.txt reading: which rules apply to this scraper, its crawl
// delay, and whether a path is disallowed. No I/O.

// The rules of every group naming `agent`, or else of every `*` group (some
// hosts publish more than one). Crawl-delay is in seconds, 0 when not asked.
export function parseRobots(text, agent) {
  const groups = [];
  let group = null;
  let namingAgents = false;
  for (const line of text.split(/\r?\n|\r/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2];
    if (key === 'user-agent') {
      if (!namingAgents) {
        group = { agents: [], rules: [], crawlDelay: 0 };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
      namingAgents = true;
    } else if (key === 'allow' || key === 'disallow' || key === 'crawl-delay') {
      namingAgents = false;
      if (!group) continue;
      if (key === 'crawl-delay') group.crawlDelay = Math.max(group.crawlDelay, Number(value) || 0);
      else if (value) group.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const named = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
  const mine = named.length ? named : groups.filter((g) => g.agents.includes('*'));
  return {
    crawlDelay: Math.max(0, ...mine.map((g) => g.crawlDelay)),
    rules: mine.flatMap((g) => g.rules),
  };
}

function matches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
}

// The longest matching rule wins, and Allow wins a tie (RFC 9309).
export function isDisallowed({ rules }, path) {
  let best = null;
  for (const r of rules) {
    if (!matches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best !== null && !best.allow;
}
