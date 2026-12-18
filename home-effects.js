(() => {
  const counter = document.querySelector('[data-count-to]');
  if (!counter) return;
  const target = Number(counter.dataset.countTo);
  if (!Number.isInteger(target) || target < 1) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    counter.textContent = String(target);
    return;
  }
  const duration = 700;
  let started;
  counter.textContent = '1';
  function update(timestamp) {
    if (started === undefined) started = timestamp;
    const progress = Math.min((timestamp - started) / duration, 1);
    counter.textContent = String(1 + Math.floor(progress * (target - 1)));
    if (progress < 1) window.requestAnimationFrame(update);
    else counter.textContent = String(target);
  }
  window.requestAnimationFrame(update);
})();
