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
/*__CALENDAR__*/
/*__FRESHNESS__*/
/* Per-source check dates (data/source-checks.json) and published closures
   and cancellations (data/notices.json). */
const SOURCE_STATUS = /*__SOURCE_STATUS__*/{};
const NOTICES = /*__NOTICES__*/[];
function freshnessHTML(ev){
  const f=freshness(ev, SOURCE_STATUS, dateStrOf(new Date()));
  return `<span class="fresh ${f.warn?'fresh-warn':''}">${f.warn?'⚠ ':''}${escapeHtml(f.text)}</span>`;
}
function stateHTML(ev){ return ev.state ? `<span class="state-tag">${escapeHtml(STATE_LABELS[ev.state])}</span>` : ""; }
function reportHTML(ev){
  return `<a class="report-link" href="${escapeHtml(reportUrl(ev, dayUrl(ev.dateStr)))}" target="_blank" rel="noopener" aria-label="Report a mistake in ${escapeHtml(ev.title)}, ${escapeHtml(ev.timeLabel||fmtRange(ev))}">Report a mistake</a>`;
}
/* Sources that could not be read, or have not been for several days. */
function renderSourceStatus(){
  const el=document.getElementById("sourceStatus"); if(!el) return;
  const today=dateStrOf(new Date());
  const bad=Object.keys(SOURCE_STATUS).map(id=>{
    const rec=SOURCE_STATUS[id];
    const f=freshness({sourceId:id, auto:!!(rec.lastVerified || rec.noDates), dateStr:today}, SOURCE_STATUS, today);
    return f.warn ? `<li><strong>${escapeHtml(rec.name)}</strong>: ${escapeHtml(f.text)}</li>` : "";
  }).join("");
  el.classList.toggle("hidden", !bad);
  el.innerHTML = bad ? `<strong>⚠ Some sources need checking — confirm with the provider before you go</strong><ul>${bad}</ul>` : "";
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
const SWIM_URL="https://swimscout.ca/bc/north-vancouver/pools/karen-magnussen-community-recreation-centre/";
const DAY_NAMES = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const DAY_SHORT = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
// Event fields come from scraped data and from imported pick files, so
// nothing dynamic goes into innerHTML or an href unescaped. SOURCE_HINTS and
// ageHint() are built from author-written strings and stay as they are.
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
/*__SHARE__*/
// "Near me" state (see NEAR ME below); declared here for the first render.
let here = null;
let nearMeState = 'off'; // off | asking | on | failed
let activeAge = "any"; // a key of AGE_GROUPS
let withAdultOnly = false;
function ageFilterMatch(item){ return ageMatches(item, activeAge, withAdultOnly); }
function ageTagHTML(item){
  const label = item.grades || formatAges(item.ages);
  if(!label) return "";
  return `<span class="age-tag">${escapeHtml(label)}${item.adultParticipates ? " · with an adult" : ""}</span>`;
}
function ageHint(){
  const who = activeAge==="any" ? "every age" : activeAge==="adult" ? "adults and seniors going on their own" : `ages ${AGE_GROUPS[activeAge].label}`;
  return `Showing activities for <strong>${who}</strong>${withAdultOnly ? " where an adult takes part with the child" : ""}. Activities with no published age are tagged “Age not listed” and are not ruled out by age.`;
}
let activeSource = "all"; // "all" | "nvrc" | "sd44" | "thrive" | "parkgate" | "libraries" | "nsnh" | "capilano"
const SOURCE_LABELS = {nvrc:"NVRC", sd44:"StrongStart · SD44", thrive:"Thrive", parkgate:"Parkgate", libraries:"Libraries", nsnh:"NS Neighbourhood House", capilano:"Capilano Community Services"};
// A shared link carries its filters.
({age:activeAge, adult:withAdultOnly, source:activeSource} = filtersFromQuery(location.search, Object.keys(AGE_GROUPS), Object.keys(SOURCE_LABELS)));
// Keep the address bar in step, so a reload does not bring back old filters.
function syncFiltersInUrl(){
  try {
    const url = new URL(location.href);
    const values = {age: activeAge==="any" ? "" : activeAge, adult: withAdultOnly ? "1" : "", source: activeSource==="all" ? "" : activeSource};
    for (const [key, value] of Object.entries(values)) { if (value) url.searchParams.set(key, value); else url.searchParams.delete(key); }
    history.replaceState(null, '', url);
  } catch (_e) {}
}
function sourceMatch(source){
  if(!source) return true;
  if(activeSource==="all") return true;
  const list = Array.isArray(source) ? source : String(source).split(/\s+/);
  if(list.includes("always")) return true;
  return list.includes(activeSource);
}
const SOURCE_HINTS = {
  all: '<strong>All sources</strong> — showing the calendar, holiday list and sign-ups from every provider. Pick a source to narrow everything on the page to just that provider. See <a href="#sources">About the sources</a> at the bottom for what each one is.',
  nvrc: '<strong>NVRC only</strong> — gym playtime, Karen Magnussen and Harry Jerome pool swims, day camps, youth centre drop-ins and NVRC holiday events. StrongStart, Thrive, Parkgate and library items are hidden.',
  sd44: '<strong>StrongStart · SD44 only</strong> — the free school-based drop-in (in the calendar on school days) and its one-time registration in Sign-ups. Everything else is hidden.',
  thrive: '<strong>Thrive only</strong> — Pancakes &amp; Play, Learning Together Through Play, Baby Basics and the other Family Services programs, plus Thrive-run Mother Goose sign-ups.',
  parkgate: '<strong>Parkgate only</strong> — Parkgate Society programs: Mother Goose and Baby &amp; Me in the calendar and Sign-ups.',
  libraries: '<strong>Libraries only</strong> — NVDPL, City Library and West Van library times: Babytime, Baby Social, Baby Storytime, storytimes and library Mother Goose sign-ups.',
  nsnh: '<strong>North Shore Neighbourhood House only</strong> — Family Playgroup Drop In (winter term from Jan 5, 225 East 2nd St), Sunshine Song &amp; Play Time (Mondays from Jan 11), and the Easter Bunny Breakfast (Mar 13, 2027).',
  capilano: '<strong>Capilano Community Services only</strong> — by-donation drop-ins at Lions Gate (Dec 7, 2026 – Jan 28, 2027, including the holiday week): Family Playgroup and Play &amp; Ask, plus Mother Goose as a watched item in Sign-ups (fall series ended Nov 13).'
};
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
  setHint("filterHint", `${activeAge}|${withAdultOnly}`, ageHint());
  setHint("sourceHint", activeSource, SOURCE_HINTS[activeSource] || SOURCE_HINTS.all);
  document.querySelectorAll("[data-source-filter]").forEach(b=>{
    b.classList.toggle("active", b.getAttribute("data-source-filter")===activeSource);
    b.setAttribute("aria-pressed", b.getAttribute("data-source-filter")===activeSource ? "true" : "false");
  });
  // Up Next card is an NVRC gym session — hide it when the source filter excludes NVRC
  const nc=document.getElementById("nextCard");
  if(nc) nc.classList.toggle("hidden", !(activeSource==="all"||activeSource==="nvrc"));
}

function fmtTime(t){
  const [h,m]=t.split(":").map(Number);
  const ampm = h>=12 ? "PM" : "AM";
  const hh = h%12===0?12:h%12;
  return m===0 ? `${hh} ${ampm}` : `${hh}:${String(m).padStart(2,"0")} ${ampm}`;
}
function fmtRange(s){ return `${fmtTime(s.start)} – ${fmtTime(s.end)}`; }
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
    const todays=SESSIONS.filter(s=>s.day===dow && (!useFilter || ageFilterMatch(s))).sort((a,b)=>a.start.localeCompare(b.start));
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
    if(item.startDt<=now && item.endDt>now) return "Happening now";
    return "Today";
  }
  if(item.isTomorrow) return "Tomorrow";
  return DAY_NAMES[item.date.getDay()];
}

function renderUpNext(){
  const now=new Date();
  const upcomingAll=getUpcoming(7,false);
  const upcomingFiltered=getUpcoming(7,true);

  // Next card follows the active age filter
  // No gym session fits the age filter: hide the card rather than show one that doesn't.
  if(!upcomingFiltered.length) document.getElementById("nextCard").classList.add("hidden");
  const next = upcomingFiltered[0] || upcomingAll[0];
  if(next){
    document.getElementById("nextCentre").textContent = next.centre;
    document.getElementById("nextTime").textContent = `${relativeLabel(next, now)} • ${DAY_NAMES[next.date.getDay()]} ${MONTHS[next.date.getMonth()]} ${next.date.getDate()} • ${fmtRange(next)}`;
    const nf = freshness({sourceId:`nvrc-${next.centre}-${next.day}-${next.start}`, auto:true, dateStr:dateStrOf(next.date)}, SOURCE_STATUS, dateStrOf(now));
    document.getElementById("nextFresh").textContent = `${nf.warn?'⚠ ':''}${nf.text}`;
    document.getElementById("nextWhen").textContent = next.isToday ? (next.startDt<=now ? "● NOW" : "TODAY") : next.isTomorrow ? "TOMORROW" : DAY_SHORT[next.date.getDay()].toUpperCase();
    document.getElementById("nextJoin").innerHTML = joinHTML({title:`${next.centre} — ${next.label}`, dateStr:dateStrOf(next.date), start:next.start});
    // widget
    document.getElementById("wCentre").textContent = next.centre;
    document.getElementById("wTime").textContent = `${DAY_SHORT[next.date.getDay()]} ${fmtRange(next)}`;
    document.getElementById("wWhen").textContent = `${relativeLabel(next, now)} • ${MONTHS[next.date.getMonth()]} ${next.date.getDate()}`;
  }
  // Widget list next 3
  const wList=document.getElementById("wList");
  wList.innerHTML = upcomingAll.slice(1,3).map(s=>`<div><span>${DAY_SHORT[s.date.getDay()]} • ${escapeHtml(s.centre)}</span><span>${fmtTime(s.start)}</span></div>`).join("");

  // Chips (static in HTML) — wire clicks once
  document.querySelectorAll("[data-age-filter]").forEach(b=>{
    if(!b.dataset.wired){ b.dataset.wired="1"; b.onclick=()=>{activeAge=b.getAttribute("data-age-filter"); syncFiltersInUrl(); render();}; }
    b.classList.toggle("active", b.getAttribute("data-age-filter")===activeAge);
    b.setAttribute("aria-pressed", b.getAttribute("data-age-filter")===activeAge ? "true" : "false");
  });
  document.querySelectorAll("[data-adult-filter]").forEach(b=>{
    if(!b.dataset.wired){ b.dataset.wired="1"; b.onclick=()=>{withAdultOnly=!withAdultOnly; syncFiltersInUrl(); render();}; }
    b.classList.toggle("active", withAdultOnly);
    b.setAttribute("aria-pressed", withAdultOnly ? "true" : "false");
  });
  document.querySelectorAll("[data-source-filter]").forEach(b=>{
    if(!b.dataset.wired){ b.dataset.wired="1"; b.onclick=()=>{activeSource=b.getAttribute("data-source-filter"); syncFiltersInUrl(); render();}; }
    b.classList.toggle("active", b.getAttribute("data-source-filter")===activeSource);
    b.setAttribute("aria-pressed", b.getAttribute("data-source-filter")===activeSource ? "true" : "false");
  });

}
/* ===== CALENDAR + PICKS (browser-local) ===== */
const MONTHS_FULL=["January","February","March","April","May","June","July","August","September","October","November","December"];
function parseDateStr(s){ const p=s.split("-").map(Number); return new Date(p[0],p[1]-1,p[2]); }
function slugify(t){ return t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48); }

/* Swims are listed when they at least partially overlap 8:00 AM–5:00 PM
   (Alex's rule, Dec 8, 2026) — so sessions running past 5 PM are in when
   part of them falls inside the window. Sessions starting at or after
   5 PM stay out. Karen Magnussen has a weekly pattern plus dated holiday
   swims; Harry Jerome dated sessions are reconciled daily from the NVRC calendar. */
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
  const time = ev.timeLabel || (ev.start? fmtRange(ev):"");
  const full={...ev, id, timeLabel: ev.range && !ev.timeLabel ? `${ev.range} · ${time}` : time};
  EVENT_REGISTRY[id]=full;
  return full;
}
/*__RULES_EVAL__*/
/* How to join: price, drop-in or registration, booking (data/join.json). */
const JOIN = /*__JOIN__*/{ offers: {}, match: [], assistance: {} };
/*__JOIN_EVAL__*/
function extLink(url, label){
  const safe=safeUrl(url);
  return safe?`<a href="${escapeHtml(safe)}" target="_blank" rel="noopener">${escapeHtml(label)}</a>`:"";
}
function joinHTML(activity){
  const info=joinInfo(activity, JOIN);
  return info.map(i=>{
    const help=JOIN.assistance[i.assistance];
    return `<div class="join">${info.length>1?`<b>${escapeHtml(i.name)}</b>`:""}
      <div>Price: ${escapeHtml(i.price)}</div>
      <div>How to join: ${escapeHtml(i.type)}${i.note?`. ${escapeHtml(i.note)}`:""}</div>
      <div>Booking link: ${i.booking?extLink(i.booking.url, i.booking.label):escapeHtml(i.bookingMissing)}</div>
      ${i.provenance?`<div>${escapeHtml(i.provenance)}</div>`:""}
      <div class="join-links">${[extLink(i.source,"Source"), extLink(i.also,"Second source"), help?extLink(help.url,"Help with fees"):""].filter(Boolean).join(" · ")}</div></div>`;
  }).join("");
}
function renderFeeHelp(){
  const el=document.getElementById("feeHelp"); if(!el) return;
  el.innerHTML=Object.values(JOIN.assistance).map(a=>`<p>${extLink(a.url,a.name)} — ${escapeHtml(a.about)}</p>`).join("")+
    `<p class="src">This is the only fee assistance program we found among the providers listed here. A daily check reads prices and booking details where it can; each activity says what was not read automatically. Confirm with the provider before you go.</p>`;
}
/* Picks — saved in this browser only (localStorage, this device) */
const PICKS_KEY="ppgt-picks-v1";
let picks=[];
let planStatusPending = null, planStatusTimer = null;
function showPlanStatus(msg){
  const el=document.getElementById("planStatus"); if(!el) return;
  el.textContent = msg;
  clearTimeout(planStatusTimer);
  planStatusTimer = setTimeout(()=>{ el.textContent=""; }, 6000);
}
try{ const raw=localStorage.getItem(PICKS_KEY); if(raw) picks=JSON.parse(raw)||[]; }catch(_e){ picks=[]; planStatusPending="Couldn't read saved picks — starting with an empty plan."; }
function savePicks(){ try{ localStorage.setItem(PICKS_KEY, JSON.stringify(picks)); }catch(_e){ showPlanStatus("Couldn't save your picks — this browser is blocking storage, so they won't survive a reload."); } }
function isPicked(id){ return picks.some(p=>p.id===id); }
function togglePick(id){
  const title=EVENT_REGISTRY[id]?.title || "Activity";
  announce(isPicked(id) ? `Removed from your plan: ${title}` : `Added to your plan: ${title}`);
  if(isPicked(id)){ picks=picks.filter(p=>p.id!==id); }
  else { const ev=EVENT_REGISTRY[id]; if(!ev) return; picks.push(upgradePick(ev)); }
  picks.sort((a,b)=> a.dateStr.localeCompare(b.dateStr) || (a.timeLabel||"").localeCompare(b.timeLabel||""));
  savePicks(); render();
}
function announce(msg){ const el=document.getElementById("announce"); if(el) el.textContent=msg; }
/* Re-rendering replaces the buttons and links, which would drop keyboard
   focus to the top of the page. Note what had focus, then put it back. */
function keepFocus(update){
  const a=document.activeElement;
  const box=a?.closest("#calRows,#dayDetail,#planList,#campList,#holidayList,#signupGrid");
  if(!box){ update(); return; }
  const attr=["data-cal-date","data-pick-id","data-remove-id","id","aria-label","href"].find(n=>a.getAttribute(n));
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
  target?.focus({preventScroll:true});
}

/* ===== TAKE IT WITH YOU: calendar files, share links, the printed week ===== */
const pageBase = () => `${location.origin}${location.pathname}`;
function currentViewLink(){
  return viewLink(pageBase(), {day:selectedDateStr, age:activeAge, adult:withAdultOnly, source:activeSource});
}
function downloadFile(name, content, type){
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([content],{type})); a.download=name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
// A calendar file is a snapshot, so each entry says where its facts came from.
function icsEvent(e){
  const description=[
    e.unclearTimes && e.timeLabel ? `Times as published: ${e.timeLabel}` : "",
    ...joinText(joinInfo(e, JOIN)),
    freshness(e, SOURCE_STATUS, dateStrOf(new Date())).text,
    "Copied from the schedule when you added it. Later changes and cancellations will not update this entry; confirm with the provider before you go.",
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
  if(await copyText(url)) say("Link copied. Paste it into a message or email.");
  else { say("Copy the link from the box."); window.prompt("Copy this link", url); }
}
function longDay(ds){
  const d=parseDateStr(ds);
  return `${DAY_NAMES[d.getDay()]}, ${MONTHS_FULL[d.getMonth()]} ${d.getDate()}`;
}
/* The week of the selected day, with the current filters. Only print shows it;
   it is kept up to date so the browser's own Print works too. */
function renderPrintSheet(){
  const el=document.getElementById("printSheet"); if(!el) return;
  const week=weekDates(selectedDateStr), today=dateStrOf(new Date());
  // A long price is printed once, in a numbered list after the week.
  const prices=[];
  const priceMark=(i)=>{
    if(i.price.length<=40) return `Price: ${i.price}`;
    const full=i.name?`${i.name}: ${i.price}`:i.price;
    if(!prices.includes(full)) prices.push(full);
    return `Price [${prices.indexOf(full)+1}]`;
  };
  const days=week.map(ds=>{
    const evs=getEventsForDate(parseDateStr(ds), PAGE_EVENTS_CTX).filter(e=>ageFilterMatch(e) && sourceMatch(e.source));
    // A dozen camps repeated on five days would swamp the sheet: count them.
    const camps=evs.filter(e=>e.type==="camp" && !e.state).length;
    return {
    label: longDay(ds),
    notices: [...noticesOn(NOTICES, ds).map(n=>`${STATE_LABELS[n.type]}: ${n.message}`), ...(camps?[`${camps} day camp${camps===1?"":"s"} running: see School-break day camps on the page.`]:[])],
    rows: evs.filter(e=>e.type!=="camp").map(e=>{
      const info=joinInfo(e, JOIN);
      const fresh=freshness(e, SOURCE_STATUS, today);
      return {
        time: e.timeLabel, title: e.title, state: e.state ? STATE_LABELS[e.state] : "",
        details: [
          [e.venue, e.ages ? `${formatAges(e.ages)}${e.adultParticipates?" with an adult":""}` : ""].filter(Boolean).join(" · "),
          info.map(i=>`${i.type} · ${priceMark(i)}`).join("; "),
          fresh.warn ? fresh.text : "",
        ],
      };
    }),
  };
  });
  el.innerHTML=weekSheetHtml({
    title: `Week of ${longDay(week[0])} to ${longDay(week[6])}, ${week[6].slice(0,4)}`,
    filters: `Age: ${AGE_GROUPS[activeAge].label}${withAdultOnly?" · with an adult only":""} · Source: ${activeSource==="all"?"All sources":SOURCE_LABELS[activeSource]}`,
    days,
    prices,
    footer: [
      `Schedules last checked ${DATA_UPDATED}. Times and prices change: confirm with the provider before you go.`,
      "This is not an official site of any provider listed.",
      currentViewLink(),
    ],
  }, escapeHtml);
  const button=document.getElementById("printWeek");
  if(button) button.textContent=`Print week of ${MONTHS[Number(week[0].slice(5,7))-1]} ${Number(week[0].slice(8))}`;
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
  el.innerHTML=`<h3 id="sharedHeading" tabindex="-1">Shared with you</h3>`+
    (found.length?`<ul>${found.map(e=>`<li>${escapeHtml(longDay(e.dateStr))}: ${escapeHtml(e.title)}, ${escapeHtml(e.timeLabel)} ${stateHTML(e)}</li>`).join("")}</ul>`:"")+
    (missing?`<p>${missing} shared activit${missing===1?"y is":"ies are"} past or no longer listed.</p>`:"")+
    `<div class="plan-actions">${found.length?'<button type="button" class="btn-solid" id="sharedAdd">Add to my plan</button>':""}<button type="button" class="btn-outline" id="sharedDismiss">Dismiss</button></div>`;
  const close=(message)=>{
    history.replaceState(null, '', `${location.pathname}${location.search}`);
    renderSharedPlan(); showPlanStatus(message);
    document.getElementById("planHeading")?.focus();
  };
  document.getElementById("sharedDismiss").onclick=()=>close("Shared activities were not added.");
  const add=document.getElementById("sharedAdd");
  if(add) add.onclick=()=>{
    const fresh=found.filter(e=>!isPicked(e.id));
    picks.push(...fresh.map(e=>upgradePick(e)));
    picks.sort((a,b)=> a.dateStr.localeCompare(b.dateStr) || (a.timeLabel||"").localeCompare(b.timeLabel||""));
    savePicks(); render();
    close(fresh.length ? `Added ${fresh.length} to your plan.` : "Those are already in your plan.");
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
  register: registerEvent, ruleApplies, notices: NOTICES, noticeApplies,
  camps: CAMPS.camps, teen: CAMPS.teen, campEventsOn, teenEventsOn,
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
  const month=`${MONTHS_FULL[calCursor.m]} ${calCursor.y}`;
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
    const evs=getEventsForDate(d, PAGE_EVENTS_CTX).filter(e=>ageFilterMatch(e) && sourceMatch(e.source));
    const pickedCount=evs.filter(e=>isPicked(e.id)).length;
    const running=evs.filter(e=>!e.state), off=evs.length-running.length;
    const camps=running.filter(e=>e.type==='camp').length;
    const others=running.filter(e=>e.type!=='camp');
    const more=others.length-2;
    const label=[`${d.getDate()} ${MONTHS_FULL[d.getMonth()]}`, DAY_NAMES[d.getDay()],
      running.length ? `${running.length} activit${running.length===1?"y":"ies"}` : "nothing on",
      camps ? `including ${camps} day camp${camps===1?"":"s"}` : "",
      off ? `${off} cancelled, closed or not listed` : "",
      pickedCount ? `${pickedCount} picked` : "", ds===todayStr ? "today" : ""].filter(Boolean).join(", ");
    if(i%7===0) html+='<div class="cal-row" role="row">';
    html+=`<div class="cal-slot" role="gridcell" aria-selected="${ds===selectedDateStr}"><button type="button" class="cal-cell ${outside?'outside':''} ${ds===todayStr?'today':''} ${ds===selectedDateStr?'selected':''}" data-cal-date="${ds}" tabindex="${ds===tabStop?0:-1}"${ds===todayStr?' aria-current="date"':''} aria-label="${label}">
      <span class="cal-num">${d.getDate()}</span>${pickedCount?`<span class="cal-picked">✓ ${pickedCount}<span class="cal-picked-word"> picked</span></span>`:""}
      ${camps?`<span class="cal-camps">${camps} camp${camps===1?"":"s"}</span>`:""}
      ${others.slice(0,2).map((e,idx)=>`<span class="cal-ev ${idx===0?'first':''}"><b>${e.start?fmtTime(e.start):''}</b> ${escapeHtml(e.title.split(" — ")[0])}</span>`).join("")}
      ${more>0?`<span class="cal-more">+${more} more</span>`:""}
      ${running.length===0?`<span class="cal-ev first">Nothing on</span>`:""}
      <span class="cal-count">${running.length||"–"}</span>
      ${off?`<span class="cal-off">⚠ ${off}<span class="cal-off-word"> off</span></span>`:""}
    </button></div>`;
    if(i%7===6) html+='</div>';
  }
  rows.innerHTML=html;
}
function timeToMin(t){ if(!t) return null; const p=t.split(":").map(Number); return p[0]*60+(p[1]||0); }
function tlKindClass(kind){
  const k=(kind||"").toLowerCase();
  if(k.indexOf("gym")>-1) return "tl-gym";
  if(k.indexOf("pool")>-1) return "tl-pool";
  if(k.indexOf("baby")>-1) return "tl-baby";
  if(k.indexOf("thrive")>-1) return "tl-thrive";
  if(k.indexOf("strongstart")>-1) return "tl-strong";
  if(k.indexOf("library")>-1||k.indexOf("holiday")>-1) return "tl-lib";
  return "tl-misc";
}
function adaptiveTagHTML(title){
  return isAdaptiveTitle(title) ? '<span class="tag tag-reg">Adaptive / accessible</span>' : '';
}
function venueLinkHTML(e){
  const v=venueFor(e, VENUES.venues);
  return v ? `<a class="venue-link" href="#venue-${escapeHtml(v.id)}">Accessibility: ${escapeHtml(v.name)}</a>` : '<span class="venue-link">Accessibility: unknown</span>';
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
  const evs=getEventsForDate(d, PAGE_EVENTS_CTX).filter(e=>ageFilterMatch(e) && sourceMatch(e.source));
  const label=`${DAY_NAMES[d.getDay()]}, ${MONTHS_FULL[d.getMonth()]} ${d.getDate()}`;
  const noticeRows=noticesOn(NOTICES, selectedDateStr).map(n=>`<div class="day-notice"><strong>${escapeHtml(STATE_LABELS[n.type])}:</strong> ${escapeHtml(n.message)} <a href="${escapeHtml(safeUrl(n.url))}" target="_blank" rel="noopener">Source ↗</a></div>`).join("");
  const onCount=evs.filter(e=>!e.state).length;
  const copyBtn=`<button type="button" class="day-link-btn" id="copyDayLink" aria-label="Copy link to ${label}"><span aria-hidden="true">🔗</span></button>`;
  if(!evs.length){
    tlWindow=null;
    el.innerHTML=`<div class="day-detail-head"><div class="day-title"><h3>${label}</h3>${copyBtn}</div><span class="badge">Nothing scheduled</span></div>${noticeRows}<div class="up-item"><div class="up-info"><strong>Nothing on this day for these filters</strong><span>No gym playtime, StrongStart, Thrive, baby session or special event matches the current filters. Try the next day, set the age filter to Any age, or set the source filter to All sources.</span></div></div>`;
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
  const timed=evs.filter(e=>e.type!=='camp');
  const items=timed.map(e=>{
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

  const pickButton=(e, text)=>{
    const picked=isPicked(e.id);
    return `<button type="button" class="pick-btn ${picked?'picked':''}" data-pick-id="${escapeHtml(e.id)}" aria-pressed="${picked}" aria-label="${picked?'Picked':'Pick'} ${escapeHtml(e.title)}, ${escapeHtml(e.timeLabel||fmtRange(e))}">${picked?text:'+ Pick'}</button>`;
  };
  const blocks=laid.map(e=>{
    const dur=e.eMin-e.sMin;
    const widthPct=100/e.cols, leftPct=e.col*widthPct;
    const showVenue = dur>=75 && e.cols<=2;
    const safe = safeUrl(e.url);
    const warn=freshness(e, SOURCE_STATUS, dateStrOf(now)).warn;
    return `<div role="listitem" class="tl-ev ${tlKindClass(e.kind)} ${e.state?'tl-off':''} ${isPicked(e.id)?'picked':''} ${dur<45?'short':''} ${e.cols===1?'wide':''}" data-min="${e.sMin-startMin}" data-dur="${dur}" style="left:calc(${leftPct}% + 3px);width:calc(${widthPct}% - 6px)">
      <div class="tl-ev-main">
        <span class="tl-ev-time">${stateHTML(e)}${warn?'⚠ ':''}${escapeHtml(e.timeLabel || fmtRange(e))}</span>
        ${safe?`<a class="tl-ev-title" href="${escapeHtml(safe)}" target="_blank" rel="noopener" title="Open the page about this activity">${escapeHtml(e.title)} ↗</a>`:`<span class="tl-ev-title">${escapeHtml(e.title)}</span>`}
        ${adaptiveTagHTML(e.title)}
        ${showVenue?`<span class="tl-ev-venue">${escapeHtml(e.kind)} • ${escapeHtml(e.venue)}</span>`:`<span class="tl-ev-venue">${escapeHtml(e.kind)}</span>`}
      </div>
      ${e.state&&!isPicked(e.id)?'':pickButton(e,'✓')}
    </div>`;
  }).join("");
  const timeline=showTimeline && items.length
    ? `<a class="tl-skip" href="#dayList">Skip the timeline, go to the list</a>
    <div class="tl-scroll" id="tlScroll" role="region" aria-label="Timeline for ${label}" tabindex="0"><div class="tl-body" style="min-width:${maxCols*8}rem">${grid}${nowLine}<div role="list">${blocks}</div></div></div>`
    : "";
  const note=showTimeline
    ? `Hour by hour, then the same day as a list. A block's height is how long it runs, and things that overlap sit side by side. Tap a <strong>title</strong> to open the page about that activity, and tap <strong>+ Pick</strong> to add it to Your plan.`
    : `At this text size the day is shown as a list. Tap a <strong>title</strong> to open the page about that activity, and tap <strong>+ Pick</strong> to add it to Your plan.`;

  // Same items again as a plain list under the timeline: by time, or nearest
  // venue first (then by time) once the visitor has shared their location.
  const rowsFor=list=>sortByDistance(list, here, e=>venueFor(e, VENUES.venues)?.location).map(e=>{
    const safe = safeUrl(e.url);
    return `<li class="ev-item ${e.state?'ev-off':''} ${isPicked(e.id)?'picked':''}"><div class="up-info"><strong>${safe?`<a href="${escapeHtml(safe)}" target="_blank" rel="noopener">${escapeHtml(e.title)}</a>`:escapeHtml(e.title)} ${ageTagHTML(e)} ${adaptiveTagHTML(e.title)} ${stateHTML(e)}</strong><span>${escapeHtml(e.kind)}${e.source&&SOURCE_LABELS[e.source]?` • ${SOURCE_LABELS[e.source]}`:""} • ${escapeHtml(e.timeLabel||fmtRange(e))}${e.dayCount>1?` • day ${e.dayNumber} of ${e.dayCount}`:""} • ${escapeHtml(e.venue)}</span>${freshnessHTML(e)}${goLinksHTML(e)}${venueLinkHTML(e)}${joinHTML(e)}${e.state?'':`<button type="button" class="ics-btn" data-ics-id="${escapeHtml(e.id)}" aria-label="Add to calendar: ${escapeHtml(e.title)}, ${escapeHtml(e.timeLabel)}">Add to calendar (.ics)</button>`}${reportHTML(e)}</div>${e.state&&!isPicked(e.id)?'':pickButton(e,'✓ Picked')}</li>`;
  }).join("");
  const campList=campEvs.length?`<h4 class="tl-section-title">Day camps running this day</h4>
    <p class="day-detail-note">Registered camps: you sign up for the whole date range.</p>
    <ul class="ev-list">${rowsFor(campEvs)}</ul>`:"";

  // Picking re-renders the day; keep a wide timeline scrolled where it was.
  const scrolled=el.dataset.date===selectedDateStr ? el.querySelector(".tl-scroll")?.scrollLeft : 0;
  el.dataset.date=selectedDateStr;
  el.innerHTML=`<div class="day-detail-head"><div class="day-title"><h3>${label}</h3>${copyBtn}</div><span class="badge">${onCount} thing${onCount===1?"":"s"} on</span></div>${noticeRows}
    <p class="day-detail-note">${note}</p>
    ${timeline}
    <h4 class="tl-section-title" id="dayList" tabindex="-1">${label}, as a list${here?", nearest first":""}</h4>
    ${nearMeHTML()}
    <ul class="ev-list">${rowsFor(timed)}</ul>
    ${campList}`;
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
  count.textContent=`${picks.length} picked`;
  if(!picks.length){
    list.innerHTML=`<p class="plan-empty">Nothing picked yet. Open a day in the calendar above and tap <strong>+ Pick</strong> on its timeline, and everything you choose will show up here as your menu — in date order, grouped by day.</p>`;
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
    const live=Object.fromEntries(getEventsForDate(d, PAGE_EVENTS_CTX).map(e=>[e.id,e]));
    return `<div class="plan-group"><h3>${DAY_NAMES[d.getDay()]} · ${MONTHS_FULL[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}</h3>`+
      groups[ds].map(p=>{ const safe=safeUrl(p.url); return `<div class="plan-item"><div class="up-info"><strong>${safe?`<a href="${escapeHtml(safe)}" target="_blank" rel="noopener">${escapeHtml(p.title)}</a>`:escapeHtml(p.title)} ${ageTagHTML(p)} ${live[p.id]?stateHTML(live[p.id]):(p.dateStr>=today?'<span class="state-tag">No longer listed</span>':'')}</strong><span>${p.kind?`${escapeHtml(p.kind)} • `:""}${escapeHtml(p.timeLabel||"")} • ${escapeHtml(p.venue)}</span>${live[p.id]?freshnessHTML(live[p.id]):''}${joinHTML(p)}</div><button type="button" class="remove-btn" data-remove-id="${escapeHtml(p.id)}" aria-label="Remove ${escapeHtml(p.title)}, ${escapeHtml(p.timeLabel||"")}">✕</button></div>`; }).join("")+`</div>`;
  }).join("");
}
/* Calendar nav + plan actions + delegated pick/remove clicks (wired once) */
(function wireCalendarOnce(){
  const prev=document.getElementById("calPrev"), next=document.getElementById("calNext"), today=document.getElementById("calToday");
  if(prev) prev.onclick=()=>{ calCursor.m--; if(calCursor.m<0){calCursor.m=11;calCursor.y--;} calFocusStr=null; renderCalendar(); };
  if(next) next.onclick=()=>{ calCursor.m++; if(calCursor.m>11){calCursor.m=0;calCursor.y++;} calFocusStr=null; renderCalendar(); };
  if(today) today.onclick=()=>{ const n=new Date(); calCursor={y:n.getFullYear(),m:n.getMonth()}; selectedDateStr=dateStrOf(n); calFocusStr=selectedDateStr; syncDayInUrl(); renderCalendar(); renderDayDetail(); };
  const clear=document.getElementById("planClear");
  if(clear) clear.onclick=()=>{ picks=[]; savePicks(); render(); showPlanStatus("Your plan is empty."); };
  const dl=document.getElementById("planDownload");
  if(dl) dl.onclick=()=>{
    if(!picks.length){ showPlanStatus("Nothing picked yet, so there is nothing to download."); return; }
    const lines=["Our plan — Parent Participation & family activities",""];
    let last="";
    picks.forEach(p=>{ const d=parseDateStr(p.dateStr); const h=`${DAY_NAMES[d.getDay()]}, ${MONTHS_FULL[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; if(h!==last){ lines.push(h); last=h; } lines.push(`  • ${p.timeLabel||""} — ${p.title}`); lines.push(`    ${p.venue}`); if(p.url) lines.push(`    ${p.url}`); for(const t of joinText(joinInfo(p, JOIN))) lines.push(`    ${t}`); });
    downloadFile("our-plan.txt", lines.join("\n"), "text/plain");
  };
  const ics=document.getElementById("planIcs");
  if(ics) ics.onclick=()=>{
    if(!picks.length){ showPlanStatus("Nothing picked yet, so there is nothing to add."); return; }
    // Only what is still coming up and still running, as the schedule has it now.
    const today=dateStrOf(new Date());
    const live=picks.filter(p=>(p.endDate||p.dateStr)>=today)
      .map(p=>getEventsForDate(parseDateStr(p.dateStr), PAGE_EVENTS_CTX).find(e=>e.id===p.id))
      .filter(e=>e && !e.state);
    const left=picks.length-live.length;
    const note=left?` Left out ${left} that ${left===1?"is":"are"} past, cancelled, closed or no longer listed.`:"";
    if(!live.length){ showPlanStatus(`Nothing to add.${note}`); return; }
    downloadIcs("my-plan.ics", live);
    showPlanStatus(`Calendar file with ${live.length} activit${live.length===1?"y":"ies"} downloaded. Open it to add them.${note}`);
  };
  const share=document.getElementById("planShare");
  if(share) share.onclick=()=>{
    const today=dateStrOf(new Date());
    const upcoming=picks.filter(p=>p.dateStr>=today);
    if(!upcoming.length){ showPlanStatus("Nothing coming up in your plan to share."); return; }
    shareLink(planLink(pageBase(), upcoming), "My activity plan", showPlanStatus);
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
    if(!picks.length){ showPlanStatus("Nothing picked yet, so there is nothing to export."); return; }
    downloadFile("gym-times-picks.json", JSON.stringify(picks,null,2), "application/json");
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
          picks.sort((a,b)=> a.dateStr.localeCompare(b.dateStr) || (a.timeLabel||"").localeCompare(b.timeLabel||""));
          savePicks(); render();
          if(added===0) showPlanStatus("No new picks in that file — they are already in your plan.");
          else showPlanStatus(`Imported ${added} pick${added===1?"":"s"}.`);
        }catch(_e){ showPlanStatus("Could not read that picks file. Export picks from the other page and try the .json it downloads."); }
        imFile.value="";
      };
      r.readAsText(f);
    };
  }
  // "Schedules last checked …" line under the calendar, from the build date.
  (function fillLastChecked(){
    const el=document.getElementById("lastChecked");
    if(!el || typeof DATA_UPDATED!=="string") return;
    const parts=DATA_UPDATED.split("-");
    if(parts.length!==3) return;
    el.textContent=`Daily check last ran ${MONTHS[Number(parts[1])-1]} ${Number(parts[2])}, ${parts[0]}.`;
  })();
  document.addEventListener("click",async e=>{
    const copyBtn=e.target.closest("#copyDayLink");
    if(copyBtn){
      const ok=await copyText(currentViewLink());
      const icon=copyBtn.firstElementChild;
      icon.textContent=ok?"✓":"🔗";
      announce(ok ? "Link to this day copied" : "Copy failed. Copy the address from the address bar instead.");
      setTimeout(()=>{ icon.textContent="🔗"; }, 2000);
      return;
    }
    const icsBtn=e.target.closest("[data-ics-id]");
    if(icsBtn){
      const ev=EVENT_REGISTRY[icsBtn.getAttribute("data-ics-id")];
      if(ev){ downloadIcs(`${slugify(ev.title)}-${ev.dateStr}.ics`, [ev]); announce(`Calendar file downloaded for ${ev.title}. Open it to add it to your calendar.`); }
      return;
    }
    const cell=e.target.closest("[data-cal-date]");
    if(cell){
      selectedDateStr=cell.getAttribute("data-cal-date"); calFocusStr=selectedDateStr;
      const d=parseDateStr(selectedDateStr); calCursor={y:d.getFullYear(),m:d.getMonth()};
      syncDayInUrl(); keepFocus(renderCalendar); renderDayDetail();
      announce(`Showing ${cell.getAttribute("aria-label")}. Details are below the calendar.`);
      return;
    }
    const pick=e.target.closest("[data-pick-id]");
    if(pick){ keepFocus(()=>togglePick(pick.getAttribute("data-pick-id"))); return; }
    const rem=e.target.closest("[data-remove-id]");
    if(rem){
      rem.focus();
      keepFocus(()=>{ picks=picks.filter(p=>p.id!==rem.getAttribute("data-remove-id")); savePicks(); render(); });
      announce("Removed from your plan");
    }
  });
  document.getElementById("calRows")?.addEventListener("keydown",e=>{
    const cell=e.target.closest("[data-cal-date]");
    if(!cell || e.altKey || e.ctrlKey || e.metaKey) return;
    const target=calendarKeyTarget(cell.getAttribute("data-cal-date"), e.key);
    if(!target) return;
    e.preventDefault();
    calFocusStr=target;
    const d=parseDateStr(target); calCursor={y:d.getFullYear(),m:d.getMonth()};
    renderCalendar();
    document.querySelector(`[data-cal-date="${target}"]`)?.focus();
  });
})();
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
      const to={ArrowRight:(i+1)%tabs.length, ArrowLeft:(i+tabs.length-1)%tabs.length, Home:0, End:tabs.length-1}[e.key];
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
  applyFiltersToPage();
  renderUpNext();
  renderCalendar();
  renderDayDetail();
  renderPlan();
  renderSourceStatus();
  renderCamps();
  renderHolidays();
  renderSignups();
  renderFeeHelp();
  if (planStatusPending) { showPlanStatus(planStatusPending); planStatusPending = null; }
}

/* Seasonal highlights and sign-up cards, from data/highlights.json.
   Blurbs are author-written HTML (bold, links) — that file is repo content,
   not user input, so it renders as-is. An item hides once today passes its
   expiresAfter date; the holidays section hides entirely when empty. */
function renderHolidays(){
  const section = document.getElementById('holidays');
  const list = document.getElementById('holidayList');
  if (!section || !list) return;
  const today = dateStrOf(new Date());
  const items = (HIGHLIGHTS.holidays || []).filter((h) =>
    (!h.expiresAfter || today <= h.expiresAfter) &&
    (h.always || (ageFilterMatch(h) && sourceMatch(h.source))));
  if (!items.length) { section.classList.add('hidden'); list.innerHTML = ''; return; }
  section.classList.remove('hidden');
  list.innerHTML = items.map((h) => {
    const d = parseDateStr(h.date);
    const box = h.dateBox || `<span>${DAY_NAMES[d.getDay()].slice(0, 3)}</span><b>${d.getDate()}</b><span>${MONTHS[d.getMonth()]}</span>`;
    const tag = h.tag ? `<span class="tag ${escapeHtml(h.tagClass || 'tag-free')}">${escapeHtml(h.tag)}</span>` : '';
    const ages = h.always ? '' : ageTagHTML(h);
    return `<article class="hol-item ${h.always ? 'closed' : ''}"><div class="date-box">${box}</div><div class="up-info"><strong>${escapeHtml(h.title)} ${tag}${ages}</strong><span>${h.blurb}</span>${h.always?'':joinHTML({title:h.title, dateStr:h.date})}</div></article>`;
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
    if (noticeLive) noticeEl.innerHTML = `<strong>⏰ ${escapeHtml(notice.title)}</strong><p>${notice.body}</p>`;
  }
  const items = (HIGHLIGHTS.signups || []).filter((s) =>
    (!s.expiresAfter || today <= s.expiresAfter) &&
    ageFilterMatch(s) && sourceMatch(s.source));
  grid.innerHTML = items.map((s) => {
    const label = s.sourceLabel || s.source.map((x) => SOURCE_LABELS[x]).filter(Boolean).join(' · ');
    return `<div class="prog"><h3>${escapeHtml(s.title)} ${ageTagHTML(s)}${label ? `<span class="source-tag">${escapeHtml(label)}</span>` : ''}</h3><div class="when">${escapeHtml(s.when)}</div><p>${s.body}</p>${joinHTML({title:s.title, dateStr:today})}</div>`;
  }).join('');
  section.classList.toggle('hidden', !items.length && !noticeLive);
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
    `<p class="src"><span class="fresh ${fresh.warn?'fresh-warn':''}">${fresh.warn?'⚠ ':''}${escapeHtml(fresh.text)}</span></p>`,
    CAMPS.registration ? `<p><strong>Registration dates, as NVRC puts them:</strong> “${escapeHtml(CAMPS.registration.note)}” ${extLink(CAMPS.registration.url,"NVRC registration dates")}</p>` : `<p>Registration opening dates: not read. Check with NVRC.</p>`,
    summer ? `<p><strong>Summer ${summer}:</strong> no day camps are published in NVRC’s booking system yet.</p>` : "",
    breaks.length ? "" : `<p>No camps for the next school break are published yet, or this page could not read them.</p>`,
  ].join("");
  const groups=breaks.map((b,i)=>{
    const shown=ageFilterMatchList(b.camps);
    const rows=shown.map(c=>{
      const e=campEventsOn(c.dates[0], [c])[0];
      return `<li class="ev-item"><div class="up-info"><strong>${escapeHtml(c.title)} ${ageTagHTML(c)}</strong><span>${escapeHtml(dateRange(c.dates))} • ${c.dates.length} day${c.dates.length===1?"":"s"} • ${escapeHtml(fmtRange(c))} • ${escapeHtml(c.venue)}</span>${joinHTML(e)}<a href="?day=${c.dates[0].replaceAll('-','')}">See ${escapeHtml(dateRange([c.dates[0]]))} in the calendar</a></div></li>`;
    }).join("");
    return `<details class="camp-break" data-break="${escapeHtml(b.name)}"${open.has(b.name)||(!el.dataset.shown&&i===0)?" open":""}><summary>${escapeHtml(b.name)}: ${escapeHtml(b.range)} (${shown.length} camp${shown.length===1?"":"s"})</summary>${b.teens?"":`<p class="src">No camps for ages 13 and up are published for this break.</p>`}<ul class="ev-list">${rows||`<li class="src">No camps match the current filters.</li>`}</ul></details>`;
  }).join("");
  el.innerHTML=notes+groups;
  el.dataset.shown="1";
}
function ageFilterMatchList(camps){
  return sourceMatch('nvrc') ? camps.filter(c=>ageFilterMatch({...c, adultParticipates:false})) : [];
}

/* ===== NEAR ME =====
   The position is asked for only when the visitor presses the button, and is
   kept in `here` alone: never saved, put in a URL or sent anywhere. */
let nearMeRequest = 0;
const NEAR_ME_TEXT = {
  off: 'Your browser will ask first. Your location stays on this device: this page does not save or send it.',
  asking: 'Waiting for your location… If your browser is asking, choose whether to allow it.',
  on: 'Nearest first, by straight-line distance (not travel time). Your location stays on this device.',
  failed: 'We could not get your location, so the usual order is shown. The map and transit links still work.',
};
function nearMeHTML(){
  const label = here ? 'Use the usual order' : '📍 Sort by distance';
  return `<div class="near-me"><button type="button" class="chip" data-near-me >${label}</button><span>${NEAR_ME_TEXT[nearMeState]}</span></div>`;
}
function updateNearMe(state, position){
  nearMeState = state;
  here = position;
  // Re-rendering replaces the button, so put focus back on its successor.
  // The answer can arrive after the visitor has moved on, so keep any other
  // focus in the day or the venue cards too.
  const id = document.activeElement?.closest('[data-near-me]')?.closest('#venues, #dayDetail')?.id;
  keepFocus(renderDayDetail);
  renderVenueList();
  if (id) document.querySelector(`#${id} [data-near-me]`)?.focus({ preventScroll: true });
  if (state !== 'asking') announce(state === 'off' ? 'Showing the usual order.' : NEAR_ME_TEXT[state]);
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
  const index = card ? [...card.querySelectorAll('summary,a[href]')].indexOf(focused) : -1;
  list.innerHTML = venuesHtml(VENUES, escapeHtml, here);
  for (const id of open) document.getElementById(id).open = true;
  if (card) document.getElementById(card.id).querySelectorAll('summary,a[href]')[index]?.focus({ preventScroll: true });
  document.getElementById('venuesNearMe').innerHTML = nearMeHTML();
}
function renderVenues(){
  if (!document.getElementById('venueList')) return;
  renderVenueList();
  document.getElementById('venuesChecked').textContent = VENUES.checked;
  window.addEventListener('hashchange', openLinkedVenue);
  // A second tap on the same link does not change the hash.
  document.addEventListener('click', (ev) => {
    if (ev.target.closest('a.venue-link')) setTimeout(openLinkedVenue, 0);
  });
  openLinkedVenue();
}

render();
renderVenues();
const _sharedPlan = renderSharedPlan();

/* Text size control, saved in this browser. */
(function wireTextSize(){
  const buttons=[...document.querySelectorAll("[data-text-size-choice]")];
  const show=()=>{
    const current=document.documentElement.getAttribute("data-text-size")||"normal";
    buttons.forEach(b=>{ const on=b.dataset.textSizeChoice===current; b.classList.toggle("active",on); b.setAttribute("aria-pressed", String(on)); });
  };
  buttons.forEach(b=>{ b.onclick=()=>{
    document.documentElement.setAttribute("data-text-size", b.dataset.textSizeChoice);
    try{ localStorage.setItem("ppgt-text-v1", b.dataset.textSizeChoice); }catch(_e){}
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
if (_dayParam) {
  const dayEl = document.getElementById('dayDetail');
  if (dayEl) dayEl.scrollIntoView({ block: 'start' });
}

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
  const behind = () => document.querySelectorAll('#app-view > .skip-link, .wrap > header, .wrap > aside, .wrap > main, .wrap > footer');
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
  if (isIOS) {
    hint.textContent = 'In Safari, tap Share, then “Add to Home Screen”.';
    installBtn.textContent = 'How to install';
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (!localStorage.getItem('ppgt-install-dismissed')) showBanner();
  });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; hideBanner(); });
  installBtn.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (outcome === 'accepted') hideBanner();
      return;
    }
    showBanner();
  });
  dismissBtn.addEventListener('click', () => {
    localStorage.setItem('ppgt-install-dismissed', '1');
    hideBanner();
  });
  if (backdrop) backdrop.addEventListener('click', hideBanner);
  if (params.get('install') === '1') {
    if (!isIOS) hint.textContent = 'Tap Install below, or use your browser menu: “Install app” / “Add to Home screen”.';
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
