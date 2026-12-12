(() => {
  const intro = document.getElementById('startup');
  const skip = document.getElementById('skip-intro');
  const replay = document.getElementById('replay-intro');
  if (!intro || typeof intro.showModal !== 'function') return;
  const key = 'sob-docs-startup-v1';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer;
  function finish() {
    clearTimeout(timer);
    if (intro.open) intro.close();
  }
  function play() {
    if (intro.open || reduced.matches) return;
    intro.showModal();
    try { sessionStorage.setItem(key, '1'); } catch (_) {}
    timer = setTimeout(finish, 3000);
  }
  skip.addEventListener('click', finish);
  intro.addEventListener('cancel', e => { e.preventDefault(); finish(); });
  intro.addEventListener('close', () => clearTimeout(timer));
  replay.addEventListener('click', play);
  reduced.addEventListener('change', () => { if (reduced.matches) finish(); replay.hidden = reduced.matches; });
  replay.hidden = reduced.matches;
  let seen = false;
  try { seen = sessionStorage.getItem(key) === '1'; } catch (_) {}
  if (!seen) play();
})();
