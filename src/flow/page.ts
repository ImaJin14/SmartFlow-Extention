/**
 * The one function Flow runs inside a web page, injected on demand with chrome.scripting.
 * It is serialised and sent on its own, so it must be completely self-contained: no imports,
 * no helpers from outside its body, no outer variables. Everything it needs is defined inside.
 */

export interface PageElement {
  id: number;
  role: string;
  name: string;
  type?: string;
  value?: string;
  href?: string;
}

export interface PageSnapshot {
  url: string;
  title: string;
  text: string;
  truncated: boolean;
  elements: PageElement[];
  moreElements: number;
}

/** What an element is right now, read from the live page just before Flow acts on it. */
export interface PageElementInfo {
  tag: string;
  type: string;
  role: string;
  /** The element belongs to a form, so activating it may submit that form. */
  inForm: boolean;
  name: string;
  autocomplete: string;
  /** The text a person sees on the control. Visible text is preferred over hidden labels. */
  label: string;
  href: string;
  /** The field looks like it holds a password, payment detail, code or identity number. */
  secret: boolean;
}

export type PageRequest =
  | { op: 'snapshot'; maxText: number; maxElements: number }
  | { op: 'describe'; id: number }
  /** `expect` is the label the user approved; if the control now says something else, nothing happens. */
  | { op: 'click'; id: number; expect: string }
  | { op: 'type'; id: number; expect: string; text: string; submit: boolean }
  | { op: 'scroll'; direction: 'up' | 'down' | 'top' | 'bottom' };

export type PageReply =
  | { ok: true; snapshot?: PageSnapshot; element?: PageElementInfo; scroll?: { y: number; max: number } }
  | { ok: false; error: string };

export function pageOp(request: PageRequest): PageReply {
  type Registry = { next: number; map: Map<number, WeakRef<Element>> };
  const scope = globalThis as unknown as { __sff?: Registry };
  const registry = (scope.__sff ??= { next: 1, map: new Map() });

  const clean = (value: string | null | undefined, max = 80) => (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

  const SECRET =
    /pass(word|code|phrase)?|pwd|secret|otp|one.?time|2fa|mfa|cvv|cvc|csc|card.?(number|no|num)|cc.?(num|number|exp|csc)|iban|routing|account.?(number|no)|ssn|social.?security|passport|pin\b|(security|verification|auth\w*|sms|login).?code/i;

  /** Describes an element from what the page shows now, never from an earlier snapshot. */
  const describe = (el: Element): PageElementInfo => {
    const html = el as HTMLElement;
    const input = el as HTMLInputElement;
    const tag = el.tagName.toLowerCase();
    const type = tag === 'input' || tag === 'button' ? input.type || '' : '';
    // What the person can see comes first. A hidden aria-label is only used when there is no visible text.
    const label =
      clean(tag === 'input' && /^(submit|button|reset|image)$/.test(type) ? input.value || input.alt : html.innerText) ||
      clean(input.labels?.[0]?.textContent) ||
      clean(input.placeholder) ||
      clean(el.getAttribute('aria-label')) ||
      clean(el.getAttribute('title')) ||
      clean(el.querySelector('img')?.getAttribute('alt')) ||
      clean(el.getAttribute('name'));
    const name = `${el.getAttribute('name') ?? ''} ${el.id ?? ''}`.trim();
    const autocomplete = el.getAttribute('autocomplete') ?? '';
    const secret =
      type === 'password' ||
      /^(cc-|current-password|new-password|one-time-code)/i.test(autocomplete) ||
      SECRET.test(`${name} ${label} ${autocomplete} ${input.placeholder ?? ''}`);
    return {
      tag,
      type,
      role: el.getAttribute('role') ?? '',
      inForm: !!input.form || !!el.closest('form'),
      name,
      autocomplete,
      label,
      href: tag === 'a' ? (el as HTMLAnchorElement).href.slice(0, 300) : '',
      secret,
    };
  };

  const find = (id: number): Element | null => {
    const el = registry.map.get(id)?.deref();
    return el && el.isConnected ? el : null;
  };

  if (request.op === 'snapshot') {
    registry.map.clear();
    const selector =
      'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=textbox],[role=option],[contenteditable=""],[contenteditable=true]';
    const found: Element[] = [];
    const walk = (root: Document | ShadowRoot) => {
      for (const el of root.querySelectorAll(selector)) found.push(el);
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
    };
    walk(document);

    const elements: PageElement[] = [];
    let skipped = 0;
    for (const el of found) {
      const html = el as HTMLElement;
      const input = el as HTMLInputElement;
      const rect = html.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const style = getComputedStyle(html);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (input.disabled || input.type === 'hidden') continue;
      if (elements.length >= request.maxElements) {
        skipped += 1;
        continue;
      }
      const info = describe(el);
      const id = registry.next++;
      registry.map.set(id, new WeakRef(el));
      const entry: PageElement = { id, role: info.role || info.tag, name: info.label };
      if (info.type) entry.type = info.type;
      // What is typed into password, payment and code fields is never read.
      if ((info.tag === 'input' || info.tag === 'textarea' || info.tag === 'select') && !info.secret) {
        const value = info.type === 'checkbox' || info.type === 'radio' ? String(input.checked) : clean(input.value);
        if (value) entry.value = value;
      }
      if (info.href) entry.href = info.href.slice(0, 120);
      elements.push(entry);
    }
    const full = (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n').trim();
    return {
      ok: true,
      snapshot: {
        url: location.href.slice(0, 300),
        title: clean(document.title, 150),
        text: full.slice(0, request.maxText),
        truncated: full.length > request.maxText,
        elements,
        moreElements: skipped,
      },
    };
  }

  if (request.op === 'scroll') {
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const step = Math.round(innerHeight * 0.85);
    const target = request.direction === 'top' ? 0 : request.direction === 'bottom' ? max : scrollY + (request.direction === 'down' ? step : -step);
    scrollTo({ top: Math.min(max, Math.max(0, target)), behavior: 'instant' });
    return { ok: true, scroll: { y: Math.round(scrollY), max } };
  }

  const el = find(request.id) as HTMLElement | null;
  if (!el) return { ok: false, error: 'That element is no longer on the page. Read the page again.' };
  const info = describe(el);
  if (request.op === 'describe') return { ok: true, element: info };

  // The check and the action happen together here, so the control acted on is the one that was checked.
  if (info.label !== request.expect) {
    return { ok: false, error: 'That control changed after it was looked at. Read the page again before acting on it.' };
  }
  el.scrollIntoView({ block: 'center' });

  if (request.op === 'click') {
    el.click();
    return { ok: true };
  }

  if (info.secret) return { ok: false, error: 'Flow does not type into password, payment, code or identity fields.' };
  const field = el as HTMLInputElement | HTMLTextAreaElement;
  if (el.isContentEditable) {
    el.focus();
    document.execCommand('selectAll');
    document.execCommand('insertText', false, request.text);
  } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    el.focus();
    // Go through the native setter so frameworks that track input state notice the change.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, request.text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    return { ok: false, error: 'That element is not a text field.' };
  }
  if (request.submit) {
    const form = field.form;
    if (form) form.requestSubmit();
    else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
  }
  return { ok: true };
}
