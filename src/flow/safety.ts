import type { PageElementInfo } from './page';
import type { Risk } from './types';

export type Decision = { level: 'allow' } | { level: 'confirm'; reason: string } | { level: 'block'; reason: string };

export type ElementInfo = PageElementInfo;

export interface SafetyContext {
  tool: string;
  risk: Risk;
  input: Record<string, unknown>;
  /** The page element a click or type targets, read from the live page. */
  element?: ElementInfo;
  confirmAll: boolean;
  /**
   * The conversation contains text from a web page. From then on the model may be following
   * instructions planted in that page, so actions that could leak or destroy something need a person's yes.
   */
  tainted: boolean;
  /** Tabs already closed in this request, so many small closures cannot add up unnoticed. */
  closedSoFar: number;
}

/** Wording on a control that usually means money moves, something is sent, or something is changed or removed. */
const CONSEQUENTIAL =
  /\b(pay|buy|purchas|order|checkout|check out|subscri|donat|transfer|send|submit|post|publish|share|tweet|reply|delet|remov|eras|trash|discard|cancel|unsubscri|confirm|accept|agree|allow|authori[sz]|approv|grant|sign|book|reserv|plac|apply|withdraw|deposit|install|upload|merg|deploy|log ?out)/i;

const MANY_TABS = 10;

/** A link that only takes you somewhere: the one kind of click that does not need asking about. */
function isPlainLink(element: ElementInfo): boolean {
  return element.tag === 'a' && /^https?:/i.test(element.href) && element.role !== 'button' && !CONSEQUENTIAL.test(element.label);
}

/**
 * Decides whether a tool call may run, needs the user's go-ahead, or is refused.
 *
 * Reading and looking are free. Anything that changes a web page needs a yes, apart from
 * following an ordinary link. Once a page has been read, so does anything that could carry
 * information out or throw something away, because the request may no longer be the user's own.
 */
export function classify(context: SafetyContext): Decision {
  const { tool, risk, input, element, confirmAll, tainted, closedSoFar } = context;

  if (tool === 'type_text') {
    if (!element) return { level: 'block', reason: 'That field could not be found. Read the page again.' };
    if (element.secret) {
      return { level: 'block', reason: 'Flow never types into password, payment, code or identity fields. Enter that yourself.' };
    }
    return { level: 'confirm', reason: input.submit === true ? 'This types into the page and submits the form.' : 'This types into the page.' };
  }

  if (tool === 'click_element') {
    if (!element) return { level: 'block', reason: 'That control could not be found. Read the page again.' };
    if (isPlainLink(element) && !confirmAll) return { level: 'allow' };
    const risky = CONSEQUENTIAL.test(element.label) || ((element.type === 'submit' || element.type === 'image') && element.inForm);
    return { level: 'confirm', reason: risky ? 'This may send, buy, delete or change something.' : 'This presses a control on the page.' };
  }

  if (tool === 'open_url' && tainted) {
    return { level: 'confirm', reason: 'Flow has read a web page in this conversation, so check this is an address you want opened.' };
  }
  if (tool === 'remember' && tainted) {
    return { level: 'confirm', reason: 'Flow has read a web page in this conversation, so check this is something you want kept.' };
  }

  if (tool === 'close_tabs') {
    const count = Array.isArray(input.tab_ids) ? input.tab_ids.length : 0;
    if (closedSoFar + count > MANY_TABS) return { level: 'confirm', reason: 'Anything unsaved in those tabs will be lost.' };
  }
  if ((tool === 'close_tabs' || tool === 'close_duplicate_tabs' || tool === 'delete_workspace') && tainted) {
    return { level: 'confirm', reason: 'Flow has read a web page in this conversation, so check this is what you asked for.' };
  }

  if (risk === 'irreversible') return { level: 'confirm', reason: 'This cannot be undone.' };
  if (risk === 'sensitive' && confirmAll) return { level: 'confirm', reason: 'You asked to approve every action.' };
  return { level: 'allow' };
}
