// Small helpers to build the page. Text is always added as text, never as HTML,
// so an account name that holds code can do nothing.
type Child = Node | string | null | undefined | false;

function fill(node: Element, attributes: Record<string, string>, children: Child[]) {
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  for (const child of children) if (child) node.append(child);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: Child[]) {
  const node = document.createElement(tag);
  fill(node, attributes, children);
  return node;
}

export function svg(tag: string, attributes: Record<string, string> = {}, ...children: Child[]) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  fill(node, attributes, children);
  return node;
}

/** For every box a visitor types in. Some browsers send typed text to their maker to check the spelling, or remember it. */
export const PRIVATE = { spellcheck: "false", autocomplete: "off", autocorrect: "off", autocapitalize: "off", writingsuggestions: "false" };

export const number = (n: number) => n.toLocaleString("en-GB");
export const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
