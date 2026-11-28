const CURRENCIES = [
  ["INR", "₹ Indian Rupee"], ["USD", "$ US Dollar"], ["EUR", "€ Euro"],
  ["GBP", "£ British Pound"], ["AED", "د.إ UAE Dirham"], ["SGD", "S$ Singapore Dollar"]
];
const TITLES = { dashboard: "Dashboard", expenses: "Expenses", calendar: "Calendar", settings: "Settings" };

// Temporary storage for settings. Moves to the database in Step 2.
const getCurrency = () => localStorage.getItem("tally_currency");
const setCurrency = c => localStorage.setItem("tally_currency", c);

function fillSelect(select, value) {
  select.innerHTML = CURRENCIES.map(([code, label]) => `<option value="${code}">${label}</option>`).join("");
  if (value) select.value = value;
}

// Navigation
function showView(name) {
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll(".bottom-nav button").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  document.getElementById("page-title").textContent = TITLES[name];
}
document.querySelectorAll(".bottom-nav button").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.view))
);

// First-launch currency screen
const onboarding = document.getElementById("onboarding");
const onboardSelect = document.getElementById("onboard-currency");
const settingsSelect = document.getElementById("settings-currency");

fillSelect(onboardSelect);
fillSelect(settingsSelect, getCurrency());
if (!getCurrency()) onboarding.classList.remove("hidden");

document.getElementById("onboard-continue").addEventListener("click", () => {
  setCurrency(onboardSelect.value);
  settingsSelect.value = onboardSelect.value;
  onboarding.classList.add("hidden");
});
settingsSelect.addEventListener("change", () => setCurrency(settingsSelect.value));

// Service worker (needed for install and offline)
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}