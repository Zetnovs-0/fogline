import { Game } from './game.js';

try {
  const game = new Game();
  window.__fogline = game;
} catch (err) {
  console.error(err);
  const loading = document.getElementById('loading');
  const fatal = document.getElementById('fatal');
  const message = document.getElementById('fatal-message');
  if (loading) loading.classList.add('hidden');
  if (fatal) fatal.classList.remove('hidden');
  if (message) message.textContent = err?.message ? `Unable to start the feed: ${err.message}` : 'Unable to start the feed.';
}
