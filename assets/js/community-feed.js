(() => {
  "use strict";
  const config = document.currentScript.dataset;
  const root = new URL(config.siteRoot, location.origin);
  const announcementBox = document.getElementById("sob-announcements");
  const eventBoxes = [...document.querySelectorAll("[data-sob-events]")];
  const calendar = document.querySelector("[data-sob-calendar]");
  const allowedTypes = ["info", "warning", "critical", "success"];
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dateFormat = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZoneName: "short"
  });
  const rangeDateFormat = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short"
  });
  const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short" });

  function el(tag, cls, value) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = String(value);
    return node;
  }

  function safeURL(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      // /kit-guides/ resolves inside /sob-docs/, not at the domain root.
      const path = value.trim();
      if (path.startsWith("//") || path.includes("\\")) return null;
      const url = new URL(path.replace(/^\//, ""), root);
      return ["https:", "http:"].includes(url.protocol) ? url.href : null;
    } catch { return null; }
  }

  function time(value) {
    if (typeof value !== "string" || !/(?:Z|[+-]\d\d:\d\d)$/i.test(value)) return NaN;
    return Date.parse(value);
  }

  // Dates without a time are interpreted as midnight in the visitor's local
  // time zone. Explicit ISO timestamps still use their specified offset.
  function announcementTime(value) {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [year, month, day] = value.split("-").map(Number);
      const date = new Date(0);
      date.setFullYear(year, month - 1, day);
      date.setHours(0, 0, 0, 0);
      return date.getFullYear() === year && date.getMonth() === month - 1 &&
        date.getDate() === day ? date.getTime() : NaN;
    }
    return time(value);
  }

  function withinWindow(a, now) {
    return a && a.enabled === true && typeof a.id === "string" && a.id.trim() &&
      typeof a.message === "string" && a.message.trim() &&
      (!a.starts_at || announcementTime(a.starts_at) <= now) &&
      (!a.expires_at || announcementTime(a.expires_at) > now);
  }

  function link(value, label, cls) {
    const url = safeURL(value);
    if (!url) return null;
    const a = el("a", cls, label);
    a.href = url;
    return a;
  }

  const dismissed = new Set();
  const storageKey = id => "sob-announcement:" + root.pathname + ":" + id;
  function wasDismissed(id) {
    try { return dismissed.has(id) || localStorage.getItem(storageKey(id)) === "1"; }
    catch { return dismissed.has(id); }
  }
  function dismiss(id) {
    dismissed.add(id);
    try { localStorage.setItem(storageKey(id), "1"); } catch { /* works for this page */ }
  }

  function renderAnnouncements(items) {
    if (!announcementBox) return;
    const now = Date.now();
    const visible = items.filter(a => withinWindow(a, now) &&
      (a.dismissible !== true || !wasDismissed(a.id)));
    announcementBox.replaceChildren();
    for (const a of visible) {
      const type = allowedTypes.includes(a.type) ? a.type : "info";
      const banner = el("div", "sob-announcement");
      banner.dataset.type = type;
      const label = el("span", "sob-announcement-label", type === "info" ? "Announcement" : type);
      const body = el("div", "sob-announcement-body");
      if (a.title) body.append(el("strong", "", a.title));
      body.append(document.createTextNode(a.message));
      const anchor = link(a.link, a.link_text || "Read more", "");
      if (anchor) body.append(anchor);
      banner.append(label, body);
      if (a.dismissible === true) {
        const button = el("button", "sob-announcement-close", "×");
        button.type = "button";
        button.setAttribute("aria-label", "Dismiss " + (a.title || "announcement"));
        button.addEventListener("click", () => {
          dismiss(a.id);
          banner.remove();
          announcementBox.hidden = !announcementBox.children.length;
        });
        banner.append(button);
      }
      announcementBox.append(banner);
    }
    announcementBox.hidden = !announcementBox.children.length;
  }

  function upcoming(manual, discord, now = Date.now()) {
    return [...manual.map(e => ({ ...e, source: "manual" })),
            ...discord.map(e => ({ ...e, source: "discord" }))]
      .filter(e => e.enabled !== false && typeof e.title === "string" && e.title.trim())
      .map(e => ({ ...e, start: time(e.starts_at), end: time(e.ends_at) }))
      .filter(e => Number.isFinite(e.start) &&
        (!e.ends_at || (Number.isFinite(e.end) && e.end > e.start)) &&
        (Number.isFinite(e.end) ? e.end > now : e.start >= now))
      .sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
  }

  function eventNode(e) {
    const row = el("div", "sob-event");
    const date = new Date(e.start);
    const badge = el("div", "sob-event-date");
    badge.setAttribute("aria-hidden", "true");
    badge.append(el("span", "", monthFormat.format(date)), el("strong", "", date.getDate()));
    const main = el("div", "sob-event-main");
    const hasEnd = Number.isFinite(e.end);
    const multiDay = isMultiDay(e);
    const formatter = multiDay ? rangeDateFormat : dateFormat;
    const timeNode = el("time", "sob-event-time", (hasEnd ? "Starts: " : "") + formatter.format(date));
    timeNode.dateTime = date.toISOString();
    const endDate = hasEnd ? new Date(e.end) : null;
    const source = el("span", "sob-event-source",
      (e.start <= Date.now() ? "In progress · " : "") + (e.source === "discord" ? "Discord event" : "Brigade event"));
    source.dataset.source = e.source;
    main.append(el("span", "sob-event-title", e.title), timeNode);
    if (endDate) {
      const endNode = el("time", "sob-event-time sob-event-end", "Ends: " + formatter.format(endDate));
      endNode.dateTime = endDate.toISOString();
      main.append(endNode);
    }
    main.append(source);
    if (e.description) main.append(el("p", "sob-event-description", e.description));
    const anchor = link(e.link, e.link_text || (e.source === "discord" ? "View in Discord →" : "Event details →"), "sob-event-link");
    if (anchor) main.append(anchor);
    row.append(badge, main);
    return row;
  }

  const currentDate = new Date();
  let viewedMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
  let selectedDate = null;
  let latestEvents = [];
  let feedsOK = true;
  const monthTitle = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
  const fullDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  function dayKey(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")].join("-");
  }

  // An event covers every local date whose time interval overlaps the event.
  // Treat its end as exclusive: an event ending exactly at midnight does
  // not occupy the next day. Events without an end occupy their start date.
  function lastCoveredDay(event) {
    return dayKey(new Date(Number.isFinite(event.end) ? event.end - 1 : event.start));
  }

  function isMultiDay(event) {
    return dayKey(new Date(event.start)) !== lastCoveredDay(event);
  }

  function eventsOnDay(date, events) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    // Construct tomorrow in local time instead of adding 24 hours (DST).
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    return events.filter(event => Number.isFinite(event.end)
      ? event.start < next && event.end > start
      : event.start >= start && event.start < next);
  }

  function renderAgenda(box, events, allOK, filtered = false) {
    const limit = Number(box.dataset.limit) || Infinity;
    box.replaceChildren();
    if (!events.length) box.append(el("p", "sob-events-empty",
      allOK ? (filtered ? "No upcoming events on this date." : "No upcoming events.")
        : "No events available from the loaded feeds."));
    for (const event of events.slice(0, limit)) box.append(eventNode(event));
    if (!allOK) box.append(el("p", "sob-events-empty",
      "Some events could not be loaded. Please try again later."));
  }

  function renderCalendar(focusKey = null) {
    if (!calendar) return;
    const title = calendar.querySelector("[data-sob-month]");
    const grid = calendar.querySelector("[data-sob-grid]");
    const heading = document.querySelector("[data-sob-agenda-heading]");
    const clear = document.querySelector("[data-sob-clear]");
    const year = viewedMonth.getFullYear(), month = viewedMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    const today = dayKey(new Date());
    const byDay = new Map();
    for (let day = 1; day <= days; day++) {
      const date = new Date(year, month, day);
      byDay.set(dayKey(date), eventsOnDay(date, latestEvents));
    }

    title.textContent = monthTitle.format(viewedMonth);
    grid.replaceChildren();
    for (const day of ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])
      grid.append(el("span", "sob-calendar-weekday", day));
    for (let i = 0; i < firstDay; i++) grid.append(el("div", "sob-calendar-blank"));

    for (let day = 1; day <= days; day++) {
      const date = new Date(year, month, day);
      const key = dayKey(date);
      const dayEvents = byDay.get(key) || [];
      const button = el("button", "sob-calendar-day");
      button.type = "button";
      button.dataset.date = key;
      button.setAttribute("aria-label", fullDate.format(date) + ", " + dayEvents.length +
        (dayEvents.length === 1 ? " event" : " events"));
      button.setAttribute("aria-pressed", String(selectedDate === key));
      if (key === today) button.setAttribute("aria-current", "date");
      const number = el("span", "sob-calendar-day-number", day);
      button.append(number);
      if (dayEvents.length) {
        button.classList.add("has-events");
        if (dayEvents.some(isMultiDay)) button.dataset.multiDay = "true";
        button.append(el("span", "sob-calendar-count", dayEvents.length +
          (dayEvents.length === 1 ? " event" : " events")));
        for (const event of dayEvents.slice(0, 2)) {
          const summary = el("span", "sob-calendar-summary", event.title);
          summary.dataset.source = event.source;
          if (isMultiDay(event)) {
            const first = dayKey(new Date(event.start));
            const last = lastCoveredDay(event);
            summary.dataset.span = key === first ? "start" : key === last ? "end" : "middle";
            summary.title = event.title + " · " + rangeDateFormat.format(new Date(event.start)) +
              " – " + rangeDateFormat.format(new Date(event.end));
          }
          button.append(summary);
        }
        if (dayEvents.length > 2) button.append(el("span", "sob-calendar-more", "+" + (dayEvents.length - 2) + " more"));
      }
      button.addEventListener("click", () => {
        selectedDate = key;
        renderCalendar(key);
      });
      grid.append(button);
      if (focusKey === key) button.focus({ preventScroll: true });
    }

    // Pad the final week to maintain consistent grid borders.
    const trailing = (7 - (firstDay + days) % 7) % 7;
    for (let i = 0; i < trailing; i++) grid.append(el("div", "sob-calendar-blank"));
    heading.textContent = selectedDate
      ? fullDate.format(new Date(selectedDate + "T00:00:00")) : "All upcoming events";
    clear.hidden = !selectedDate;
    const agenda = eventBoxes.find(box => box.hasAttribute("data-sob-calendar-agenda"));
    if (agenda) renderAgenda(agenda, selectedDate ? (byDay.get(selectedDate) || []) : latestEvents,
      feedsOK, Boolean(selectedDate));
  }

  if (calendar) {
    const move = offset => {
      viewedMonth = new Date(viewedMonth.getFullYear(), viewedMonth.getMonth() + offset, 1);
      selectedDate = null;
      renderCalendar();
    };
    calendar.querySelector("[data-sob-prev]").addEventListener("click", () => move(-1));
    calendar.querySelector("[data-sob-next]").addEventListener("click", () => move(1));
    calendar.querySelector("[data-sob-today]").addEventListener("click", () => {
      const today = new Date();
      viewedMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      selectedDate = null;
      renderCalendar();
    });
    document.querySelector("[data-sob-clear]").addEventListener("click", () => {
      selectedDate = null;
      renderCalendar();
      calendar.querySelector("[data-sob-today]").focus();
    });
  }

  function renderEvents(manual, discord, manualOK, discordOK) {
    latestEvents = upcoming(manual, discord);
    feedsOK = manualOK && discordOK;
    for (const box of eventBoxes) {
      if (calendar && box.hasAttribute("data-sob-calendar-agenda")) continue;
      renderAgenda(box, latestEvents, feedsOK);
    }
    renderCalendar();
  }

  async function fetchJSON(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error("Feed HTTP " + res.status);
    return res.json();
  }

  function array(value) { return Array.isArray(value) ? value.filter(v => v && typeof v === "object") : []; }

  async function init() {
    if (zone) document.querySelectorAll("[data-sob-timezone]").forEach(node => {
      node.textContent = "Local time · " + zone.replaceAll("_", " ");
    });
    // Display manual data independently even if the optional Discord feed fails.
    const [local, discord] = await Promise.allSettled([
      fetchJSON(config.communityFeed), fetchJSON(config.discordFeed)
    ]);
    const manualOK = local.status === "fulfilled";
    const discordOK = discord.status === "fulfilled";
    const announcements = array(manualOK ? local.value?.announcements : null);
    const manual = array(manualOK ? local.value?.events : null);
    const remote = array(discordOK ? discord.value?.events : null);
    const refresh = () => {
      renderAnnouncements(announcements);
      renderEvents(manual, remote, manualOK, discordOK);
    };
    refresh();
    // Re-evaluate scheduled notices and expired events without a page reload.
    // Avoid replacing DOM while somebody is interacting with a link/button.
    setInterval(() => {
      if (!announcementBox?.contains(document.activeElement) &&
          !eventBoxes.some(box => box.contains(document.activeElement)) &&
          !calendar?.contains(document.activeElement)) refresh();
    }, 60000);
  }
  init();
})();
