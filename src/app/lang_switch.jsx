// VI | EN language switch for every top bar (start page, dock shell, river shell). Choice persists in localStorage (lcs.lang).
import { useStore } from './ui.jsx';
import { getLang } from './i18n.js';
import { setLangTo } from './commands.js';

const LANGS = [['vi', 'VI', 'Tiếng Việt'], ['en', 'EN', 'English']];

export function LangSwitch() {
  useStore();
  const lang = getLang();
  return (
    <div class="seg lang-seg" role="group" aria-label="Language / Ngôn ngữ" data-lang-switch>
      {LANGS.map(([id, label, name]) => (
        <button key={id} class={lang === id ? 'on' : ''} aria-pressed={lang === id} title={name} data-lang={id} onClick={() => setLangTo(id)}>{label}</button>
      ))}
    </div>
  );
}
