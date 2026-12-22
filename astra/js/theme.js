// Runs before the page is drawn, so a visitor who chose dark mode never sees a white flash. White is the default.
try { if (JSON.parse(localStorage.getItem('astra-chat-2'))?.dark) document.documentElement.dataset.mode = 'dark'; } catch {}
