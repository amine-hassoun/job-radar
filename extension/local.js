// Local mode: the same ingest / list / export / delete API as the cloud, kept in this browser.
// Used when there is no config.js. No account, no server, no email digest.
const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // captured jobs expire after 30 days, like the cloud version

async function handleLocal(body) {
  const { jobs = {} } = await chrome.storage.local.get('jobs');
  const now = Date.now();
  for (const [id, job] of Object.entries(jobs)) if (now - job.savedAt > KEEP_MS) delete jobs[id];
  let reply;

  if (body.action === 'list') {
    const list = Object.values(jobs).sort((a, b) => b.savedAt - a.savedAt);
    reply = { jobs: list.map(({ description, ...summary }) => summary), more: false, local: true };
  } else if (body.action === 'export') {
    reply = { jobs: body.job_ids.filter((id) => jobs[id]).map((id) => jobs[id]) };
  } else if (body.action === 'delete') {
    body.job_ids.forEach((id) => delete jobs[id]);
    reply = { deleted: body.job_ids.length };
  } else {
    reply = { stored: 0, duplicates: 0 };
    for (const { jobId, title, company, location, url, description } of body.jobs) {
      if (!jobId || !title) continue;
      if (jobs[jobId]) reply.duplicates += 1;
      else {
        jobs[jobId] = { jobId, title, company, location, url, description: description || '', savedAt: now };
        reply.stored += 1;
      }
    }
  }
  await chrome.storage.local.set({ jobs });
  return { status: 200, body: reply };
}

// one request at a time: two captures must not overwrite each other
let queue = Promise.resolve();
const localPost = (body) => (queue = queue.catch(() => {}).then(() => handleLocal(body)));
