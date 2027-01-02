/* Weekly gym sessions. Optional per-date fields, verified in NVRC PerfectMind
   Dec 6, 2026 – Jan 10, 2027 (checked Dec 6, 2026):
   skip: dates the session does NOT run; only: the ONLY dates it runs;
   endOverrides: a different end time on a given date. */
const SESSIONS = /*__SESSIONS__*/[];
/* Dates the live source calendars do NOT list, even though a standing weekly
   rule below would show a session — written daily by scripts/scrape.mjs
   (data/rule-exceptions.json). Keyed by program: pancakes, learningTogether,
   babyBasics, babyStorytime. */
const RULE_EXCEPTIONS = /*__RULE_EXCEPTIONS__*/{};
/* Date the data was last checked, injected by the build (data/events.json). */
const DATA_UPDATED = "__UPDATED__";
/*__I18N__*/
/*__CALENDAR__*/
/*__FRESHNESS__*/
/*__NOW_NEXT__*/
/*__TABS__*/
/*__SEASONS_LIB__*/
/* School breaks and holidays (data/seasons.json), and the dated sentences
   about sources (data/dated-notes.json). No date is written into the page. */
const SEASONS = /*__SEASONS__*/{ periods: [] };
const DATED_NOTES = /*__DATED_NOTES__*/{ notes: [] };
/* Per-source check dates (data/source-checks.json) and published closures
   and cancellations (data/notices.json). */
const SOURCE_STATUS = /*__SOURCE_STATUS__*/{};
const NOTICES = /*__NOTICES__*/[];
function freshnessOf(ev){ return freshness(ev, SOURCE_STATUS, dateStrOf(new Date())); }
function stateHTML(ev){ return ev.state ? `<span class="state-tag">${escapeHtml(stateLabel(ev.state))}</span>` : ""; }
/* Words published by a provider: English, whatever the page's language. */
function published(s){ return `<bdi lang="en">${escapeHtml(s)}</bdi>`; }
function kindLabel(kind){
  const key=`kind.${slugify(kind||"")}`, text=tr(key);
  return text===key ? published(kind) : escapeHtml(text);
}
/* A rule's own time wording is shown as published. */
/* A camp, live or picked, leads with its date range. */
function campDates(ev){
  const dates=ev.dates || (ev.endDate ? [ev.dateStr, ev.endDate] : null);
  return dates ? `${dateRange(dates)} · ` : "";
}
function timeText(ev){ return ev.unclearTimes || !ev.start || !ev.end ? (ev.timeLabel||"") : campDates(ev)+fmtRange(ev); }
function timeHTML(ev){ return ev.unclearTimes || !ev.start || !ev.end ? published(ev.timeLabel||"") : escapeHtml(campDates(ev)+fmtRange(ev)); }
/* The no-account report form (data/site.json "report"); off until both are set. */
const REPORT_CONFIG = /*__REPORT__*/{ endpoint: '', turnstileSiteKey: '' };
const reportForm = !!(REPORT_CONFIG.endpoint && REPORT_CONFIG.turnstileSiteKey);
function reportHTML(ev){
  if(reportForm){
    // ISO date and 24-hour times: whoever fixes it reads the same in any language.
    const when=ev.unclearTimes || !ev.start || !ev.end ? ev.timeLabel : `${ev.start}–${ev.end}`;
    const activity=[ev.title, ev.dateStr, when, ev.venue].filter(Boolean).join(', ').slice(0,200);
    return `<button type="button" class="report-link" aria-haspopup="dialog" data-report="${escapeHtml(activity)}" data-report-url="${escapeHtml(reportUrl(ev, dayUrl(ev.dateStr)))}" data-report-page="${escapeHtml(dayUrl(ev.dateStr))}" aria-label="${escapeHtml(tr('report.label',{title:ev.title, time:timeText(ev)}))}">${tr('report.link')}</button>`;
  }
  return `<a class="report-link" href="${escapeHtml(reportUrl(ev, dayUrl(ev.dateStr)))}" target="_blank" rel="noopener" aria-label="${escapeHtml(tr('report.label',{title:ev.title, time:timeText(ev)}))}">${tr('report.link')}</a>`;
}
/* Sources that could not be read, or have not been for several days. */
function renderSourceStatus(){
  const el=document.getElementById("sourceStatus"); if(!el) return;
  const today=dateStrOf(new Date());
  const bad=Object.keys(SOURCE_STATUS).map(id=>{
    const rec=SOURCE_STATUS[id];
    const f=freshness({sourceId:id, auto:!!(rec.lastVerified || rec.noDates), dateStr:today}, SOURCE_STATUS, today);
    // 2026-12-27 was a Sunday, so day 0 of that week.
    const name=rec.centre ? escapeHtml(tr('status.playtime',{centre:rec.centre, day:fmtDate(new Date(2026,11,27+rec.day),'weekdayShort'), time:fmtTime(rec.start)})) : published(rec.name);
    return f.warn ? `<li><strong>${name}</strong>: ${escapeHtml(f.text)}</li>` : "";
  }).join("");
  el.classList.toggle("hidden", !bad);
  // One line until opened, so a long list does not push the calendar away.
  const open = el.querySelector?.("details[open]") ? " open" : "";
  el.innerHTML = bad ? `<details${open}><summary>${tr('status.heading')}</summary><p>${tr('status.advice')}</p><ul>${bad}</ul></details>` : "";
}
/* Published accessibility details per venue (data/venues.json). */
const VENUES = /*__VENUES__*/{ checked: "", sources: {}, general: { support: [], programs: [] }, venues: [] };
/*__VENUES_LIB__*/
/* Source pages behind each day-view item's title link. Gym sessions link to
   NVRC's own program page for that exact session where NVRC publishes one;
   the rest link to the North Shore toddler listings page, which lists every
   one of these sessions by centre, day and time. */
const GYM_URLS = /*__GYM_URLS__*/{};
const GYM_FALLBACK_URL="https://momiga.com/toddler-activities-north-vancouver/";
const SWIM_URL="https://www.nvrc.ca/drop-in-schedules?activity=512&location=All&service=All";
// Event fields come from scraped data and from imported pick files, so
// nothing dynamic goes into innerHTML or an href unescaped. Translated strings
// (site/i18n) and ageHint() are author-written and stay as they are.
function escapeHtml(s){ return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); }
function safeUrl(u){
  if(!u || typeof u!=="string") return "";
  try{ const p=new URL(u); return (p.protocol==="http:"||p.protocol==="https:") ? u : ""; }
  catch{ return ""; }
}

/* NVRC day camps and youth centre drop-ins (data/camps.json). */
const CAMPS = /*__CAMPS__*/{ registration: null, camps: [], teen: [] };
/*__CAMPS_LIB__*/
/*__AGES__*/
/*__PICKS__*/
/*__ICS__*/
/*__FILTERS__*/
/*__TYPES__*/
/*__SHARE__*/
/*__FOLLOW__*/
/*__STATS__*/
/* ===== USAGE COUNTS =====
   Cloudflare Web Analytics: page views only, as it has no custom events. Its
   beacon is not loaded without a token in data/site.json, from a local preview,
   or when the browser asks not to be tracked. It reports the address without
   the query or fragment, so filters, tabs and shared plans are not in it. */
const ANALYTICS_TOKEN = /*__ANALYTICS_TOKEN__*/"";
// Not from a local preview, nor when the browser asks not to be tracked.
function countingAllowed(){
  const local = !location.protocol.startsWith('http') || ["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  // Do Not Track, and its successor Global Privacy Control.
  const refused = navigator.globalPrivacyControl === true || [navigator.doNotTrack, navigator.msDoNotTrack, window.doNotTrack].some(v=>v==='1' || v==='yes');
  return !local && !refused;
}
(function loadAnalytics(){
  if(!ANALYTICS_TOKEN || !countingAllowed()) return;
  const beacon = document.createElement('script');
  beacon.defer = true;
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  // Single-page tracking is off: tabs differ only by fragment, which the beacon
  // drops, so each tab change would count as one more view of the same page.
  beacon.setAttribute('data-cf-beacon', JSON.stringify({ token: ANALYTICS_TOKEN, spa: false }));
  document.body.appendChild(beacon);
})();
/* ===== END USAGE COUNTS ===== */
/* ===== EVENT COUNTS =====
   Filters, tabs, language, saves and bookings (scripts/stats.mjs), as totals in
   our own Worker (worker/count.mjs). Off without an address in data/site.json.
   Names are queued and sent together as the page is hidden, so one visit costs the
   counter one write. A count that fails must never disturb the page. */
const COUNTER_URL = /*__COUNTER_URL__*/"";
const countingEvents = !!COUNTER_URL && countingAllowed();
const countQueue = [];
function count(...names){ if(countingEvents) countQueue.push(...names); }
function countActivity(action, activity){ count(...activityEvents(action, activity)); }
function sendCounts(){
  if(!countQueue.length) return;
  // The counter takes 50 names at a time (worker/count.mjs).
  const body = JSON.stringify(countQueue.splice(0).slice(0, 50));
  try { navigator.sendBeacon(COUNTER_URL, body); } catch (_e) {}
}
if(countingEvents){
  document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='hidden') sendCounts(); });
  window.addEventListener('pagehide', sendCounts);
}
/* ===== END EVENT COUNTS ===== */
/* How to join: price, drop-in or registration, booking (data/join.json). */
const JOIN_DATA = /*__JOIN__*/{ offers: {}, match: [], assistance: {} };
// "Near me" state (see NEAR ME below); declared here for the first render.
let here = null;
let nearMeState = 'off'; // off | asking | on | failed
// Each filter holds the values chosen; none chosen shows everything.
let activeAges = []; // keys of AGE_GROUPS
let withAdultOnly = false;
let activeTypes = []; // of ACTIVITY_TYPES
function ageFilterMatch(item){ return ageMatches(item, activeAges, withAdultOnly); }
const ageNames = () => activeAges.map(a=>tr(`age.${a}`)).join(', ');
function ageHint(){
  const only = activeAges.length===1 && ["adult","senior"].includes(activeAges[0]) ? activeAges[0] : "";
  const who = !activeAges.length ? tr('age.all') : only ? tr(`age.who.${only}`) : tr('age.who.group',{label:ageNames()});
  return tr('age.showing',{who, adult:withAdultOnly ? tr('age.adultOnly') : ""});
}
let activeSources = []; // of SOURCE_IDS
/*__AREAS__*/
/* Providers (scripts/providers/) and areas (data/site.json), injected by the build. */
const SOURCE_IDS = /*__PROVIDERS__*/[]; // the providers with a filter chip
const AREAS = /*__SITE_AREAS__*/[];
const HOME_AREA = /*__HOME_AREA__*/"";
const AREA_KEY = "vancouverrec-area-v1";
function sourceLabel(id){ return SOURCE_IDS.includes(id) ? tr(`source.${id}`) : ""; }
// The remembered areas; a link's own choice wins over them.
let storedAreas = [];
try { storedAreas = (localStorage.getItem(AREA_KEY) || "").split(",").filter(a=>a && a!=="all"); } catch (_e) {}
let activeAreas = storedAreas;
// The areas with something still to come; the filter needs two to be worth showing.
let shownAreas = [];
// The choice in force: a remembered area with nothing in it shows everything.
function currentAreas(){ return shownAreas.length>1 ? shownAreas.map(a=>a.id).filter(id=>activeAreas.includes(id)) : []; }
function areaFilterMatch(item){ return areaMatches(item, currentAreas(), VENUES.venues); }
function areaNames(){ return currentAreas().map(id=>shownAreas.find(a=>a.id===id).name).join(', '); }
function optionHTML(filter, value, text){ return `<label class="dd-option"><input type="checkbox" data-filter="${filter}" value="${escapeHtml(String(value))}"><span>${text}</span></label>`; }
function renderAreaFilter(){
  const box=document.getElementById("areaOptions"); if(!box) return;
  const today=dateStrOf(new Date());
  shownAreas=areasWithActivities(currentActivities({sessions:SESSIONS, swimSessions:SWIM_SESSIONS, specialEvents:SPECIAL_EVENTS, standingRules:STANDING_RULES, holidays:HIGHLIGHTS.holidays, signups:HIGHLIGHTS.signups, camps:CAMPS.camps, teen:CAMPS.teen, lessons:CAMPS.lessons, fitness:CAMPS.fitness}, today), VENUES.venues, AREAS);
  // Rebuilt only when the areas change, so a checkbox keeps its focus.
  const key=[lang, ...shownAreas.map(a=>a.id)].join(" ");
  if(box.dataset.shown!==key){
    box.dataset.shown=key;
    box.innerHTML=shownAreas.map(a=>optionHTML('area', a.id, published(a.name))).join("");
  }
}
// Day, time, free, drop-in and indoor/outdoor (scripts/filters.mjs).
let extra = NO_EXTRA_FILTERS;
const FILTERS_KEY = "vancouverrec-filters-v1";
const currentFilters = () => ({age:activeAges, type:activeTypes, adult:withAdultOnly, source:activeSources, ...extra});
function useFilters({age, type, adult, source, area=storedAreas, ...rest}){ activeAges=age; activeTypes=type; withAdultOnly=adult; activeSources=source; activeAreas=area; extra=rest; }
// Keep the address bar in step, so a reload does not bring back old filters.
function syncFiltersInUrl(){
  const area = activeAreas.length ? activeAreas : storedAreas.length ? "all" : "";
  try { history.replaceState(null, '', withFilters(location.href, {...currentFilters(), area})); } catch (_e) {}
}
// The filters as last counted, so only what a visitor chooses is counted.
let countedFilters;
const filtersToCount = () => ({...currentFilters(), area:activeAreas});
function filtersChanged(){
  const chosenNow=filtersToCount();
  count(...filterEvents(countedFilters, chosenNow));
  countedFilters=chosenNow;
  try { localStorage.setItem(FILTERS_KEY, new URL(viewLink('http://x/', currentFilters())).search); } catch (_e) {}
  syncFiltersInUrl();
  render();
}
// A shared link carries its filters; otherwise this browser's last choice.
// The widget has no controls to undo one with, so it only follows its link.
(function startFilters(){
  let saved = "";
  try { if(!document.documentElement.hasAttribute('data-hatch-view')) saved = localStorage.getItem(FILTERS_KEY) ?? ""; } catch (_e) {}
  useFilters(filtersFromQuery(startingQuery(location.search, saved), Object.keys(AGE_GROUPS), SOURCE_IDS, AREAS.map(a=>a.id), statedSettings(JOIN_DATA)));
  if(saved) syncFiltersInUrl();
  countedFilters=filtersToCount();
  count(document.documentElement.hasAttribute('data-hatch-view') ? 'view/widget' : 'view/page');
})();
const extraMatch = (activity) => extraFiltersMatch(activity, extra, JOIN_DATA);
// Age, type, source and area: cards without a date check the rest their own way.
const basicMatch = (item) => ageFilterMatch(item) && typeMatches(item, activeTypes) && sourceMatch(item.source) && areaFilterMatch(item);
const visible = (e) => basicMatch(e) && extraMatch(e);
function sourceMatch(source){
  if(!source || !activeSources.length) return true;
  const list = Array.isArray(source) ? source : String(source).split(/\s+/);
  return list.includes("always") || list.some(id=>activeSources.includes(id));
}
// The hints are live regions, so they are only rewritten when the choice
// changes; an hourly re-render must not make a screen reader repeat them.
function setHint(id, key, html){
  const el=document.getElementById(id); if(!el || el.dataset.shown===key) return;
  el.dataset.shown=key; el.innerHTML=html;
}
function applyFiltersToPage(){
  document.querySelectorAll("[data-source]").forEach(el=>{
    const sv = el.getAttribute("data-source");
    el.classList.toggle("hidden", !(!sv || sv==="always" || sourceMatch(sv)));
  });
  // Said only when there is something to say.
  setHint("filterHint", `${activeAges}|${withAdultOnly}`, !activeAges.length && !withAdultOnly ? "" : ageHint());
  // A source's note says "only" that source, so it shows for a single choice.
  const only = activeSources.length===1 ? activeSources[0] : "";
  setHint("sourceHint", only, only ? tr(`hint.${only}`) : "");
  renderFilterMenus();
  // Up Next card is an NVRC gym session — hide it when the source filter excludes NVRC
  const nc=document.getElementById("nextCard");
  if(nc) nc.classList.toggle("hidden", !sourceMatch('nvrc'));
}

/* ===== FILTER MENUS =====
   One button per filter, each opening a list of checkboxes: a popover, or a
   sheet from the bottom on a phone (styles.css). */
// What each menu sets; "With an adult" sits with the ages.
const FILTER_MENUS = { age:['age','adult'], type:['type'], source:['source'], area:['area'], days:['days'], times:['times'], cost:['cost'], setting:['setting'] };
function filterValues(key){
  if(key==='adult') return withAdultOnly ? ['adult'] : [];
  if(key==='cost') return ['free','dropin'].filter(k=>extra[k]);
  if(key==='age') return activeAges;
  if(key==='type') return activeTypes;
  if(key==='source') return activeSources;
  if(key==='area') return currentAreas();
  return extra[key].map(String);
}
// The one way a filter changes, whether from a checkbox, "Select all" or "Clear".
function setFilter(key, values){
  if(key==='age') activeAges=values;
  else if(key==='type') activeTypes=values;
  else if(key==='source') activeSources=values;
  else if(key==='adult') withAdultOnly=values.length>0;
  else if(key==='cost') extra={...extra, free:values.includes('free'), dropin:values.includes('dropin')};
  else if(key==='days') extra={...extra, days:values.map(Number).sort()};
  else if(key==='area'){
    activeAreas=storedAreas=values;
    try { localStorage.setItem(AREA_KEY, values.join(",") || "all"); } catch (_e) {}
  } else extra={...extra, [key]:values};
  filtersChanged();
}
// The words on a menu's button for one chosen value.
function filterValueName(key, value){
  if(key==='age') return tr(`age.short.${value}`);
  if(key==='adult') return tr('filters.withAdult');
  if(key==='type') return tr(`type.${value}`);
  if(key==='source') return sourceLabel(value);
  if(key==='area') return published(shownAreas.find(a=>a.id===value)?.name ?? value);
  if(key==='days') return fmtDate(new Date(2026,11,27+Number(value)),'weekdayShort');
  return tr(`filters.${value}`);
}
// Which boxes are ticked, what each button says, and how many filters are on.
function renderFilterMenus(){
  document.querySelectorAll("[data-filter]").forEach(box=>{ box.checked=filterValues(box.dataset.filter).includes(box.value); });
  const stated=statedSettings(JOIN_DATA);
  document.querySelectorAll('[data-filter="setting"]').forEach(box=>{ box.closest('.dd-option')?.classList.toggle("hidden", !stated.includes(box.value)); });
  document.getElementById("settingHint").innerHTML=tr(stated.includes("outdoor") ? 'filters.settingHint' : 'filters.noOutdoor');
  for(const [menu, keys] of Object.entries(FILTER_MENUS)){
    const picks=keys.flatMap(key=>filterValues(key).map(v=>filterValueName(key, v)));
    const name=tr(`dd.${menu}`);
    const label=document.getElementById(`dd-label-${menu}`);
    label.innerHTML=!picks.length ? name : picks.length===1 ? tr('dd.one',{name, value:picks[0]}) : `${name} · ${picks.length}`;
    const box=document.querySelector(`[data-dd="${menu}"]`); if(!box) continue;
    box.classList.toggle("has-value", picks.length>0);
    box.classList.toggle("hidden", menu==='area' && shownAreas.length<2);
    const clear=box.querySelector('[data-dd-clear]');
    clear.classList.toggle("hidden", !picks.length);
    clear.setAttribute('aria-label', tr('dd.clear',{name}));
  }
  const n=activeFilterCount({...currentFilters(), area:currentAreas()});
  setHint("filterCount", String(n), n ? tr('filters.count',{n}) : "");
  document.getElementById("clearFilters").classList.toggle("hidden", !n);
}
(function wireFilterMenus(){
  const bar=document.getElementById("filters"); if(!bar) return;
  const openMenu=()=>bar.querySelector?.('.dd.open');
  const toggle=(dd, open)=>{
    dd.classList.toggle('open', open);
    dd.querySelector('.dd-btn').setAttribute('aria-expanded', String(open));
    if(!open) return;
    // Open towards the other side where the page ends first.
    const pop=dd.querySelector('.dd-pop');
    pop.classList.remove('flip');
    const r=pop.getBoundingClientRect();
    if(r.right>document.documentElement.clientWidth || r.left<0) pop.classList.add('flip');
    dd.querySelector('.dd-option:not(.hidden) input')?.focus({preventScroll:true});
  };
  // A menu behind "More filters" goes away with its last choice.
  const focusButton=(button)=>(button.offsetParent ? button : document.getElementById('moreToggle')).focus();
  const close=(refocus)=>{
    const dd=openMenu(); if(!dd) return;
    toggle(dd, false);
    if(refocus) focusButton(dd.querySelector('.dd-btn'));
  };
  const keysOf=(menu)=>FILTER_MENUS[menu];
  const clearMenu=(menu)=>{ keysOf(menu).forEach(key=>{ if(filterValues(key).length) setFilter(key, []); }); };
  bar.addEventListener('change', e=>{
    const box=e.target.closest('[data-filter]'); if(!box) return;
    const key=box.dataset.filter;
    setFilter(key, [...bar.querySelectorAll(`[data-filter="${key}"]`)].filter(b=>b.checked).map(b=>b.value));
  });
  bar.addEventListener('click', e=>{
    const t=e.target;
    const trigger=t.closest('.dd-btn[id^="dd-"]');
    if(trigger){
      const dd=trigger.closest('.dd'), open=!dd.classList.contains('open');
      close(false); toggle(dd, open); return;
    }
    if(t.closest('[data-dd-close]')){ close(true); return; }
    const all=t.closest('[data-dd-all]');
    if(all){
      // Every option on show (a search narrows them); "With an adult" is not one.
      const key=keysOf(all.dataset.ddAll)[0];
      const values=[...all.closest('.dd').querySelectorAll(`[data-filter="${key}"]`)]
        .filter(b=>b.checked || !b.closest('.dd-option').classList.contains('hidden')).map(b=>b.value);
      setFilter(key, values); return;
    }
    const none=t.closest('[data-dd-none]');
    if(none){ clearMenu(none.dataset.ddNone); return; }
    const clear=t.closest('[data-dd-clear]');
    if(clear){
      const dd=clear.closest('.dd'), name=dd.querySelector('.dd-btn');
      clearMenu(clear.dataset.ddClear);
      close(false);
      focusButton(name);
    }
  });
  bar.addEventListener('keydown', e=>{
    if(e.key!=='Escape' || !openMenu()) return;
    e.preventDefault(); e.stopPropagation();
    close(true);
  });
  // Tabbing or clicking elsewhere closes the list.
  bar.addEventListener('focusout', e=>{
    const dd=openMenu();
    if(dd && e.relatedTarget && !dd.contains(e.relatedTarget)) toggle(dd, false);
  });
  document.addEventListener('click', e=>{ const dd=openMenu(); if(dd && !dd.contains(e.target)) toggle(dd, false); });
  document.getElementById("sourceSearch")?.addEventListener('input', e=>{
    const wanted=e.target.value.trim().toLowerCase();
    let found=0;
    document.querySelectorAll('#sourceOptions .dd-option').forEach(option=>{
      const match=option.textContent.toLowerCase().includes(wanted);
      option.classList.toggle('hidden', !match);
      if(match) found++;
    });
    document.getElementById('sourceNone').classList.toggle('hidden', found>0);
  });
  // The less used menus sit behind this button until they hold a choice.
  const more=document.getElementById("moreToggle");
  more.onclick=()=>{
    const open=document.getElementById("moreFilters").classList.toggle("open");
    more.setAttribute("aria-expanded", String(open));
  };
  document.getElementById("clearFilters").onclick=()=>{
    count('filter/clear');
    useFilters({age:[], type:[], adult:false, source:[], area:[], ...NO_EXTRA_FILTERS});
    storedAreas=[];
    try { localStorage.removeItem(AREA_KEY); } catch (_e) {}
    filtersChanged();
    // The button has just gone: keep keyboard focus in the filters.
    document.getElementById('dd-age').focus();
    announce(tr('filters.cleared'));
  };
})();

function fmtRange(s){ return tr('time.range',{start:fmtTime(s.start), end:fmtTime(s.end)}); }
function parseDateWithTime(base, timeStr){
  const d=new Date(base); const [h,m]=timeStr.split(":").map(Number); d.setHours(h,m,0,0); return d;
}
function getUpcoming(limitDays=7, useFilter=true){
  const now=new Date();
  const results=[];
  for(let offset=0; offset<=limitDays+7; offset++){
    const date=new Date(now); date.setDate(now.getDate()+offset); date.setHours(0,0,0,0);
    const dow=date.getDay();
    const ds=dateStrOf(date);
    const todays=SESSIONS.filter(s=>s.day===dow && (!useFilter || (basicMatch({...s, kind:'Gym playtime', source:'nvrc', venue:s.full, title:s.centre}) && extraMatch({title:`${s.centre} — ${s.label}`, venue:s.full, start:s.start, dateStr:ds})))).sort((a,b)=>a.start.localeCompare(b.start));
    for(const s of todays){
      const effEnd=sessionEndOn(s,ds);
      if(!effEnd) continue;
      const ev={centre:s.centre, label:s.label};
      if(noticesOn(NOTICES, ds).some(n=>noticeApplies(n, ev))) continue;
      const startDt=parseDateWithTime(date,s.start);
      const endDt=parseDateWithTime(date,effEnd);
      if(offset===0 && endDt<=now) continue;
      results.push({...s, end:effEnd, date:new Date(date), startDt, endDt, isToday: offset===0, isTomorrow: offset===1, offset});
      if(results.length>=20) break;
    }
    // For 7-day view, collect up to end of limit window, but ensure at least next sessions
    if(offset>=limitDays && results.length>=4) {
      // still allow finishing that day, then break after loop iteration if beyond window and we have enough in window
      // We break when offset == limitDays and we already processed that day
      if(offset===limitDays) break;
    }
    if(offset>limitDays) break;
  }
  // Filter to within 7 days from now (inclusive of day 7 start) for the Up Next card, but keep at least 8
  const inWeek = results.filter(r=>r.offset<=7);
  return inWeek.length ? inWeek : results.slice(0,8);
}
function relativeLabel(item, now){
  if(item.isToday){
    if(item.startDt<=now && item.endDt>now) return tr('rel.now');
    return tr('rel.today');
  }
  if(item.isTomorrow) return tr('rel.tomorrow');
  return fmtDate(item.date,'weekday');
}

// The next gym session as the same card as everywhere else. Rewritten only
// when it changes: this runs every minute, and must not take focus away.
function renderNextCard(next){
  const body=document.getElementById("nextBody");
  const event=getEventsForDate(next.date, PAGE_EVENTS_CTX).find(e=>e.sourceId===`nvrc-${next.centre}-${next.day}-${next.start}`);
  const now=new Date();
  document.getElementById("nextWhen").textContent = next.isToday ? tr(next.startDt<=now ? 'next.badgeNow' : 'next.badgeToday') : next.isTomorrow ? tr('next.badgeTomorrow') : fmtDate(next.date,'weekdayShort').toUpperCase();
  const html = event ? eventCard(event, {context:'next', tag:'article', heading:'h2', timeHtml:`${relativeLabel(next, now)} · ${escapeHtml(fmtDate(next.date,'dayShort'))} · ${timeHTML(event)}`}) : "";
  if(body.dataset.html===html) return;
  body.dataset.html=html;
  keepFocus(()=>{ body.innerHTML=html; });
}
function renderUpNext(){
  const now=new Date();
  const upcomingFiltered=getUpcoming(7,true);

  // The card and the widget follow the filters. No gym session fits them: hide
  // the card rather than show one that doesn't.
  if(!upcomingFiltered.length){
    document.getElementById("nextCard").classList.add("hidden");
    document.getElementById("wCentre").textContent = tr('widget.noMatch');
    document.getElementById("wCentre").lang = document.documentElement.lang;
    document.getElementById("wTime").textContent = "";
    document.getElementById("wWhen").textContent = "";
  }
  const next = upcomingFiltered[0];
  if(next){
    renderNextCard(next);
    // widget
    document.getElementById("wCentre").textContent = next.centre;
    document.getElementById("wCentre").lang = "en";
    document.getElementById("wTime").textContent = `${fmtDate(next.date,'weekdayShort')} ${fmtRange(next)}`;
    document.getElementById("wWhen").textContent = `${relativeLabel(next, now)} • ${fmtDate(next.date,'monthDayShort')}`;
  }
  // Widget list next 3
  const wList=document.getElementById("wList");
  wList.innerHTML = upcomingFiltered.slice(1,3).map(s=>`<div><span>${fmtDate(s.date,'weekdayShort')} • ${published(s.centre)}</span><span>${fmtTime(s.start)}</span></div>`).join("");

}
/* ===== TODAY: THE START VIEW =====
   A plain visit opens on who it is for, then what is on now and later today
   (scripts/now-next.mjs). The Age ("With an adult" included), Activity and
   Cost menus apply here: the other filters have no control on this view. */
/* ===== TABS =====
   One view at a time, each with its own #name (scripts/tabs.mjs says which tab
   an address opens), so links, bookmarks and Back work. */
let activeTab = 'today';
function showTab(tab){
  activeTab=tab;
  document.documentElement.setAttribute('data-view', tab);
  for(const name of TABS){
    const button=document.getElementById(`tab-${name}`);
    button.setAttribute('aria-selected', String(name===tab));
    button.tabIndex=name===tab ? 0 : -1;
    document.getElementById(`panel-${name}`).classList.toggle('hidden', name!==tab);
  }
}
showTab(tabFor(location.search, location.hash) ?? 'today');
// Move to what was asked for: the panel, or the section of it a link names.
function goTo(tab){
  const id=location.hash.slice(1);
  const section=id && !TABS.includes(id) && !id.startsWith('plan=') ? document.getElementById(id) : null;
  const target=section || document.getElementById(`panel-${tab}`);
  if(!target.hasAttribute('tabindex')) target.setAttribute('tabindex','-1');
  target.focus({preventScroll:true});
  const bar=document.getElementById('tabs');
  // Anything below the bar must not end up underneath it.
  document.documentElement.style.scrollPaddingTop=`${bar.offsetHeight||0}px`;
  // At once: a smooth scroll from the foot of a long view takes seconds.
  if(section) section.scrollIntoView({block:'start', behavior:'instant'});
  // Scrolled well down the last view: start the new one at its top.
  else if(bar.getBoundingClientRect?.().top<=0) document.getElementById('filters').scrollIntoView({block:'start', behavior:'instant'});
}
function openTab(tab){
  showTab(tab);
  count(`tab/${tab}`);
  // The day timeline cannot be measured while it is hidden.
  if(tab==='calendar') renderDayDetail();
}
function renderToday(){
  const list=document.getElementById("todayList"); if(!list) return;
  const clock=vancouverClock(new Date());
  const date=parseDateStr(clock.dateStr);
  document.getElementById("todayHeading").textContent=tr('today.heading',{date:fmtDate(date,'day')});
  const cost={...NO_EXTRA_FILTERS, free:extra.free, dropin:extra.dropin};
  const events=getEventsForDate(date, PAGE_EVENTS_CTX).filter(e=>!e.course && ageFilterMatch(e) && typeMatches(e, activeTypes) && extraFiltersMatch(e, cost, JOIN_DATA));
  const {now, next, checkTimes}=nowAndNext(events, clock.minutes);
  const near=document.getElementById("todayNear"), nearHtml=events.length ? nearMeHTML('today') : "";
  if(near.dataset.html!==nearHtml){ near.dataset.html=nearHtml; near.innerHTML=nearHtml; }
  const group=(key, items)=>items.length ? `<h3 class="${key==='today.now' ? 'today-now' : 'today-group'}">${tr(key)} <span class="today-count" aria-hidden="true">${items.length}</span><span class="sr-only">(${tr('cal.activities',{n:items.length})})</span></h3><ul class="card-list">${sortByDistance(items, here, e=>venueOf(e)?.location).map(e=>eventCard(e, {context:'today', heading:'h4'})).join("")}</ul>` : "";
  const empty=now.length||next.length ? "" : todayEmptyHtml(date, clock, checkTimes);
  const html=empty+group('today.now', now)+group('today.next', next)+group('today.check', checkTimes);
  // Rewritten only when it changes: this runs every minute.
  if(list.dataset.html===html) return;
  list.dataset.html=html;
  keepFocus(()=>{ list.innerHTML=html; });
}
/* Nothing on now or later: say so, and offer somewhere to go. "Clear filters"
   shows only while the Age, Activity or Cost choice is hiding something. */
function todayEmptyHtml(date, clock, checkTimes){
  const all=nowAndNext(getEventsForDate(date, PAGE_EVENTS_CTX), clock.minutes);
  const hidden=all.now.length+all.next.length>0 || all.checkTimes.length>checkTimes.length;
  const tomorrow=new Date(date.getFullYear(), date.getMonth(), date.getDate()+1);
  const day=dateStrOf(tomorrow);
  return `<div class="today-empty"><p><strong>${tr(checkTimes.length ? 'today.noneTimed' : 'today.none')}</strong></p>${hidden ? `<p>${tr('today.hidden')}</p>` : ""}<div class="today-empty-actions">${hidden ? `<button type="button" class="btn-solid" id="todayClear">${tr('filters.clear')}</button>` : ""}<a class="btn" id="todayTomorrow" href="?day=${day.replaceAll('-','')}#calendar" data-open-day="${day}">${tr('today.tomorrow')}</a></div></div>`;
}
// Only the choices this view has a control for.
function clearTodayFilters(){
  for(const key of ['age','adult','type','cost']) if(filterValues(key).length) setFilter(key, []);
  document.getElementById("todayHeading").focus();
}
function openDay(day){
  selectedDateStr=day; calFocusStr=day;
  const d=parseDateStr(day); calCursor={y:d.getFullYear(),m:d.getMonth()};
  syncDayInUrl(); renderCalendar(); chooseTab('calendar');
}
function followAddress(){
  const tab=tabFor(location.search, location.hash);
  if(!tab) return;
  // Back can return to an address from before the filters last changed. A
  // shared plan's ids are left exactly as sent.
  if(!location.hash.startsWith('#plan=')) syncFiltersInUrl();
  const changed=tab!==activeTab;
  if(changed) openTab(tab);
  // Also for a section of the view already open, so focus follows the link.
  if(changed || location.hash.slice(1)!==tab) goTo(tab);
}
window.addEventListener('hashchange', followAddress);
// Back to an address whose filters differ too sends popstate alone.
window.addEventListener('popstate', followAddress);
function chooseTab(tab){
  if(tab!==activeTab){
    history.pushState(null, '', `${location.pathname}${location.search}#${tab}`);
    openTab(tab);
  }
  goTo(tab);
}
/* A link to a tab is the tab: left to itself, the browser would scroll to the
   section of the same name, past what sits above it. */
document.addEventListener('click', (e)=>{
  if(e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const name=e.target.closest?.('a[href^="#"]')?.getAttribute('href').slice(1);
  if(!TABS.includes(name)) return;
  e.preventDefault();
  chooseTab(name);
});
(function wireTabs(){
  const buttons=TABS.map(name=>document.getElementById(`tab-${name}`));
  buttons.forEach((button, i)=>{
    button.onclick=()=>chooseTab(TABS[i]);
    // Arrows, Home and End move along the bar; Enter or Space opens the tab.
    button.onkeydown=(e)=>{
      const forward=(i+1)%buttons.length, back=(i+buttons.length-1)%buttons.length, rtl=LANGS[lang].dir==="rtl";
      const to={ArrowRight:rtl?back:forward, ArrowLeft:rtl?forward:back, Home:0, End:buttons.length-1}[e.key];
      if(to===undefined) return;
      e.preventDefault();
      buttons[to].focus();
    };
  });
})();
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) renderToday(); });

/* ===== CALENDAR + PICKS (browser-local) ===== */
function parseDateStr(s){ const p=s.split("-").map(Number); return new Date(p[0],p[1]-1,p[2]); }
function slugify(t){ return t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48); }

/* Dated pool drop-ins at any hour, reconciled daily from NVRC's schedules
   (scripts/swimming.mjs). */
const SWIM_SESSIONS = /*__SWIM_SESSIONS__*/[];
const SPECIAL_EVENTS = /*__SPECIAL_EVENTS__*/[];
/* Source page for each one-off event, keyed by title (both camp dates and both
   extended-playtime dates share a title and a page). */
const SPECIAL_URLS = /*__SPECIAL_URLS__*/{};
const STANDING_RULES = /*__STANDING_RULES__*/[];
const HIGHLIGHTS = /*__HIGHLIGHTS__*/{ holidays: [], signups: [], notice: null };

const EVENT_REGISTRY={};
function registerEvent(ev){
  const id=ev.id || (`${slugify(ev.kind||"event")}-${ev.dateStr}-${slugify(ev.title)}-${ev.start||""}`);
  const full={...ev, id, timeLabel: ev.timeLabel || (ev.start? fmtRange(ev):"")};
  EVENT_REGISTRY[id]=full;
  return full;
}
/*__RULES_EVAL__*/
/*__JOIN_EVAL__*/
function extLink(url, label, attrs=""){
  const safe=safeUrl(url);
  return safe?`<a href="${escapeHtml(safe)}" target="_blank" rel="noopener"${attrs}>${escapeHtml(label)}</a>`:"";
}
function bookingLink(b, attrs){ const link=extLink(b.url, b.label, attrs); return b.translated ? link : `<bdi lang="en">${link}</bdi>`; }
function joinHTML(activity){
  const info=joinInfo(activity, JOIN_DATA);
  return info.map(i=>{
    const help=JOIN_DATA.assistance[i.assistance];
    return `<div class="join">${info.length>1?`<b>${published(i.name)}</b>`:""}
      <div>${tr('join.price',{value:[tr('join.notPublished'),tr('join.notChecked')].includes(i.price)?escapeHtml(i.price):published(i.price)})}</div>
      <div>${tr('join.how',{value:escapeHtml(i.type)})}${i.note?`. ${i.noteTranslated?escapeHtml(i.note):published(i.note)}`:""}</div>
      <div>${tr('join.booking',{value:i.booking?bookingLink(i.booking, i.way==='registration'||i.way==='either' ? ` data-book="${typesOf(activity).join(' ')}"` : ""):escapeHtml(i.bookingMissing)})}</div>
      ${i.provenance?`<div>${escapeHtml(i.provenance)}</div>`:""}
      <div class="join-links">${[extLink(i.source,tr('join.source')), extLink(i.also,tr('join.secondSource')), help?extLink(help.url,tr('join.feeHelp')):""].filter(Boolean).join(" · ")}</div></div>`;
  }).join("");
}
function renderFeeHelp(){
  const el=document.getElementById("feeHelp"); if(!el) return;
  el.innerHTML=Object.values(JOIN_DATA.assistance).map(a=>`<p lang="en" dir="ltr">${extLink(a.url,a.name)} — ${escapeHtml(a.about)}</p>`).join("")+
    `<p class="src">${tr('fees.note')}</p>`;
}
/*__CARD_LIB__*/
/* Every activity on the page is one card (scripts/card.mjs); this adds what
   only the page knows. The details a visitor opened stay open across renders. */
const openCards=new Set();
document.addEventListener("toggle", e=>{
  const key=e.target.dataset?.card; if(!key) return;
  if(e.target.open) openCards.add(key); else openCards.delete(key);
}, true);
const activityCard = (activity, o) => cardHtml(activity, {
  join: JOIN_DATA, open: openCards.has(`card-${o.context}-${activity.id}`),
  typeLabel: activity.kind ? kindLabel(activity.kind) : "", ...o,
}, {esc: escapeHtml, safeUrl});
function venueNames(ids){
  const names=(ids ?? []).map(id=>VENUES.venues.find(v=>v.id===id)?.name).filter(Boolean);
  return names.length ? published(names.join(", ")) : undefined;
}
const venueOf = e => venueFor(e, VENUES.venues);
// The card for an event from the calendar, with everything known about it.
function eventCard(e, o){
  const fresh=freshnessOf(e), v=venueOf(e);
  const ics=e.state||o.context==='plan' ? "" : `<button type="button" class="ics-btn" data-ics-id="${escapeHtml(e.id)}" aria-label="${escapeHtml(tr('ics.label',{title:e.title, time:timeText(e)}))}">${tr('ics.add')}</button>`;
  const dayOf=e.dayCount>1?` · ${tr('camps.dayOf',{day:e.dayNumber, total:e.dayCount})}`:"";
  const source=sourceLabel(e.source)?`<span class="source-tag">${sourceLabel(e.source)}</span>`:"";
  return activityCard(e, {
    tellApart: tellApart(e, getEventsForDate(parseDateStr(e.dateStr), PAGE_EVENTS_CTX)),
    timeHtml: timeHTML(e)+dayOf, timeText: timeText(e), url: e.url, pickable: true, picked: isPicked(e.id),
    stateHtml: stateHTML(e), fresh, far: distanceLabel(v?.location, here),
    extraTags: adaptiveTagHTML(e.title)+source,
    ...o,
    details: `${joinHTML(e)}${goLinksHTML(e)}${venueLinkHTML(e)}${followButtonHTML(e)}${ics}${reportHTML(e)}${o.details ?? ""}`,
  });
}

/* Picks — saved in this browser only (localStorage, this device) */
const PICKS_KEY="vancouverrec-picks-v1";
let picks=[];
let planStatusPending = null, planStatusTimer = null;
function showPlanStatus(msg){
  const el=document.getElementById("planStatus"); if(!el) return;
  el.textContent = msg;
  clearTimeout(planStatusTimer);
  planStatusTimer = setTimeout(()=>{ el.textContent=""; }, 6000);
}
try{ const raw=localStorage.getItem(PICKS_KEY); if(raw) picks=JSON.parse(raw)||[]; }catch(_e){ picks=[]; planStatusPending='plan.readError'; }
function savePicks(){ try{ localStorage.setItem(PICKS_KEY, JSON.stringify(picks)); }catch(_e){ showPlanStatus(tr('plan.saveError')); } }
// By start time, not the label, which differs between languages.
function byDayAndTime(a,b){ return a.dateStr.localeCompare(b.dateStr) || (a.start||a.timeLabel||"").localeCompare(b.start||b.timeLabel||""); }
function isPicked(id){ return picks.some(p=>p.id===id); }
function togglePick(id){
  const title=EVENT_REGISTRY[id]?.title || tr('plan.activity');
  announce(tr(isPicked(id) ? 'plan.removed' : 'plan.added', {title}));
  if(isPicked(id)){ picks=picks.filter(p=>p.id!==id); }
  else { const ev=EVENT_REGISTRY[id]; if(!ev) return; picks.push(upgradePick(ev)); countActivity('save', ev); }
  picks.sort(byDayAndTime);
  savePicks(); render();
}
function announce(msg){ const el=document.getElementById("announce"); if(el) el.textContent=msg; }
/* Re-rendering replaces the buttons and links, which would drop keyboard
   focus to the top of the page. Note what had focus, then put it back. */
function keepFocus(update){
  const a=document.activeElement;
  const box=a?.closest("#todayList,#calRows,#dayDetail,#planList,#campList,#holidayList,#signupGrid,#nextBody,#followBody,#sharedPlan");
  if(!box){ update(); return; }
  const attr=["data-cal-date","data-pick-id","data-remove-id","data-follow","data-unfollow","data-unfollow-venue","data-follow-action","id","aria-label","href"].find(n=>a.getAttribute(n));
  const selector=attr ? `[${attr}="${CSS.escape(a.getAttribute(attr))}"]` : "a[href],button";
  const index=[...box.querySelectorAll(selector)].indexOf(a);
  const removeIndex=[...box.querySelectorAll("[data-remove-id]")].indexOf(a);
  update();
  let target=box.querySelectorAll(selector)[index];
  if(!target && removeIndex>-1){
    const left=box.querySelectorAll("[data-remove-id]");
    target=left[Math.min(removeIndex, left.length-1)] || document.getElementById("planHeading");
  }
  // Unpicking a cancelled or closed activity removes its button.
  if(!target && a.hasAttribute("data-pick-id")) target=document.getElementById("dayList");
  // Unfollowing removes its button, and the whole section after the last one.
  if(!target && box.id==="followBody") target=document.getElementById(followsAnything(follows) ? "followHeading" : "planHeading");
  target?.focus({preventScroll:true});
}

/* ===== TAKE IT WITH YOU: calendar files, share links, the printed week ===== */
const pageBase = () => `${location.origin}${location.pathname}`;
function currentViewLink(){
  return viewLink(pageBase(), {day:selectedDateStr, ...currentFilters(), area:shownAreas.length<2 ? undefined : currentAreas().length ? currentAreas() : 'all'});
}
function downloadFile(name, content, type){
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([content],{type})); a.download=name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
// A calendar file is a snapshot, so each entry says where its facts came from.
function icsEvent(e){
  const description=[
    e.unclearTimes && e.timeLabel ? tr('ics.times',{time:e.timeLabel}) : "",
    ...joinText(joinInfo(e, JOIN_DATA)),
    freshness(e, SOURCE_STATUS, dateStrOf(new Date())).text,
    tr('ics.note'),
  ].filter(Boolean).join("\n");
  return {...e, url: safeUrl(e.url), description};
}
function downloadIcs(name, events){
  const today=dateStrOf(new Date());
  const entries=events.flatMap(ev=>calendarEntries(ev, today, ds=>getEventsForDate(parseDateStr(ds), PAGE_EVENTS_CTX).find(e=>e.id===ev.id)));
  downloadFile(name, buildIcs(entries.map(icsEvent)), "text/calendar;charset=utf-8");
}
async function copyText(text){
  try { await navigator.clipboard.writeText(text); return true; }
  catch (_e) {
    try { const ta=document.createElement("textarea"); ta.value=text; document.body.appendChild(ta); ta.select(); const ok=document.execCommand("copy"); ta.remove(); return ok; } catch (_e2) { return false; }
  }
}
/* The device's share sheet where there is one, otherwise the clipboard. */
async function shareLink(url, title, say){
  if(navigator.share){
    try { await navigator.share({title, url}); return; }
    catch (e) { if(e.name==="AbortError") return; }
  }
  if(await copyText(url)) say(tr('share.copied'));
  else { say(tr('share.copyBox')); window.prompt(tr('share.prompt'), url); }
}
function extraFilterNames(){
  return [
    ...extra.days.map(d=>fmtDate(new Date(2026,11,27+d),'weekdayShort')),
    ...extra.times.map(t=>tr(`filters.${t}`)),
    extra.free ? tr('filters.free') : "",
    extra.dropin ? tr('filters.dropin') : "",
    ...extra.setting.map(v=>tr(`filters.${v}`)),
  ].filter(Boolean);
}
function longDay(ds){ return fmtDate(ds,'day'); }
/* The week of the selected day, with the current filters. Only print shows it;
   it is kept up to date so the browser's own Print works too. */
function renderPrintSheet(){
  const el=document.getElementById("printSheet"); if(!el) return;
  const week=weekDates(selectedDateStr), today=dateStrOf(new Date());
  // A long price is printed once, in a numbered list after the week.
  const prices=[];
  const priceMark=(i)=>{
    if(i.price.length<=40) return tr('join.price',{value:i.price});
    const full=i.name?`${i.name}: ${i.price}`:i.price;
    if(!prices.includes(full)) prices.push(full);
    return tr('print.priceRef',{n:prices.indexOf(full)+1});
  };
  const days=week.map(ds=>{
    const evs=getEventsForDate(parseDateStr(ds), PAGE_EVENTS_CTX).filter(visible);
    // A dozen camps repeated on five days would swamp the sheet: count them.
    const camps=evs.filter(e=>e.type==="camp" && !e.state).length;
    const courses=evs.filter(e=>e.course && !e.state).length;
    return {
    label: longDay(ds),
    notices: [...noticesOn(NOTICES, ds).map(n=>`${stateLabel(n.type)}: ${n.message}`), ...(camps?[tr('camps.printCount',{n:camps})]:[]), ...(courses?[tr('courses.printCount',{n:courses})]:[])],
    rows: evs.filter(e=>e.type!=="camp" && !e.course).map(e=>{
      const info=joinInfo(e, JOIN_DATA);
      const fresh=freshness(e, SOURCE_STATUS, today);
      return {
        time: timeText(e), title: e.title, state: e.state ? stateLabel(e.state) : "",
        details: [
          [e.venue, e.ages ? `${formatAges(e.ages)}${e.adultParticipates?` ${tr('age.withAdultTag')}`:""}` : ""].filter(Boolean).join(" · "),
          info.map(i=>`${i.type} · ${priceMark(i)}`).join("; "),
          fresh.warn ? fresh.text : "",
        ],
      };
    }),
  };
  });
  el.innerHTML=weekSheetHtml({
    title: tr('print.title',{from:longDay(week[0]), to:longDay(week[6]), year:week[6].slice(0,4)}),
    filters: [...activeTypes.map(t=>tr(`type.${t}`)), tr('print.filters',{age:ageNames() || tr('age.any'), adult:withAdultOnly?tr('print.adultOnly'):"", source:activeSources.map(sourceLabel).join(', ') || tr('source.all')})+(currentAreas().length?tr('print.area',{area:areaNames()}):""), ...extraFilterNames()].join(" · "),
    days,
    prices,
    footer: [
      tr('print.checked',{date:/^\d{4}-\d{2}-\d{2}$/.test(DATA_UPDATED) ? fmtDate(DATA_UPDATED) : DATA_UPDATED}),
      tr('print.unofficial'),
      currentViewLink(),
    ],
  }, escapeHtml);
  const button=document.getElementById("printWeek");
  if(button) button.textContent=tr('take.printWeek',{date:fmtDate(week[0],'monthDayShort')});
}
/* Activities from someone's #plan= link: shown first, added only when asked. */
function renderSharedPlan(){
  const el=document.getElementById("sharedPlan"); if(!el) return false;
  const wanted=planFromHash(location.hash);
  el.classList.toggle("hidden", !wanted.length);
  if(!wanted.length){ el.innerHTML=""; return false; }
  // A link can be opened days after it was sent: offer only what is still to come.
  const today=dateStrOf(new Date());
  const found=wanted.map(w=>getEventsForDate(parseDateStr(w.dateStr), PAGE_EVENTS_CTX).find(e=>e.id===w.id)).filter(e=>e && (e.dates?.at(-1) ?? e.dateStr)>=today);
  const missing=wanted.length-found.length;
  el.innerHTML=`<h3 id="sharedHeading" tabindex="-1">${tr('shared.heading')}</h3>`+
    (found.length?`<ul class="card-list">${found.map(e=>eventCard(e, {context:'shared', heading:'h4', picked:false, timeHtml:`${escapeHtml(longDay(e.dateStr))} · ${timeHTML(e)}`})).join("")}</ul>`:"")+
    (missing?`<p>${tr('shared.missing',{n:missing})}</p>`:"")+
    `<div class="plan-actions">${found.length?`<button type="button" class="btn-solid" id="sharedAdd">${tr('shared.add')}</button>`:""}<button type="button" class="btn-outline" id="sharedDismiss">${tr('shared.dismiss')}</button></div>`;
  const close=(message)=>{
    history.replaceState(null, '', `${location.pathname}${location.search}#my-plan`);
    renderSharedPlan(); showPlanStatus(message);
    document.getElementById("planHeading")?.focus();
  };
  document.getElementById("sharedDismiss").onclick=()=>close(tr('shared.dismissed'));
  const add=document.getElementById("sharedAdd");
  if(add) add.onclick=()=>{
    const fresh=found.filter(e=>!isPicked(e.id));
    picks.push(...fresh.map(e=>upgradePick(e)));
    fresh.forEach(e=>{ countActivity('save', e); });
    picks.sort(byDayAndTime);
    savePicks(); render();
    close(fresh.length ? tr('shared.added',{n:fresh.length}) : tr('shared.already'));
  };
  return true;
}

/* Calendar state */
const _now0=new Date();
let calCursor={y:_now0.getFullYear(), m:_now0.getMonth()};
let selectedDateStr=dateStrOf(_now0);
// The one day in the grid that Tab reaches; the arrow keys move it.
let calFocusStr=null;
// ?day=20261211 deep-links a day: validate it is a real calendar date,
// then open the calendar on that month with that day selected.
function dayParamToDateStr(raw){
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(raw || '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
  return dateStrOf(d);
}
function dayUrl(dateStr){
  const compact = dateStr.replaceAll('-', '');
  return `${location.origin}${location.pathname}?day=${compact}`;
}
function syncDayInUrl(){
  try {
    const url = new URL(location.href);
    url.searchParams.set('day', selectedDateStr.replaceAll('-', ''));
    history.replaceState(null, '', url);
  } catch (_e) {}
}
const _dayParam = dayParamToDateStr(new URLSearchParams(location.search).get('day'));
if (_dayParam) {
  selectedDateStr = _dayParam;
  const _d = parseDateStr(_dayParam);
  calCursor = { y: _d.getFullYear(), m: _d.getMonth() };
}
// The visible timeline window, for the once-a-minute "Now" line nudge.
let tlWindow=null;

// The data the shared calendar logic reads, assembled once per render
// from the page's injected data. scripts/calendar.mjs is the same code the
// tests exercise; the build inlines it above.
const PAGE_EVENTS_CTX = {
  sessions: SESSIONS, swimSessions: SWIM_SESSIONS, specialEvents: SPECIAL_EVENTS,
  specialUrls: SPECIAL_URLS, standingRules: STANDING_RULES, ruleExceptions: RULE_EXCEPTIONS,
  gymUrls: GYM_URLS, gymFallbackUrl: GYM_FALLBACK_URL, swimUrl: SWIM_URL,
  register: registerEvent, ruleApplies, closedDays: closedDays(SEASONS), notices: NOTICES, noticeApplies,
  camps: CAMPS.camps, teen: CAMPS.teen, lessons: CAMPS.lessons, fitness: CAMPS.fitness, campEventsOn, teenEventsOn, lessonEventsOn, fitnessEventsOn,
};
// Bring a saved or imported pick up to date; null when it is not a pick.
function loadPick(raw){
  if(!raw || typeof raw.dateStr!=="string") return null;
  return upgradePick(raw, getEventsForDate(parseDateStr(raw.dateStr), PAGE_EVENTS_CTX));
}
picks = (Array.isArray(picks) ? picks : []).map(loadPick).filter(Boolean);
function renderCalendar(){
  const title=document.getElementById("calTitle"); if(!title) return;
  // A live region: rewrite it only for a new month, or it is read out again.
  const month=fmtDate(new Date(calCursor.y, calCursor.m, 1),'month');
  if(title.textContent!==month) title.textContent=month;
  const rows=document.getElementById("calRows");
  const first=new Date(calCursor.y, calCursor.m, 1);
  const startDate=new Date(first); startDate.setDate(1-first.getDay());
  const todayStr=dateStrOf(new Date());
  const inGrid=(ds)=>{ const d=parseDateStr(ds); return d.getFullYear()===calCursor.y && d.getMonth()===calCursor.m; };
  const tabStop=[calFocusStr, selectedDateStr].find(ds=>ds && inGrid(ds)) || dateStrOf(first);
  let html="";
  for(let i=0;i<42;i++){
    const d=new Date(startDate); d.setDate(startDate.getDate()+i);
    const ds=dateStrOf(d), outside=d.getMonth()!==calCursor.m;
    const evs=getEventsForDate(d, PAGE_EVENTS_CTX).filter(visible);
    const pickedCount=evs.filter(e=>isPicked(e.id)).length;
    const running=evs.filter(e=>!e.state), off=evs.length-running.length;
    const camps=running.filter(e=>e.type==='camp').length;
    const courses=running.filter(e=>e.course).length;
    const others=running.filter(e=>e.type!=='camp' && !e.course);
    const more=others.length-2;
    const label=[fmtDate(d,'monthDay'), fmtDate(d,'weekday'),
      running.length ? tr('cal.activities',{n:running.length}) : tr('cal.nothingLabel'),
      camps ? tr('cal.campsLabel',{n:camps}) : "",
      courses ? tr('cal.coursesLabel',{n:courses}) : "",
      off ? tr('cal.offLabel',{n:off}) : "",
      pickedCount ? tr('cal.pickedLabel',{n:pickedCount}) : "", ds===todayStr ? tr('cal.todayLabel') : ""].filter(Boolean).join(tr('cal.labelSeparator'));
    if(i%7===0) html+='<div class="cal-row" role="row">';
    html+=`<div class="cal-slot" role="gridcell" aria-selected="${ds===selectedDateStr}"><button type="button" class="cal-cell ${outside?'outside':''} ${ds===todayStr?'today':''} ${ds===selectedDateStr?'selected':''}" data-cal-date="${ds}" tabindex="${ds===tabStop?0:-1}"${ds===todayStr?' aria-current="date"':''} aria-label="${escapeHtml(label)}">
      <span class="cal-num">${d.getDate()}</span>${pickedCount?`<span class="cal-picked">✓ ${pickedCount}<span class="cal-picked-word"> ${tr('cal.pickedWord')}</span></span>`:""}
      ${camps?`<span class="cal-camps t-camp">${tr('cal.camps',{n:camps})}</span>`:""}
      ${courses?`<span class="cal-camps">${tr('cal.courses',{n:courses})}</span>`:""}
      ${others.slice(0,2).map((e,idx)=>`<span class="cal-ev t-${colourOf(e)} ${idx===0?'first':''}"><b>${e.start?fmtTime(e.start):''}</b> ${published(e.title.split(" — ")[0])}</span>`).join("")}
      ${more>0?`<span class="cal-more">${tr('cal.more',{n:more})}</span>`:""}
      ${running.length===0?`<span class="cal-ev first">${tr('cal.nothing')}</span>`:""}
      <span class="cal-count">${running.length||"–"}</span>
      <span class="cal-dots">${COLOURS.filter(c=>running.some(e=>colourOf(e)===c)).map(c=>`<i class="t-${c}"></i>`).join("")}</span>
      ${off?`<span class="cal-off"><span aria-hidden="true">✕</span> ${off}<span class="cal-off-word"> ${tr('cal.off')}</span></span>`:""}
    </button></div>`;
    if(i%7===6) html+='</div>';
  }
  rows.innerHTML=html;
}
function timeToMin(t){ if(!t) return null; const p=t.split(":").map(Number); return p[0]*60+(p[1]||0); }
function adaptiveTagHTML(title){
  return isAdaptiveTitle(title) ? `<span class="tag tag-reg">${tr('a11y.adaptive')}</span>` : '';
}
function venueLinkHTML(e){
  const v=venueFor(e, VENUES.venues);
  return v && !v.placeholder ? `<a class="venue-link" href="#venue-${escapeHtml(v.id)}">${tr('venue.link',{name:published(v.name)})}</a>` : `<span class="venue-link">${tr('venue.linkUnknown')}</span>`;
}
function goLinksHTML(e){
  const v=venueFor(e, VENUES.venues);
  const far=distanceLabel(v?.location, here);
  const links=v?.location ? directionsHtml(v.location, v.name, escapeHtml) : "";
  return far || links ? `<span class="venue-go">${escapeHtml(far)}${far && links ? " · " : ""}${links}</span>` : "";
}
function renderDayDetail(){
  const el=document.getElementById("dayDetail"); if(!el) return;
  renderPrintSheet();
  const d=parseDateStr(selectedDateStr);
  const evs=getEventsForDate(d, PAGE_EVENTS_CTX).filter(visible);
  const label=fmtDate(d,'day');
  const noticeRows=noticesOn(NOTICES, selectedDateStr).map(n=>`<div class="day-notice"><strong>${escapeHtml(stateLabel(n.type))}:</strong> ${published(n.message)} <a href="${escapeHtml(safeUrl(n.url))}" target="_blank" rel="noopener">${tr('link.source')} ↗</a></div>`).join("");
  const onCount=evs.filter(e=>!e.state).length;
  const copyBtn=`<button type="button" class="day-link-btn" id="copyDayLink" aria-label="${escapeHtml(tr('day.copy',{day:label}))}">${tr('day.copyShort')}</button>`;
  if(!evs.length){
    tlWindow=null;
    el.innerHTML=`<div class="day-detail-head"><div class="day-title"><h3>${label}</h3>${copyBtn}</div><span class="badge">${tr('day.nothingBadge')}</span></div>${noticeRows}<p class="empty"><strong>${tr('day.emptyTitle')}</strong> ${tr('day.emptyBody')}${currentAreas().length?` ${tr('day.emptyArea')}`:""}</p>`;
    return;
  }
  // Build timed items (every calendar event carries a start/end)
  const rootPx=parseFloat(getComputedStyle(document.documentElement).fontSize)||16;
  // With text at 150% or more the blocks cannot hold their words, so the
  // list (same activities, same Pick buttons) stands in for the graph.
  const showTimeline=rootPx<24;
  const baseHourPx=(window.innerWidth < 560 ? 60 : 68)*rootPx/16;
  // Camps run all day and there can be a dozen at once, so they are listed
  // under their date range instead of being drawn on the timeline.
  const campEvs=evs.filter(e=>e.type==='camp');
  const courseEvs=evs.filter(e=>e.course);
  const timed=evs.filter(e=>e.type!=='camp' && !e.course);
  // Without a published start there is no place on the graph; the list has them.
  const items=timed.filter(e=>e.start).map(e=>{
    const sMin=timeToMin(e.start), eRaw=timeToMin(e.end);
    const eMin=(eRaw!=null && eRaw>sMin) ? eRaw : sMin+60;
    return {...e, sMin, eMin};
  });
  const minStart=Math.min.apply(null, items.map(i=>i.sMin));
  const maxEnd=Math.max.apply(null, items.map(i=>i.eMin));
  const startHour=Math.max(0, Math.min(8, Math.floor(minStart/60)));
  const endHour=Math.min(24, Math.max(17, Math.ceil(maxEnd/60)));
  const startMin=startHour*60, totalMin=(endHour-startHour)*60;
  tlWindow=showTimeline && items.length ? {startMin, totalMin, hourPx:baseHourPx} : null;
  const laid=layoutTimeline(items);
  const maxCols=Math.max(1, ...laid.map(e=>e.cols));

  // Hour grid lines + labels (plus a closing label at the end hour).
  // data-min is minutes from the top; fitTimeline turns it into pixels.
  let grid="";
  for(let h=startHour; h<=endHour; h++){
    const min=(h-startHour)*60;
    grid+=`<div class="tl-hour" data-min="${min}" aria-hidden="true"><span class="tl-hour-label">${fmtTime(`${String(h%24).padStart(2,"0")}:00`)}</span></div>`;
    if(h<endHour) grid+=`<div class="tl-hour-half" data-min="${min+30}" aria-hidden="true"></div>`;
  }

  // "Now" line when the selected day is today
  const now=new Date();
  let nowLine="";
  if(selectedDateStr===dateStrOf(now)){
    const nowMin=now.getHours()*60+now.getMinutes();
    if(nowMin>=startMin && nowMin<=startMin+totalMin){
      nowLine=`<div class="tl-now" data-min="${nowMin-startMin}" aria-hidden="true"></div>`;
    }
  }

  const blocks=laid.map(e=>{
    const dur=e.eMin-e.sMin;
    const widthPct=100/e.cols, leftPct=e.col*widthPct;
    return activityCard(e, {
      context:'timeline', compact:true, heading:'h5', pickable:true, picked:isPicked(e.id),
      titleHref:`#card-day-${e.id}`, venueHtml: venueOf(e) && !venueOf(e).placeholder ? published(centreOf(venueOf(e).name)) : undefined, timeHtml:timeHTML(e), timeText:timeText(e), stateHtml:stateHTML(e), fresh:freshnessOf(e),
      extraTags:adaptiveTagHTML(e.title),
      className:`tl-ev ${dur<45?'short':''} ${e.cols===1?'wide':''}`,
      attrs:`role="listitem" data-min="${e.sMin-startMin}" data-dur="${dur}" style="inset-inline-start:calc(${leftPct}% + 3px);width:calc(${widthPct}% - 6px)"`,
    });
  }).join("");
  const timeline=showTimeline && items.length
    ? `<a class="tl-skip" href="#dayList">${tr('tl.skip')}</a>
    <div class="tl-scroll" id="tlScroll" role="region" aria-label="${escapeHtml(tr('tl.region',{day:label}))}" tabindex="0"><div class="tl-body" style="min-width:${maxCols*8}rem">${grid}${nowLine}<div role="list">${blocks}</div></div></div>`
    : "";
  const note=tr(showTimeline ? 'tl.note' : 'tl.noteList');
  // Same items again as a plain list under the timeline: by time, or nearest
  // venue first (then by time) once the visitor has shared their location.
  const rowsFor=list=>sortByDistance(list, here, e=>venueOf(e)?.location).map(e=>eventCard(e, {context:'day', heading:'h5'})).join("");
  const campList=campEvs.length?`<h4 class="tl-section-title">${tr('camps.dayHeading')}</h4>
    <p class="day-detail-note">${tr('camps.dayNote')}</p>
    <ul class="card-list">${rowsFor(campEvs)}</ul>`:"";

  // Registered swim courses run into the dozens a day: folded away, and left
  // open across re-renders once opened.
  const coursesOpen=el.dataset.date===selectedDateStr && el.querySelector(".day-courses")?.open;
  const courseList=courseEvs.length?`<details class="day-courses"${coursesOpen?" open":""}><summary>${tr('courses.dayHeading',{n:courseEvs.length})}</summary>
    <p class="day-detail-note">${tr('courses.dayNote')}</p>
    <ul class="card-list">${rowsFor(courseEvs)}</ul></details>`:"";

  // Picking re-renders the day; keep a wide timeline scrolled where it was.
  const scrolled=el.dataset.date===selectedDateStr ? el.querySelector(".tl-scroll")?.scrollLeft : 0;
  el.dataset.date=selectedDateStr;
  el.innerHTML=`<div class="day-detail-head"><div class="day-title"><h3>${label}</h3>${copyBtn}</div><span class="badge">${tr('day.badge',{n:onCount})}</span></div>${noticeRows}
    <p class="day-detail-note">${note}</p>
    ${timeline}
    <h4 class="tl-section-title" id="dayList" tabindex="-1">${tr(here?'list.headingNear':'list.heading',{day:label})}</h4>
    ${nearMeHTML('day')}
    <ul class="card-list">${rowsFor(timed)}</ul>
    ${campList}
    ${courseList}`;
  fitTimeline();
  // There is no timeline to restore if the text size just went to 150% or more.
  const scroller=el.querySelector(".tl-scroll");
  if(scrolled && scroller) scroller.scrollLeft=scrolled;
}
// Size the timeline from the text actually in it, so nothing is cut off at
// larger text sizes or in narrow columns.
function fitTimeline(){
  const body=document.querySelector("#dayDetail .tl-body"); if(!body || !tlWindow) return;
  const blocks=[...body.querySelectorAll(".tl-ev")];
  blocks.forEach(b=>{ b.style.height="auto"; });
  const rootPx=parseFloat(getComputedStyle(document.documentElement).fontSize)||16;
  const hourPx=fitHourPx(blocks.map(b=>({height:b.offsetHeight, minutes:Number(b.dataset.dur)})), (window.innerWidth<560?60:68)*rootPx/16, 15*rootPx);
  tlWindow.hourPx=hourPx;
  body.style.height=`${tlWindow.totalMin/60*hourPx}px`;
  body.querySelectorAll("[data-min]").forEach(x=>{ x.style.top=`${Number(x.dataset.min)/60*hourPx + (x.dataset.dur?2:0)}px`; });
  blocks.forEach(b=>{ b.style.height=`${Number(b.dataset.dur)/60*hourPx-4}px`; });
}
function renderPlan(){
  const list=document.getElementById("planList"), count=document.getElementById("planCount"); if(!list||!count) return;
  count.textContent=tr('plan.count',{n:picks.length});
  const badge=document.getElementById("planBadge");
  badge.textContent=picks.length ? String(picks.length) : "";
  badge.classList.toggle("hidden", !picks.length);
  // Only what has something to act on is offered; importing always is.
  for(const id of ['planIcs','planShare','planDownload','planExport','planClear']) document.getElementById(id).classList.toggle("hidden", !picks.length);
  document.getElementById("planUtility").classList.toggle("empty-plan", !picks.length);
  if(!picks.length){
    list.innerHTML=`<div class="plan-empty"><p><strong>${tr('plan.emptyTitle')}</strong></p><p>${tr('plan.empty')}</p><div class="today-empty-actions"><a class="btn-solid" href="#today">${tr('plan.browseToday')}</a><a class="btn" href="#calendar">${tr('plan.browseCalendar')}</a></div></div>`;
    return;
  }
  const groups={};
  for (const p of picks) {
    if (!groups[p.dateStr]) groups[p.dateStr] = [];
    groups[p.dateStr].push(p);
  }
  const today=dateStrOf(new Date());
  list.innerHTML=Object.keys(groups).sort().map(ds=>{
    const d=parseDateStr(ds);
    // Re-read the day so a pick that has since been cancelled says so. Past
    // picks are left alone: the daily run prunes past dated sessions.
    const day=getEventsForDate(d, PAGE_EVENTS_CTX);
    const live=Object.fromEntries(day.map(e=>[e.id,e]));
    const card=p=>{
      const e=live[p.id], item=e||p, time=timeText(item), upcoming=(p.endDate||p.dateStr)>=today;
      const gone=!e && upcoming ? `<span class="state-tag">${tr('state.gone')}</span>` : "";
      // A pick keeps what was saved; the schedule as it is now wins.
      return activityCard({...p, ...e, id:p.id}, {
        context:'plan', heading:'h4', url:p.url, timeText:time, timeHtml:`<bdi>${escapeHtml(time)}</bdi>`,
        stateHtml: e ? stateHTML(e) : gone, fresh: e ? freshnessOf(e) : null,
        extraTags: adaptiveTagHTML(p.title),
        addable: !!e && !e.state && upcoming,
        tellApart: e ? tellApart(e, day) : [],
        details: `${joinHTML(item)}${e ? goLinksHTML(e)+venueLinkHTML(e)+reportHTML(e) : ""}`,
      });
    };
    return `<div class="plan-group"><h3>${fmtDate(d,'dayYear')}</h3><ul class="card-list">${groups[ds].map(card).join("")}</ul></div>`;
  }).join("");
}
/* Calendar nav + plan actions + delegated pick/remove clicks (wired once) */
(function wireCalendarOnce(){
  const prev=document.getElementById("calPrev"), next=document.getElementById("calNext"), today=document.getElementById("calToday");
  if(prev) prev.onclick=()=>{ calCursor.m--; if(calCursor.m<0){calCursor.m=11;calCursor.y--;} calFocusStr=null; renderCalendar(); };
  if(next) next.onclick=()=>{ calCursor.m++; if(calCursor.m>11){calCursor.m=0;calCursor.y++;} calFocusStr=null; renderCalendar(); };
  if(today) today.onclick=()=>{ const n=new Date(); calCursor={y:n.getFullYear(),m:n.getMonth()}; selectedDateStr=dateStrOf(n); calFocusStr=selectedDateStr; syncDayInUrl(); renderCalendar(); renderDayDetail(); };
  const clear=document.getElementById("planClear");
  // The button hides with the last pick, so focus moves to the heading.
  if(clear) clear.onclick=()=>{ picks=[]; savePicks(); render(); document.getElementById("planHeading").focus(); showPlanStatus(tr('plan.cleared')); };
  const dl=document.getElementById("planDownload");
  if(dl) dl.onclick=()=>{
    const lines=[tr('plan.fileTitle'),""];
    let last="";
    picks.forEach(p=>{ const d=parseDateStr(p.dateStr); const h=fmtDate(d,'dayYear'); if(h!==last){ lines.push(h); last=h; } const live=getEventsForDate(d, PAGE_EVENTS_CTX).find(e=>e.id===p.id); lines.push(`  • ${timeText(live||p)} — ${p.title}`); lines.push(`    ${p.venue}`); if(p.url) lines.push(`    ${p.url}`); for(const t of joinText(joinInfo(p, JOIN_DATA))) lines.push(`    ${t}`); });
    downloadFile("our-plan.txt", lines.join("\n"), "text/plain");
  };
  const ics=document.getElementById("planIcs");
  if(ics) ics.onclick=()=>{
    // Only what is still coming up and still running, as the schedule has it now.
    const today=dateStrOf(new Date());
    const live=picks.filter(p=>(p.endDate||p.dateStr)>=today)
      .map(p=>getEventsForDate(parseDateStr(p.dateStr), PAGE_EVENTS_CTX).find(e=>e.id===p.id))
      .filter(e=>e && !e.state);
    const left=picks.length-live.length;
    const note=left?tr('plan.leftOut',{n:left}):"";
    if(!live.length){ showPlanStatus(tr('plan.nothingToAdd',{note})); return; }
    downloadIcs("my-plan.ics", live);
    showPlanStatus(tr('plan.icsDone',{n:live.length, note}));
  };
  const share=document.getElementById("planShare");
  if(share) share.onclick=()=>{
    const today=dateStrOf(new Date());
    const upcoming=picks.filter(p=>(p.endDate||p.dateStr)>=today);
    if(!upcoming.length){ showPlanStatus(tr('plan.nothingShare')); return; }
    shareLink(planLink(pageBase(), upcoming), tr('share.planTitle'), showPlanStatus);
  };
  const shareView=document.getElementById("shareView");
  if(shareView) shareView.onclick=()=>shareLink(currentViewLink(), document.title, (message)=>{ document.getElementById("shareStatus").textContent=message; });
  const print=document.getElementById("printWeek");
  if(print) print.onclick=()=>{ renderPrintSheet(); window.print(); };
  window.addEventListener("beforeprint", renderPrintSheet);
  // Only a new plan link redraws the offer: an in-page link (#fees, a venue)
  // must not throw away one that has not been answered.
  window.addEventListener("hashchange", ()=>{ if(location.hash.startsWith("#plan=") && renderSharedPlan()) document.getElementById("sharedHeading").focus(); });
  const ex=document.getElementById("planExport");
  if(ex) ex.onclick=()=>{
    downloadFile(`${tr('page.title').toLowerCase()}-picks.json`, JSON.stringify(picks,null,2), "application/json");
  };
  const im=document.getElementById("planImport"), imFile=document.getElementById("planImportFile");
  if(im && imFile){
    im.onclick=()=>imFile.click();
    imFile.onchange=()=>{
      const f=imFile.files?.[0]; if(!f) return;
      const r=new FileReader();
      r.onload=()=>{
        try{
          const data=JSON.parse(r.result);
          if(!Array.isArray(data)) throw new Error("not a list");
          let added=0;
          data.forEach(raw=>{
            // loadPick checks the shape before anything from the file is
            // trusted, and urls must be http(s) — anything else is dropped.
            const p = loadPick(raw);
            if(p && !Number.isNaN(parseDateStr(p.dateStr).getTime()) && !isPicked(p.id)){
              picks.push({...p, url: safeUrl(p.url)});
              added++;
            }
          });
          picks.sort(byDayAndTime);
          savePicks(); render();
          if(added===0) showPlanStatus(tr('plan.noNew'));
          else showPlanStatus(tr('plan.imported',{n:added}));
        }catch(_e){ showPlanStatus(tr('plan.importError')); }
        imFile.value="";
      };
      r.readAsText(f);
    };
  }
  document.addEventListener("click",async e=>{
    // A timeline title opens that activity's full card in the list.
    const cardLink=e.target.closest("[data-card-link]");
    if(cardLink){
      const card=document.getElementById(cardLink.dataset.cardLink); if(!card) return;
      e.preventDefault();
      const more=card.querySelector("details");
      if(more) more.open=true;
      card.scrollIntoView({block:'start'});
      more?.querySelector("summary").focus({preventScroll:true});
      return;
    }
    const bookLink=e.target.closest("[data-book]");
    if(bookLink){ count(...bookLink.getAttribute("data-book").split(" ").map(type=>`book/${type}`)); return; }
    const copyBtn=e.target.closest("#copyDayLink");
    if(copyBtn){
      const ok=await copyText(currentViewLink());
      copyBtn.textContent=tr(ok ? 'day.copiedShort' : 'day.copyShort');
      announce(tr(ok ? 'day.copied' : 'day.copyFailed'));
      setTimeout(()=>{ copyBtn.textContent=tr('day.copyShort'); }, 2000);
      return;
    }
    const icsBtn=e.target.closest("[data-ics-id]");
    if(icsBtn){
      const ev=EVENT_REGISTRY[icsBtn.getAttribute("data-ics-id")];
      if(ev){ countActivity('calendar', ev); downloadIcs(`${slugify(ev.title)}-${ev.dateStr}.ics`, [ev]); announce(tr('ics.downloaded',{title:ev.title})); }
      return;
    }
    const cell=e.target.closest("[data-cal-date]");
    if(cell){
      selectedDateStr=cell.getAttribute("data-cal-date"); calFocusStr=selectedDateStr;
      const d=parseDateStr(selectedDateStr); calCursor={y:d.getFullYear(),m:d.getMonth()};
      syncDayInUrl(); keepFocus(renderCalendar); renderDayDetail();
      announce(tr('day.showing',{day:cell.getAttribute("aria-label")}));
      return;
    }
    if(e.target.closest("#todayClear")){ clearTodayFilters(); return; }
    const dayLink=e.target.closest("[data-open-day]");
    if(dayLink && !(e.button || e.metaKey || e.ctrlKey || e.shiftKey)){ e.preventDefault(); openDay(dayLink.getAttribute("data-open-day")); return; }
    const pick=e.target.closest("[data-pick-id]");
    if(pick){ keepFocus(()=>togglePick(pick.getAttribute("data-pick-id"))); return; }
    const rem=e.target.closest("[data-remove-id]");
    if(rem){
      rem.focus();
      keepFocus(()=>{ picks=picks.filter(p=>p.id!==rem.getAttribute("data-remove-id")); savePicks(); render(); });
      announce(tr('plan.removedOne'));
    }
  });
  document.getElementById("calRows")?.addEventListener("keydown",e=>{
    const cell=e.target.closest("[data-cal-date]");
    if(!cell || e.altKey || e.ctrlKey || e.metaKey) return;
    const target=calendarKeyTarget(cell.getAttribute("data-cal-date"), e.key, LANGS[lang].dir==="rtl");
    if(!target) return;
    e.preventDefault();
    calFocusStr=target;
    const d=parseDateStr(target); calCursor={y:d.getFullYear(),m:d.getMonth()};
    renderCalendar();
    document.querySelector(`[data-cal-date="${target}"]`)?.focus();
  });
})();
/* ===== REPORT A MISTAKE and SUGGEST, without an account ===== */
(()=>{
  if(!reportForm || !document.getElementById("reportDialog")?.showModal) return;
  const byId=(id)=>document.getElementById(id);
  // Cloudflare's spam check, loaded once, when someone first opens a form.
  let library=null;
  const loadLibrary=()=>library ||= new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    // No turnstile.ready(): it refuses a script added this way.
    script.onload=resolve;
    script.onerror=()=>{ script.remove(); library=null; reject(); };
    document.head.appendChild(script);
  });

  /* One dialog, its ids starting with name. missing() gives the first unfilled
     required field, body() what is posted, draft() what the form is about. */
  function wire({ name, openers, prepare, missing, body, draft, checkFailed, failed }){
    const dialog=byId(`${name}Dialog`), form=byId(`${name}Form`), done=byId(`${name}Done`);
    const error=byId(`${name}Error`), status=byId(`${name}Status`), send=byId(`${name}Send`);
    let opener=null, widget=null, loading=false, token="", sending=false, errorKey="";
    byId(`${name}FormRow`).hidden=false;

    const fail=(key)=>{ errorKey=key; error.textContent=tr(key); };
    const clearError=()=>{ error.textContent=""; for(const el of form.querySelectorAll("[aria-invalid]")) el.removeAttribute("aria-invalid"); };
    function loadCheck(){
      if(widget!==null || loading) return;
      loading=true;
      loadLibrary().then(()=>{
        const box=byId(`${name}Turnstile`);
        widget=window.turnstile.render(box, {
          sitekey: REPORT_CONFIG.turnstileSiteKey,
          // The flexible widget is at least 300px wide; a small phone has less.
          size: box.clientWidth < 300 ? "compact" : "flexible",
          language: {fa:"fa", zh:"zh-cn"}[lang] || "en",
          // A failed send stays on screen: the reset after it brings a new token.
          callback: t=>{ token=t; if(errorKey!==failed) error.textContent=""; },
          "expired-callback": ()=>{ token=""; },
          "error-callback": ()=>{ token=""; fail(checkFailed); },
        });
      }, ()=>fail(checkFailed)).finally(()=>{ loading=false; });
    }
    document.addEventListener("click", e=>{
      const button=e.target.closest(openers);
      if(!button) return;
      opener=button;
      // Start afresh after a sent form; otherwise keep what was typed.
      if(!done.hidden) form.reset();
      prepare?.(button);
      done.hidden=true; form.hidden=false; status.textContent="";
      clearError();
      dialog.showModal();
      form.querySelector("textarea").focus();
      loadCheck();
    });
    dialog.addEventListener("click", e=>{ if(e.target.closest("[data-report-close]")) dialog.close(); });
    // The list may have been drawn again while the form was open.
    dialog.addEventListener("close", ()=>{
      if(opener && !opener.isConnected) (document.querySelector(`[aria-label="${CSS.escape(opener.getAttribute("aria-label")||"")}"]`) || byId("dayList"))?.focus();
    });
    form.addEventListener("input", clearError);
    form.addEventListener("submit", async e=>{
      e.preventDefault();
      if(sending) return;
      clearError();
      const gap=missing(form);
      if(gap){ gap.el.setAttribute("aria-invalid","true"); fail(gap.key); gap.el.focus(); return; }
      if(!token){ fail('form.needCheck'); loadCheck(); return; }
      const about=draft?.();
      sending=true; send.setAttribute("aria-disabled","true"); status.textContent=tr('form.sending');
      const abort=new AbortController(), timer=setTimeout(()=>abort.abort(), 20000);
      try{
        const res=await fetch(REPORT_CONFIG.endpoint, {
          method:"POST", headers:{"Content-Type":"application/json"}, signal:abort.signal,
          body: JSON.stringify({...body(new FormData(form), opener), token}),
        });
        if(!res.ok) throw new Error(`HTTP ${res.status}`);
        // Closed and reopened for another activity meanwhile: leave that draft alone.
        if(draft?.()!==about) return;
        form.reset(); form.hidden=true; done.hidden=false; status.textContent="";
        byId(`${name}Thanks`).focus();
      }catch(_e){ if(draft?.()===about){ status.textContent=""; fail(failed); } }
      finally{
        clearTimeout(timer); sending=false; send.removeAttribute("aria-disabled");
        // A token works once.
        token=""; if(widget!==null) window.turnstile.reset(widget);
      }
    });
  }

  const activity=byId("reportActivity"), what=byId("reportWhat");
  wire({
    name:"report", openers:"[data-report], #reportOpen", checkFailed:'form.checkFailed', failed:'form.failed',
    prepare: button=>{
      const about=button.dataset.report || "";
      // Keep what was typed if the same activity's form is opened again.
      if(!byId("reportDone").hidden || activity.dataset.about!==about){ byId("reportForm").reset(); activity.value=about; activity.dataset.about=about; }
      byId("reportGithub").href=button.dataset.reportUrl || reportUrl(null, location.href);
    },
    draft: ()=>activity.dataset.about,
    missing: ()=>what.value.trim() ? null : {el:what, key:'form.needWhat'},
    body: (data, opener)=>({...Object.fromEntries(data), page:opener.dataset.reportPage || location.href}),
  });
  wire({
    name:"suggest", openers:"#suggestOpen", checkFailed:'suggest.checkFailed', failed:'suggest.failed',
    missing: form=>{
      for(const [id,key] of [["suggestWhat",'suggest.needWhat'],["suggestWhere",'suggest.needWhere']])
        if(!byId(id).value.trim()) return {el:byId(id), key};
      return form.querySelector("[name=who]:checked") ? null : {el:form.querySelector("[name=who]"), key:'suggest.needWho'};
    },
    // No "what": a Worker that only knows reports then refuses it.
    body: data=>({...Object.fromEntries(data), kind:"suggestion", who:data.getAll("who")}),
  });
})();
/* ===== END REPORT A MISTAKE ===== */
/* Sources tabs (bottom section) */
(function wireSourceTabs(){
  const tabs=[...document.querySelectorAll("[data-src-tab]")];
  if(!tabs.length) return;
  const activate=(tab)=>{
    const key=tab.getAttribute("data-src-tab");
    tabs.forEach(x=>{ const on=x===tab; x.classList.toggle("active",on); x.setAttribute("aria-selected", on?"true":"false"); x.tabIndex=on?0:-1; });
    document.querySelectorAll("[data-src-panel]").forEach(panel=>{
      panel.classList.toggle("hidden", panel.getAttribute("data-src-panel")!==key);
    });
  };
  tabs.forEach((tab, i)=>{
    tab.onclick=()=>activate(tab);
    // Arrow, Home and End keys move between tabs and activate the new one.
    tab.onkeydown=(e)=>{
      const forward=(i+1)%tabs.length, back=(i+tabs.length-1)%tabs.length, rtl=LANGS[lang].dir==="rtl";
      const to={ArrowRight:rtl?back:forward, ArrowLeft:rtl?forward:back, Home:0, End:tabs.length-1}[e.key];
      if(to===undefined) return;
      e.preventDefault();
      tabs[to].focus();
      activate(tabs[to]);
    };
  });
})();
/* One render path: filters, Up Next, calendar, day detail, plan. The
   event registry is rebuilt on every render, so it stays bounded to the
   events on screen instead of growing forever. */
function render(){
  for (const k of Object.keys(EVENT_REGISTRY)) delete EVENT_REGISTRY[k];
  // A shared plan's cards are not rewritten here, and their buttons look events
  // up in the registry: register their days again, whatever month is shown.
  for (const w of planFromHash(location.hash)) getEventsForDate(parseDateStr(w.dateStr), PAGE_EVENTS_CTX);
  renderAreaFilter();
  applyFiltersToPage();
  renderUpNext();
  renderToday();
  renderCalendar();
  renderDayDetail();
  renderPlan();
  renderFollowing();
  renderSourceStatus();
  renderCamps();
  renderHolidays();
  renderSignups();
  renderFeeHelp();
  if (planStatusPending) { showPlanStatus(tr(planStatusPending)); planStatusPending = null; }
}

/* The break section and the sign-up cards. Blurbs are author-written HTML
   (bold, links) — data/highlights.json is repo content, not user input, so it
   renders as-is. The section is about one period from data/seasons.json and
   hides when none is current or near; a highlight shows with its period, until
   its expiresAfter date. */
function periodName(p){ return p.name?.[lang] ?? tr(`period.kind.${p.kind}`); }
function renderPeriod(period, today){
  const tab = document.getElementById('tab-camps');
  const dates = period ? [period.start, period.end].map((ds) => fmtDate(ds, 'monthDayShort')) : [];
  const [start, end] = dates;
  const oneDay = !!period && period.start === period.end;
  const range = !period ? '' : oneDay ? start : `${start} – ${end}`;
  if (tab) tab.innerHTML = tr('tab.breaks') + (period ? `<span class="tab-dates">${escapeHtml(range)}</span>` : '');
  if (!period) return;
  const words = { name: escapeHtml(periodName(period)), start: escapeHtml(start), end: escapeHtml(end) };
  document.getElementById('holidaysHeading').innerHTML = tr(oneDay ? 'holidays.headingDay' : 'holidays.heading', words);
  document.getElementById('holidaysBadge').innerHTML = tr(today >= period.start ? 'holidays.badgeNow' : 'holidays.badgeSoon', words);
  const note = period.note?.[lang];
  document.getElementById('holidaysIntro').innerHTML = `${tr(oneDay ? 'holidays.introDay' : 'holidays.intro', words)}${note ? ` ${escapeHtml(note)}` : ''}`;
  document.getElementById('holidayClosures').innerHTML = noticesDuring(NOTICES, period).map((n) =>
    `<li><strong>${escapeHtml(stateLabel(n.type))} · ${escapeHtml(dateRange([n.from, n.to]))}:</strong> ${published(n.message)} <a href="${escapeHtml(safeUrl(n.url))}" target="_blank" rel="noopener">${tr('link.source')} ↗</a></li>`).join('');
  const link = (url, title) => `<a href="${escapeHtml(safeUrl(url))}" target="_blank" rel="noopener">${title}</a>`;
  const links = [...(period.links ?? []).map((l) => link(l.url, published(l.title))),
    tr('holidays.checked', { links: link(period.source, published(period.district ?? tr('link.source'))), date: escapeHtml(fmtDate(period.checked)) })];
  document.getElementById('holidaysSources').innerHTML = tr('holidays.sources', { links: links.join(' · ') });
}
function renderHolidays(){
  const section = document.getElementById('holidays');
  const list = document.getElementById('holidayList');
  if (!section || !list) return;
  const today = dateStrOf(new Date());
  const period = shownPeriod(SEASONS, today, currentAreas(), HOME_AREA);
  renderPeriod(period, today);
  section.classList.toggle('hidden', !period);
  const items = !period ? [] : (HIGHLIGHTS.holidays || []).filter((h) => h.period === period.id &&
    (!h.expiresAfter || today <= h.expiresAfter) &&
    (h.always || (basicMatch(h) && extraMatch({title:h.title, dateStr:h.date}))));
  list.innerHTML = items.map((h) => {
    const activity = { id: `holiday-${h.date}-${slugify(h.title)}`, title: h.title, kind: 'Holiday', activityTypes: h.activityTypes, dateStr: h.date, venueIds: h.venueIds, ...(!h.always && { ages: h.ages, adultParticipates: h.adultParticipates, source: h.source }) };
    const tag = h.tag ? `<span class="tag ${escapeHtml(h.tagClass || 'tag-free')}">${published(h.tag)}</span>` : '';
    const date = h.dateBox ? `<span class="card-datebox" lang="en" dir="ltr">${h.dateBox}</span>` : escapeHtml(fmtDate(h.date, 'day'));
    return activityCard(activity, {
      context: 'highlight', tag: 'article', heading: 'h3', timeHtml: date, timeText: fmtDate(h.date, 'day'),
      venueHtml: venueNames(h.venueIds), priceTag: h.tag ? { text: h.tag, html: tag } : null, noJoin: h.always, className: h.always ? 'closed' : '',
      noteHtml: `<p class="card-blurb" lang="en" dir="ltr">${h.blurb}</p>`,
      details: h.always ? '' : joinHTML(activity),
      fallback: h.always ? null : { href: '#calendar', label: tr('nav.calendar'), translated: true },
    });
  }).join('');
}

function renderSignups(){
  const section = document.getElementById('signups');
  const grid = document.getElementById('signupGrid');
  const noticeEl = document.getElementById('signupNotice');
  if (!section || !grid) return;
  const today = dateStrOf(new Date());
  const notice = HIGHLIGHTS.notice;
  const noticeLive = notice && (!notice.expiresAfter || today <= notice.expiresAfter);
  if (noticeEl) {
    noticeEl.classList.toggle('hidden', !noticeLive);
    if (noticeLive) noticeEl.innerHTML = `<strong>${published(notice.title)}</strong><p lang="en" dir="ltr">${notice.body}</p>`;
  }
  const items = (HIGHLIGHTS.signups || []).filter((s) =>
    (!s.expiresAfter || today <= s.expiresAfter) &&
    basicMatch(s) && extraMatch({title:s.title, priceDate:today}));
  grid.innerHTML = items.map((s) => {
    const label = s.sourceLabel ? published(s.sourceLabel) : escapeHtml(s.source.map(sourceLabel).filter(Boolean).join(' · '));
    const activity = { id: `signup-${slugify(s.title)}`, title: s.title, kind: 'Sign-up', activityTypes: s.activityTypes, dateStr: today, venueIds: s.venueIds, ages: s.ages, adultParticipates: s.adultParticipates, source: s.source };
    const [join] = joinInfo(activity, JOIN_DATA);
    return activityCard(activity, {
      context: 'highlight', tag: 'article', heading: 'h3', typeLabel: tr('card.signup'), timeHtml: published(withoutPrice(s.when, join.price)), timeText: withoutPrice(s.when, join.price),
      venueHtml: venueNames(s.venueIds), extraTags: label ? `<span class="source-tag">${label}</span>` : '',
      details: `<p class="card-blurb" lang="en" dir="ltr">${s.body}</p>${joinHTML(activity)}`,
      fallback: join.source ? { href: join.source, label: tr('join.source'), external: true, translated: true } : null,
    });
  }).join('');
  if (!items.length) grid.innerHTML = `<p class="empty">${tr('signups.none')}</p>`;
}

/* ===== SCHOOL-BREAK CAMPS =====
   Each camp once, with its whole date range, grouped by break. */
function renderCamps(){
  const el=document.getElementById("campList"); if(!el) return;
  const today=dateStrOf(new Date());
  const open=new Set([...el.querySelectorAll("details[open]")].map(d=>d.dataset.break));
  const fresh=freshness({sourceId:"nvrc-camps", auto:true, dateStr:today}, SOURCE_STATUS, today);
  const summer=unpublishedSummer(CAMPS.camps, today);
  const breaks=campBreaks(CAMPS.camps, today);
  const notes=[
    `<p class="src"><span class="fresh ${fresh.warn?'fresh-warn':''}">${escapeHtml(fresh.text)}</span></p>`,
    CAMPS.registration ? `<p><strong>${tr('camps.registration')}</strong> “<bdi lang="en">${escapeHtml(CAMPS.registration.note)}</bdi>” ${extLink(CAMPS.registration.url,tr('camps.registrationLink'))}</p>` : `<p>${tr('camps.registrationUnread')}</p>`,
    summer ? `<p>${tr('camps.summer',{year:summer})}</p>` : "",
    breaks.length ? "" : `<p>${tr('camps.none')}</p>`,
  ].join("");
  const groups=breaks.map((b,i)=>{
    const shown=ageFilterMatchList(b.camps);
    const rows=shown.map(c=>{
      // Link the first day the filters let through, or the calendar would hide it.
      const first=c.dates.find(ds=>extraMatch(campEventsOn(ds, [c])[0])) ?? c.dates[0];
      const id=campEventsOn(c.dates[0], [c])[0].id;
      const e=getEventsForDate(parseDateStr(first), PAGE_EVENTS_CTX).find(x=>x.id===id);
      return eventCard(e, {
        context:'camps', heading:'h3',
        timeHtml:`${escapeHtml(dateRange(c.dates))} · ${tr('camps.days',{n:c.dates.length})} · ${escapeHtml(fmtRange(c))}`,
        fresh:null, noteHtml: c.status ? `<p class="card-note${c.status==='open'?'':' card-full'}">${escapeHtml(joinInfo(e, JOIN_DATA)[0].note)}</p>` : "",
        details:`<a class="card-day-link" href="?day=${first.replaceAll('-','')}">${tr('camps.see',{date:escapeHtml(dateRange([first]))})}</a>`,
      });
    }).join("");
    const heading=tr(`camps.break.${b.season}`,{year:b.year, month:fmtDate(b.from,'month')});
    return `<details class="camp-break" data-break="${b.key}"${open.has(b.key)||(!el.dataset.shown&&i===0)?" open":""}><summary>${tr('camps.summary',{name:escapeHtml(heading), range:escapeHtml(b.range), n:shown.length})}</summary><ul class="card-list">${rows||`<li class="src">${tr('camps.noMatch')}</li>`}</ul>${b.teens?"":`<p class="src">${tr('camps.noTeens')}</p>`}</details>`;
  }).join("");
  el.innerHTML=groups+notes;
  el.dataset.shown="1";
}
function ageFilterMatchList(camps){
  return sourceMatch('nvrc') ? camps.filter(c=>basicMatch({...c, kind:'Day camp', source:'nvrc', adultParticipates:false}) && areaFilterMatch(c) && c.dates.some(ds=>extraMatch(campEventsOn(ds, [c])[0]))) : [];
}

/* ===== NEAR ME =====
   The position is asked for only when the visitor presses the button, and is
   kept in `here` alone: never saved, put in a URL or sent anywhere. */
let nearMeRequest = 0;
function nearMeHTML(where){
  const label = tr(here ? 'near.usual' : nearMeState==='asking' ? 'near.locating' : 'near.sort');
  const note = `near-note-${where}`;
  const failed = nearMeState==='failed' ? `<span>${tr('near.unavailable')}</span>` : '';
  return `<div class="near-me"><button type="button" class="chip" data-near-me aria-describedby="${note}">${label}</button>${failed}<span class="sr-only" id="${note}">${tr(`near.${nearMeState}`)}</span></div>`;
}
function updateNearMe(state, position){
  nearMeState = state;
  here = position;
  // Re-rendering replaces the button, so put focus back on its successor.
  // The answer can arrive after the visitor has moved on, so keep any other
  // focus in the day or the venue cards too.
  const id = document.activeElement?.closest('[data-near-me]')?.closest('#venues, #dayDetail, #today')?.id;
  keepFocus(renderDayDetail);
  keepFocus(renderToday);
  renderVenueList();
  if (id) document.querySelector(`#${id} [data-near-me]`)?.focus({ preventScroll: true });
  if (state !== 'asking') announce(tr(state === 'off' ? 'near.restored' : `near.${state}`));
}
function toggleNearMe(){
  const request = ++nearMeRequest;
  if (here) { updateNearMe('off', null); return; }
  if (!navigator.geolocation) { updateNearMe('failed', null); return; }
  updateNearMe('asking', null);
  navigator.geolocation.getCurrentPosition(
    (p) => { if (request === nearMeRequest) updateNearMe('on', { lat: p.coords.latitude, lon: p.coords.longitude }); },
    () => { if (request === nearMeRequest) updateNearMe('failed', null); },
    { timeout: 15000, maximumAge: 300000 },
  );
}
document.addEventListener('click', (ev) => {
  const button = ev.target.closest('[data-near-me]');
  if (!button) return;
  button.focus({ preventScroll: true }); // Safari does not focus a clicked button
  toggleNearMe();
});
/* ===== END NEAR ME ===== */

/* The venue cards do not depend on the filters, so render() leaves them alone
   and they keep whatever the visitor has opened. A link to #venue-<id> opens
   that card. */
function openLinkedVenue(){
  const card = location.hash.startsWith('#venue-') && document.getElementById(location.hash.slice(1));
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ block: 'start' });
}
function renderVenueList(){
  const list = document.getElementById('venueList');
  if (!list) return;
  const open = [...list.querySelectorAll('details[open]')].map((d) => d.id);
  // Cards move when sorted, so note the focused one by id.
  const focused = list.contains(document.activeElement) ? document.activeElement : null;
  const card = focused?.closest('.venue');
  const index = card ? [...card.querySelectorAll('summary,a[href],button')].indexOf(focused) : -1;
  list.innerHTML = venuesHtml(VENUES, escapeHtml, here, venueFollowHTML);
  for (const id of open) document.getElementById(id).open = true;
  if (card) document.getElementById(card.id).querySelectorAll('summary,a[href],button')[index]?.focus({ preventScroll: true });
  document.getElementById('venuesNearMe').innerHTML = nearMeHTML('venues');
  document.getElementById('venuesChecked').textContent = tr('venues.checked', { date: fmtDate(VENUES.checked) });
}
function renderVenues(){
  if (!document.getElementById('venueList')) return;
  renderVenueList();
  window.addEventListener('hashchange', openLinkedVenue);
  // A second tap on the same link does not change the hash.
  document.addEventListener('click', (ev) => {
    if (ev.target.closest('a.venue-link')) setTimeout(openLinkedVenue, 0);
  });
  openLinkedVenue();
}

/* ===== FOLLOWING (scripts/follow.mjs) =====
   Kept in this browser only. The page holds its schedule, so it compares it
   with what was followed and last seen; nothing is sent to a server. */
function readFollows(){
  try { return loadFollows(JSON.parse(localStorage.getItem(FOLLOW_KEY))); } catch (_e) { return emptyFollows(); }
}
let follows = readFollows();
function followStatus(message){ const el=document.getElementById("followStatus"); if(el) el.textContent=message; }
const followVenueId = (e) => venueFor(e, VENUES.venues)?.id ?? "";
let followIndexCache = null;
function followIndex(){
  const today=dateStrOf(new Date());
  if(followIndexCache?.from!==today){
    // Its own register, so months of events do not pile up in EVENT_REGISTRY.
    const ctx={...PAGE_EVENTS_CTX, register:(e)=>e};
    followIndexCache=scheduleIndex(today, ds=>getEventsForDate(parseDateStr(ds), ctx), followVenueId);
  }
  return followIndexCache;
}
function followWords(){
  return {
    locale: LANGS[lang].locale,
    changes: tr('follow.notice.changes'),
    digest: tr('follow.notice.digest'),
    more: tr('follow.notice.more'),
    kinds: followKinds(),
  };
}
function followKinds(){
  return { added: tr('follow.kind.added'), removed: tr('follow.kind.removed'), cancelled: tr('follow.kind.cancelled'), closed: tr('follow.kind.closed'), time: tr('follow.kind.time'), restored: tr('follow.kind.restored') };
}
/* The service worker cannot read localStorage, so it gets a copy. */
const followStore = {
  async read(name){ try { const hit=await (await caches.open(FOLLOW_CACHE)).match(`${name}.json`); return hit ? await hit.json() : null; } catch (_e) { return null; } },
  async write(name, value){ try { await (await caches.open(FOLLOW_CACHE)).put(`${name}.json`, new Response(JSON.stringify(value))); } catch (_e) {} },
};
function saveFollows(state){
  follows=state;
  try { localStorage.setItem(FOLLOW_KEY, JSON.stringify(state)); } catch (_e) { followStatus(tr('follow.saveError')); }
  followStore.write('follows', { state, words: followWords() });
}
function canNotify(){ return 'Notification' in window && Notification.permission==='granted'; }
async function browserNotify({title, body, tag}){
  if(!canNotify()) return;
  const options={body, tag, icon:'icon-192.png'};
  try {
    const registration=await navigator.serviceWorker?.getRegistration();
    if(registration?.active) await registration.showNotification(title, options);
    else new Notification(title, options);
  } catch (_e) {}
}
/* Where the browser allows it (an installed app in Chrome or Edge), it wakes the
   service worker now and then to look for changes while the site is closed. */
async function setBackgroundCheck(on){
  try {
    const registration=await navigator.serviceWorker.ready;
    if(on) await registration.periodicSync?.register(FOLLOW_CACHE, {minInterval: 12*60*60*1000});
    else await registration.periodicSync?.unregister(FOLLOW_CACHE);
  } catch (_e) {}
}
function toggleFollow(kind, key, item){
  const state=readFollows(), list={...state[kind]};
  const on=!Object.hasOwn(list, key);
  if(on) list[key]=item; else delete list[key];
  saveFollows(rebase({...state, [kind]:list}, followIndex(), DATA_UPDATED));
  const name=item?.title ?? item?.name ?? state[kind][key]?.title ?? state[kind][key]?.name;
  announce(tr(on ? 'follow.added' : 'follow.removed', {title:name}));
}
function followButtonHTML(e){
  const venue=followVenueId(e), key=followKey(venue, e.title);
  const on=Object.hasOwn(follows.activities, key);
  return `<button type="button" class="ics-btn follow-btn" data-follow="${escapeHtml(key)}" data-title="${escapeHtml(e.title)}" data-venue="${escapeHtml(venue)}" aria-pressed="${on}" aria-label="${escapeHtml(tr(on ? 'follow.followingLabel' : 'follow.label', {title:e.title}))}">${tr(on ? 'follow.following' : 'follow.follow')}</button>`;
}
function venueFollowHTML(v){
  const on=Object.hasOwn(follows.venues, v.id);
  return `<button type="button" class="ics-btn follow-btn" data-follow-venue="${escapeHtml(v.id)}" data-title="${escapeHtml(v.name)}" aria-pressed="${on}">${tr(on ? 'follow.followingVenue' : 'follow.venue')}</button>`;
}
function followDay(c){
  return `${escapeHtml(fmtDate(c.date,'dayShort'))}${c.start ? ` · ${escapeHtml(c.start && c.end ? fmtRange(c) : fmtTime(c.start))}` : c.timeLabel ? ` · ${published(c.timeLabel)}` : ""}`;
}
function renderFollowing(){
  const section=document.getElementById("following"), body=document.getElementById("followBody"); if(!section||!body) return;
  const any=followsAnything(follows);
  section.classList.toggle("hidden", !any && !follows.notify);
  const changed=follows.news.filter(c=>c.date>=dateStrOf(new Date())).length;
  const link=document.getElementById("todayFollow");
  link.classList.toggle("hidden", !any && !follows.notify);
  link.textContent=changed ? tr('follow.startChanges',{n:changed}) : tr('follow.heading');
  if(!any && !follows.notify){ body.innerHTML=""; return; }
  const today=dateStrOf(new Date());
  const kinds=followKinds();
  const news=follows.news.filter(c=>c.date>=today);
  const week=any ? weekAhead(follows, followIndex(), today) : [];
  const row=(title, attribute, value)=>`<li><strong>${published(title)}</strong><button type="button" class="ics-btn" ${attribute}="${escapeHtml(value)}" aria-label="${escapeHtml(tr('follow.unfollowLabel',{title}))}">${tr('follow.unfollow')}</button></li>`;
  const on=follows.notify && canNotify();
  // A followed venue can list dozens in a week: fold a long list, and keep it open once opened.
  const open=week.length<=10 || !!body.querySelector("details[open]");
  body.innerHTML=
    (news.length?`<h3>${tr('follow.newsHeading')}</h3><ul>${news.map(c=>`<li><strong>${escapeHtml(kinds[c.kind] ?? "")}</strong>: ${published(c.title)}, ${followDay(c)}</li>`).join("")}</ul><div class="plan-actions"><button type="button" class="btn-outline" data-follow-action="seen">${tr('follow.seen')}</button></div>`:"")+
    (any?`<h3>${tr('follow.weekHeading')}</h3>${week.length?`<details${open?" open":""}><summary>${tr('follow.weekCount',{n:week.length})}</summary><ul>${week.map(c=>`<li>${followDay(c)} · ${published(c.title)}</li>`).join("")}</ul></details>`:`<p>${tr('follow.weekEmpty')}</p>`}
    <h3>${tr('follow.listHeading')}</h3><ul class="follow-list">${Object.entries(follows.venues).map(([id,v])=>row(v.name, 'data-unfollow-venue', id)).join("")}${Object.entries(follows.activities).map(([key,a])=>row(a.title, 'data-unfollow', key)).join("")}</ul>`:"")+
    `<h3>${tr('follow.notifyHeading')}</h3><div class="plan-actions"><button type="button" class="${on?'btn-outline':'btn-solid'}" data-follow-action="notify">${tr(on?'follow.notifyOff':'follow.notifyOn')}</button>${on?`<button type="button" class="${follows.digest?'btn-solid':'btn-outline'}" data-follow-action="digest" aria-pressed="${follows.digest}">${tr('follow.digest')}</button>`:""}</div>
    <p class="plan-blurb">${tr('follow.notifyNote')}</p>`;
}
// render() leaves a shared plan's cards alone, so rewrite them for the button.
function refreshFollowing(){ keepFocus(()=>{ render(); renderSharedPlan(); }); renderVenueList(); }
async function followAction(action){
  const today=dateStrOf(new Date());
  if(action==="seen"){ saveFollows({...readFollows(), news:[], rev:follows.rev+1}); }
  else if(action==="digest"){ saveFollows(setDigest(readFollows(), !follows.digest, today)); }
  else if(follows.notify && canNotify()){
    saveFollows(setNotify(readFollows(), false, today));
    setBackgroundCheck(false);
    followStatus(tr('follow.offDone'));
  } else {
    if(!('Notification' in window)){ followStatus(tr('follow.unsupported')); return; }
    if(await Notification.requestPermission()!=='granted'){ followStatus(tr('follow.denied')); return; }
    saveFollows(setNotify(readFollows(), true, today));
    setBackgroundCheck(true);
    followStatus(tr('follow.onDone'));
  }
  refreshFollowing();
}
document.addEventListener("click", (ev)=>{
  const b=ev.target.closest("[data-follow],[data-follow-venue],[data-unfollow],[data-unfollow-venue],[data-follow-action]");
  if(!b) return;
  b.focus({preventScroll:true}); // Safari does not focus a clicked button
  followStatus("");
  const d=b.dataset;
  if(d.followAction){ followAction(d.followAction); return; }
  if(d.follow!==undefined) toggleFollow('activities', d.follow, {title:d.title, venue:d.venue});
  else if(d.followVenue!==undefined) toggleFollow('venues', d.followVenue, {name:d.title});
  else if(d.unfollow!==undefined) toggleFollow('activities', d.unfollow);
  else toggleFollow('venues', d.unfollowVenue);
  refreshFollowing();
});
/* Once per visit: what changed since last time, and a notification if asked for.
   The widget shows none of this, so it does not use the changes up either. */
async function checkFollowing(){
  if(document.documentElement.hasAttribute('data-hatch-view')) return;
  if('caches' in window) await moveFollowing(caches);
  const sent=await followStore.read('sent') ?? {};
  const state=readFollows();
  if(!followsAnything(state)) return;
  const result=checkFollows(state, followIndex(), {today:dateStrOf(new Date()), data:DATA_UPDATED, already: sent.rev===state.rev ? sent : {digest:sent.digest}});
  saveFollows(result.state);
  refreshFollowing();
  if(state.notify && canNotify()) setBackgroundCheck(true);
  await deliver(result.notices, followWords(), browserNotify);
}

/* ===== LANGUAGE =====
   The head script has already set <html lang dir> from ?lang= or the saved
   choice; the page's own words (data-i18n, data-i18n-label) follow it. */
// A string, followed by what is dated and still current: closures from
// data/notices.json and notes from data/dated-notes.json.
function withNotes(key){
  const today=dateStrOf(new Date());
  const extra=[];
  if(key==='cal.note' || key==='panel.sd44.0'){
    const closed=NOTICES.filter(n=>n.to>=today && n.match.ruleIds?.includes('strongStart')).sort((a,b)=>a.from.localeCompare(b.from));
    if(closed.length) extra.push(tr('closures.strongStart',{dates:closed.map(n=>escapeHtml(dateRange([n.from,n.to]))).join('; ')}));
    const until=STANDING_RULES.find(r=>r.id==='strongStart')?.endDate;
    if(until && until>=today) extra.push(tr('closures.listedUntil',{date:escapeHtml(fmtDate(until))}));
  }
  extra.push(...liveNotes(DATED_NOTES, key, today, lang));
  return [tr(key), ...extra].join(' ');
}
function applyLanguage(){
  const root=document.documentElement;
  root.lang=LANGS[lang].tag; root.dir=LANGS[lang].dir;
  document.title=tr('page.title');
  document.querySelectorAll('[data-i18n]').forEach(el=>{ el.innerHTML=withNotes(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach(el=>{ el.setAttribute('aria-label', tr(el.dataset.i18nLabel)); });
  document.querySelectorAll('[data-lang-choice]').forEach(b=>{ const on=b.dataset.langChoice===lang; b.classList.toggle('active',on); b.setAttribute('aria-pressed',String(on)); });
  const review=document.getElementById('mtNotice');
  review.classList.toggle('hidden', !needsReview());
  // The note follows what is switched on, so it is never ahead of the page.
  document.getElementById('statsOff').classList.toggle('hidden', !!(ANALYTICS_TOKEN || COUNTER_URL));
  document.getElementById('eventsCounted').classList.toggle('hidden', !COUNTER_URL);
  document.getElementById('eventsNotCounted').classList.toggle('hidden', !!COUNTER_URL);
  review.innerHTML=needsReview() ? `<details><summary>${tr('review.short')}</summary><p>${tr('review.notice')}</p><p>${tr('review.english')}</p><p lang="en" dir="ltr">Machine translation, not yet reviewed by a fluent reader.</p></details>` : '';
  // 2026-12-27 was a Sunday: the grid's first column.
  document.getElementById('dayOptions').innerHTML=Array.from({length:7},(_,i)=>optionHTML('days', i, fmtDate(new Date(2026,11,27+i),'weekday'))).join('');
  document.getElementById('calDow').innerHTML=Array.from({length:7},(_,i)=>{ const d=new Date(2026,11,27+i); return `<span role="columnheader" aria-label="${fmtDate(d,'weekday')}">${fmtDate(d,lang==='fa' ? 'weekdayNarrow' : 'weekdayShort')}</span>`; }).join('');
  document.getElementById('lastChecked').textContent=/^\d{4}-\d{2}-\d{2}$/.test(DATA_UPDATED) ? tr('last.checked',{date:fmtDate(DATA_UPDATED)}) : '';
}
(function wireLanguage(){
  setLang(document.documentElement.dataset.lang);
  applyLanguage();
  count(`lang/${lang}`);
  document.querySelectorAll('[data-lang-choice]').forEach(b=>{ b.onclick=()=>{
    if(b.dataset.langChoice!==lang) count(`lang/${b.dataset.langChoice}`);
    setLang(b.dataset.langChoice);
    try{ localStorage.setItem('vancouverrec-lang-v1', lang); }catch(_e){}
    // Keep a shared or reloaded link in the chosen language.
    const url=new URL(location.href);
    if(url.searchParams.has('lang')){ url.searchParams.set('lang', lang); history.replaceState(null,'',url); }
    applyLanguage();
    // The hints and month title are only rewritten on change: force it.
    document.querySelectorAll('[data-shown]').forEach(el=>{ delete el.dataset.shown; });
    document.getElementById('planStatus').textContent='';
    document.getElementById('shareStatus').textContent='';
    announce('');
    followStatus('');
    if(followsAnything(follows) || follows.notify) saveFollows(readFollows());
    render();
    renderVenueList();
    renderSharedPlan();
  }; });
})();

render();
renderVenues();
const _sharedPlan = renderSharedPlan();
checkFollowing();

/* The settings menu closes on Escape, or a click anywhere else. */
(function wireMenu(){
  const menu=document.getElementById("menu"); if(!menu) return;
  menu.addEventListener("keydown", e=>{
    if(e.key!=="Escape" || !menu.open) return;
    menu.open=false; menu.querySelector("summary")?.focus();
  });
  document.addEventListener("click", e=>{ if(menu.open && !menu.contains(e.target)) menu.open=false; });
})();

/* Text size control, saved in this browser. */
(function wireTextSize(){
  // The two larger sizes are gone: whoever chose one keeps Large.
  try{
    if(["larger","largest"].includes(localStorage.getItem("vancouverrec-text-v1"))){
      localStorage.setItem("vancouverrec-text-v1", "large");
      if(!document.documentElement.hasAttribute('data-hatch-view')) document.documentElement.setAttribute("data-text-size", "large");
    }
  }catch(_e){}
  const buttons=[...document.querySelectorAll("[data-text-size-choice]")];
  const show=()=>{
    const current=document.documentElement.getAttribute("data-text-size")||"normal";
    buttons.forEach(b=>{ const on=b.dataset.textSizeChoice===current; b.classList.toggle("active",on); b.setAttribute("aria-pressed", String(on)); });
  };
  buttons.forEach(b=>{ b.onclick=()=>{
    document.documentElement.setAttribute("data-text-size", b.dataset.textSizeChoice);
    try{ localStorage.setItem("vancouverrec-text-v1", b.dataset.textSizeChoice); }catch(_e){}
    show(); renderDayDetail();
  }; });
  show();
})();
// Text wraps differently after a rotation, a resize or the web fonts loading.
// Phones fire resize when the address bar hides, so only a new width counts.
let resizeTimer=null, lastWidth=window.innerWidth;
window.addEventListener("resize",()=>{
  if(window.innerWidth===lastWidth) return;
  lastWidth=window.innerWidth;
  clearTimeout(resizeTimer); resizeTimer=setTimeout(()=>keepFocus(renderDayDetail), 200);
});
document.fonts?.ready.then(fitTimeline);

// A shared plan is what that visitor came for.
if (_sharedPlan) document.getElementById('my-plan')?.scrollIntoView({ block: 'start' });

// A ?day= deep link opens on that day's calendar and day detail, so jump
// straight to it instead of landing at the top of the page.
if (_dayParam && activeTab === 'calendar') {
  const dayEl = document.getElementById('dayDetail');
  if (dayEl) dayEl.scrollIntoView({ block: 'start' });
}

// A tab's own name is also a section's: the browser jumps to that, past the
// name and the tabs. Start at the top instead.
if (TABS.includes(location.hash.slice(1))) window.addEventListener('load', () => setTimeout(() => window.scrollTo(0, 0), 0));

// PWA: register the service worker so the page installs and works offline.
// Registration is relative, so it works under the GitHub Pages sub-path.
// It is skipped in widget mode and on non-HTTP origins (file:// previews).
if (!document.documentElement.hasAttribute('data-hatch-view') && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

// Install prompt: browsers do not let a URL force the install dialog, so
// this captures Chrome's beforeinstallprompt and shows our own Install
// button instead. ?install=1 shows the banner with install instructions
// (iOS Safari has no install prompt, so it gets the Share steps). The
// banner stays hidden when already installed as a standalone app.
(function setupInstall() {
  const banner = document.getElementById('installBanner');
  const backdrop = document.getElementById('installBackdrop');
  const hint = document.getElementById('installHint');
  const installBtn = document.getElementById('installBtn');
  const dismissBtn = document.getElementById('installDismiss');
  if (!banner || !hint || !installBtn || !dismissBtn) return;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (isStandalone) return;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const params = new URLSearchParams(location.search);
  const showBanner = () => banner.classList.remove('hidden');
  const menuInstall = document.getElementById('menuInstall');
  const behind = () => document.querySelectorAll('#app-view > .skip-link, #app-view > header, .wrap > .audience, .wrap > .tabs, .wrap > main, .wrap > footer');
  const hideBanner = () => {
    if (banner.classList.contains('install-popup')) {
      banner.setAttribute('role', 'region');
      banner.removeAttribute('aria-modal');
      behind().forEach((el) => { el.inert = false; });
    }
    banner.classList.add('hidden');
    banner.classList.remove('install-popup');
    if (backdrop) backdrop.classList.add('hidden');
  };
  let deferredPrompt = null;
  // Point the elements at another key, so a language switch keeps the wording.
  const say = (el, key) => { el.dataset.i18n = key; el.textContent = tr(key); };
  if (isIOS) {
    say(hint, 'install.iosHint');
    say(installBtn, 'install.how');
  }
  // The menu offers it where it can be done: after the browser's own prompt
  // is on hand, or on iOS, which only has the Share steps.
  const offer = (on) => menuInstall?.classList.toggle('hidden', !on);
  if (isIOS) offer(true);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    offer(true);
  });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; offer(false); hideBanner(); });
  menuInstall?.addEventListener('click', () => {
    if (deferredPrompt) { installBtn.click(); return; }
    document.getElementById('menu').open = false;
    showBanner();
    installBtn.focus();
  });
  installBtn.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      offer(false);
      if (outcome === 'accepted') hideBanner();
      return;
    }
    showBanner();
  });
  dismissBtn.addEventListener('click', () => {
    hideBanner();
  });
  if (backdrop) backdrop.addEventListener('click', hideBanner);
  if (params.get('install') === '1') {
    if (!isIOS) say(hint, 'install.popupHint');
    banner.classList.add('install-popup');
    if (backdrop) backdrop.classList.remove('hidden');
    showBanner();
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-modal', 'true');
    behind().forEach((el) => { el.inert = true; });
    installBtn.focus();
    banner.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideBanner(); });
  }
})();

// Once a minute, only refresh what actually moves: the Up Next card and
// the timeline "Now" line. A full re-render would destroy the DOM the user
// is interacting with, so it happens only when the day or hour changes.
// Nothing runs while the tab is hidden.
let lastTickDay = dateStrOf(new Date()), lastTickHour = new Date().getHours();
setInterval(() => {
  if (document.hidden) return;
  const now = new Date();
  if (dateStrOf(now) !== lastTickDay || now.getHours() !== lastTickHour) {
    lastTickDay = dateStrOf(now); lastTickHour = now.getHours();
    keepFocus(render);
    return;
  }
  renderUpNext();
  renderToday();
  moveNowLine(now);
}, 60000);

// Reposition the timeline "Now" line for the current time without
// rebuilding the day view. Falls back to a day re-render when the line
// needs to appear or disappear.
function moveNowLine(now){
  if (!tlWindow || selectedDateStr !== dateStrOf(now)) return;
  const nowMin = now.getHours()*60 + now.getMinutes();
  const line = document.querySelector('.tl-now');
  if (nowMin < tlWindow.startMin || nowMin > tlWindow.startMin + tlWindow.totalMin) {
    if (line) keepFocus(renderDayDetail);
    return;
  }
  if (!line) { keepFocus(renderDayDetail); return; }
  line.style.top = `${(nowMin - tlWindow.startMin)/60*tlWindow.hourPx}px`;
}
