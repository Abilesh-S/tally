import { listCategories, addCategory, updateCategory, deleteCategory, getSetting } from "./db.js";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let type = "expense", cats = [], fmt, onChange = async () => {}, editing = null;

const duplicate = (name, exceptId = null) =>
  cats.some(c => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase());

async function refresh() {
  cats = await listCategories(type);
  $("#cat-list").innerHTML = cats.map(c => `
    <div class="row cat" data-id="${c.id}">
      <div class="info">
        <div>${esc(c.name)}</div>
        <div>${type === "expense" ? (c.budget ? "Budget " + fmt.format(c.budget) + " / month" : "No budget") : "Event category"}</div>
      </div>
      <span class="muted">›</span>
    </div>`).join("");
}

function openEdit(c) {
  editing = c;
  $("#cd-name").value = c.name;
  $("#cd-budget").value = c.budget || "";
  $("#cd-budget-wrap").classList.toggle("hidden", c.type !== "expense");
  $("#cd-error").textContent = "";
  $("#cat-dialog").showModal();
}

export async function initCategories(cb) {
  onChange = cb;
  const currency = (await getSetting("currency")) || "INR";
  fmt = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, maximumFractionDigits: 0 });

  const box = document.createElement("div");
  box.innerHTML = `
    <h2 class="sec">Categories</h2>
    <div class="seg">
      <button class="chip on" data-t="expense">Expense</button>
      <button class="chip" data-t="event">Event</button>
    </div>
    <div id="cat-list"></div>
    <div class="add-row">
      <input id="cat-new" type="text" maxlength="24" placeholder="New category name" />
      <button id="cat-add" class="primary">Add</button>
    </div>
    <div id="cat-msg" class="error"></div>`;
  $("#view-settings").appendChild(box);

  const dlg = document.createElement("dialog");
  dlg.id = "cat-dialog";
  dlg.innerHTML = `
    <h2>Edit category</h2>
    <input id="cd-name" type="text" maxlength="24" placeholder="Name" />
    <div id="cd-budget-wrap">
      <div class="label">Monthly budget (leave empty for none)</div>
      <input id="cd-budget" type="number" inputmode="decimal" min="0" placeholder="e.g. 5000" />
    </div>
    <div id="cd-error" class="error"></div>
    <button id="cd-save" class="primary">Save</button>
    <button id="cd-delete" class="danger">Delete category</button>
    <button id="cd-cancel" class="chip">Cancel</button>`;
  document.body.appendChild(dlg);

  box.querySelectorAll(".seg .chip").forEach(b => b.onclick = async () => {
    type = b.dataset.t;
    box.querySelectorAll(".seg .chip").forEach(x => x.classList.toggle("on", x === b));
    $("#cat-msg").textContent = "";
    await refresh();
  });

  $("#cat-list").onclick = e => {
    const row = e.target.closest(".cat");
    if (row) openEdit(cats.find(c => c.id === Number(row.dataset.id)));
  };

  $("#cat-add").onclick = async () => {
    const name = $("#cat-new").value.trim();
    if (!name) return ($("#cat-msg").textContent = "Enter a name.");
    if (duplicate(name)) return ($("#cat-msg").textContent = "That category already exists.");
    await addCategory(name, type);
    $("#cat-new").value = ""; $("#cat-msg").textContent = "";
    await refresh(); await onChange();
  };

  $("#cd-cancel").onclick = () => dlg.close();
  $("#cd-save").onclick = async () => {
    const name = $("#cd-name").value.trim();
    const raw = $("#cd-budget").value;
    const budget = raw === "" ? null : Number(raw);
    if (!name) return ($("#cd-error").textContent = "Name cannot be empty.");
    if (duplicate(name, editing.id)) return ($("#cd-error").textContent = "That name is already used.");
    if (budget !== null && !(budget > 0)) return ($("#cd-error").textContent = "Budget must be above 0, or empty.");
    await updateCategory(editing.id, editing.type === "expense" ? { name, budget } : { name });
    dlg.close(); await refresh(); await onChange();
  };
  $("#cd-delete").onclick = async () => {
    if (!confirm(`Delete "${editing.name}"?`)) return;
    try {
      await deleteCategory(editing.id);
      dlg.close(); await refresh(); await onChange();
    } catch (err) {
      $("#cd-error").textContent = err.message;
    }
  };

  await refresh();
}