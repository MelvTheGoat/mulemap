import "@fontsource-variable/atkinson-hyperlegible-next";
import "./style.css";
import { accountPage, notePage } from "./account";
import { firstPage, open } from "./first";
import { howPage } from "./how";
import { listPage } from "./list";
import { el } from "./dom";
import { show } from "./page";
import { privacyPage } from "./privacy";
import { resultsPage } from "./results";
import { state } from "./state";

// The address holds only a place in the list, never an account name, so the browser's history stays clean.
function route() {
  const [, page, place] = location.hash.split("/");
  for (const link of document.querySelectorAll(".top nav a")) {
    if (link.getAttribute("href") === `#/${page}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (page === "how") return howPage();
  if (page === "results") return resultsPage();
  if (page === "privacy") return privacyPage();
  if (!state.summary || !page) return firstPage();
  const item = state.list[Number(place) - 1];
  if (page === "account" && item) void accountPage(item);
  else if (page === "note" && item) void notePage(item);
  else void listPage();
}

window.addEventListener("hashchange", () => { if (window.top === window) route(); });

// A file can be dropped anywhere on the first screen.
const target = document.documentElement;
window.addEventListener("dragover", (event) => { event.preventDefault(); target.classList.add("dragging"); });
window.addEventListener("dragleave", (event) => { if (!event.relatedTarget) target.classList.remove("dragging"); });
window.addEventListener("drop", (event) => {
  event.preventDefault(); // without this, the browser would leave the site and open the file
  target.classList.remove("dragging");
  const file = event.dataTransfer?.files[0];
  if (file && document.querySelector(".drop")) void open(file);
});

// Notes are never saved, so ask before a visitor loses them.
window.addEventListener("beforeunload", (event) => {
  if ([...state.marks.values()].some((m) => m.mark || m.note)) event.preventDefault();
});

// Another website could show MuleMap inside its own page and trick a visitor. So we only work in a tab of our own.
if (window.top === window) route();
else show("MuleMap", el("h1", {}, "Open MuleMap in its own tab"),
  el("p", {}, "This page is inside another website, so we stopped it to keep your file safe. "),
  el("p", {}, el("a", { href: location.origin + location.pathname, target: "_blank", rel: "noopener" }, "Open MuleMap")));
