const $ = (id) => document.getElementById(id);
const out = $('out');
const msg = $('msg');
let listed = []; // jobs currently shown (summaries, no descriptions)

const api = (body) => chrome.runtime.sendMessage({ type: 'JOB_RADAR_API', body });

function note(text) {
  msg.textContent = text;
}

// ---- record mode + stats ----
function renderStats(stats = { stored: 0, duplicates: 0, errors: 0 }) {
  $('stats').textContent = `Saved ${stats.stored} · already had ${stats.duplicates} · errors ${stats.errors}`;
}
chrome.storage.local.get(['recordMode', 'stats']).then(({ recordMode, stats }) => {
  $('record').checked = !!recordMode;
  renderStats(stats);
});
$('record').addEventListener('change', () => chrome.storage.local.set({ recordMode: $('record').checked }));
chrome.storage.onChanged.addListener((changes) => changes.stats && renderStats(changes.stats.newValue));

// ---- capture the current job ----
function summarize({ status, body, error }) {
  if (status === 0) return `❌ Network error: ${error}`;
  if (status === 401) return '❌ Server rejected the key (check it in ⚙ settings)';
  if (status !== 200) return `❌ Server error (${status})`;
  if (body.stored) return '✅ Saved';
  if (body.duplicates) return '↺ Already captured';
  return '⚠️ Server rejected the posting (failed validation)';
}

$('capture').addEventListener('click', async () => {
  out.textContent = 'Capturing…';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let res;
  try {
    res = await chrome.tabs.sendMessage(tab.id, { type: 'JOB_RADAR_CAPTURE' });
  } catch (err) {
    out.textContent = `❌ ${err.message}\nNo content script here: not a LinkedIn jobs page, or reload the tab.`;
    return;
  }
  if (!res.ok) {
    out.textContent = `❌ ${res.error}`;
    return;
  }
  const result = await chrome.runtime.sendMessage({ type: 'JOB_RADAR_SEND', job: res.job });
  out.textContent = `${summarize(result)}\n${res.job.title} — ${res.job.company}`;
  loadList();
});

// ---- list of captured jobs ----
const visibleBoxes = () => [...document.querySelectorAll('#jobs .job:not([hidden]) input[type=checkbox]')];
const checkedIds = () => visibleBoxes().filter((c) => c.checked).map((c) => c.value);

function render(jobs, more = false) {
  listed = jobs;
  const box = $('jobs');
  box.replaceChildren(); // textContent/DOM APIs only: job titles come from the web and must never be parsed as HTML
  $('all').checked = false;
  $('count').textContent = more ? `best ${jobs.length} (more below)` : `${jobs.length} job${jobs.length === 1 ? '' : 's'}`;
  if (!jobs.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Nothing captured yet.';
    box.appendChild(empty);
    return;
  }
  for (const job of jobs) {
    const row = document.createElement('div'); // AI details are added under the label by ai-ui.js
    row.className = 'job';
    row.dataset.id = job.jobId;
    const head = document.createElement('label');

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = job.jobId;

    const text = document.createElement('div');
    const title = document.createElement('a');
    title.href = job.url;
    title.target = '_blank';
    title.rel = 'noreferrer';
    title.textContent = `${job.title} — ${job.company}`;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = job.location || '';
    text.append(title, meta);

    head.append(check, text);
    row.append(head);
    box.appendChild(row);
  }
  if (typeof decorateJobs === 'function') decorateJobs();
}

async function loadList() {
  note('Loading…');
  const res = await api({ action: 'list' });
  if (res.status !== 200) {
    note(res.status === 401 ? '❌ Server rejected the key (check it in ⚙ settings)' : `❌ Could not load (${res.status || res.error})`);
    return;
  }
  render(res.body.jobs, !!res.body.more);
  note(res.body.local ? 'Local mode: jobs are saved in this browser only.' : '');
}

$('all').addEventListener('change', () => {
  visibleBoxes().forEach((c) => (c.checked = $('all').checked));
});

// ---- copy job list ----
function toPrompt(jobs) {
  const head = `Write a tailored cover letter for each of the ${jobs.length} job(s) below (job-radar captures, newest first).\n\n`;
  const blocks = jobs.map((j, i) =>
    [
      `## ${i + 1}. ${j.title} — ${j.company}`,
      `Location: ${j.location || 'n/a'}`,
      `URL: ${j.url}`,
      '',
      (j.description || '').trim(),
    ]
      .join('\n')
  );
  return head + blocks.join('\n\n---\n\n');
}

$('copy').addEventListener('click', async () => {
  const ids = checkedIds().length ? checkedIds() : visibleBoxes().map((c) => c.value);
  if (!ids.length) return note('Nothing to copy.');
  note(`Fetching ${ids.length} description(s)…`);
  const jobs = [];
  for (let i = 0; i < ids.length; i += 100) {
    const res = await api({ action: 'export', job_ids: ids.slice(i, i + 100) });
    if (res.status !== 200) return note(`❌ Export failed (${res.status || res.error})`);
    jobs.push(...res.body.jobs);
  }
  const text = toPrompt(jobs);
  await navigator.clipboard.writeText(text);
  note(`✅ Copied ${jobs.length} job(s), ${text.length.toLocaleString()} characters. Paste it into your AI chat or notes.`);
});

// ---- delete after applying ----
$('del').addEventListener('click', async () => {
  const ids = checkedIds();
  if (!ids.length) return note('Check the jobs you applied to first.');
  if (!confirm(`Delete ${ids.length} job(s) from storage? Use this after you've applied. It can't be undone.`)) return;
  document.querySelectorAll('#jobs input:checked').forEach((c) => c.closest('.job').classList.add('leaving'));
  const res = await chrome.runtime.sendMessage({ type: 'JOB_RADAR_DELETE', ids });
  if (res.status !== 200) {
    await loadList();
    return note(`❌ Delete stopped (${res.status || res.error}) after ${res.body?.deleted ?? 0} of ${ids.length}. Try again.`);
  }
  await loadList();
  note(`🗑 Deleted ${res.body.deleted} job(s).`);
});

loadList();
