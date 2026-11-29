import { initDb, getSetting, setSetting } from "./db.js";
import { initExpenses, reloadExpenses } from "./expenses.js";
import { initCategories } from "./categories.js";
import { initCalendar, reloadCalendar } from "./calendar.js";
import { refreshDashboard } from "./dashboard.js";
import { processRecurring, initRecurring } from "./recurring.js";
import { initBackup } from "./backup.js";
import { initReminders } from "./reminders.js";

const CURRENCIES = [
  ["INR", "₹ Indian Rupee"], ["USD", "$ US Dollar"], ["EUR", "€ Euro"],
  ["GBP", "£ British Pound"], ["AED", "د.إ UAE Dirham"], ["SGD", "S$ Singapore Dollar"]
];
const TITLES = { dashboard: "Dashboard", expenses: "Expenses", calendar: "Calendar", settings: "Settings" };

function fillSelect(select, value) {
  select.innerHTML = CURRENCIES.map(([code, label]) => `<option value="${code}">${label}</option>`).join("");
  if (value) select.value = value;
}

function showView(name) {
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll(".bottom-nav button").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  document.getElementById("page-title").textContent = TITLES[name];
    if (name === "dashboard") refreshDashboard();
}
document.querySelectorAll(".bottom-nav button").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.view))
);

const onboarding = document.getElementById("onboarding");
const onboardSelect = document.getElementById("onboard-currency");
const settingsSelect = document.getElementById("settings-currency");

async function start() {
  await initDb();

  let currency = await getSetting("currency");
  const old = localStorage.getItem("tally_currency"); // one-time move from Step 1
  if (!currency && old) {
    currency = old;
    await setSetting("currency", old);
    localStorage.removeItem("tally_currency");
  }

  fillSelect(onboardSelect);
  fillSelect(settingsSelect, currency);
  if (!currency) onboarding.classList.remove("hidden");

    document.getElementById("onboard-continue").addEventListener("click", async () => {
    await setSetting("currency", onboardSelect.value);
    location.reload();
  });
    settingsSelect.addEventListener("change", async () => {
    await setSetting("currency", settingsSelect.value);
    location.reload(); // so all screens pick up the new currency
  });
  await processRecurring();
  await initExpenses();
  await initCalendar();
  await initCategories(async () => { await reloadExpenses(); await reloadCalendar(); });
  await initRecurring(reloadExpenses);
  await initBackup();
  await initReminders();
  await refreshDashboard();
}

start();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");