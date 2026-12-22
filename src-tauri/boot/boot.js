// Boot page of the desktop app. Checks that the site answers, then hands the window over to
// it. Without a connection it shows "Sem conexão" and tries again on the button or as soon as
// Windows reports the connection is back.
const SITE = 'https://noites-ermas.tutav.workers.dev';
const TIMEOUT_MS = 8000;
// A failed retry stays on "Tentando…" at least this long, so the click visibly did something.
const MIN_RETRY_MS = 700;

/** The screen to open on the site: the one the player was on when a reload found no connection. */
function nextPath() {
  const next = new URLSearchParams(location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

async function siteAnswers() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    // An opaque answer is enough: only a network failure rejects.
    await fetch(SITE + '/', { mode: 'no-cors', cache: 'no-store', signal: controller.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const body = document.body;
const retry = document.getElementById('retry');
let checking = false;

async function check() {
  if (checking) return;
  checking = true;
  const started = Date.now();
  body.dataset.state = 'checking';
  retry.disabled = true;
  retry.textContent = 'Tentando…';

  if (await siteAnswers()) {
    location.replace(SITE + nextPath());
    return;
  }

  const retried = body.classList.contains('tried');
  const wait = MIN_RETRY_MS - (Date.now() - started);
  if (retried && wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  body.classList.add('tried');
  body.dataset.state = 'offline';
  retry.disabled = false;
  retry.textContent = 'Tentar de novo';
  checking = false;
  // Disabling the button dropped its focus; give it back so Enter retries again.
  if (retried) retry.focus();
}

retry.addEventListener('click', check);
addEventListener('online', check);
check();
