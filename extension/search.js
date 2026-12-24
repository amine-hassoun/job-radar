// Builds a LinkedIn job-search link from my saved preferences and opens it in a new tab.
// Used by the popup button and the settings page.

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

const loadPrefs = async () => ({ ...DEFAULT_PREFS, ...(await chrome.storage.local.get('searchPrefs')).searchPrefs });

document.getElementById('gear')?.addEventListener('click', () => chrome.runtime.openOptionsPage());

document.getElementById('search')?.addEventListener('click', async () => {
  const prefs = await loadPrefs();
  if (!prefs.titles.length) return chrome.runtime.openOptionsPage(); // nothing to search for yet
  await chrome.tabs.create({ url: searchUrl(prefs) });
});
