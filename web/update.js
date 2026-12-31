// App updates: check GitHub Releases for the latest APK and install it on Android.
(() => {
'use strict';
const { $, main, esc, icon, B, toast, render, head, fmtDate } = App;
const REPO = 'Mohammad-amin-sabouhi/0vo';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const RELEASES = `https://github.com/${REPO}/releases`;
const state = App.updateInfo = App.updateInfo || { loading: false, release: null, error: '', checkedAt: 0, progress: null };

function parseVer(v) { return String(v || '').replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number); }
function cmpVer(a, b) {
  const x = parseVer(a), y = parseVer(b), n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
}
function pickAsset(rel) {
  const list = Array.isArray(rel?.assets) ? rel.assets : [];
  return list.find(a => /\.apk$/i.test(a.name || '') && /^ovo/i.test(a.name || '')) || list.find(a => /\.apk$/i.test(a.name || '')) || null;
}
function fmtSize(n) {
  n = Number(n); if (!n) return '';
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}
function releaseDate(rel) {
  const t = rel?.published_at ? new Date(rel.published_at).getTime() : 0;
  return t ? fmtDate(t) + ' · ' + App.fmtTime(t) : '';
}
function tagLabel(rel) { const t = String(rel?.tag_name || App.VERSION || ''); return /^v/i.test(t) ? t : 'v' + t; }
function progressInner() {
  const p = state.progress; if (!p) return '';
  if (p.phase === 'downloading') {
    const pct = p.total ? Math.min(100, Math.round(p.got / p.total * 100)) : 0;
    return `<div class="updProgress"><div class="row" style="justify-content:space-between"><span>${pct ? 'Downloading update… ' + pct + '%' : 'Downloading update…'}</span>${p.total ? `<small>${fmtSize(p.got)} / ${fmtSize(p.total)}</small>` : ''}</div><progress max="1" value="${p.total ? p.got / p.total : 0}"></progress></div>`;
  }
  if (p.phase === 'permission') return `<div class="hint">Allow <b>0vo</b> to install apps in the next screen. Then come back — the installer opens by itself.</div>`;
  if (p.phase === 'install') return `<div class="hint">The Android installer is open. Tap <b>Install</b> to finish. Your chats and settings stay on this phone.</div>`;
  if (p.phase === 'error') return `<div class="hint dangerText">Update failed${p.msg ? ': ' + esc(p.msg) : ''}. Try again, or download the APK from GitHub Releases.</div>`;
  return '';
}
function refreshProgress() {
  const el = $('#updProgress'); if (el) el.innerHTML = progressInner();
  else if (App.page === 'update') render();
}
App.updateProgress = (phase, got, total, msg) => {
  state.progress = { phase: phase || '', got: Number(got) || 0, total: Number(total) || 0, msg: msg || '' };
  if (phase === 'downloading') refreshProgress();
  else if (App.page === 'update') render();
  if (phase === 'error' && msg) toast('Update: ' + msg);
  if (phase === 'permission') toast('Allow app installs for 0vo');
  if (phase === 'install') toast('Installer opened');
};
window.__updateProgress = (phase, got, total, msg) => App.updateProgress(phase, got, total, msg);

async function checkUpdate() {
  if (state.loading) return;
  state.loading = true; state.error = '';
  if (App.page === 'update') render();
  try {
    const res = await window.Ovo.Net.request('GET', API, { Accept: 'application/vnd.github+json', 'User-Agent': '0vo-Android' }, null, 25);
    let data = null; try { data = JSON.parse(res.body || ''); } catch (e) {}
    if (res.status === 404) { state.release = null; state.error = 'No releases are published yet. Check back soon.'; }
    else if (res.status === 403 && /rate limit/i.test((data && data.message) || res.body || '')) { state.error = 'GitHub rate limit reached. Try again later, or open GitHub Releases.'; }
    else if (res.status !== 200 || !data || !data.tag_name) { state.error = data?.message ? 'GitHub: ' + data.message : 'Could not check for updates. Check your internet connection.'; }
    else state.release = data;
    state.checkedAt = Date.now();
  } catch (e) {
    state.error = e.message || 'Could not check for updates.';
  } finally {
    state.loading = false;
    if (App.page === 'update') render();
  }
}
App.checkUpdate = checkUpdate;

App.pages.update = {
  render() {
    const st = state, rel = st.release, asset = rel ? pickAsset(rel) : null;
    const newer = rel ? cmpVer(rel.tag_name, App.VERSION) > 0 : false;
    let releaseBlock = '';
    if (st.error) {
      releaseBlock = `<div class="updateCard"><p class="dangerText" style="margin:0 0 10px">${esc(st.error)}</p><div class="row wrap">${B('checkUpdate', 'Try again', 'retry', 'soft')}${B('updateRelease', 'Open GitHub Releases', 'share', 'soft')}</div></div>`;
    } else if (!rel) {
      releaseBlock = `<p class="mut">Check GitHub Releases for a newer APK. When a new version exists, 0vo downloads it and opens the Android installer.</p>
        <div class="settingsGroup">${B('checkUpdate', st.loading ? 'Checking…' : 'Check for updates', 'download', 'full')}${B('updateRelease', 'Open GitHub Releases', 'share', 'full')}</div>
        <p class="hint">Updates come from <b>github.com/${esc(REPO)}/releases</b>. Your chats, providers and settings are kept.</p>`;
    } else if (!newer) {
      releaseBlock = `<div class="updateCard"><div class="row" style="justify-content:space-between"><div class="row"><span class="updIcon good">${icon('check')}</span><div><strong>You are up to date</strong><small>Newest release: ${esc(tagLabel(rel))}${releaseDate(rel) ? ' · ' + esc(releaseDate(rel)) : ''}</small></div></div><span class="signal good">Latest</span></div></div>
        <div class="settingsGroup">${B('checkUpdate', st.loading ? 'Checking…' : 'Check again', 'retry', 'full')}${B('updateRelease', 'Open GitHub Releases', 'share', 'full')}</div>`;
    } else {
      releaseBlock = `<div class="updateCard">
        <div class="row" style="justify-content:space-between;align-items:flex-start"><div class="grow"><h3 style="margin:0 0 2px">${esc(tagLabel(rel))} is available</h3><small>${rel.name ? esc(rel.name) : 'New release'}${releaseDate(rel) ? ' · ' + esc(releaseDate(rel)) : ''}</small></div><span class="signal good">New</span></div>
        ${rel.body ? `<div class="releaseNotes">${esc(rel.body)}</div>` : ''}
        <div class="updateActions">${asset ? `<button class="primary grow" type="button" data-do="updateInstall">${icon('download')}Download &amp; install${asset.size ? ' · ' + fmtSize(asset.size) : ''}</button>` : '<p class="mut">This release has no APK file attached.</p>'}${B('updateRelease', 'GitHub', 'share', 'soft')}</div>
        <div id="updProgress">${progressInner()}</div>
      </div>
      <p class="hint">The APK is downloaded from GitHub Releases and installed with Android's installer. If Android asks, allow 0vo to install apps.</p>`;
    }
    main.innerHTML = `<section class="narrow">${head('App Updates', 'tools', B('checkUpdate', st.loading ? 'Checking…' : 'Check now', 'retry', 'primary'))}
      <div class="updateCard updateCurrent"><div class="row"><span class="updIcon">${icon('download')}</span><div class="grow"><strong>0vo v${esc(App.VERSION || '1.3.0')}</strong><small>Installed on this phone${st.checkedAt ? ' · checked ' + esc(App.fmtRelative(st.checkedAt)) : ''}</small></div><span class="signal good">Current</span></div></div>
      ${releaseBlock}
      <p class="mut center" style="margin-top:18px">Updates · github.com/${esc(REPO)}</p>
    </section>`;
    App.paint();
  },
};
App.actions.checkUpdate = () => checkUpdate();
App.actions.updateRelease = () => { window.open(state.release?.html_url || RELEASES, '_blank', 'noopener'); };
App.actions.updateInstall = () => {
  const rel = state.release, asset = rel ? pickAsset(rel) : null;
  if (!rel || !asset) return toast('This release has no APK file');
  if (!window.OvoNative?.installUpdate) {
    window.open(rel.html_url || RELEASES, '_blank', 'noopener');
    toast('Opened GitHub release — download the APK there');
    return;
  }
  state.progress = { phase: 'downloading', got: 0, total: Number(asset.size) || 0, msg: '' };
  if (App.page === 'update') render();
  try { window.OvoNative.installUpdate(asset.browser_download_url, rel.tag_name || App.VERSION); }
  catch (e) { state.progress = { phase: 'error', got: 0, total: 0, msg: e.message || 'could not start download' }; if (App.page === 'update') render(); }
};
})();
