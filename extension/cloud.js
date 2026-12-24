// Cloud connection in the settings panel. Loaded after popup.js, whose $(id) and loadList() it reuses.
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
  loadList();
});

$('cloud-off').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'JOB_RADAR_CONNECT', cloud: null });
  await showCloud();
  cloudStatus('Disconnected.');
  loadList();
});

showCloud();
