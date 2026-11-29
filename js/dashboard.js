import { listCategories, listExpensesByMonth, listEventsInRange, getSetting, todayStr } from "./db.js";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = n => String(n).padStart(2, "0");
const hue = id => (id * 47) % 360;
const sum = list => list.reduce((s, x) => s + x.amount, 0);

function addDays(ds, n) {
  const [y, m, d] = ds.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}
function shiftMonth(ym, d) {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
}
const localDate = ds => { const [y, m, d] = ds.split("-").map(Number); return new Date(y, m - 1, d); };
const t12 = t => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`; };

function planBlock(title, list, ecats) {
  const sorted = [...list].sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
  return `<div class="plan-h">${title}</div>` + (sorted.length
    ? sorted.map(e => `<div class="plan"><span class="time">${e.time ? t12(e.time) : "All day"}</span>
        <span>${esc(e.title)} <span class="muted">· ${esc(ecats.find(c => c.id === e.categoryId)?.name || "Event")}</span></span></div>`).join("")
    : `<div class="muted small">Nothing planned</div>`);
}

export async function refreshDashboard() {
  const el = $("#view-dashboard");
  const currency = (await getSetting("currency")) || "INR";
  const fmt = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency });

  const today = todayStr(), tomorrow = addDays(today, 1);
  const ym = today.slice(0, 7), prevYm = shiftMonth(ym, -1);
  const [cats, ecats, cur, prv, evs] = await Promise.all([
    listCategories("expense"), listCategories("event"),
    listExpensesByMonth(ym), listExpensesByMonth(prevYm),
    listEventsInRange(today, tomorrow)
  ]);

  // numbers
  const monthTotal = sum(cur);
  const dayNum = Number(today.slice(8));
  const todayTotal = sum(cur.filter(x => x.date === today));
  const avg = monthTotal / dayNum;
  const lastSame = sum(prv.filter(x => Number(x.date.slice(8)) <= dayNum));
  let trend = `<span>No data for last month yet</span>`;
  if (lastSame > 0) {
    const pct = Math.round(((monthTotal - lastSame) / lastSame) * 100);
    trend = pct >= 0
      ? `<span class="trend up">▲ ${pct}% vs same days last month</span>`
      : `<span class="trend down">▼ ${Math.abs(pct)}% vs same days last month</span>`;
  }

  // budget alerts
  const byCat = {};
  cur.forEach(x => (byCat[x.categoryId] = (byCat[x.categoryId] || 0) + x.amount));
  const alerts = cats.filter(c => c.budget > 0 && (byCat[c.id] || 0) >= c.budget * 0.8).map(c => {
    const spent = byCat[c.id];
    return `<div class="alert">${esc(c.name)}: ${spent > c.budget ? "over budget by " + fmt.format(spent - c.budget) : Math.round((spent / c.budget) * 100) + "% of budget used"}</div>`;
  }).join("");

  // last 7 days
  const all = [...cur, ...prv];
  const days = [...Array(7)].map((_, i) => {
    const d = addDays(today, i - 6);
    return { d, total: sum(all.filter(x => x.date === d)) };
  });
  const max = Math.max(...days.map(x => x.total), 1);
  const bars = days.map(x => `
    <div class="bcol" title="${fmt.format(x.total)}">
      <div class="bar-wrap"><div class="bar-v${x.d === today ? " t" : ""}" style="height:${Math.max(4, Math.round((x.total / max) * 100))}%"></div></div>
      <span>${localDate(x.d).toLocaleDateString("en-IN", { weekday: "narrow" })}</span>
    </div>`).join("");

  // plan + shopping list for tomorrow
  const todayEvs = evs.filter(e => e.date === today);
  const tomEvs = evs.filter(e => e.date === tomorrow);
  const buy = new Map();
  tomEvs.forEach(e => (e.items || []).forEach(i => buy.set(i.toLowerCase(), i)));
  const buyHtml = buy.size
    ? `<div class="plan-h">Buy for tomorrow</div><div>${[...buy.values()].map(i => `<span class="tag">${esc(i)}</span>`).join("")}</div>`
    : "";

  // recent expenses
  const catName = id => cats.find(c => c.id === id)?.name || "Unknown";
  const recent = [...all].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 5);
  const recentHtml = recent.length
    ? recent.map(x => `<div class="row">
        <div class="dot" style="background:hsl(${hue(x.categoryId)} 55% 42%)">${esc(catName(x.categoryId)[0].toUpperCase())}</div>
        <div class="info"><div>${esc(catName(x.categoryId))}${x.recurringId ? " ↻" : ""}</div><div>${esc(x.note || "No note")}</div></div>
        <div class="amt">${fmt.format(x.amount)}</div></div>`).join("")
    : `<div class="empty">No expenses yet.</div>`;

  el.innerHTML = `
    <div class="muted hello">${localDate(today).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</div>
    <div class="summary">
      <div class="muted">Spent this month</div>
      <div class="big">${fmt.format(monthTotal)}</div>
      <div class="meta">${trend}</div>
    </div>
    <div class="two">
      <div class="mini"><div class="muted">Today</div><strong>${fmt.format(todayTotal)}</strong></div>
      <div class="mini"><div class="muted">Daily average</div><strong>${fmt.format(avg)}</strong></div>
    </div>
    ${alerts}
    <div class="summary">
      <div class="sec-row"><span class="muted">Last 7 days</span><strong>${fmt.format(sum(days))}</strong></div>
      <div class="bars">${bars}</div>
    </div>
    <div class="summary">
      <div class="muted">Plan</div>
      ${planBlock("Today", todayEvs, ecats)}
      ${planBlock("Tomorrow", tomEvs, ecats)}
      ${buyHtml}
    </div>
    <div class="summary">
      <div class="sec-row"><span class="muted">Recent expenses</span><button id="dash-all" class="link">View all</button></div>
      ${recentHtml}
    </div>`;
  $("#dash-all").onclick = () => document.querySelector('.bottom-nav [data-view="expenses"]').click();
}

// refresh when the app comes back to the foreground
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && $("#view-dashboard")?.classList.contains("active")) refreshDashboard();
});