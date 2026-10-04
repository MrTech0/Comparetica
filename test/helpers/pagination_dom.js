const rowButtons = new Set(['.btn-edit', '.btn-delete', '.edit-agent-btn', '.toggle-agent-btn', '.delete-agent-btn', '.edit-retention-btn', '.delete-retention-btn']);

export function element(tag = 'div') {
  const listeners = new Map(), queries = new Map(), classes = new Set(), attributes = new Map();
  return {
    tagName: tag.toUpperCase(), children: [], dataset: {}, style: {}, value: '', textContent: '', disabled: false,
    classList: {
      add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value),
      toggle(value, force) { const selected = force ?? !classes.has(value); if (selected) classes.add(value); else classes.delete(value); }
    },
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(callback); },
    async fire(type) { for (const callback of listeners.get(type) || []) await callback({ target: this, preventDefault() {}, stopPropagation() {} }); },
    dispatchEvent(event) { for (const callback of listeners.get(event.type) || []) callback(event); },
    get innerHTML() { return this.html || ''; },
    set innerHTML(value) { this.html = value; this.children = []; queries.clear(); },
    appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
    querySelector(selector) {
      if (!queries.has(selector)) {
        const node = element();
        if (rowButtons.has(selector)) {
          const buttons = [...this.innerHTML.matchAll(/<button\b[^>]*>/g)];
          const match = buttons.find(([html]) => html.match(/class="([^"]*)"/)?.[1].split(' ').includes(selector.slice(1)));
          if (!match) return null;
          for (const [, name, value] of match[0].matchAll(/(data-[\w-]+)="([^"]*)"/g)) node.setAttribute(name, value);
        }
        queries.set(selector, node);
      }
      return queries.get(selector);
    },
    querySelectorAll(selector) {
      return rowButtons.has(selector) ? this.children.flatMap(child => child.querySelectorAll(selector)).concat(this.querySelector(selector) || []) : [];
    },
    setAttribute(name, value) { attributes.set(name, value); if (name.startsWith('data-')) this.dataset[name.slice(5)] = value; },
    getAttribute(name) { return attributes.get(name) ?? null; }, removeAttribute(name) { attributes.delete(name); }, reset() {}, focus() {}
  };
}
