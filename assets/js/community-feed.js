(() => {
  "use strict";
  const config = document.currentScript.dataset;
  const root = new URL(config.siteRoot, location.origin);
  const announcementBox = document.getElementById("sob-announcements");
  const eventBoxes = [...document.querySelectorAll("[data-sob-events]")];
  const allowedTypes = ["info", "warning", "critical", "success"];
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dateFormat = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZoneName: "short"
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

  function withinWindow(a, now) {
    return a && a.enabled === true && typeof a.id === "string" && a.id.trim() &&
      typeof a.message === "string" && a.message.trim() &&
      (!a.starts_at || time(a.starts_at) <= now) &&
      (!a.expires_at || time(a.expires_at) > now);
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
    const timeNode = el("time", "sob-event-time", dateFormat.format(date));
    timeNode.dateTime = date.toISOString();
    const source = el("span", "sob-event-source",
      (e.start <= Date.now() ? "In progress · " : "") + (e.source === "discord" ? "Discord event" : "Brigade event"));
    source.dataset.source = e.source;
    main.append(el("span", "sob-event-title", e.title), timeNode, source);
    if (e.description) main.append(el("p", "sob-event-description", e.description));
    const anchor = link(e.link, e.link_text || (e.source === "discord" ? "View in Discord →" : "Event details →"), "sob-event-link");
    if (anchor) main.append(anchor);
    row.append(badge, main);
    return row;
  }

  function renderEvents(manual, discord, manualOK, discordOK) {
    const events = upcoming(manual, discord);
    for (const box of eventBoxes) {
      const limit = Number(box.dataset.limit) || Infinity;
      box.replaceChildren();
      if (!events.length) box.append(el("p", "sob-events-empty",
        manualOK && discordOK ? "No upcoming events." : "No events available from the loaded feeds."));
      for (const event of events.slice(0, limit)) box.append(eventNode(event));
      if (!manualOK || !discordOK) box.append(el("p", "sob-events-empty",
        "Some events could not be loaded. Please try again later."));
    }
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
          !eventBoxes.some(box => box.contains(document.activeElement))) refresh();
    }, 60000);
  }
  init();
})();
