// The settings page: search, AI, cloud and stored data.
const $ = (id) => document.getElementById(id);

// ---- search ----
const ticked = (name) => [...document.querySelectorAll(`input[name=${name}]:checked`)].map((c) => c.value);

function readForm() {
  return {
    titles: $('titles').value.split('\n').map((t) => t.trim()).filter(Boolean), // one title per line
    workplace: ticked('workplace'),
    levels: ticked('levels'),
    location: $('location').value.trim(),
    extra: $('extra').value.trim(),
    hours: Math.max(1, Math.round(Number($('hours').value)) || DEFAULT_PREFS.hours),
  };
}

function fillForm(p) {
  $('titles').value = p.titles.join('\n');
  for (const name of ['workplace', 'levels']) {
    document.querySelectorAll(`input[name=${name}]`).forEach((c) => (c.checked = p[name].includes(c.value)));
  }
  $('location').value = p.location;
  $('extra').value = p.extra;
  $('hours').value = p.hours;
  $('preview').textContent = searchSentence(p);
}

loadPrefs().then(fillForm);
// every edit is saved straight away: a popup can close at any moment
$('settings').addEventListener('input', () => {
  const prefs = readForm();
  chrome.storage.local.set({ searchPrefs: prefs });
  $('preview').textContent = searchSentence(prefs);
});

// ---- AI ----
const AI_FIELDS = { provider: 'ai-provider', key: 'ai-key', model: 'ai-model', baseUrl: 'ai-base' };
const aiConfigForm = () => Object.fromEntries(Object.entries(AI_FIELDS).map(([k, id]) => [k, $(id).value.trim()]));
const aiSend = (message) => chrome.runtime.sendMessage({ type: 'JOB_RADAR_AI', ...message });
const aiStatus = (text) => ($('ai-status').textContent = text);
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
});

// ---- cloud ----
const cloudStatus = (text) => ($('cloud-status').textContent = text);

async function showCloud() {
  const { cloud } = await chrome.storage.local.get('cloud');
  $('cloud-url').value = cloud?.endpoint || '';
  $('cloud-key').value = cloud?.key || '';
  $('cloud-off').hidden = !cloud;
  if (cloud) cloudStatus('✅ Connected to your cloud.');
}

$('cloud-connect').addEventListener('click', async () => {
  const endpoint = $('cloud-url').value.trim();
  const key = $('cloud-key').value.trim();
  if (!endpoint.startsWith('https://') || !key) return cloudStatus('❌ Paste both the https:// URL and the key.');
  cloudStatus('Testing…');
  const res = await chrome.runtime.sendMessage({ type: 'JOB_RADAR_CONNECT', cloud: { endpoint, key } });
  if (res.status !== 200) return cloudStatus(res.status === 401 ? '❌ Wrong key.' : `❌ Could not reach it (${res.status || res.error}).`);
  await showCloud();
});

$('cloud-off').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'JOB_RADAR_CONNECT', cloud: null });
  await showCloud();
  cloudStatus('Disconnected.');
});

showCloud();

// ---- "Set up my cloud": the extension cannot run Terraform, so it hands the command to the cloud's own terminal ----
const FETCH_CODE = 'git clone https://github.com/amine-hassoun/job-radar 2>/dev/null; cd job-radar && git pull -q && ';
const SETUPS = {
  aws: { url: 'https://console.aws.amazon.com/cloudshell/home', command: `${FETCH_CODE}./scripts/cloudshell.sh` },
  gcp: { url: 'https://shell.cloud.google.com', command: `${FETCH_CODE}./gcp/deploy.sh` },
  azure: { url: 'https://shell.azure.com', command: `${FETCH_CODE}./azure/deploy.sh` },
};
const showCommand = () => ($('setup-cmd').value = SETUPS[$('setup-cloud').value].command);

$('setup-cloud').addEventListener('change', showCommand);
$('setup-go').addEventListener('click', async () => {
  const { url, command } = SETUPS[$('setup-cloud').value];
  await navigator.clipboard.writeText(command); // copy first: opening the tab closes this popup
  await chrome.tabs.create({ url });
});
showCommand();

// ---- data kept in this browser ----
chrome.storage.local.get(['jobs', 'aiResults', 'cloud']).then(({ jobs = {}, aiResults = {}, cloud }) => {
  $('data-summary').textContent = `${Object.keys(jobs).length} job(s) saved locally, ${Object.keys(aiResults).length} with AI results. ${cloud ? 'Connected to your cloud.' : 'No cloud connected here.'}`;
});
$('erase').addEventListener('click', async () => {
  if (!confirm("Erase everything job-radar stores in this browser? It can't be undone.")) return;
  await chrome.storage.local.clear();
  location.reload();
});
