import { el } from "./dom";
import { focusMain, newPage, show } from "./page";

const h2 = (text: string) => el("h2", {}, text);
const p = (text: string) => el("p", {}, text);
const list = (...items: string[]) => el("ul", {}, ...items.map((i) => el("li", {}, i)));

export function howPage() {
  newPage();
  show("How it works", el("div", { class: "text" },
    el("h1", {}, "How it works"),
    el("p", { class: "lead" }, "MuleMap follows the money through each account and looks for accounts that mostly pass it along."),

    h2("How dirty money moves"),
    p("People who hide stolen money often work in three steps. First they put it into the banking system. Then they move it through many accounts, so it is hard to follow. Last, they spend it so that it looks clean."),
    p("Mule accounts do the middle step. Two shapes are common. In a fan-in, many accounts pay one account. In a fan-out, one account pays many. A mule often does both, one after the other."),

    h2("Following the money"),
    p("Payments mix inside an account. Say you get 100 from Ada and 50 from Bola, then send 120 to Chidi. Nobody can say whose money Chidi got."),
    p("So we treat the account like a queue. The oldest money that came in is the first to go out. Chidi got all of Ada's 100 and 20 of Bola's 50. The last 30 is still there."),
    p("This lets us say two things: how much of the money that came in went out again, and how fast. If an account sends more than we saw come in, we count the extra as its own money. We never add up different currencies."),

    h2("Three ways to look"),
    el("h3", {}, "1. Rules"),
    p("We look for six known signs. They give points, and an account needs 7 to be listed:"),
    list("Money in and out fast: at least half of the money that came in left within 48 hours, and most money it sent had just come in. Up to 10 points.",
      "Money that comes back after going through two or three other accounts. 7 points.",
      "8 or more senders within 72 hours. 3 points.", "8 or more receivers within 72 hours. 3 points.",
      "3 or more amounts just under a reporting limit within 7 days. 3 points.",
      "No activity for 30 days, then 5 or more transfers in 7 days. 3 points."),
    el("h3", {}, "2. Learned normal"),
    p("We learn how accounts in your file usually behave, and how each account behaves on its other days. Then we ask how rare each account is. If only 1 in 200 accounts passes on money like this one, that is worth a look. This uses no fraud labels, so it can find things that no rule describes."),
    el("h3", {}, "3. A trained model"),
    p("This is a program that learned from made-up bank data in which the laundering is marked. It asks many small yes-or-no questions about each transfer and adds up the answers. What matters most to it is whether the two accounts ever dealt with each other before."),
    p("It is only a second opinion. It learned from made-up data, and we cannot check how right it is on your file. So it never changes the order of the list, and we do not show a chance of fraud."),

    h2("Your file stays with you"),
    p("There is no server. The page brings a small database called DuckDB into your browser, and all the work happens there. The page also tells your browser to block every request to any other website. A test checks this each time we change the code."),
    p("Nothing is saved. When you close the tab, the file, your marks and your notes are gone."),
    p("GitHub hosts the page. Like any web host, it can see that someone opened the page. It cannot see your file."),

    h2("Where MuleMap fails"),
    list("It lists innocent accounts. A savings group and a payment agent really do pass money on fast. Look at the results page to see how often.",
      "It cannot see what an account held before your file starts, or what it did at another bank.",
      "If old savings sit in an account, new money waits behind them in our queue. Fast money can then look slow.",
      "If your file has dates but no times, speed is a rough guess.",
      "If money comes in as one currency and goes out as another, we do not connect the two.",
      "A mule who waits longer than 48 hours, or uses each account only once, is hard to spot."),

    h2("What a free tool cannot give you"),
    list("Tests on real bank data. Banks do not publish it, so our results come from made-up data. Real life will be harder.",
      "A web address of our own. This is a free page on GitHub.",
      "A paid service. GitHub Pages is not for selling a service, so MuleMap would have to move if it ever became one."),
    el("p", {}, "All the code is free to read ", el("a", { href: "https://github.com/MelvTheGoat/mulemap" }, "on GitHub"), ".")));
  focusMain();
}
