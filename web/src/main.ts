import "@fontsource-variable/atkinson-hyperlegible-next";
import "./style.css";
import { accountPage, notePage } from "./account";
import { firstPage, open } from "./first";
import { howPage } from "./how";
import { listPage } from "./list";
import { resultsPage } from "./results";
import { state } from "./state";

// The address holds only a place in the list, never an account name, so the browser's history stays clean.
function route() {
  const [, page, place] = location.hash.split("/");
  if (page === "how") return howPage();
  if (page === "results") return resultsPage();
  if (!state.summary || !page) return firstPage();
  const item = state.list[Number(place) - 1];
  if (page === "account" && item) void accountPage(item);
  else if (page === "note" && item) void notePage(item);
  else void listPage();
}

window.addEventListener("hashchange", route);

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
route();
