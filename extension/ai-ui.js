// The "AI powered" tab. Loaded after popup.js, whose $(id) and api() helpers it reuses.
const AI_FIELDS = { provider: 'ai-provider', key: 'ai-key', model: 'ai-model', baseUrl: 'ai-base' };
let aiJobs = [];

const aiConfigForm = () => Object.fromEntries(Object.entries(AI_FIELDS).map(([k, id]) => [k, $(id).value.trim()]));
const aiSend = (message) => chrome.runtime.sendMessage({ type: 'JOB_RADAR_AI', ...message });
const aiStatus = (text) => ($('ai-status').textContent = text);
const el = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

function showTab(name) {
  for (const tab of ['jobs', 'ai']) {
    $(`tab-${tab}`).hidden = tab !== name;
    $(`show-${tab}`).classList.toggle('active', tab === name);
  }
  if (name === 'ai') loadAiJobs();
}

async function loadAiJobs() {
  const res = await api({ action: 'list' });
  if (res.status !== 200) return aiStatus(`❌ Could not load jobs (${res.status || res.error})`);
  aiJobs = res.body.jobs;
  await paintAi();
}

// filters only act on evaluated jobs; while one is set, unevaluated jobs are hidden
function passes(e) {
  const language = $('f-language').value, level = $('f-level').value, mode = $('f-mode').value;
  const min = Number($('f-fit').value), hide = $('f-deal').checked;
  if (!e) return !(language || level || mode || min || hide);
  return (!language || e.language === language) && (!level || e.seniority === level || e.seniority === 'unclear') &&
    (!mode || e.workMode === mode) && e.fit >= min && !(hide && (e.dealbreaker || e.restriction));
}

async function paintAi() {
  const { aiResults = {} } = await chrome.storage.local.get('aiResults');
  const chosen = $('f-language').value;
  const languages = [...new Set(Object.values(aiResults).map((r) => r.eval?.language).filter(Boolean))].sort();
  $('f-language').replaceChildren(new Option('Any language', ''), ...languages.map((l) => new Option(l)));
  $('f-language').value = chosen;

  const shown = aiJobs.filter((j) => passes(aiResults[j.jobId]?.eval))
    .sort((a, b) => (aiResults[b.jobId]?.eval?.fit ?? -1) - (aiResults[a.jobId]?.eval?.fit ?? -1));
  // textContent only: job text and AI answers must never be parsed as HTML
  $('ai-jobs').replaceChildren(...shown.map((job) => {
    const { eval: e, letter } = aiResults[job.jobId] || {};
    const title = Object.assign(el('a', `${job.title} — ${job.company}`), { href: job.url, target: '_blank', rel: 'noreferrer' });
    const body = el('div');
    body.append(title);
    if (e) {
      body.append(el('div', e.verdict, 'meta'), el('div', [e.language, e.seniority, e.workMode, e.salary].filter(Boolean).join(' · '), 'meta'));
      if (e.gaps?.length) body.append(el('div', `Gaps: ${e.gaps.join('; ')}`, 'meta'));
      const warning = [e.dealbreaker, e.restriction].filter(Boolean).join(' · ');
      if (warning) body.append(el('div', `⚠ ${warning}`, 'meta flag'));
    }
    const write = el('button', letter ? 'Rewrite cover letter' : 'Cover letter');
    write.addEventListener('click', () => runFromUi('letter', [job.jobId], 'Writing the letter…'));
    body.append(write);
    if (letter) {
      const box = Object.assign(el('textarea'), { value: letter, rows: 8 });
      const copy = el('button', 'Copy letter');
      copy.addEventListener('click', () => navigator.clipboard.writeText(box.value));
      body.append(box, copy);
    }
    const row = el('div', '', 'job');
    row.append(el('span', e ? String(e.fit) : '–', 'score'), body);
    return row;
  }));
}

async function runFromUi(op, ids, message) {
  aiStatus(message);
  const res = await aiSend({ op, ids });
  aiStatus(res.error ? `❌ ${res.error}` : '✅ Done');
}

$('show-jobs').addEventListener('click', () => showTab('jobs'));
$('show-ai').addEventListener('click', () => showTab('ai'));
$('ai-window').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('popup.html#ai') }));
document.querySelectorAll('#filters select, #filters input').forEach((c) => c.addEventListener('change', paintAi));
chrome.storage.onChanged.addListener((changes) => changes.aiResults && paintAi()); // results appear one by one

$('ai-evaluate').addEventListener('click', async () => {
  const { aiResults = {} } = await chrome.storage.local.get('aiResults');
  const todo = aiJobs.map((j) => j.jobId).filter((id) => !aiResults[id]?.eval);
  if (!todo.length) return aiStatus('Every job is already evaluated.');
  await runFromUi('evaluate', todo, `Evaluating ${todo.length} job(s)… you can close this window.`);
});

// ---- setup: saved on every edit, because a popup can close at any moment ----
const saveConfig = () => {
  $('ai-base-field').hidden = $('ai-provider').value !== 'compatible';
  return chrome.storage.local.set({ aiConfig: aiConfigForm() });
};
const saveProfile = () => chrome.storage.local.set({ aiProfile: { cv: $('ai-cv').value, notes: $('ai-notes').value } });
Object.values(AI_FIELDS).forEach((id) => $(id).addEventListener('input', saveConfig));
['ai-cv', 'ai-notes'].forEach((id) => $(id).addEventListener('input', saveProfile));

$('ai-connect').addEventListener('click', async () => {
  const config = aiConfigForm();
  saveConfig();
  try {
    if (config.provider === 'compatible') {
      const url = new URL(config.baseUrl); // must be the first await-free step: the permission prompt needs the click
      if (!(await chrome.permissions.request({ origins: [`${url.protocol}//${url.hostname}/*`] }))) return aiStatus('❌ Permission refused');
    }
    const res = await aiSend({ op: 'models', config });
    if (res.error) return aiStatus(`❌ ${res.error}`);
    $('ai-model-list').replaceChildren(...res.models.map((m) => new Option(m)));
    aiStatus(`✅ Connected. Pick one of ${res.models.length} models in the Model box.`);
  } catch (err) {
    aiStatus(`❌ ${err.message}`);
  }
});

$('ai-file').addEventListener('change', async () => {
  const file = $('ai-file').files[0];
  if (!file) return;
  if (file.name.toLowerCase().endsWith('.pdf')) {
    aiStatus('Reading your CV…');
    const pdf = await new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result.split(',')[1]);
      reader.readAsDataURL(file);
    });
    const res = await aiSend({ op: 'cv', pdf });
    if (res.error) return aiStatus(`❌ ${res.error}`);
    $('ai-cv').value = res.cv;
  } else $('ai-cv').value = await file.text();
  await saveProfile();
  aiStatus('✅ CV saved. Check the text below.');
});

chrome.storage.local.get(['aiConfig', 'aiProfile']).then(({ aiConfig = {}, aiProfile = {} }) => {
  for (const [k, id] of Object.entries(AI_FIELDS)) if (aiConfig[k]) $(id).value = aiConfig[k];
  $('ai-cv').value = aiProfile.cv || '';
  $('ai-notes').value = aiProfile.notes || '';
  $('ai-base-field').hidden = $('ai-provider').value !== 'compatible';
  $('ai-setup').open = !(aiConfig.model && aiProfile.cv);
});
if (location.hash === '#ai') showTab('ai');
