// Builds a LinkedIn job-search link from my saved preferences and opens it in a new tab.
// Loaded after popup.js, whose $(id) helper it reuses.
const DEFAULT_PREFS = {
  titles: [
    'DevOps Engineer', 'DevOps Consultant', 'Cloud Engineer', 'Cloud Infrastructure Engineer',
    'Platform Engineer', 'Site Reliability Engineer (SRE)', 'DevSecOps Engineer',
    'CloudOps Engineer', 'Infrastructure Engineer', 'Automation Engineer',
  ],
  workplace: ['Remote'],
  levels: [],
  location: '',
  extra: '',
  hours: 30,
};

// LinkedIn's search reads a plain sentence, so preferences become words in that sentence.
function searchSentence(p) {
  return [
    p.titles.join(' or '),
    p.levels.join(' or '),
    p.workplace.join(' or '),
    p.location && `in ${p.location}`,
    p.extra,
    `posted in the past ${p.hours} hours`,
  ].filter(Boolean).join(' '); // empty preferences are left out
}

const searchUrl = (p) =>
  'https://www.linkedin.com/jobs/search-results/?keywords=' +
  `${encodeURIComponent(searchSentence(p))}&origin=SEMANTIC_SEARCH_LANDING_PAGE`;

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

const loadPrefs = async () => ({ ...DEFAULT_PREFS, ...(await chrome.storage.local.get('searchPrefs')).searchPrefs });

loadPrefs().then(fillForm);

// every edit is saved straight away: a popup can close at any moment
$('settings').addEventListener('input', () => {
  const prefs = readForm();
  chrome.storage.local.set({ searchPrefs: prefs });
  $('preview').textContent = searchSentence(prefs);
});

$('gear').addEventListener('click', () => ($('settings').hidden = !$('settings').hidden));

$('search').addEventListener('click', async () => {
  const prefs = await loadPrefs();
  if (!prefs.titles.length) {
    $('settings').hidden = false;
    $('preview').textContent = 'Add at least one job title.';
    return;
  }
  await chrome.tabs.create({ url: searchUrl(prefs) });
});
