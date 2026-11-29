import { listCategories, listExpensesByMonth, addExpense, updateExpense, deleteExpense, getSetting, todayStr } from "./db.js";
import { createRule } from "./recurring.js";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let cats = [], all = [], fmt;
let month = todayStr().slice(0, 7), filterCat = null, query = "";
let editing = null, formCat = null, lastCat = null;

const catById = id => cats.find(c => c.id === id);
const hue = id => (id * 47) % 360;
const pad = n => String(n).padStart(2, "0");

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
function monthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}
function dayLabel(ds) {
  const t = todayStr();
  if (ds === t) return "Today";
  if (ds === addDays(t, -1)) return "Yesterday";
  const [y, m, d] = ds.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

function toast(msg, ms = 1800) {
  const t = $("#toast");
  t.textContent = msg; t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), ms);
}

// ---------- screen ----------
function buildScreen() {
  $("#view-expenses").innerHTML = `
    <div class="month-bar">
      <button id="m-prev" class="icon-btn" aria-label="Previous month">‹</button>
      <strong id="m-label"></strong>
      <button id="m-next" class="icon-btn" aria-label="Next month">›</button>
    </div>
    <div class="summary" id="summary"></div>
    <div id="budgets"></div>
    <input id="search" class="search" type="search" placeholder="Search notes or categories" />
    <div id="chips" class="chips"></div>
    <div id="list"></div>
    <button id="fab" class="fab" aria-label="Add expense">+</button>`;

  $("#m-prev").onclick = () => { month = shiftMonth(month, -1); load(); };
  $("#m-next").onclick = () => { month = shiftMonth(month, 1); load(); };
  $("#search").oninput = e => { query = e.target.value.trim().toLowerCase(); render(); };
  $("#fab").onclick = () => openSheet();
  $("#list").onclick = e => {
    const row = e.target.closest(".row");
    if (row) openSheet(all.find(x => x.id === Number(row.dataset.id)));
  };
  $("#chips").onclick = e => {
    const c = e.target.closest(".chip");
    if (!c) return;
    filterCat = c.dataset.id ? Number(c.dataset.id) : null;
    render();
  };
}

async function load() {
  all = await listExpensesByMonth(month);
  all.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  render();
}

function render() {
  $("#m-label").textContent = monthLabel(month);
  $("#m-next").disabled = month >= todayStr().slice(0, 7);

  // summary (whole month, not filtered)
  const total = all.reduce((s, x) => s + x.amount, 0);
  const byCat = {};
  all.forEach(x => (byCat[x.categoryId] = (byCat[x.categoryId] || 0) + x.amount));
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    $("#summary").innerHTML = `
    <div class="muted">Spent this month</div>
    <div class="big">${fmt.format(total)}</div>
    <div class="meta">
      <span>${all.length} ${all.length === 1 ? "entry" : "entries"}</span>
      ${top ? `<span>Top: ${esc(catById(Number(top[0]))?.name || "?")}</span>` : ""}
    </div>`;
      const bars = cats.filter(c => c.budget > 0).map(c => {
    const spent = byCat[c.id] || 0;
    const pct = Math.min(100, Math.round((spent / c.budget) * 100));
    const cls = spent > c.budget ? "over" : pct >= 80 ? "warn" : "";
    return `<div class="bud">
      <div class="bud-top"><span>${esc(c.name)}</span><span>${fmt.format(spent)} / ${fmt.format(c.budget)}</span></div>
      <div class="bar"><div class="fill ${cls}" style="width:${pct}%"></div></div>
    </div>`;
  }).join("");
  $("#budgets").innerHTML = bars ? `<div class="summary"><div class="muted">Budgets</div>${bars}</div>` : "";
  // category chips
  $("#chips").innerHTML =
    `<button class="chip ${filterCat === null ? "on" : ""}">All</button>` +
    cats.map(c => `<button class="chip ${filterCat === c.id ? "on" : ""}" data-id="${c.id}">${esc(c.name)}</button>`).join("");

  // filtered list grouped by day
  const shown = all.filter(x => {
    if (filterCat !== null && x.categoryId !== filterCat) return false;
    if (!query) return true;
    return (x.note || "").toLowerCase().includes(query) || (catById(x.categoryId)?.name || "").toLowerCase().includes(query);
  });
  if (!shown.length) {
    $("#list").innerHTML = `<div class="empty">${all.length ? "No matches." : "No expenses yet. Tap + to add one."}</div>`;
    return;
  }
  let html = "", day = null;
  for (const x of shown) {
    if (x.date !== day) {
      day = x.date;
      const dayTotal = shown.filter(y => y.date === day).reduce((s, y) => s + y.amount, 0);
      html += `<div class="day"><span>${dayLabel(day)}</span><span>${fmt.format(dayTotal)}</span></div>`;
    }
    const c = catById(x.categoryId);
    html += `<div class="row" data-id="${x.id}">
      <div class="dot" style="background:hsl(${hue(x.categoryId)} 55% 42%)">${esc((c?.name || "?")[0].toUpperCase())}</div>
      <div class="info"><div>${esc(c?.name || "Unknown")}${x.recurringId ? " ↻" : ""}</div><div>${esc(x.note || "No note")}</div></div>
      <div class="amt">${fmt.format(x.amount)}</div>
    </div>`;
  }
  $("#list").innerHTML = html;
}

// ---------- add / edit sheet ----------
function renderFormCats() {
  $("#f-cats").innerHTML = cats
    .map(c => `<button type="button" class="chip ${formCat === c.id ? "on" : ""}" data-id="${c.id}">${esc(c.name)}</button>`)
    .join("");
}

function openSheet(exp = null) {
  editing = exp;
  $("#sheet-title").textContent = exp ? "Edit expense" : "Add expense";
  $("#f-amount").value = exp ? exp.amount : "";
  $("#f-note").value = exp ? exp.note : "";
  $("#f-date").max = todayStr();
  $("#f-date").value = exp ? exp.date : todayStr();
  formCat = exp ? exp.categoryId : (catById(lastCat) ? lastCat : cats[0]?.id);
  $("#f-error").textContent = "";
  $("#f-repeat").checked = false;
  $("#f-months").value = "3";
  $("#rc-row").classList.toggle("hidden", !!exp);
  $("#f-delete").classList.toggle("hidden", !exp);
  renderFormCats();
  $("#sheet").classList.remove("hidden");
  if (!exp) setTimeout(() => $("#f-amount").focus(), 50);
}
const closeSheet = () => $("#sheet").classList.add("hidden");
function budgetNote(catId, dateStr) {
  if (dateStr.slice(0, 7) !== todayStr().slice(0, 7)) return null; // only for the current month
  const c = catById(catId);
  if (!c?.budget) return null;
  const spent = all.filter(x => x.categoryId === catId).reduce((s, x) => s + x.amount, 0);
  if (spent > c.budget) return `Over ${c.name} budget by ${fmt.format(spent - c.budget)}`;
  if (spent >= c.budget * 0.8) return `${Math.round((spent / c.budget) * 100)}% of ${c.name} budget used`;
  return null;
}

function wireSheet() {
  $("#sheet-close").onclick = closeSheet;
  $("#sheet").onclick = e => { if (e.target.id === "sheet") closeSheet(); };
  $("#f-cats").onclick = e => {
    const c = e.target.closest(".chip");
    if (c) { formCat = Number(c.dataset.id); renderFormCats(); }
  };
  $("#d-today").onclick = () => ($("#f-date").value = todayStr());
  $("#d-yest").onclick = () => ($("#f-date").value = addDays(todayStr(), -1));

  $("#f-save").onclick = async () => {
    const entry = {
      amount: $("#f-amount").value,
      categoryId: formCat,
      note: $("#f-note").value.trim(),
      date: $("#f-date").value || todayStr()
    };
    try {
      if (editing) await updateExpense(editing.id, { ...entry, amount: Number(entry.amount) });
      else if ($("#f-repeat").checked) await createRule({ ...entry, months: Number($("#f-months").value) });
      else await addExpense(entry);
      lastCat = formCat;
      month = entry.date.slice(0, 7);
      closeSheet();
      await load();
      const note = budgetNote(entry.categoryId, entry.date);
      toast(note || (editing ? "Updated" : "Saved"), note ? 3500 : 1800);
    } catch (err) {
      $("#f-error").textContent = err.message;
    }
  };

  $("#f-delete").onclick = async () => {
    if (!editing || !confirm("Delete this expense?")) return;
    await deleteExpense(editing.id);
    closeSheet();
    await load();
    toast("Deleted");
  };
}

// ---------- public ----------
export async function initExpenses() {
  const currency = (await getSetting("currency")) || "INR";
  fmt = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency });
  cats = await listCategories("expense");
  buildScreen();
  wireSheet();
  await load();
}

export async function reloadExpenses() {
  cats = await listCategories("expense");
  if (filterCat !== null && !catById(filterCat)) filterCat = null;
  await load();
}