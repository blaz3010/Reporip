const database = "pr-arena-history";
function openHistory() {
  return new Promise((resolve,reject) => {
    if (!globalThis.indexedDB) { reject(new Error("Browser history storage is unavailable.")); return; }
    const request=indexedDB.open(database,1);
    request.onupgradeneeded=() => request.result.createObjectStore("snapshots",{keyPath:"key"});
    request.onsuccess=() => resolve(request.result);
    request.onerror=() => reject(request.error);
  });
}
export async function readHistory(repo,days) {
  const db=await openHistory();
  return new Promise((resolve,reject) => {
    const tx=db.transaction("snapshots","readonly");
    const request=tx.objectStore("snapshots").getAll();
    request.onsuccess=() => resolve(request.result.filter(s => s.repo === repo && s.days === days).sort((a,b) => a.date.localeCompare(b.date)));
    request.onerror=() => reject(request.error);
    tx.oncomplete=() => db.close();
    tx.onerror=() => { db.close(); reject(tx.error); };
  });
}
export async function saveHistory(data) {
  const db=await openHistory();
  const {meta,team}=data;
  const date=meta.generated_at.slice(0,10);
  const record={key:`${meta.repo}|${meta.window_days}|${date}`,repo:meta.repo,days:meta.window_days,date,
    merged:meta.merged_prs_analyzed,median:team?.median_hrs_to_merge ?? null,
    reviewed:meta.merged_prs_analyzed-(team?.prs_never_human_reviewed || 0)};
  return new Promise((resolve,reject) => {
    const tx=db.transaction("snapshots","readwrite");
    tx.objectStore("snapshots").put(record);
    tx.oncomplete=() => { db.close(); resolve(record); };
    tx.onerror=() => { db.close(); reject(tx.error); };
    tx.onabort=() => { db.close(); reject(tx.error || new Error("Snapshot save was interrupted.")); };
  });
}
