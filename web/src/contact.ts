// The contact form. It has a page of its own, so that the page that opens a visitor's file never needs to talk to another website.
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./style.css";
import { el } from "./dom";

const ADDRESS = "https://api.web3forms.com/submit";
const key = document.querySelector<HTMLMetaElement>('meta[name="form-key"]')!.content;
const form = document.querySelector<HTMLFormElement>("#contact")!;
const problem = document.querySelector<HTMLElement>("#problem")!;
const button = form.querySelector("button")!;
let warned = false;

// Never show a form that sends nothing.
if (!key) form.replaceWith(el("p", {}, "This form is not ready yet. Until then, please ",
  el("a", { href: "https://github.com/MelvTheGoat/mulemap/blob/main/SECURITY.md" }, "report it on GitHub"), "."));

function say(text: string, field?: string) {
  problem.textContent = text;
  problem.hidden = false;
  if (field) form.querySelector<HTMLElement>(`#${field}`)!.focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  problem.hidden = true;
  const given = new FormData(form);
  const read = (name: string) => String(given.get(name) ?? "").trim();
  const [name, company, email, message] = ["name", "company", "email", "message"].map(read) as [string, string, string, string];
  if (!name) return say("Write your name.", "name");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("This email address does not look right. Fix it, or leave it empty.", "email");
  if (message.length < 10) return say("Tell us a little more about the problem.", "message");
  if (!warned && /\d(?:[ -]?\d){8,}/.test(message)) {
    warned = true;
    return say("Your message has a long number in it. If it is a real account number, take it out. If not, press Send again.", "message");
  }

  button.disabled = true;
  button.textContent = "Sending";
  try {
    const answer = await fetch(ADDRESS, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ access_key: key, subject: "MuleMap: a problem was reported", from_name: "MuleMap", name,
        company: company || "Not given", ...(email && { email }), message, botcheck: given.get("botcheck") === "on" }),
    });
    const result = await answer.json().catch(() => ({})) as { success?: boolean };
    if (!answer.ok || !result.success) throw new Error(`The form service said ${answer.status}`);
    const done = el("div", { role: "status", tabindex: "-1" }, el("h2", {}, "Thank you. Your message was sent."),
      el("p", {}, email ? "One person looks after MuleMap, so an answer may take some days." : "You did not give an email address, so we cannot answer, but we will read it."));
    form.replaceWith(done);
    done.focus();
  } catch (error) {
    console.error(error);
    say("Your message was not sent. Check your internet and try again. What you wrote is still here.");
    button.disabled = false;
    button.textContent = "Send";
  }
});
