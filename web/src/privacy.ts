// What happens to a visitor's file, how to check it, and what we cannot protect them from.
import { el } from "./dom";
import { focusMain, newPage, show } from "./page";

const REPO = "https://github.com/MelvTheGoat/mulemap";
const h2 = (text: string) => el("h2", {}, text);
const p = (...parts: (string | Node)[]) => el("p", {}, ...parts);
const link = (text: string, href: string) => el("a", { href }, text);
const list = (tag: "ul" | "ol", ...items: (string | [string, string])[]) =>
  el(tag, {}, ...items.map((i) => (typeof i === "string" ? el("li", {}, i) : el("li", {}, el("strong", {}, i[0]), ` ${i[1]}`))));

export function privacyPage() {
  newPage();
  show("Privacy", el("div", { class: "text" },
    el("h1", {}, "Your file stays with you"),
    el("p", { class: "lead" }, "You do not send us your file. There is nowhere to send it, because MuleMap has no server and no database of its own."),

    h2("What happens to your file"),
    list("ol",
      "The page loads its tools into your browser.",
      "You pick a file. Your browser opens it on your own computer, the way a spreadsheet program does.",
      "All the work happens in that one tab.",
      "You close the tab, or press Clear this file. The file, the list, your marks and your notes are gone. We cannot bring them back, because we never had them."),

    h2("Do not take our word for it"),
    p("You can check this in three ways:"),
    list("ul",
      ["Turn off your internet.", "Open MuleMap and wait until it says that the tools are loaded. Then turn off your internet and add your file. It still works, because it never needed to send anything. To be extra sure, close the tab before you turn the internet back on."],
      ["Watch what the page asks for.", "On a computer, press F12 and open the Network tab. Then add a file. You will not see your file going anywhere."],
      ["Read the code.", "All of it is public. So is the test that uses a file and fails if one request goes to another website. It runs before every new version goes live."]),
    p(link("See the code", REPO), " or ", link("read the privacy test", `${REPO}/blob/main/web/tests/privacy.spec.ts`), "."),

    h2("What we do to protect you"),
    list("ul",
      ["Other websites are blocked.", "The page tells your browser to refuse any request to another website, even if a bug tried to make one."],
      ["Nobody is watching.", "There are no ads, no visitor counters, no cookies, and no fonts or code from other companies."],
      ["Nothing is saved.", "We do not store anything in your browser. Account names never go into the page's address or title, so they do not end up in your history."],
      ["We ask your browser not to pass it on.", "Some browsers send text away to check spelling or to translate a page. This page tells them not to."],
      ["A bad file cannot do harm.", "Names in your file are only ever shown as text, so code hidden in a name does not run. In the list you download, text that Excel could run as a formula is made harmless."]),

    h2("What we cannot protect you from"),
    list("ul",
      ["GitHub sees your visit.", "It hosts this page, and it records the internet address (IP address) of each visitor for security. It does not get your file."],
      ["Browser add-ons.", "An add-on that can read every page can read this one too. For private work, use a private window, where add-ons are usually off."],
      ["A computer that is not safe.", "If the computer has a virus, or other people use it, they may see what you see."],
      ["Files you save.", "The list you download and the case note you print hold real names. Keep them as carefully as the file itself."],
      ["Copies of this site.", "The code is free, so anyone can put up a copy and change it. Check that the address starts with melvthegoat.github.io/mulemap."]),

    h2("Before you use a file from work"),
    p("Check that your company lets you open customer data in a tool like this. MuleMap is a free project. It has not been checked by an outside security company."),
    p("You can also take the names out first. MuleMap does not need them. Give each account a code, such as A1 and A2, and always use the same code for the same account. The list will be the same."),

    h2("Found a problem?"),
    p("Email ", link("mlvyn.t@gmail.com", "mailto:mlvyn.t@gmail.com?subject=MuleMap"), ". Say what happened and which browser you use. Never include real names, account numbers or files.")));
  focusMain();
}
