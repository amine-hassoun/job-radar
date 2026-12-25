// "AI powered" is a switch: when on, the job list gains fit scores, filters and cover letters.
const aiSend = (message) => chrome.runtime.sendMessage({ type: 'JOB_RADAR_AI', ...message });
const aiStatus = (text) => ($('ai-status').textContent = text);
const el = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

function showTab(name) {
  for (const tab of ['jobs', 'settings']) {
    $(`tab-${tab}`).hidden = tab !== name;
    $(`show-${tab}`).classList.toggle('active', tab === name);
  }
}
function openSettings(id) {
  showTab('settings');
  $(id).open = true;
  window.scrollTo(0, 0); // same view as clicking there yourself: header and tabs stay visible
}

// filters only act on evaluated jobs; while one is set, unevaluated jobs are hidden
function passes(e) {
  const language = $('f-language').value, level = $('f-level').value, mode = $('f-mode').value;
  const min = Number($('f-fit').value), hide = $('f-deal').checked;
  if (!e) return !(language || level || mode || min || hide);
  return (!language || e.language === language) && (!level || e.seniority === level || e.seniority === 'unclear') &&
    (!mode || e.workMode === mode) && e.fit >= min && !(hide && (e.dealbreaker || e.restriction));
}

function aiBlock(id, { eval: e, letter }) {
  const block = el('div', '', 'ai');
  if (e) {
    block.append(el('span', `Fit ${e.fit}`, 'score'), el('div', e.verdict), el('div', [e.language, e.seniority, e.workMode, e.salary].filter(Boolean).join(' · '), 'meta'));
    if (e.gaps?.length) block.append(el('div', `Gaps: ${e.gaps.join('; ')}`, 'meta'));
    const warning = [e.dealbreaker, e.restriction].filter(Boolean).join(' · ');
    if (warning) block.append(el('div', `⚠ ${warning}`, 'meta flag'));
  }
  const write = el('button', letter ? 'Rewrite cover letter' : 'Cover letter');
  write.addEventListener('click', () => runFromUi('letter', [id], 'Writing the letter…'));
  block.append(write);
  if (letter) {
    const box = Object.assign(el('textarea'), { value: letter, rows: 6 });
    const copy = el('button', 'Copy letter');
    copy.addEventListener('click', () => navigator.clipboard.writeText(box.value));
    block.append(box, copy);
  }
  return block;
}

async function decorateJobs() {
  const { aiResults = {}, aiOn } = await chrome.storage.local.get(['aiResults', 'aiOn']);
  $('ai-toggle').classList.toggle('on', !!aiOn);
  $('ai-toggle').setAttribute('aria-pressed', String(!!aiOn));
  $('ai-evaluate').hidden = !aiOn;
  $('filters').hidden = !aiOn;
  const chosen = $('f-language').value;
  const languages = [...new Set(Object.values(aiResults).map((r) => r.eval?.language).filter(Boolean))].sort();
  $('f-language').replaceChildren(new Option('Any language', ''), ...languages.map((l) => new Option(l)));
  $('f-language').value = chosen;
  // textContent only: job text and AI answers must never be parsed as HTML
  for (const row of document.querySelectorAll('#jobs .job')) {
    const result = aiResults[row.dataset.id] || {};
    row.querySelector('.ai')?.remove();
    row.hidden = !!aiOn && !passes(result.eval);
    row.style.order = aiOn ? String(-(result.eval?.fit ?? -1)) : '0'; // best fit first
    if (aiOn) row.append(aiBlock(row.dataset.id, result));
  }
}

async function runFromUi(op, ids, message) {
  aiStatus(message);
  const res = await aiSend({ op, ids });
  aiStatus(res.error ? `❌ ${res.error}` : '✅ Done');
}

$('show-jobs').addEventListener('click', () => showTab('jobs'));
$('show-settings').addEventListener('click', () => showTab('settings'));
document.querySelectorAll('#filters select, #filters input').forEach((c) => c.addEventListener('change', decorateJobs));
chrome.storage.onChanged.addListener((changes) => changes.aiResults && decorateJobs()); // results appear one by one

$('ai-toggle').addEventListener('click', async () => {
  const { aiConfig: c, aiOn } = await chrome.storage.local.get(['aiConfig', 'aiOn']);
  const ready = c?.model && (c.key || c.provider === 'compatible'); // local models need no key
  if (!aiOn && !ready) return openSettings('ai-settings');
  await chrome.storage.local.set({ aiOn: !aiOn });
  showTab('jobs');
  decorateJobs();
});

$('ai-evaluate').addEventListener('click', async () => {
  const { aiResults = {} } = await chrome.storage.local.get('aiResults');
  const checked = checkedIds();
  const todo = checked.length ? checked : visibleBoxes().map((c) => c.value).filter((id) => !aiResults[id]?.eval);
  if (!todo.length) return aiStatus('Every job is already evaluated.');
  await runFromUi('evaluate', todo, `Evaluating ${todo.length} job(s)… you can close this window.`);
});
decorateJobs();
