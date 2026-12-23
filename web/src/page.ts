// Puts a page on the screen.
const main = document.querySelector("main")!;
let current = 0; // goes up each time a page is shown, so a slow old page cannot replace a new one

export const newPage = () => ++current;
export const isCurrent = (page: number) => page === current;

// The title goes into the browser's history, so it must never hold an account name or a file name.
export function show(title: string, ...nodes: (Node | string | false | undefined)[]) {
  document.title = title === "MuleMap" ? title : `${title} | MuleMap`;
  main.replaceChildren(...nodes.filter((n): n is Node | string => !!n));
  window.scrollTo(0, 0);
}
export const focusMain = () => main.focus({ preventScroll: true });
