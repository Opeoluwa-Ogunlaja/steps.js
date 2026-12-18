// Runs before the page is drawn, so a saved theme never flashes the wrong colours.
document.documentElement.classList.add('js')
try {
  const theme = localStorage.getItem('steps.js:theme')
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
} catch {
  // Storage is blocked. The system setting still applies.
}
