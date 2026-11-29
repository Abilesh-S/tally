import { db, listEventsInRange, getSetting, setSetting, todayStr } from "./db.js";
import { exportBackup } from "./backup.js";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = n => String(n).padStart(2, "0");
const HOUR = 3600000, DAY = 86400000;

function addDays(ds, n) {
  const [y, m, d] = ds.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}
const stamp = (ds, hhmm) => {
  const [y, m, d] = ds.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi).getTime();
};
const endOfDay = ds => stamp(ds, "23:59") + 59000;
const t12 = t => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`; };

function triggers(e) {
  const out = [];
  if (e.remind?.dayBefore) out.push({ key: `${e.id}:b`, at: stamp(addDays(e.date, -1), e.remind.dayBefore) });
  if (e.remind?.sameDay) out.push({ key: `${e.id}:s`, at: stamp(e.date, e.remind.sameDay) });
  return out;
}

const getState = async () => (await getSetting("reminderState")) || {};

async function check() {
  const now = Date.now(), today = todayStr(), tomorrow = addDays(today, 1);
  const st = await getState();
  const hidden = s => s?.dismissed || (s?.until && s.until > now);

  // event reminders: show only the latest due reminder per event
  const events = await listEventsInRange(today, tomorrow);
  const due = [];
  for (const e of events) {
    const t = triggers(e).filter(x => x.at <= now && now <= endOfDay(e.date)).sort((a, b) => b.at - a.at)[0];
    if (t && !hidden(st[t.key])) due.push({ e, key: t.key });
  }
  due.sort((a, b) => a.e.date.localeCompare(b.e.date) || (a.e.time || "99:99").localeCompare(b.e.time || "99:99"));

  let html = due.map(({ e, key }) => {
    const when = e.date === today ? "Today" : "Tomorrow";
    const items = e.items?.length ? `<div class="muted small">Buy / prepare: ${esc(e.items.join(", "))}</div>` : "";
    return `<div class="banner" data-key="${key}" data-date="${e.date}">
      <div class="b-main"><strong>🔔 ${when}${e.time ? " " + t12(e.time) : ""} · ${esc(e.title)}</strong>${items}</div>
      <div class="b-actions"><button data-a="snooze">Snooze 1h</button><button data-a="ok">Got it</button></div>
    </div>`;
  }).join("");

  // backup nudge
  const count = await db.expenses.count();
  const last = await getSetting("lastBackup");
  const old = last ? (Date.now() - new Date(last + "T00:00").getTime()) / DAY >= 14 : count >= 10;
  if (count > 0 && old && !hidden(st.backup)) {
    html += `<div class="banner" data-key="backup" data-date="${today}">
      <div class="b-main"><strong>💾 Back up your data</strong><div class="muted small">${last ? "Your last backup was on " + last + "." : "You have not made a backup yet."}</div></div>
      <div class="b-actions"><button data-a="later">Later</button><button data-a="backup">Back up now</button></div>
    </div>`;
  }
  $("#banners").innerHTML = html;

  // drop old state
  const keep = Object.fromEntries(Object.entries(st).filter(([k, v]) => k === "backup" || v.date >= addDays(today, -3)));
  if (Object.keys(keep).length !== Object.keys(st).length) await setSetting("reminderState", keep);
}

export async function initReminders() {
  const box = document.createElement("div");
  box.id = "banners";
  document.querySelector(".topbar").after(box);

  box.onclick = async e => {
    const b = e.target.closest("button");
    if (!b) return;
    const card = b.closest(".banner");
    const { key, date } = card.dataset;
    const st = await getState();
    if (b.dataset.a === "backup") {
      await exportBackup();
    } else if (b.dataset.a === "ok") {
      st[key] = { date, dismissed: true };
    } else {
      st[key] = { date, until: Date.now() + (key === "backup" ? 3 * DAY : HOUR) };
    }
    await setSetting("reminderState", st);
    await check();
  };

  document.addEventListener("tally:data", check);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 60000);
  await check();
}