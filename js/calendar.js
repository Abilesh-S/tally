import { listCategories, listEventsInRange, addEvent, updateEvent, deleteEvent, todayStr } from "./db.js";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = n => String(n).padStart(2, "0");
const hue = id => (id * 47) % 360;

let cats = [], events = [];
let month = todayStr().slice(0, 7), selected = todayStr();
let editing = null, formCat = null;

const catById = id => cats.find(c => c.id === id);

function shiftMonth(ym, d) {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
}
function monthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}
function longDay(ds) {
  const [y, m, d] = ds.split("-").map(Number);
  const label = new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return ds === todayStr() ? `Today · ${label}` : label;
}
function t12(t) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`;
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 1800);
}

// ---------- screen ----------
function buildScreen() {
  $("#view-calendar").innerHTML = `
    <div class="month-bar">
      <button id="c-prev" class="icon-btn" aria-label="Previous month">‹</button>
      <strong id="c-label"></strong>
      <button id="c-next" class="icon-btn" aria-label="Next month">›</button>
    </div>
    <div class="cal">
      <div class="cal-grid cal-head"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div>
      <div id="cal-grid" class="cal-grid"></div>
    </div>
    <div class="day-head"><span id="day-title"></span><span id="day-count" class="muted"></span></div>
    <div id="day-list"></div>
    <button id="cal-fab" class="fab" aria-label="Add event">+</button>`;

  $("#c-prev").onclick = () => changeMonth(-1);
  $("#c-next").onclick = () => changeMonth(1);
  $("#cal-grid").onclick = e => {
    const cell = e.target.closest(".cell");
    if (cell?.dataset.d) { selected = cell.dataset.d; render(); }
  };
  $("#day-list").onclick = e => {
    const row = e.target.closest(".ev");
    if (row) openSheet(events.find(x => x.id === Number(row.dataset.id)));
  };
  $("#cal-fab").onclick = () => openSheet();
}

async function changeMonth(d) {
  month = shiftMonth(month, d);
  selected = month === todayStr().slice(0, 7) ? todayStr() : `${month}-01`;
  await load();
}

async function load() {
  events = await listEventsInRange(`${month}-01`, `${month}-31`);
  render();
}

function render() {
  $("#c-label").textContent = monthLabel(month);

  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  const today = todayStr();
  let grid = "";
  for (let i = 0; i < first; i++) grid += `<div class="cell blank"></div>`;
  for (let d = 1; d <= days; d++) {
    const ds = `${month}-${pad(d)}`;
    const dots = events.filter(e => e.date === ds).slice(0, 3)
      .map(e => `<i style="background:hsl(${hue(e.categoryId)} 70% 60%)"></i>`).join("");
    grid += `<button class="cell${ds === today ? " today" : ""}${ds === selected ? " sel" : ""}" data-d="${ds}">
      <span>${d}</span><div class="dots">${dots}</div></button>`;
  }
  $("#cal-grid").innerHTML = grid;

  const list = events.filter(e => e.date === selected)
    .sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
  $("#day-title").textContent = longDay(selected);
  $("#day-count").textContent = list.length ? `${list.length} planned` : "";
  $("#day-list").innerHTML = list.length
    ? list.map(e => `
      <div class="ev" data-id="${e.id}">
        <div class="time">${e.time ? t12(e.time) : "All day"}</div>
        <div class="info">
          <div>${esc(e.title)} ${e.remind?.dayBefore || e.remind?.sameDay ? "🔔" : ""}</div>
          <div>${esc(catById(e.categoryId)?.name || "Event")}${e.items?.length ? " · Buy: " + esc(e.items.join(", ")) : ""}</div>
        </div>
      </div>`).join("")
    : `<div class="empty">Nothing planned. Tap + to add an event.</div>`;
}

// ---------- add / edit sheet ----------
function buildSheet() {
  const el = document.createElement("div");
  el.id = "ev-sheet";
  el.className = "overlay sheet-wrap hidden";
  el.innerHTML = `
    <div class="sheet">
      <div class="sheet-head">
        <h2 id="ev-heading">Add event</h2>
        <button id="ev-close" class="icon-btn" aria-label="Close">✕</button>
      </div>
      <input id="ev-title" type="text" maxlength="60" placeholder="What's planned? e.g. Cook biryani" />
      <div class="label">Category</div>
      <div id="ev-cats" class="chips wrap"></div>
      <div class="label">Date and time (time is optional)</div>
      <div class="date-row"><input id="ev-date" type="date" /><input id="ev-time" type="time" /></div>
      <div class="label">Things to buy or prepare (one per line)</div>
      <textarea id="ev-items" rows="3" placeholder="rice&#10;chicken&#10;onion"></textarea>
      <div class="label">Reminders</div>
      <label class="check"><input type="checkbox" id="ev-r1" /> Day before at <input id="ev-r1t" type="time" value="19:00" /></label>
      <label class="check"><input type="checkbox" id="ev-r2" /> Same day at <input id="ev-r2t" type="time" value="07:00" /></label>
      <div id="ev-error" class="error"></div>
      <button id="ev-save" class="primary">Save</button>
      <button id="ev-delete" class="danger hidden">Delete event</button>
    </div>`;
  document.body.appendChild(el);

  $("#ev-close").onclick = closeSheet;
  el.onclick = e => { if (e.target === el) closeSheet(); };
  $("#ev-cats").onclick = e => {
    const c = e.target.closest(".chip");
    if (!c) return;
    formCat = Number(c.dataset.id);
    if (!editing && catById(formCat)?.name === "Cooking") $("#ev-r1").checked = true; // heads-up for cooking
    renderFormCats();
  };
  $("#ev-save").onclick = save;
  $("#ev-delete").onclick = async () => {
    if (!editing || !confirm("Delete this event?")) return;
    await deleteEvent(editing.id);
    closeSheet(); await load(); toast("Deleted");
  };
}

function renderFormCats() {
  $("#ev-cats").innerHTML = cats
    .map(c => `<button type="button" class="chip ${formCat === c.id ? "on" : ""}" data-id="${c.id}">${esc(c.name)}</button>`)
    .join("");
}

function openSheet(ev = null) {
  editing = ev;
  $("#ev-heading").textContent = ev ? "Edit event" : "Add event";
  $("#ev-title").value = ev ? ev.title : "";
  $("#ev-date").value = ev ? ev.date : selected;
  $("#ev-time").value = ev ? ev.time || "" : "";
  $("#ev-items").value = ev ? (ev.items || []).join("\n") : "";
  $("#ev-r1").checked = !!ev?.remind?.dayBefore;
  $("#ev-r1t").value = ev?.remind?.dayBefore || "19:00";
  $("#ev-r2").checked = !!ev?.remind?.sameDay;
  $("#ev-r2t").value = ev?.remind?.sameDay || "07:00";
  formCat = ev ? ev.categoryId : cats[0]?.id;
  $("#ev-error").textContent = "";
  $("#ev-delete").classList.toggle("hidden", !ev);
  renderFormCats();
  $("#ev-sheet").classList.remove("hidden");
  if (!ev) setTimeout(() => $("#ev-title").focus(), 50);
}
const closeSheet = () => $("#ev-sheet").classList.add("hidden");

async function save() {
  const title = $("#ev-title").value.trim();
  const date = $("#ev-date").value;
  if (!title) return ($("#ev-error").textContent = "Add a title.");
  if (!formCat) return ($("#ev-error").textContent = "Pick a category.");
  if (!date) return ($("#ev-error").textContent = "Pick a date.");

  const entry = {
    title, date, categoryId: formCat,
    time: $("#ev-time").value || "",
    items: $("#ev-items").value.split("\n").map(s => s.trim()).filter(Boolean),
    remind: {
      dayBefore: $("#ev-r1").checked ? $("#ev-r1t").value || "19:00" : null,
      sameDay: $("#ev-r2").checked ? $("#ev-r2t").value || "07:00" : null
    }
  };
  try {
    if (editing) await updateEvent(editing.id, entry); else await addEvent(entry);
    selected = date; month = date.slice(0, 7);
    closeSheet(); await load();
    toast(editing ? "Updated" : "Event added");
  } catch (err) {
    $("#ev-error").textContent = err.message;
  }
}

// ---------- public ----------
export async function initCalendar() {
  cats = await listCategories("event");
  buildScreen();
  buildSheet();
  await load();
}
export async function reloadCalendar() {
  cats = await listCategories("event");
  await load();
}