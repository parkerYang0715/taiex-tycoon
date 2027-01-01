/* Headless DOM so the shared game engine can run on the server.
   Same-device play still uses the real browser document. */

type StubEl = {
  id: string;
  innerHTML: string;
  textContent: string;
  value: string;
  className: string;
  hidden: boolean;
  style: Record<string, string>;
  children: StubEl[];
  dataset: Record<string, string>;
  firstChild: { textContent: string };
  classList: {
    add: (...c: string[]) => void;
    remove: (...c: string[]) => void;
    toggle: (c: string, force?: boolean) => void;
    contains: (c: string) => boolean;
  };
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  addEventListener: () => void;
  removeEventListener: () => void;
  appendChild: (c: StubEl) => StubEl;
  querySelector: () => StubEl;
  querySelectorAll: () => StubEl[];
  closest: () => null;
  focus: () => void;
  click: () => void;
  scrollIntoView: () => void;
  remove: () => void;
  getBoundingClientRect: () => { top: number; left: number; width: number; height: number };
};

function makeEl(id = ""): StubEl {
  const classes = new Set<string>();
  const el: StubEl = {
    id,
    innerHTML: "",
    textContent: "",
    value: "",
    className: "",
    hidden: false,
    style: {},
    children: [],
    dataset: {},
    firstChild: { textContent: "" },
    classList: {
      add(...c) { c.forEach((x) => classes.add(x)); },
      remove(...c) { c.forEach((x) => classes.delete(x)); },
      toggle(c, force) {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
      },
      contains(c) { return classes.has(c); },
    },
    setAttribute() {},
    getAttribute() { return null; },
    addEventListener() {},
    removeEventListener() {},
    appendChild(c) { el.children.push(c); return c; },
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    closest() { return null; },
    focus() {},
    click() {},
    scrollIntoView() {},
    remove() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; },
  };
  return el;
}

const els = new Map<string, StubEl>();

export function installDomStub(): void {
  const g = globalThis as typeof globalThis & {
    window?: unknown;
    document?: { __taiexStub?: boolean };
    location?: unknown;
  };
  if (g.document && g.document.__taiexStub) return;
  const documentStub = {
    __taiexStub: true,
    body: makeEl("body"),
    documentElement: makeEl("html"),
    visibilityState: "visible",
    activeElement: null,
    getElementById(id: string) {
      if (!els.has(id)) els.set(id, makeEl(id));
      return els.get(id)!;
    },
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    createElement(tag: string) { return makeEl(tag); },
    addEventListener() {},
    removeEventListener() {},
  };
  const host = globalThis as unknown as Record<string, unknown>;
  host.document = documentStub;
  host.window = globalThis;
  host.location = { href: "local" };
  host.scrollTo = () => {};
  host.matchMedia = () => ({ matches: false, addEventListener() {} });
  host.getComputedStyle = () => ({ getPropertyValue: () => "" });
}

/* Install on import: sim.ts imports this module before the shared
   engine, whose top level wires DOM listeners, so the stub must
   already be in place when the engine module evaluates. */
installDomStub();
