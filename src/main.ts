import { boot } from './app.js';

const game = boot(document.getElementById('game')!);
// Used by the automated play-through in test/.
if (new URLSearchParams(location.search).has('test')) Object.assign(window, { game });
