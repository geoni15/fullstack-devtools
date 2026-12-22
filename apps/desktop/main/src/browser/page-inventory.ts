import {
  FLOW_INTERACTION_EVENTS,
  type FlowElementKind,
  type FlowInteractionEvent,
  type HandlerProfile,
} from '@bdt/protocol';
import { asRecord, cleanString } from '../guards';
import { HANDLER_PROFILE_HELPER_SOURCE, parseHandlerProfile } from './handler-profile';

const ELEMENT_KINDS: readonly FlowElementKind[] = [
  'structure',
  'asset',
  'button',
  'link',
  'input',
  'select',
  'textarea',
  'form',
  'details',
  'summary',
  'contenteditable',
  'interactive',
  'page',
];

const EVENT_NAMES = new Set<string>(FLOW_INTERACTION_EVENTS);

const HANDLER_SOURCES = new Set(['inline', 'react', 'vue', 'dom']);

export interface PageElementRef {
  key: string;
  pageUrl: string;
  selector: string;
  kind: FlowElementKind;
  tag: string;
  text: string | null;
  role: string | null;
  ariaLabel: string | null;
  inputType: string | null;
  name: string | null;
  href: string | null;
  formAction: string | null;
  formMethod: string | null;
  formKey: string | null;
  formSelector: string | null;
  disabled: boolean;
  visible: boolean;
}

export interface PageHandlerHint {
  event: FlowInteractionEvent;
  name: string | null;
  source: string;
  profile: HandlerProfile | null;
}

export interface PageControl extends PageElementRef {
  handlers: PageHandlerHint[];
}

export interface PageTextNode {
  nodeIndex: number;
  startOffset: number;
  endOffset: number;
  text: string;
}

export interface PageTextSnapshot {
  rawText: string;
  textNodes: PageTextNode[];
}

/*
 * Runs in the page's main world so React/Vue expandos are visible. The same
 * path/hash helpers run in the isolated inspector world for event signals, so
 * both sides produce identical keys for the same element.
 */
export const PAGE_DOM_HELPERS_SOURCE = String.raw`
  const __bdtPage = (() => {
${HANDLER_PROFILE_HELPER_SOURCE}
    const INTERACTIVE_ROLES = new Set([
      'button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem',
      'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'spinbutton',
      'textbox', 'searchbox', 'combobox', 'treeitem',
    ]);
    const HANDLER_PROPS = [
      'onclick', 'ondblclick', 'oncontextmenu', 'onsubmit', 'oninput', 'onchange',
      'onfocus', 'onblur', 'onkeydown', 'onmouseenter', 'onmouseover', 'onscroll',
    ];
    const STRUCTURE_TAGS = new Set([
      'html', 'head', 'body', 'main', 'nav', 'header', 'footer', 'section', 'article',
      'aside', 'div',
    ]);
    const pathCache = new WeakMap();
    const childIndexCache = new WeakMap();
    /*
     * Contar hermanos del mismo tag para cada nodo es cuadrático en listas anchas.
     * Se indexa cada padre una sola vez por inventario.
     */
    const indexOfType = (node) => {
      let parent = null;
      try {
        parent = node.parentNode;
      } catch (error) {
        void error;
        parent = null;
      }
      if (!parent) return 1;
      let map = childIndexCache.get(parent);
      if (map === undefined) {
        map = new Map();
        const counts = new Map();
        let kids = [];
        try {
          kids = parent.children ? Array.from(parent.children) : [];
        } catch (error) {
          void error;
          kids = [];
        }
        for (let index = 0; index < kids.length; index += 1) {
          const kid = kids[index];
          const tag = kid.tagName;
          const count = (counts.get(tag) ?? 0) + 1;
          counts.set(tag, count);
          map.set(kid, count);
        }
        childIndexCache.set(parent, map);
      }
      const cached = map.get(node);
      if (cached !== undefined) return cached;
      let index = 1;
      let sibling = node.previousElementSibling;
      while (sibling) {
        if (sibling.tagName === node.tagName) index += 1;
        sibling = sibling.previousElementSibling;
      }
      return index;
    };
    const EVENT_MAP = {
      click: 'click',
      dblclick: 'dblclick',
      doubleclick: 'dblclick',
      contextmenu: 'contextmenu',
      submit: 'submit',
      input: 'input',
      change: 'change',
      focus: 'focus',
      focusin: 'focus',
      blur: 'blur',
      focusout: 'blur',
      keydown: 'keydown',
      mouseenter: 'hover',
      mouseover: 'hover',
      pointerenter: 'hover',
      pointerover: 'hover',
      scroll: 'scroll',
    };
    const CONTROL_KEYS = new Set([
      'Enter', 'Tab', 'Escape', 'Backspace', 'Delete', 'Insert', ' ',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'Home', 'End', 'PageUp', 'PageDown',
      'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
    ]);

    const clean = (value, max) => {
      if (value === null || value === undefined) return null;
      const text = String(value).replace(/\s+/g, ' ').trim();
      return text === '' ? null : text.slice(0, max);
    };
    const attr = (node, name) => {
      try {
        const value = node.getAttribute(name);
        return typeof value === 'string' ? value : null;
      } catch (error) {
        void error;
        return null;
      }
    };
    const tagOf = (node) =>
      typeof node.tagName === 'string' ? node.tagName.toLowerCase() : 'node';
    const pageUrl = () => {
      try {
        return location.origin + location.pathname + location.search;
      } catch (error) {
        void error;
        return 'page';
      }
    };
    const hash = (value) => {
      let state = 0x811c9dc5;
      for (let index = 0; index < value.length; index += 1) {
        state ^= value.charCodeAt(index);
        state = Math.imul(state, 0x01000193);
      }
      return (state >>> 0).toString(16).padStart(8, '0');
    };
    const pathOf = (node) => {
      if (!node) return '';
      if (node.nodeType === 9) return 'document';
      if (node.nodeType !== 1) return '';
      const cached = pathCache.get(node);
      if (cached !== undefined) return cached;
      const parts = [];
      const seen = new Set();
      let current = node;
      while (current && current.nodeType === 1 && !seen.has(current)) {
        seen.add(current);
        const tag = tagOf(current);
        let part = tag;
        let id = '';
        try {
          id = typeof current.id === 'string' ? current.id : '';
        } catch (error) {
          void error;
          id = '';
        }
        if (id !== '') part += '#' + id.slice(0, 80);
        part += ':nth-of-type(' + indexOfType(current) + ')';
        parts.unshift(part);
        const parent = current.parentElement;
        if (parent) {
          current = parent;
          continue;
        }
        let root = null;
        try {
          root = current.getRootNode ? current.getRootNode() : null;
        } catch (error) {
          void error;
          root = null;
        }
        const host = root && root.host ? root.host : null;
        if (host) {
          parts[0] = 'shadow>' + parts[0];
          current = host;
          continue;
        }
        break;
      }
      const result = parts.join('>');
      pathCache.set(node, result);
      return result;
    };
    const keyFor = (node) => {
      const selector = pathOf(node);
      if (selector === '') return '';
      return hash(pageUrl() + String.fromCharCode(0) + selector);
    };
    const isEditable = (node) => {
      try {
        if (node.isContentEditable === true) return true;
        const value = node.getAttribute('contenteditable');
        return value === '' || value === 'true' || value === 'plaintext-only';
      } catch (error) {
        void error;
        return false;
      }
    };
    const kindOf = (node) => {
      if (node.nodeType === 9) return 'page';
      const tag = tagOf(node);
      if (tag === 'form') return 'form';
      if (tag === 'button') return 'button';
      if (tag === 'a' || tag === 'area') return 'link';
      if (tag === 'input') return 'input';
      if (tag === 'select') return 'select';
      if (tag === 'textarea') return 'textarea';
      if (tag === 'details') return 'details';
      if (tag === 'summary') return 'summary';
      if (isEditable(node)) return 'contenteditable';
      return 'interactive';
    };
    const labelOf = (node, tag) => {
      const aria = clean(attr(node, 'aria-label'), 120);
      if (tag === 'form') {
        if (aria) return aria;
        const name = clean(attr(node, 'name'), 80);
        if (name) return name;
        const id = clean(attr(node, 'id'), 80);
        return id ? 'formulario #' + id : 'formulario';
      }
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        if (aria) return aria;
        const type = clean(attr(node, 'type'), 24);
        if (tag === 'input' && (type === 'submit' || type === 'reset' || type === 'button')) {
          const value = clean(node.value, 120);
          if (value) return value;
        }
        const placeholder = clean(attr(node, 'placeholder'), 120);
        if (placeholder) return placeholder;
        const name = clean(attr(node, 'name'), 80);
        if (name) return name;
        return type ? tag + ' ' + type : tag;
      }
      let text = '';
      try {
        const raw = typeof node.innerText === 'string' ? node.innerText : node.textContent;
        if (typeof raw === 'string') text = raw.replace(/\s+/g, ' ').trim();
      } catch (error) {
        void error;
        text = '';
      }
      if (text !== '') return text.slice(0, 120);
      if (aria) return aria;
      const title = clean(attr(node, 'title'), 120);
      if (title) return title;
      const name = clean(attr(node, 'name'), 80);
      return name ?? tag;
    };
    const formOf = (node) => {
      try {
        if (tagOf(node) === 'form') return node;
        if (node.form) return node.form;
        if (node.closest) return node.closest('form');
      } catch (error) {
        void error;
      }
      return null;
    };
    const hrefOf = (node) => {
      const tag = tagOf(node);
      if (tag !== 'a' && tag !== 'area') return null;
      let raw = '';
      try {
        raw = typeof node.href === 'string' ? node.href : '';
      } catch (error) {
        void error;
        raw = '';
      }
      if (raw === '') raw = attr(node, 'href') ?? '';
      if (raw === '' || raw === '#' || raw.indexOf('javascript:') === 0) return null;
      try {
        const url = new URL(raw, pageUrl());
        if (url.protocol === 'http:' || url.protocol === 'https:') {
          return clean(url.origin + url.pathname, 300);
        }
      } catch (error) {
        void error;
      }
      return clean(raw, 300);
    };
    const actionOf = (node, form) => {
      let raw = attr(node, 'formaction') ?? '';
      if (raw === '' && form) raw = attr(form, 'action') ?? '';
      if (raw === '' || raw.indexOf('javascript:') === 0) return null;
      try {
        const url = new URL(raw, pageUrl());
        if (url.protocol === 'http:' || url.protocol === 'https:') {
          return clean(url.origin + url.pathname, 300);
        }
      } catch (error) {
        void error;
      }
      return clean(raw, 300);
    };
    const methodOf = (node, form) => {
      let raw = attr(node, 'formmethod') ?? '';
      if (raw === '' && form) {
        try {
          raw = typeof form.method === 'string' ? form.method : attr(form, 'method') ?? '';
        } catch (error) {
          void error;
          raw = '';
        }
      }
      const method = (raw === '' ? 'get' : raw).toUpperCase();
      if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
        return method;
      }
      return 'GET';
    };
    const interactive = (node) => {
      if (!node || node.nodeType !== 1) return false;
      const tag = tagOf(node);
      if (
        tag === 'button' ||
        tag === 'input' ||
        tag === 'select' ||
        tag === 'textarea' ||
        tag === 'form' ||
        tag === 'details' ||
        tag === 'summary'
      ) {
        return true;
      }
      if (tag === 'a' || tag === 'area') return attr(node, 'href') !== null;
      if (isEditable(node)) return true;
      const role = (attr(node, 'role') ?? '').toLowerCase();
      return INTERACTIVE_ROLES.has(role);
    };
    const closestInteractive = (start) => {
      let node = start;
      const seen = new Set();
      while (node && node.nodeType === 1 && !seen.has(node)) {
        seen.add(node);
        if (interactive(node)) return node;
        const parent = node.parentElement;
        if (parent) {
          node = parent;
          continue;
        }
        let root = null;
        try {
          root = node.getRootNode ? node.getRootNode() : null;
        } catch (error) {
          void error;
          root = null;
        }
        node = root && root.host ? root.host : null;
      }
      return null;
    };
    const visibleOf = (node) => {
      try {
        if (node.hidden === true) return false;
        const rect = node.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const style = getComputedStyle(node);
        return style.visibility !== 'hidden' && style.display !== 'none';
      } catch (error) {
        void error;
        return true;
      }
    };
    const refOf = (node) => {
      if (!node) return null;
      if (node.nodeType === 9) {
        return {
          key: keyFor(node),
          pageUrl: pageUrl(),
          selector: 'document',
          kind: 'page',
          tag: 'document',
          text: clean(document.title, 120),
          role: null,
          ariaLabel: null,
          inputType: null,
          name: null,
          href: null,
          formAction: null,
          formMethod: null,
          formKey: null,
          formSelector: null,
          disabled: false,
          visible: true,
        };
      }
      if (node.nodeType !== 1) return null;
      const tag = tagOf(node);
      const selector = pathOf(node);
      if (selector === '') return null;
      const form = formOf(node);
      const formKey = form ? keyFor(form) : null;
      const disabled = (() => {
        try {
          return node.disabled === true || attr(node, 'aria-disabled') === 'true';
        } catch (error) {
          void error;
          return false;
        }
      })();
      return {
        key: keyFor(node),
        pageUrl: pageUrl(),
        selector,
        kind: kindOf(node),
        tag,
        text: labelOf(node, tag),
        role: clean(attr(node, 'role'), 64),
        ariaLabel: clean(attr(node, 'aria-label'), 128),
        inputType: clean(attr(node, 'type'), 32),
        name: clean(attr(node, 'name'), 80),
        href: hrefOf(node),
        formAction: actionOf(node, form),
        formMethod: form === null ? null : methodOf(node, form),
        formKey,
        formSelector: form ? pathOf(form) : null,
        disabled,
        visible: visibleOf(node),
      };
    };
    const eventFor = (raw) => {
      if (typeof raw !== 'string' || raw === '') return null;
      let name = raw;
      const dot = name.indexOf('.');
      if (dot !== -1) name = name.slice(0, dot);
      if (name.indexOf('on') === 0 && name.length > 2) name = name.slice(2);
      return EVENT_MAP[name.toLowerCase()] ?? null;
    };
    const addHandler = (list, event, fn, source) => {
      if (event === null || typeof fn !== 'function') return;
      const info = profileOfHandler(fn);
      const name = info.name === null ? null : info.name.slice(0, 128);
      const signature = info.profile ? info.profile.signature : null;
      const id = event + '|' + source + '|' + (name ?? signature ?? '');
      if (list.some((item) => item.id === id)) return;
      list.push({ id, event, name, source, profile: info.profile });
    };
    const collectProps = (list, props, source) => {
      if (!props || typeof props !== 'object') return;
      let keys = [];
      try {
        keys = Object.keys(props);
      } catch (error) {
        void error;
        return;
      }
      for (const key of keys) {
        const event = eventFor(key);
        if (event === null) continue;
        let value = null;
        try {
          value = props[key];
        } catch (error) {
          void error;
          value = null;
        }
        addHandler(list, event, value, source);
      }
    };
    const handlersOf = (node, deep) => {
      const list = [];
      let attributes = null;
      try {
        attributes = node.attributes ?? null;
      } catch (error) {
        void error;
        attributes = null;
      }
      if (attributes !== null) {
        for (let index = 0; index < attributes.length; index += 1) {
          const attribute = attributes.item(index);
          if (attribute === null) continue;
          const name = String(attribute.name).toLowerCase();
          if (name.indexOf('on') !== 0) continue;
          const event = eventFor(name);
          if (event === null) continue;
          let fn = null;
          try {
            fn = node[name] ?? attribute.value;
          } catch (error) {
            void error;
            fn = null;
          }
          addHandler(list, event, fn, 'inline');
        }
      }
      let own = [];
      try {
        own = Object.keys(node);
      } catch (error) {
        void error;
        own = [];
      }
      for (const key of own) {
        if (key.indexOf('__reactProps$') === 0 || key.indexOf('__reactEventHandlers$') === 0) {
          try {
            collectProps(list, node[key], 'react');
          } catch (error) {
            void error;
          }
          continue;
        }
        if (key === '_vei') {
          try {
            const invokers = node[key] ?? {};
            for (const entryKey of Object.keys(invokers)) {
              const event = eventFor(entryKey);
              const entry = invokers[entryKey];
              const fn =
                typeof entry === 'function'
                  ? entry
                  : entry && typeof entry.value === 'function'
                    ? entry.value
                    : null;
              addHandler(list, event, fn, 'vue');
            }
          } catch (error) {
            void error;
          }
          continue;
        }
        if (!deep) continue;
        if (key.indexOf('__reactFiber$') === 0 || key.indexOf('__reactInternalInstance$') === 0) {
          let fiber = null;
          try {
            fiber = node[key];
          } catch (error) {
            void error;
            fiber = null;
          }
          for (let depth = 0; fiber && depth < 24; depth += 1) {
            let props = null;
            try {
              props = fiber.memoizedProps || fiber.pendingProps;
            } catch (error) {
              void error;
              props = null;
            }
            collectProps(list, props, 'react');
            try {
              fiber = fiber.return;
            } catch (error) {
              void error;
              fiber = null;
            }
          }
          continue;
        }
        if (key === '__vueParentComponent') {
          let component = null;
          try {
            component = node[key];
          } catch (error) {
            void error;
            component = null;
          }
          for (let depth = 0; component && depth < 24; depth += 1) {
            let props = null;
            try {
              props = component.props || (component.vnode && component.vnode.props);
            } catch (error) {
              void error;
              props = null;
            }
            collectProps(list, props, 'vue');
            try {
              component = component.parent;
            } catch (error) {
              void error;
              component = null;
            }
          }
        }
      }
      for (const property of HANDLER_PROPS) {
        let fn = null;
        try {
          fn = node[property];
        } catch (error) {
          void error;
          fn = null;
        }
        addHandler(list, eventFor(property), fn, 'dom');
      }
      return list;
    };
    const absoluteOf = (raw, max) => {
      if (typeof raw !== 'string' || raw === '') return null;
      if (raw.indexOf('javascript:') === 0) return null;
      try {
        const url = new URL(raw, pageUrl());
        if (url.protocol === 'http:' || url.protocol === 'https:') {
          return clean(url.origin + url.pathname, max);
        }
      } catch (error) {
        void error;
      }
      return clean(raw, max);
    };
    const linkHrefOf = (node) => absoluteOf(attr(node, 'href') ?? '', 500);
    const srcOf = (node) => absoluteOf(attr(node, 'src') ?? '', 500);
    const fileNameOf = (raw) => {
      if (typeof raw !== 'string' || raw === '') return '';
      try {
        const url = new URL(raw, pageUrl());
        const parts = url.pathname.split('/');
        const last = parts[parts.length - 1];
        return last ? last.slice(0, 80) : url.hostname.slice(0, 80);
      } catch (error) {
        void error;
        return raw.slice(0, 80);
      }
    };
    const structureLabelOf = (node) => {
      const tag = tagOf(node);
      let label = tag;
      try {
        const id = typeof node.id === 'string' ? node.id : '';
        if (id !== '') label += '#' + id.slice(0, 60);
      } catch (error) {
        void error;
      }
      if (label === tag) {
        try {
          const classes = node.classList ? Array.from(node.classList) : [];
          const first = classes.find((name) => typeof name === 'string' && name !== '');
          if (first) label += '.' + first.slice(0, 40);
        } catch (error) {
          void error;
        }
      }
      return label.slice(0, 90);
    };
    const structureRefOf = (node) => {
      const base = refOf(node);
      if (base === null) return null;
      return {
        ...base,
        kind: 'structure',
        text: structureLabelOf(node),
        href: null,
        formAction: null,
        formMethod: null,
        formKey: null,
        formSelector: null,
      };
    };
    const assetRefOf = (node) => {
      if (!node || node.nodeType !== 1) return null;
      const tag = tagOf(node);
      if (tag !== 'link' && tag !== 'style' && tag !== 'script') return null;
      const selector = pathOf(node);
      if (selector === '') return null;
      let label = '';
      let href = null;
      let role = null;
      const type = clean(attr(node, 'type'), 32);
      if (tag === 'link') {
        const rel = (attr(node, 'rel') ?? '').toLowerCase().split(/\s+/);
        if (!rel.includes('stylesheet')) return null;
        href = linkHrefOf(node);
        label = href ? fileNameOf(href) : 'hoja de estilos';
        role = 'stylesheet';
      } else if (tag === 'style') {
        label = 'style en línea';
        role = 'style';
      } else {
        href = srcOf(node);
        label = href ? fileNameOf(href) : 'script en línea';
        role = (type ?? 'script').toLowerCase();
        if (role === 'module') label += ' (módulo)';
      }
      return {
        key: keyFor(node),
        pageUrl: pageUrl(),
        selector,
        kind: 'asset',
        tag,
        text: label.slice(0, 120),
        role,
        ariaLabel: null,
        inputType: type,
        name: null,
        href,
        formAction: null,
        formMethod: null,
        formKey: null,
        formSelector: null,
        disabled: false,
        visible: visibleOf(node),
      };
    };
    /*
     * Los offsets son UTF-16 reales de cada Text, igual que Range y las APIs DOM.
     * No se derivan de jsonPath ni de una versión normalizada del texto.
     */
    const textNodeRecordsOf = (node) => {
      if (!node) return [];
      const records = [];
      try {
        const walker = document.createTreeWalker(node, 4);
        let current = walker.nextNode();
        let nodeIndex = 0;
        while (current !== null) {
          const text = typeof current.data === 'string' ? current.data : '';
          records.push({
            nodeIndex,
            node: current,
            startOffset: 0,
            endOffset: text.length,
            text,
          });
          nodeIndex += 1;
          current = walker.nextNode();
        }
      } catch (error) {
        void error;
      }
      return records;
    };
    const textSnapshotOf = (node) => {
      const records = textNodeRecordsOf(node);
      let rawText = '';
      const textNodes = [];
      for (const record of records) {
        rawText += record.text;
        textNodes.push({
          nodeIndex: record.nodeIndex,
          startOffset: record.startOffset,
          endOffset: record.endOffset,
          text: record.text,
        });
      }
      return { rawText, textNodes };
    };
    const isStructureNode = (node) =>
      Boolean(node) && node.nodeType === 1 && STRUCTURE_TAGS.has(tagOf(node));
    const isControlKey = (key) => CONTROL_KEYS.has(key);

    return {
      pageUrl,
      pathOf,
      keyFor,
      kindOf,
      refOf,
      interactive,
      closestInteractive,
      handlersOf,
      structureRefOf,
      assetRefOf,
      textNodeRecordsOf,
      textSnapshotOf,
      isStructureNode,
      isControlKey,
    };
  })();
`;

export const INVENTORY_SCRIPT = String.raw`
(async () => {
  try {
${PAGE_DOM_HELPERS_SOURCE}
    /*
     * El inventario toca todos los elementos de la página. Se reparte en tandas
     * de ~8 ms para que un DOM grande no congele la página al interactuar.
     */
    const sliceYield = (() => {
      if (typeof MessageChannel !== 'function') {
        return function () {
          return new Promise(function (resolve) {
            setTimeout(resolve, 0);
          });
        };
      }
      const channel = new MessageChannel();
      const pending = [];
      channel.port1.onmessage = function () {
        const resolve = pending.shift();
        if (resolve !== undefined) resolve();
      };
      return function () {
        return new Promise(function (resolve) {
          pending.push(resolve);
          channel.port2.postMessage(0);
        });
      };
    })();
    const SLICE_MS = 8;
    let sliceStart = Date.now();
    const breathe = async () => {
      if (Date.now() - sliceStart < SLICE_MS) return;
      await sliceYield();
      sliceStart = Date.now();
    };
    const results = [];
    const seen = new Set();
    const controlKeys = new Set();
    const structureKeys = new Set();
    const assetKeys = new Set();
    const addRef = (ref, handlers) => {
      if (!ref || ref.key === '') return;
      results.push({ ...ref, handlers: handlers ?? [] });
    };
    const addStructure = (node) => {
      const key = __bdtPage.keyFor(node);
      if (key === '' || controlKeys.has(key) || structureKeys.has(key)) return;
      structureKeys.add(key);
      addRef(__bdtPage.structureRefOf(node));
    };
    const addAncestors = (node) => {
      let current = node ? node.parentElement : null;
      let guard = 0;
      while (current && guard < 500) {
        guard += 1;
        if (__bdtPage.isStructureNode(current)) addStructure(current);
        const parent = current.parentElement;
        if (parent) {
          current = parent;
          continue;
        }
        let root = null;
        try {
          root = current.getRootNode ? current.getRootNode() : null;
        } catch (error) {
          void error;
          root = null;
        }
        current = root && root.host ? root.host : null;
      }
    };
    const documentRef = __bdtPage.refOf(document);
    if (documentRef !== null && documentRef.key !== '') {
      results.push({ ...documentRef, handlers: [] });
    }
    const visit = async (root) => {
      let nodes = [];
      try {
        nodes = Array.from(root.querySelectorAll('*'));
      } catch (error) {
        void error;
        nodes = [];
      }
      let ticks = 0;
      for (const node of nodes) {
        if ((++ticks & 255) === 0) await breathe();
        if (seen.has(node)) continue;
        seen.add(node);
        try {
          const asset = __bdtPage.assetRefOf(node);
          if (asset !== null) {
            if (!assetKeys.has(asset.key)) {
              assetKeys.add(asset.key);
              addRef(asset);
            }
            addAncestors(node);
          }
          const deep = __bdtPage.interactive(node);
          const handlers = __bdtPage.handlersOf(node, deep);
          if (!deep && handlers.length === 0) continue;
          const ref = __bdtPage.refOf(node);
          if (!ref || ref.key === '') continue;
          if (!controlKeys.has(ref.key)) {
            controlKeys.add(ref.key);
            addRef(ref, handlers);
          }
          addAncestors(node);
        } catch (error) {
          void error;
        }
        try {
          if (node.shadowRoot) await visit(node.shadowRoot);
        } catch (error) {
          void error;
        }
      }
    };
    await visit(document);
    for (const node of [document.documentElement, document.head, document.body]) {
      if (node) addStructure(node);
    }
    return results.filter((item) => item.kind !== 'structure' || !controlKeys.has(item.key));
  } catch (error) {
    return [];
  }
})()
`;

function bool(value: unknown): boolean {
  return value === true;
}

export function isFlowInteractionEvent(value: unknown): value is FlowInteractionEvent {
  return typeof value === 'string' && EVENT_NAMES.has(value);
}

export function parseTextSnapshot(value: unknown): PageTextSnapshot | null {
  const raw = asRecord(value);
  if (raw === null || typeof raw.rawText !== 'string' || !Array.isArray(raw.textNodes)) {
    return null;
  }
  const textNodes: PageTextNode[] = [];
  const seen = new Set<number>();
  for (const item of raw.textNodes) {
    const entry = asRecord(item);
    if (entry === null || typeof entry.text !== 'string') return null;
    const nodeIndex = entry.nodeIndex;
    const startOffset = entry.startOffset;
    const endOffset = entry.endOffset;
    if (
      typeof nodeIndex !== 'number' ||
      !Number.isSafeInteger(nodeIndex) ||
      nodeIndex < 0 ||
      seen.has(nodeIndex) ||
      startOffset !== 0 ||
      typeof endOffset !== 'number' ||
      !Number.isSafeInteger(endOffset) ||
      endOffset !== entry.text.length
    ) {
      return null;
    }
    seen.add(nodeIndex);
    textNodes.push({ nodeIndex, startOffset, endOffset, text: entry.text });
  }
  textNodes.sort((left, right) => left.nodeIndex - right.nodeIndex);
  for (let index = 0; index < textNodes.length; index += 1) {
    if (textNodes[index]?.nodeIndex !== index) return null;
  }
  if (textNodes.map((entry) => entry.text).join('') !== raw.rawText) return null;
  return { rawText: raw.rawText, textNodes };
}

export function parseElementRef(value: unknown): PageElementRef | null {
  const raw = asRecord(value);
  if (raw === null) return null;
  const key = cleanString(raw.key, 40);
  const selector = cleanString(raw.selector, 1000);
  const tag = cleanString(raw.tag, 40);
  if (key === null || !/^[0-9a-f]{6,40}$/i.test(key)) return null;
  if (selector === null || tag === null) return null;
  const kind =
    typeof raw.kind === 'string' && (ELEMENT_KINDS as readonly string[]).includes(raw.kind)
      ? (raw.kind as FlowElementKind)
      : 'interactive';
  return {
    key,
    pageUrl: cleanString(raw.pageUrl, 1000) ?? '',
    selector,
    kind,
    tag: tag.toLowerCase(),
    text: cleanString(raw.text, 160),
    role: cleanString(raw.role, 64),
    ariaLabel: cleanString(raw.ariaLabel, 128),
    inputType: cleanString(raw.inputType, 32),
    name: cleanString(raw.name, 80),
    href: cleanString(raw.href, 500),
    formAction: cleanString(raw.formAction, 500),
    formMethod: cleanString(raw.formMethod, 16)?.toUpperCase() ?? null,
    formKey: cleanString(raw.formKey, 40),
    formSelector: cleanString(raw.formSelector, 1000),
    disabled: bool(raw.disabled),
    visible: raw.visible !== false,
  };
}

function parseHandlerHint(value: unknown): PageHandlerHint | null {
  const raw = asRecord(value);
  if (raw === null) return null;
  if (!isFlowInteractionEvent(raw.event)) return null;
  const source = typeof raw.source === 'string' ? raw.source : '';
  if (!HANDLER_SOURCES.has(source)) return null;
  return {
    event: raw.event,
    name: cleanString(raw.name, 128),
    source,
    profile: parseHandlerProfile(raw.profile),
  };
}

export function parseInventory(value: unknown): PageControl[] {
  if (!Array.isArray(value)) return [];
  const controls = new Map<string, PageControl>();
  for (const item of value) {
    const ref = parseElementRef(item);
    if (ref === null) continue;
    const raw = asRecord(item);
    const handlers: PageHandlerHint[] = [];
    const seen = new Set<string>();
    for (const entry of Array.isArray(raw?.handlers) ? raw.handlers : []) {
      const hint = parseHandlerHint(entry);
      if (hint === null) continue;
      const id = `${hint.event}|${hint.source}|${hint.name ?? hint.profile?.signature ?? ''}`;
      if (seen.has(id)) continue;
      seen.add(id);
      handlers.push(hint);
    }
    controls.set(ref.key, { ...ref, handlers });
  }
  return [...controls.values()];
}
