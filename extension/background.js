// Service worker: the only place that talks to the Lambda. Content scripts are
// subject to the page's CORS rules; the worker is not (host_permissions covers it).
// The cloud address comes from the settings panel, or from config.js. With neither, everything stays in this browser.
try {
  importScripts('config.js');
} catch {
  console.log('[job-radar] no config.js');
}
importScripts('defaults.js', 'local.js', 'ai.js');

async function cloudConfig() {
  const { cloud } = await chrome.storage.local.get('cloud'); // entered in the settings panel
  return cloud || (typeof JOB_RADAR_CONFIG === 'undefined' ? null : JOB_RADAR_CONFIG);
}

async function post(body, config) {
  const cloud = config || (await cloudConfig());
  if (!cloud) return localPost(body);
  const res = await fetch(cloud.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-job-radar-key': cloud.key },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data };
}

// Local mirror of server state, so buttons render instantly without a request:
//   captured: { jobId: true }   jobs stored on the server (rebuilt by sync)
//   deleted:  { jobId: timestamp } jobs I deleted after applying (record mode skips them for 60 days)
async function bumpStats(result) {
  const { stats = { stored: 0, duplicates: 0, errors: 0 } } = await chrome.storage.local.get('stats');
  if (result.status === 200 && result.body.stored) stats.stored += 1;
  else if (result.status === 200 && result.body.duplicates) stats.duplicates += 1;
  else stats.errors += 1;
  await chrome.storage.local.set({ stats });
  await chrome.action.setBadgeText({ text: String(stats.stored) });
  await chrome.action.setBadgeBackgroundColor({ color: stats.errors ? '#B3261E' : '#1A3C5E' });
}

async function sendJob(job) {
  const result = await post({ jobs: [job] });
  await bumpStats(result);
  if (result.status === 200 && (result.body.stored || result.body.duplicates)) {
    const { captured = {} } = await chrome.storage.local.get('captured');
    captured[job.jobId] = true;
    await chrome.storage.local.set({ captured });
  }
  return result;
}

// Two months after I applied, forget the job completely: the server row is already gone, this drops the local marker.
const APPLIED_KEEP_MS = 60 * 24 * 60 * 60 * 1000;

async function pruneDeleted() {
  const { deleted = {} } = await chrome.storage.local.get('deleted');
  const cutoff = Date.now() - APPLIED_KEEP_MS;
  const kept = Object.fromEntries(Object.entries(deleted).filter(([, at]) => at > cutoff));
  await chrome.storage.local.set({ deleted: kept });
}

async function sync() {
  await pruneDeleted(); // first, so it runs even when the server is unreachable
  const result = await post({ action: 'list' });
  if (result.status === 200) {
    const captured = {};
    for (const job of result.body.jobs) captured[job.jobId] = true;
    await chrome.storage.local.set({ captured, lastSync: Date.now() });
    if (!result.body.more) await dropAi((id) => !(id in captured));
  }
  return result;
}

// The API accepts at most 100 ids per request, and every delete spends write units from a tiny provisioned
// budget, so delete in small batches. Progress is kept: if a batch fails, earlier batches stay deleted.
const DELETE_BATCH = 25;

async function deleteJobs(ids) {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += DELETE_BATCH) {
    const batch = ids.slice(i, i + DELETE_BATCH);
    const result = await post({ action: 'delete', job_ids: batch });
    if (result.status !== 200) return { ...result, body: { ...result.body, deleted } };
    deleted += result.body.deleted;
    const { captured = {}, deleted: gone = {} } = await chrome.storage.local.get(['captured', 'deleted']);
    for (const id of batch) {
      delete captured[id];
      gone[id] = Date.now();
    }
    await chrome.storage.local.set({ captured, deleted: gone });
    await dropAi((id) => batch.includes(id));
  }
  return { status: 200, body: { deleted } };
}

// Save a cloud address only once it answers correctly; `null` disconnects.
async function connect(cloud) {
  if (cloud) {
    const test = await post({ action: 'list' }, cloud);
    if (test.status !== 200 || !Array.isArray(test.body.jobs)) return { ...test, status: test.status === 200 ? 0 : test.status, error: 'not a job-radar address' };
    await chrome.storage.local.set({ cloud });
  } else await chrome.storage.local.remove('cloud');
  await sync();
  return { status: 200, body: {} };
}

const HANDLERS = {
  JOB_RADAR_CONNECT: (msg) => connect(msg.cloud),
  JOB_RADAR_SEND: (msg) => sendJob(msg.job),
  JOB_RADAR_API: (msg) => post(msg.body), // list / export, read-only
  JOB_RADAR_SYNC: () => sync(),
  JOB_RADAR_DELETE: (msg) => deleteJobs(msg.ids),
  JOB_RADAR_AI: (msg) => runAi(msg),
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handler = HANDLERS[msg?.type];
  if (!handler) return;
  handler(msg)
    .then(sendResponse)
    .catch(async (err) => {
      const result = { status: 0, body: {}, error: err.message };
      if (msg.type === 'JOB_RADAR_SEND') await bumpStats(result);
      sendResponse(result);
    });
  return true; // keep the message channel open for the async response
});

chrome.runtime.onStartup.addListener(() => sync().catch(() => {}));
chrome.runtime.onInstalled.addListener(() => sync().catch(() => {}));
