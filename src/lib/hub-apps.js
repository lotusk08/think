/**
 * <hub-apps self="why">: the apps around IO (io.stevehoang.com), as one small button that opens a
 * list: IO, plan, write, think, why, thing and books. On its own the app opens the other one in this tab
 * (plan, write and books sign in through IO); opened inside IO (`?embed=1`, in a frame) it asks IO to
 * switch, so IO stays the one shell and every app it opened stays loaded. The same file lives in
 * each app; IO's docs/HUB.md describes the contract.
 */
const HUB_ORIGIN = 'https://io.stevehoang.com';

export const HUB_APPS = [
  { id: 'io', name: 'IO', note: 'Home and records', href: HUB_ORIGIN + '/' },
  { id: 'plan', name: 'plan', note: 'Projects and tasks', href: HUB_ORIGIN + '/hub/open/plan' },
  { id: 'write', name: 'write', note: 'Posts for the blog', href: HUB_ORIGIN + '/hub/open/write' },
  { id: 'think', name: 'think', note: 'Mind maps', href: 'https://think.stevehoang.com/' },
  { id: 'why', name: 'why', note: 'Argument maps', href: 'https://why.stevehoang.com/' },
  { id: 'thing', name: 'thing', note: 'Decisions', href: 'https://thing.stevehoang.com/' },
  { id: 'books', name: 'books', note: 'Ebooks to Kindle', href: HUB_ORIGIN + '/hub/open/books' }
];

function framed() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * Reads `?embed=1` once (and drops it from the address), remembers it for this tab, needs a frame.
 * @param {string} self
 * @param {{ href: string }} [loc]
 * @param {Pick<Storage, 'getItem' | 'setItem'>} [store]
 * @param {(path: string) => void} [replace]
 * @param {() => boolean} [inFrame]
 */
export function readEmbed(self, loc = location, store = globalThis.sessionStorage, replace, inFrame = framed) {
  const key = `${self}.embed`;
  const url = new URL(loc.href);
  const asked = url.searchParams.get('embed') === '1';
  if (asked) {
    url.searchParams.delete('embed');
    const path = url.pathname + url.search + url.hash;
    if (replace) {replace(path);}
    else {history.replaceState(history.state, '', path);}
    try {
      store?.setItem(key, '1');
    } catch {
      /* private mode */
    }
  }
  let held = asked;
  try {
    held ||= store?.getItem(key) === '1';
  } catch {
    /* private mode */
  }
  return held && inFrame();
}

/** @type {Map<string, boolean>} */
const embeds = new Map();

/**
 * Whether this app is open inside IO.
 * @param {string} self
 * @returns {boolean}
 */
function isEmbedded(self) {
  if (typeof window === 'undefined') {return false;}
  let held = embeds.get(self);
  if (held === undefined) {
    held = readEmbed(self);
    embeds.set(self, held);
  }
  return held;
}

/**
 * Sends a message to IO, only to IO's own origin.
 * @param {unknown} data
 */
function tellIo(data) {
  window.parent.postMessage(data, HUB_ORIGIN);
}

/**
 * Opens `app`: IO switches when this app is inside IO; otherwise this tab goes there.
 * @param {string} self
 * @param {string} id
 * @param {(href: string) => void} [assign]
 */
export function openApp(self, id, assign = (href) => location.assign(href)) {
  const app = HUB_APPS.find((item) => item.id === id);
  if (!app || app.id === self) {return;}
  if (isEmbedded(self)) {tellIo({ type: 'hub:go', app: app.id, to: '/' });}
  else {assign(app.href);}
}

/**
 * Tells IO this app has drawn.
 * @param {string} self
 */
function announceReady(self) {
  if (isEmbedded(self)) {tellIo({ type: 'hub:ready' });}
}

const ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01"/></svg>';

const STYLE = `
:host{display:inline-flex;position:relative;color:inherit;font:inherit}
button.open{display:inline-grid;place-items:center;width:var(--hub-size,36px);height:var(--hub-size,36px);padding:0;border:0;border-radius:var(--hub-radius,10px);background:none;color:inherit;cursor:pointer;opacity:.8}
button.open:hover,button.open[aria-expanded="true"]{opacity:1;background:var(--hub-hover,rgba(127,127,127,.14))}
button.open:focus-visible,.list button:focus-visible{outline:2px solid var(--hub-accent,currentColor);outline-offset:-2px}
.list{position:fixed;z-index:2147483000;min-width:240px;margin:0;padding:6px;border:1px solid var(--hub-line,rgba(127,127,127,.28));border-radius:14px;background:var(--hub-panel,Canvas);color:var(--hub-ink,CanvasText);box-shadow:0 12px 32px rgba(0,0,0,.18)}
.list[hidden]{display:none}
.list button{display:flex;align-items:baseline;gap:10px;width:100%;min-height:40px;padding:0 10px;border:0;border-radius:9px;background:none;color:inherit;font:inherit;font-size:14px;text-align:left;cursor:pointer}
.list button:hover:not([aria-current]){background:var(--hub-hover,rgba(127,127,127,.14))}
.list button[aria-current]{cursor:default}
.name{font-weight:600}
.note{flex:1;opacity:.65;font-size:13px}
.here{font-size:12px;opacity:.65}
@media (prefers-reduced-motion:no-preference){.list:not([hidden]){animation:in .16s ease-out}}
@keyframes in{from{opacity:0;transform:translateY(4px)}}
`;

/** @type {typeof HTMLElement} */
const Base = typeof HTMLElement === 'undefined' ? /** @type {any} */ (class {}) : HTMLElement;

export class HubApps extends Base {
  /** @type {HTMLButtonElement | null} */
  button = null;
  /** @type {HTMLDivElement | null} */
  list = null;

  /** @param {PointerEvent} event */
  away = (event) => {
    if (!event.composedPath().includes(this)) {this.close();}
  };

  connectedCallback() {
    if (this.shadowRoot) {return;}
    const self = this.getAttribute('self') ?? '';
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    const button = document.createElement('button');
    button.className = 'open';
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    const label = isEmbedded(self) ? 'Apps in IO' : 'Apps';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = ICON;
    const list = document.createElement('div');
    list.className = 'list';
    list.setAttribute('role', 'menu');
    list.setAttribute('aria-label', 'Apps');
    list.hidden = true;
    for (const app of HUB_APPS) {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitem');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = app.name;
      const note = document.createElement('span');
      note.className = 'note';
      note.textContent = app.note;
      item.append(name, note);
      if (app.id === self) {
        item.setAttribute('aria-current', 'true');
        const here = document.createElement('span');
        here.className = 'here';
        here.textContent = 'here';
        item.append(here);
      }
      item.addEventListener('click', () => {
        this.close();
        openApp(self, app.id);
      });
      list.append(item);
    }
    root.append(style, button, list);
    this.button = button;
    this.list = list;
    button.addEventListener('click', () => (list.hidden ? this.show() : this.close()));
    list.addEventListener('keydown', (event) => this.onKey(event));
  }

  show() {
    const { button, list } = this;
    if (!button || !list) {return;}
    const rect = button.getBoundingClientRect();
    list.hidden = false;
    const width = list.offsetWidth;
    const height = list.offsetHeight;
    const below = innerHeight - rect.bottom;
    const top = below >= height + 8 || below >= rect.top ? rect.bottom + 6 : rect.top - height - 6;
    list.style.top = `${Math.max(8, Math.round(top))}px`;
    list.style.left = `${Math.round(Math.min(Math.max(8, rect.left), innerWidth - width - 8))}px`;
    button.setAttribute('aria-expanded', 'true');
    /** @type {HTMLButtonElement | null} */
    const first = list.querySelector('button:not([aria-current])');
    first?.focus();
    document.addEventListener('pointerdown', this.away, true);
  }

  close() {
    const { button, list } = this;
    if (!button || !list || list.hidden) {return;}
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.away, true);
  }

  /** @param {KeyboardEvent} event */
  onKey(event) {
    const { button, list } = this;
    if (!button || !list) {return;}
    const items = [...list.querySelectorAll('button')];
    const at = items.findIndex((item) => item === this.shadowRoot?.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      button.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Tab') {
      this.close();
    }
  }

  disconnectedCallback() {
    document.removeEventListener('pointerdown', this.away, true);
  }
}

/**
 * Defines <hub-apps> once and tells IO when the page has drawn.
 * @param {string} self
 */
export function installHub(self) {
  if (typeof window === 'undefined') {return;}
  if (!customElements.get('hub-apps')) {customElements.define('hub-apps', HubApps);}
  if (document.readyState === 'complete') {announceReady(self);}
  else {addEventListener('load', () => announceReady(self), { once: true });}
}
