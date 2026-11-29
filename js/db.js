import Dexie from "./lib/dexie.mjs";

export const db = new Dexie("tally-db");
db.version(1).stores({
  settings:   "key",
  categories: "++id, type",
  expenses:   "++id, date, categoryId, recurringId",
  events:     "++id, date, categoryId",
  recurring:  "++id, status, endDate"
});

// ---------- helpers ----------
export const todayStr = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10); // local date, YYYY-MM-DD
};

const DEFAULT_CATEGORIES = [
  ...["Food", "Transport", "Bills", "Shopping", "Health", "Other"].map(name => ({ name, type: "expense", budget: null })),
  ...["Cooking", "Work", "Personal", "Other"].map(name => ({ name, type: "event", budget: null }))
];

export async function initDb() {
  if ((await db.categories.count()) === 0) await db.categories.bulkAdd(DEFAULT_CATEGORIES);
  if (navigator.storage?.persist) await navigator.storage.persist(); // ask browser not to delete our data
}

// ---------- settings ----------
export const getSetting = async key => (await db.settings.get(key))?.value;
export const setSetting = (key, value) => db.settings.put({ key, value });

// ---------- categories ----------
export const listCategories = type => db.categories.where("type").equals(type).toArray();
export const addCategory = (name, type) => db.categories.add({ name: name.trim(), type, budget: null });
export const updateCategory = (id, changes) => db.categories.update(id, changes); // e.g. { name } or { budget }
export async function deleteCategory(id) {
    const used = (await db.expenses.where("categoryId").equals(id).count()) +
               (await db.events.where("categoryId").equals(id).count()) +
               (await db.recurring.filter(r => r.categoryId === id && r.status === "active").count());
  if (used > 0) throw new Error("Category is in use. Move or delete its entries first.");
  return db.categories.delete(id);
}

// ---------- expenses ----------
function checkExpense({ amount, date }) {
  if (!(Number(amount) > 0)) throw new Error("Amount must be greater than 0.");
  if (date > todayStr()) throw new Error("Future dates are not allowed.");
}
export function addExpense({ amount, categoryId, note = "", date = todayStr(), recurringId = null }) {
  checkExpense({ amount, date });
  return db.expenses.add({ amount: Number(amount), categoryId, note, date, recurringId });
}
export async function updateExpense(id, changes) {
  const merged = { ...(await db.expenses.get(id)), ...changes };
  checkExpense(merged);
  return db.expenses.update(id, changes);
}
export const deleteExpense = id => db.expenses.delete(id);
export const listExpensesByMonth = ym => // ym = "2026-11"
  db.expenses.where("date").between(`${ym}-01`, `${ym}-31`, true, true).reverse().sortBy("date");

// ---------- events ----------
// event: { title, date, time: "HH:MM", categoryId, items: ["onion", "rice"], remindTime: "19:00" }
export const addEvent = e => db.events.add({ items: [], time: "", remindTime: null, ...e });
export const updateEvent = (id, changes) => db.events.update(id, changes);
export const deleteEvent = id => db.events.delete(id);
export async function listEventsByDate(date) {
  const list = await db.events.where("date").equals(date).toArray();
  return list.sort((a, b) => (a.time || "").localeCompare(b.time || "")); // sorted by time
}
export const listEventsInRange = (from, to) =>
  db.events.where("date").between(from, to, true, true).toArray();

// ---------- recurring (rules only; auto-adding comes in Step 6) ----------
// rule: { amount, categoryId, note, startDate, months, dayOfMonth, endDate, status: "active" }
export const addRecurring = r => db.recurring.add({ status: "active", ...r });
export const updateRecurring = (id, changes) => db.recurring.update(id, changes);
export const listRecurring = () => db.recurring.toArray();