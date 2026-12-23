// Local mode: the same ingest / list / export / delete API as the cloud, kept in this browser.
// Used when there is no config.js. No account, no server, no email digest.
const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // captured jobs expire after 30 days, like the cloud version

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 50 points if the job title contains one of my titles, plus 8 per skill found (50 at most).
function scoreJob(job, prefs) {
  const title = job.title.toLowerCase();
  const titleHit = prefs.titles.some((t) => title.includes(t.replace(/\s*\(.*\)/, '').toLowerCase()));
  const text = `${job.title}\n${job.description}`;
  // whole words only, so the skill "Go" does not match "Google"
  const matched = prefs.skills.filter((s) => new RegExp(`(^|\\W)${escapeRegex(s)}(?!\\w)`, 'i').test(text));
  return { score: (titleHit ? 50 : 0) + Math.min(50, matched.length * 8), matched, flags: [] };
}

async function handleLocal(body) {
  const { jobs = {}, searchPrefs } = await chrome.storage.local.get(['jobs', 'searchPrefs']);
  const prefs = { ...DEFAULT_PREFS, ...searchPrefs };
  const now = Date.now();
  for (const [id, job] of Object.entries(jobs)) if (now - job.savedAt > KEEP_MS) delete jobs[id];
  // scored when read, so changing the preferences re-ranks everything at once
  const scored = (job) => ({ ...job, ...scoreJob(job, prefs) });
  let reply;

  if (body.action === 'list') {
    const list = Object.values(jobs).map(scored).sort((a, b) => b.score - a.score);
    reply = { jobs: list.map(({ description, ...summary }) => summary), more: false, local: true };
  } else if (body.action === 'export') {
    reply = { jobs: body.job_ids.filter((id) => jobs[id]).map((id) => scored(jobs[id])) };
  } else if (body.action === 'delete') {
    body.job_ids.forEach((id) => delete jobs[id]);
    reply = { deleted: body.job_ids.length };
  } else {
    reply = { stored: 0, duplicates: 0, scores: [] };
    for (const { jobId, title, company, location, url, description } of body.jobs) {
      if (!jobId || !title) continue;
      if (jobs[jobId]) reply.duplicates += 1;
      else {
        jobs[jobId] = { jobId, title, company, location, url, description: description || '', savedAt: now };
        reply.stored += 1;
      }
      reply.scores.push(scoreJob(jobs[jobId], prefs).score);
    }
  }
  await chrome.storage.local.set({ jobs });
  return { status: 200, body: reply };
}

// one request at a time: two captures must not overwrite each other
let queue = Promise.resolve();
const localPost = (body) => (queue = queue.catch(() => {}).then(() => handleLocal(body)));
