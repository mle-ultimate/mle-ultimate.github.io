// Copy a prompt. The buttons stay hidden without script, and every other part of the site works without it.
const timers = new WeakMap();

async function copy(button) {
  const status = button.parentElement.querySelector('[role="status"]');
  let message = status.dataset.ok;
  try {
    await navigator.clipboard.writeText(document.getElementById(button.getAttribute('commandfor')).innerText);
  } catch {
    message = status.dataset.failed;
  }
  clearTimeout(timers.get(button));
  status.textContent = '';
  requestAnimationFrame(() => { status.textContent = message; });
  timers.set(button, setTimeout(() => { status.textContent = ''; }, 4000));
}

const native = 'commandForElement' in HTMLButtonElement.prototype;
for (const button of document.querySelectorAll('button[command="--copy"]')) {
  button.hidden = false;
  if (!native) button.addEventListener('click', () => copy(button));
}
if (native) {
  document.addEventListener('command', (event) => {
    if (event.command === '--copy') copy(event.source);
  }, true);
}

// In the list of parts, mark the one being read.
const parts = new Map([...document.querySelectorAll('.jump a')].map((link) => [link.hash.slice(1), link]));
const reading = new IntersectionObserver((entries) => {
  const top = entries.filter((entry) => entry.isIntersecting).pop();
  if (!top) return;
  for (const [id, link] of parts) {
    if (id === top.target.id) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}, { rootMargin: '0px 0px -65% 0px' });
for (const id of parts.keys()) reading.observe(document.getElementById(id));

// The language menu closes like any menu: Escape, or a press outside it.
const languages = document.querySelector('.languages');
if (languages) {
  document.addEventListener('click', (event) => { if (!languages.contains(event.target)) languages.open = false; });
  languages.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !languages.open) return;
    languages.open = false;
    languages.querySelector('summary').focus();
  });
}

// Pieces: an article's own script gets its own part of the page. When one fails, the rest of the page goes on.
for (const root of document.querySelectorAll('[data-script]')) {
  import(new URL(root.dataset.script, document.baseURI)).then((piece) => piece.default(root)).catch((error) => {
    for (const part of [root, ...root.children]) part.classList.add('plain');    // for its styles: show what works without script
    console.error(root.dataset.piece, error);
  });
}

// A sandboxed document tells how tall it is. That one number is all it can say to the page.
addEventListener('message', (event) => {
  const frame = [...document.querySelectorAll('.frame')].find((element) => element.contentWindow === event.source);
  const height = Number(event.data?.height);
  if (frame && height > 0) frame.style.height = `${Math.min(Math.ceil(height) + 2, 6000)}px`;
});
