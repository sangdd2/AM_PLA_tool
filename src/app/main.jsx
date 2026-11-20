import { render } from 'preact';
import './app.css';
import { M } from './store.js';
import { App } from './shell.jsx';
import { getLang } from './i18n.js';

// build/build.mjs serves <div id="app">; the dev server uses the same id.
document.documentElement.lang = getLang();
M.boot().then(() => render(<App />, document.getElementById('app')));
