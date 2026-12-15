import type { SuiteLocale } from './locale';
import { translate } from './translate';

type TextState = { english: string; rendered: string };
const textStates = new WeakMap<Text, TextState>();
const attributeStates = new WeakMap<Element, Map<string, TextState>>();
const attributes = ['placeholder', 'title', 'aria-label', 'aria-description', 'alt'];
const excluded = 'script, style, code, pre, textarea, [contenteditable], [data-yenkasa-no-translate]';
const observerOptions: MutationObserverInit = { childList: true, characterData: true, attributes: true, subtree: true,
  attributeFilter: attributes };

function isProtected(element: Element): boolean {
  // A dropdown option may represent a real branch, product or payment value.
  // Only explicitly marked UI options with stable values may be translated.
  const option = element.closest('option');
  if (option && (!option.hasAttribute('value') || !option.hasAttribute('data-yenkasa-translate-option'))) return true;
  return Boolean(element.closest(excluded) ||
    (element.closest('tbody, [role="rowgroup"]') && !element.closest('[colspan], .empty-state, [role="columnheader"]')));
}

function setText(element: Element, value: string): void {
  if (element.textContent !== value) element.textContent = value;
}

function setAttribute(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

function globe(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>';
  return svg;
}

function installStyles(): void {
  if (document.getElementById('yenkasa-language-style')) return;
  const style = document.createElement('style');
  style.id = 'yenkasa-language-style';
  style.textContent = `
    .yenkasa-language-control { position:relative; display:inline-flex; align-items:center; flex:0 0 auto; z-index:50; font:inherit; }
    .yenkasa-language-button { display:inline-flex; align-items:center; gap:7px; min-height:36px; padding:7px 11px; border:1px solid #cbd5e1; border-radius:9px; background:#fff; color:#183153; cursor:pointer; font:inherit; font-size:13px; font-weight:650; white-space:nowrap; }
    .yenkasa-language-button:hover, .yenkasa-language-button:focus-visible { border-color:#2563eb; outline:2px solid transparent; box-shadow:0 0 0 2px #93c5fd; }
    .yenkasa-language-menu { position:absolute; right:0; top:calc(100% + 5px); min-width:145px; padding:5px; border:1px solid #cbd5e1; border-radius:10px; background:#fff; box-shadow:0 12px 30px #0f172a30; z-index:1000; }
    .yenkasa-language-menu[hidden] { display:none; }
    .yenkasa-language-menu button { display:block; width:100%; padding:8px 10px; border:0; border-radius:6px; background:transparent; color:#183153; text-align:left; font:inherit; font-size:13px; cursor:pointer; }
    .yenkasa-language-menu button[aria-checked="true"], .yenkasa-language-menu button:hover { background:#e7f0ff; }
    .yenkasa-language-settings { display:flex; align-items:center; justify-content:space-between; gap:16px; margin:14px 0 20px; padding:18px 20px; border:1px solid #d9e2ee; border-radius:12px; background:#fff; color:#183153; }
    .yenkasa-language-settings strong { display:block; font-size:16px; }
    .yenkasa-language-settings small { display:block; margin-top:4px; color:#64748b; }
    .yenkasa-language-settings select { min-width:155px; padding:9px 12px; border:1px solid #cbd5e1; border-radius:8px; background:#fff; color:#183153; font:inherit; }
    html[lang="fr"] .suite-welcome-steps > div { min-width:0; white-space:normal; }
    html[lang="fr"] .suite-welcome-steps strong { white-space:normal; line-height:1.2; }
    html[lang="fr"] .suite-welcome-option > span { min-width:0; }
    [data-theme="dark"] .yenkasa-language-button, [data-theme="dark"] .yenkasa-language-menu, [data-theme="dark"] .yenkasa-language-settings, [data-theme="dark"] .yenkasa-language-settings select,
    .dark .yenkasa-language-button, .dark .yenkasa-language-menu, .dark .yenkasa-language-settings, .dark .yenkasa-language-settings select { background:#17263c; color:#e8eef8; border-color:#43546d; }
    [data-theme="dark"] .yenkasa-language-menu button, .dark .yenkasa-language-menu button { color:#e8eef8; }
    [data-theme="dark"] .yenkasa-language-menu button[aria-checked="true"], [data-theme="dark"] .yenkasa-language-menu button:hover, .dark .yenkasa-language-menu button[aria-checked="true"], .dark .yenkasa-language-menu button:hover { background:#29496e; }
    [data-theme="dark"] .yenkasa-language-settings small, .dark .yenkasa-language-settings small { color:#afbdd0; }
    @media (max-width:700px) { .yenkasa-language-button span { display:none; } .yenkasa-language-settings { flex-wrap:wrap; } }
  `;
  document.head.append(style);
}

export function installDomLanguage(initial: SuiteLocale, save: (language: SuiteLocale) => Promise<unknown>): (language: SuiteLocale) => void {
  let language = initial;
  let scheduled = false;
  let menu: HTMLElement | undefined;
  let settings: HTMLElement | undefined;
  let currentControl: HTMLElement | undefined;

  function setMenuOpen(open: boolean): void {
    if (!menu) return;
    menu.hidden = !open;
    currentControl?.querySelector('button.yenkasa-language-button')?.setAttribute('aria-expanded', String(open));
  }

  document.addEventListener('click', event => {
    if (currentControl && !currentControl.contains(event.target as Node)) setMenuOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu && !menu.hidden) {
      setMenuOpen(false);
      currentControl?.querySelector<HTMLButtonElement>('button.yenkasa-language-button')?.focus();
    }
  });

  function translateText(node: Text): void {
    const parent = node.parentElement;
    if (!parent || isProtected(parent)) return;
    const current = node.nodeValue ?? '';
    let state = textStates.get(node);
    if (!state || current !== state.rendered) {
      state = { english: current, rendered: current };
      textStates.set(node, state);
    }
    const next = translate(state.english, language);
    if (next !== current) { node.nodeValue = next; state.rendered = next; }
  }

  function translateAttributes(element: Element): void {
    if (isProtected(element)) return;
    let states = attributeStates.get(element);
    if (!states) { states = new Map(); attributeStates.set(element, states); }
    for (const name of attributes) {
      const current = element.getAttribute(name);
      if (current === null) continue;
      let state = states.get(name);
      if (!state || current !== state.rendered) {
        state = { english: current, rendered: current };
        states.set(name, state);
      }
      const next = translate(state.english, language);
      if (next !== current) { element.setAttribute(name, next); state.rendered = next; }
    }
  }

  function choose(next: SuiteLocale): void {
    void save(next).catch(() => {
      const status = currentControl?.querySelector('[role="status"]');
      if (status) {
        status.textContent = language === 'fr' ? 'Impossible d’enregistrer la langue.' : 'Could not save language.';
        setMenuOpen(true);
      }
    });
  }

  function createMenu(): HTMLElement {
    const control = document.createElement('div');
    control.className = 'yenkasa-language-control';
    control.dataset.yenkasaNoTranslate = 'true';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'yenkasa-language-button';
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.append(globe(), document.createElement('span'));
    const options = document.createElement('div');
    options.className = 'yenkasa-language-menu';
    options.hidden = true;
    options.setAttribute('role', 'menu');
    for (const [code, label] of [['en', 'English'], ['fr', 'Français']] as const) {
      const option = document.createElement('button');
      option.type = 'button';
      option.textContent = label;
      option.setAttribute('role', 'menuitemradio');
      option.dataset.language = code;
      option.onclick = () => {
        const status = options.querySelector('[role="status"]');
        if (status) status.textContent = '';
        setMenuOpen(false);
        choose(code);
      };
      options.append(option);
    }
    const status = document.createElement('small');
    status.setAttribute('role', 'status');
    options.append(status);
    button.onclick = () => setMenuOpen(options.hidden);
    control.append(button, options);
    menu = options;
    currentControl = control;
    return control;
  }

  function updateControls(): void {
    const theme = document.querySelector<HTMLElement>('button.school-theme-toggle, button.theme-toggle') ??
      [...document.querySelectorAll<HTMLElement>('button[aria-label]')].find(button => {
        const original = attributeStates.get(button)?.get('aria-label')?.english ?? button.getAttribute('aria-label') ?? '';
        return /theme|dark mode|light mode|thème|mode sombre|mode clair/i.test(original);
      });
    const fallback = document.querySelector<HTMLElement>('.school-app-top-actions, .header-actions, .suite-welcome-banner, .operations-topbar, .dashboard-header');
    const anchor = theme ?? fallback;
    let control = document.querySelector<HTMLElement>('.yenkasa-language-control');
    if (!control && anchor) control = createMenu();
    if (control && anchor) {
      if (theme && control.previousElementSibling !== theme) theme.insertAdjacentElement('afterend', control);
      else if (!theme && control.parentElement !== anchor) anchor.append(control);
      const button = control.querySelector<HTMLButtonElement>('.yenkasa-language-button');
      if (button) {
        setAttribute(button, 'aria-label', language === 'fr' ? 'Langue' : 'Language');
        const label = button.querySelector('span');
        if (label) setText(label, language === 'fr' ? 'Français' : 'English');
      }
      control.querySelectorAll<HTMLButtonElement>('[data-language]').forEach(option =>
        setAttribute(option, 'aria-checked', String(option.dataset.language === language)));
    }

    const headings = [...document.querySelectorAll<HTMLElement>('main h1, main h2, .school-settings-page h1')];
    const heading = headings.find(item => {
      const value = item.textContent?.trim();
      return value === 'Settings' || value === 'School Settings' || value === 'System Settings' ||
        value === 'Paramètres' || value === 'Paramètres de l’école' || value === 'Paramètres système';
    });
    if (!heading) { settings?.remove(); settings = undefined; return; }
    if (!settings?.isConnected) {
      const panel = document.createElement('section');
      panel.className = 'yenkasa-language-settings';
      panel.dataset.yenkasaNoTranslate = 'true';
      const description = document.createElement('div');
      const title = document.createElement('strong');
      const note = document.createElement('small');
      description.append(title, note);
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Language');
      for (const [code, label] of [['en', 'English'], ['fr', 'Français']] as const) {
        const option = document.createElement('option'); option.value = code; option.textContent = label; select.append(option);
      }
      select.onchange = () => choose(select.value as SuiteLocale);
      panel.append(description, select);
      const reference = heading.closest('header') ?? heading.parentElement ?? heading;
      reference.insertAdjacentElement('afterend', panel);
      settings = panel;
    }
    if (settings) {
      const title = settings.querySelector('strong');
      const note = settings.querySelector('small');
      const select = settings.querySelector('select');
      if (title) setText(title, language === 'fr' ? 'Langue' : 'Language');
      if (note) setText(note, language === 'fr' ? 'Choisissez la langue de l’application.' : 'Choose the application language.');
      if (select) { if (select.value !== language) select.value = language; setAttribute(select, 'aria-label', language === 'fr' ? 'Langue' : 'Language'); }
    }
  }

  function render(): void {
    scheduled = false;
    if (!document.body) return;
    // Do not schedule another full document scan for our own synchronous mutations.
    observer.disconnect();
    try {
      installStyles();
      document.documentElement.lang = language;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) translateText(walker.currentNode as Text);
      for (const element of document.body.querySelectorAll('*')) translateAttributes(element);
      updateControls();
    } finally {
      observer.observe(document, observerOptions);
    }
  }
  function schedule(): void {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(render, 35);
  }
  const observer = new MutationObserver(schedule);
  observer.observe(document, observerOptions);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule, { once: true });
  else schedule();
  return next => { language = next; schedule(); };
}
