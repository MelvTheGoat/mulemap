import { el } from "./dom";
import { focusMain, newPage, show } from "./page";

export function resultsPage() {
  newPage();
  show("Results", el("h1", {}, "Results"),
    el("p", { class: "lead" }, "The tests are still running. All results will be here soon, with the bad ones too."));
  focusMain();
}
