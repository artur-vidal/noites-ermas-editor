// Runs in every page of the app window before its own scripts (main.rs fills in the site and
// boot page addresses). On the site, a reload (F5, Ctrl+R) first checks that the site still answers; if it
// doesn't, the window goes to the boot page, which shows "Sem conexão" and comes back to the
// same screen when the connection returns. Without this, reloading offline would show the
// webview's own error page.
(() => {
  if (location.origin !== '__SITE__') return;
  const boot = '__BOOT__';
  async function reloadSafely(event) {
    event.preventDefault();
    event.stopPropagation();
    try {
      const res = await fetch('/', { method: 'HEAD', cache: 'no-store' });
      if (res.status >= 500) throw new Error('site down');
      location.reload();
    } catch {
      const next = location.pathname + location.search + location.hash;
      location.href = boot + '?next=' + encodeURIComponent(next);
    }
  }
  addEventListener(
    'keydown',
    (event) => {
      const key = event.key;
      const ctrl = event.ctrlKey || event.metaKey;
      if (key === 'F5' || (ctrl && (key === 'r' || key === 'R'))) reloadSafely(event);
    },
    true,
  );
})();
