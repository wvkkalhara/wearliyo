// Runs before anything is drawn, so a chosen colour never flashes.
try {
  document.documentElement.dataset.theme = localStorage.getItem('theme') || 'night';
} catch {}
