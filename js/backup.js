import { db, getSetting, setSetting, todayStr } from "./db.js";

const $ = s => document.querySelector(s);
const TABLES = ["settings", "categories", "expenses", "events", "recurring"];

export async function exportBackup() {
  const data = {};
  for (const t of TABLES) data[t] = await db[t].toArray();
  const payload = { app: "tally", version: 1, exportedAt: new Date().toISOString(), data };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tally-backup-${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  await setSetting("lastBackup", todayStr());
}

async function restore(file) {
  let p;
  try { p = JSON.parse(await file.text()); }
  catch { throw new Error("That file is not valid JSON."); }
  if (p?.app !== "tally" || !p.data) throw new Error("This is not a Tally backup file.");
  for (const t of TABLES) if (!Array.isArray(p.data[t])) throw new Error(`Backup is missing "${t}".`);
  if (p.data.expenses.some(x => !(x.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)))
    throw new Error("Backup contains invalid expenses.");

  const msg = `Restore the backup from ${p.exportedAt?.slice(0, 10) || "an unknown date"}?\n\n` +
    `This REPLACES all current data with ${p.data.expenses.length} expenses and ${p.data.events.length} events.`;
  if (!confirm(msg)) return;

  await db.transaction("rw", TABLES.map(t => db[t]), async () => {
    for (const t of TABLES) {
      await db[t].clear();
      if (p.data[t].length) await db[t].bulkAdd(p.data[t]);
    }
  });
  location.reload();
}

async function refreshInfo() {
  const last = await getSetting("lastBackup");
  $("#bk-last").textContent = last ? `Last backup: ${last}` : "No backup yet.";
  const safe = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  $("#bk-persist").textContent = safe
    ? "Browser storage is protected on this device."
    : "Browser storage is not guaranteed. Back up regularly.";
}

export async function initBackup() {
  const box = document.createElement("div");
  box.innerHTML = `
    <h2 class="sec">Backup &amp; restore</h2>
    <div class="summary">
      <div id="bk-last"></div>
      <div id="bk-persist" class="muted small"></div>
      <div class="btn-col" style="margin-top:12px">
        <button id="bk-export" class="primary">Export backup</button>
        <button id="bk-import" class="chip">Restore from file</button>
      </div>
      <input id="bk-file" type="file" accept="application/json,.json" hidden />
      <div id="bk-msg" class="error"></div>
    </div>`;
  $("#view-settings").appendChild(box);

  $("#bk-export").onclick = async () => {
    await exportBackup();
    await refreshInfo();
    document.dispatchEvent(new Event("tally:data"));
  };
  $("#bk-import").onclick = () => $("#bk-file").click();
  $("#bk-file").onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    $("#bk-msg").textContent = "";
    try { await restore(file); }
    catch (err) { $("#bk-msg").textContent = err.message; }
  };
  await refreshInfo();
}