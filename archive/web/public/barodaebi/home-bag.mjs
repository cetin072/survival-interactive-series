import {DB_NAME} from '/bag-lab/database-name.mjs';
const summary = document.getElementById('bag-summary');
async function showRecord() {
  if (!globalThis.indexedDB?.databases) return;
  const databases = await indexedDB.databases();
  if (!databases.some(db => db.name === DB_NAME && db.version === 1)) return;
  const {readExistingBag} = await import('/bag-lab/storage.mjs');
  const bag = await readExistingBag();
  if (!bag?.items.length) return;
  const [{inspectionOverview, nextCheckSummary}, {localToday}] = await Promise.all([
    import('/bag-lab/inspection.mjs'), import('/bag-lab/logic.mjs'),
  ]);
  const today = localToday();
  const {tasks, next} = inspectionOverview(bag, today);
  summary.textContent = tasks.length
    ? `확인할 물품 ${tasks.length}개 · ${tasks[0].item.name} ${tasks[0].status.message}`
    : nextCheckSummary(next, today);
}
showRecord().catch(() => {}); // The static invitation remains available if storage is inaccessible.
