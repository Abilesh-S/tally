import { addExpense, addRecurring, updateRecurring, listRecurring, listCategories, getSetting, todayStr } from "./db.js";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = n => String(n).padStart(2, "0");
const genOf = r => r.generated || [];

function clampDate(y, m0, day) {
  const last = new Date(y, m0 + 1, 0).getDate();
  return `${y}-${pad(m0 + 1)}-${pad(Math.min(day, last))}`;
}

// all due dates of a rule's current run
export function occurrences(r) {
  const [sy, sm] = r.startDate.split("-").map(Number);
  const out = [];
  for (let i = 0; out.length < r.months && i < 40; i++) {
    const dt = new Date(sy, sm - 1 + i, 1);
    const due = clampDate(dt.getFullYear(), dt.getMonth(), r.dayOfMonth);
    if (due >= r.startDate) out.push(due);
  }
  return out;
}

// create any due expenses that don't exist yet
export async function processRecurring() {
  const today = todayStr();
  let created = 0;
  for (const r of await listRecurring()) {
    if (r.status !== "active") continue;
    const gen = new Set(genOf(r));
    for (const due of occurrences(r)) {
      const key = due.slice(0, 7);
      if (due <= today && !gen.has(key)) {
        await addExpense({ amount: r.amount, categoryId: r.categoryId, note: r.note, date: due, recurringId: r.id });
        gen.add(key);
        created++;
      }
    }
    await updateRecurring(r.id, { generated: [...gen] });
  }
  return created;
}

export async function createRule({ amount, categoryId, note, date, months }) {
  if (!(Number(amount) > 0)) throw new Error("Amount must be greater than 0.");
  if (date > todayStr()) throw new Error("Future dates are not allowed.");
  await addRecurring({
    amount: Number(amount), categoryId, note: note || "", startDate: date,
    dayOfMonth: Number(date.slice(8)), months, generated: [], status: "active", dismissedOn: null
  });
  await processRecurring();
}

// rules whose whole run is finished and need a decision
async function dueForReview() {
  const today = todayStr();
  return (await listRecurring()).filter(r => {
    if (r.status !== "active" || r.dismissedOn === today) return false;
    const occ = occurrences(r);
    return occ.length && occ[occ.length - 1] <= today && occ.every(d => genOf(r).includes(d.slice(0, 7)));
  });
}

// ---------- UI ----------
let fmt, cats = [], onChange = async () => {}, current = null, mode = "edit", resolved = true, dlg;
const nameOf = r => r.note || cats.find(c => c.id === r.categoryId)?.name || "Expense";

async function refreshList() {
  cats = await listCategories("expense");
  const rules = (await listRecurring()).filter(r => r.status === "active");
  $("#rc-list").innerHTML = rules.length
    ? rules.map(r => {
        const occ = occurrences(r);
        const done = occ.filter(d => genOf(r).includes(d.slice(0, 7))).length;
        const [y, m, d] = occ[occ.length - 1].split("-").map(Number);
        const ends = new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
        return `<div class="row rc" data-id="${r.id}">
          <div class="info"><div>${esc(nameOf(r))}</div>
          <div>${fmt.format(r.amount)} · day ${r.dayOfMonth} · ${done}/${occ.length} done · ends ${ends}</div></div>
          <span class="muted">›</span></div>`;
      }).join("")
    : `<div class="empty">No recurring expenses. Tick "Repeat monthly" when adding an expense.</div>`;
}

function openDialog(r, m) {
  current = r; mode = m; resolved = false;
  $("#rd-amount").value = r.amount;
  $("#rd-error").textContent = "";
  $("#rd-review").classList.toggle("hidden", m !== "review");
  $("#rd-edit").classList.toggle("hidden", m !== "edit");
  $("#rd-months-wrap").classList.toggle("hidden", m !== "review");
  $("#rd-title").textContent = m === "review" ? "Recurring ended" : "Edit recurring";
  $("#rd-text").textContent = m === "review"
    ? `"${nameOf(r)}" (${fmt.format(r.amount)} per month) ran for ${r.months} month(s) and has ended. Keep it going, or change the amount?`
    : "Changes apply from the next due date. Entries already created stay as they are.";
  dlg.showModal();
}

async function runReviews() {
  if (dlg.open) return;
  const list = await dueForReview();
  if (list.length) openDialog(list[0], "review");
}

async function afterChange() {
  dlg.close();
  await processRecurring();
  await onChange();
  await refreshList();
  await runReviews();
}

const readAmount = () => {
  const a = Number($("#rd-amount").value);
  if (!(a > 0)) { $("#rd-error").textContent = "Amount must be above 0."; return null; }
  return a;
};

export async function initRecurring(cb) {
  onChange = cb;
  const currency = (await getSetting("currency")) || "INR";
  fmt = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency });

  const box = document.createElement("div");
  box.innerHTML = `<h2 class="sec">Recurring expenses</h2><div id="rc-list"></div>`;
  $("#view-settings").appendChild(box);

  dlg = document.createElement("dialog");
  dlg.innerHTML = `
    <h2 id="rd-title"></h2>
    <p id="rd-text" class="muted"></p>
    <div class="label">Amount per month</div>
    <input id="rd-amount" type="number" inputmode="decimal" min="0" />
    <div id="rd-months-wrap">
      <div class="label">Continue for</div>
      <select id="rd-months"><option value="1">1 month</option><option value="2">2 months</option><option value="3" selected>3 months</option></select>
    </div>
    <div id="rd-error" class="error"></div>
    <div id="rd-review" class="btn-col">
      <button id="rd-keep" class="primary">Keep going</button>
      <button id="rd-remove" class="danger">Remove recurring</button>
      <button id="rd-later" class="chip">Ask me later</button>
    </div>
    <div id="rd-edit" class="btn-col hidden">
      <button id="rd-save" class="primary">Save amount</button>
      <button id="rd-stop" class="danger">Stop recurring</button>
      <button id="rd-cancel" class="chip">Cancel</button>
    </div>`;
  document.body.appendChild(dlg);

  $("#rc-list").onclick = async e => {
    const row = e.target.closest(".rc");
    if (!row) return;
    const r = (await listRecurring()).find(x => x.id === Number(row.dataset.id));
    if (r) openDialog(r, "edit");
  };

  $("#rd-keep").onclick = async () => {
    const amount = readAmount(); if (amount === null) return;
    resolved = true;
    await updateRecurring(current.id, { amount, startDate: todayStr(), months: Number($("#rd-months").value), dismissedOn: null });
    await afterChange();
  };
  $("#rd-remove").onclick = async () => {
    if (!confirm("Remove this recurring expense? Past entries are kept.")) return;
    resolved = true;
    await updateRecurring(current.id, { status: "stopped" });
    await afterChange();
  };
  $("#rd-later").onclick = async () => {
    resolved = true;
    await updateRecurring(current.id, { dismissedOn: todayStr() });
    await afterChange();
  };
  $("#rd-save").onclick = async () => {
    const amount = readAmount(); if (amount === null) return;
    await updateRecurring(current.id, { amount });
    await afterChange();
  };
  $("#rd-stop").onclick = async () => {
    if (!confirm("Stop this recurring expense? Past entries are kept.")) return;
    await updateRecurring(current.id, { status: "stopped" });
    await afterChange();
  };
  $("#rd-cancel").onclick = () => dlg.close();

  // closing the review with Esc or back counts as "ask me later"
  dlg.addEventListener("close", () => {
    if (!resolved && mode === "review" && current) {
      resolved = true;
      updateRecurring(current.id, { dismissedOn: todayStr() });
    }
  });

  // phone apps stay in memory: re-check whenever the app comes back to the foreground
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) return;
    if (await processRecurring()) await onChange();
    await refreshList();
    await runReviews();
  });

  await refreshList();
  await runReviews();
}
