// The contact form. No real message is sent: the test answers in place of the form service.
import { expect, test, type Page } from "@playwright/test";

const SITE = "http://localhost:4173";
const SERVICE = "https://api.web3forms.com/submit";

async function openForm(page: Page, status = 200) {
  const sent: any[] = [];
  await page.route(SERVICE, (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status, json: { success: status === 200 }, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
  });
  // A test key, so these tests never use the real one.
  await page.route(`${SITE}/contact.html`, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replace(/(name="form-key" content=")[^"]*/, "$1test-key") });
  });
  await page.goto(`${SITE}/contact.html`);
  return sent;
}

test("a visitor can report a problem", async ({ page }) => {
  const sent = await openForm(page);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("alert")).toHaveText("Write your name.");
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("Your company").fill("Small Bank");
  await page.getByLabel("Your email").fill("ada@");
  await page.getByLabel("What went wrong?").fill("My file did not open.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("alert")).toContainText("does not look right");
  await page.getByLabel("Your email").fill("ada@example.com");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Your message was sent")).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ name: "Ada", company: "Small Bank", email: "ada@example.com", message: "My file did not open.", botcheck: false, access_key: "test-key" });
});

test("a long number is questioned before it is sent", async ({ page }) => {
  const sent = await openForm(page);
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("What went wrong?").fill("Account 0123456789 is not on the list.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("alert")).toContainText("take it out");
  expect(sent).toHaveLength(0);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Your message was sent")).toBeVisible();
});

test("if sending fails, the visitor is told and keeps the words", async ({ page }) => {
  await openForm(page, 500);
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("What went wrong?").fill("My file did not open.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("alert")).toContainText("was not sent");
  await expect(page.getByLabel("What went wrong?")).toHaveValue("My file did not open.");
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
});

test("only the contact page may talk to the form service, and it takes no files", async ({ page }) => {
  const send = (address: string) => new Promise<string>((done) => {
    addEventListener("securitypolicyviolation", () => done("blocked"));
    fetch(address, { method: "POST", mode: "no-cors" }).then(() => done("sent"), () => setTimeout(() => done("failed"), 500));
  });
  await openForm(page);
  expect(await page.evaluate(send, SERVICE)).toBe("sent");
  expect(await page.evaluate(send, "http://localhost:5173")).toBe("blocked");
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.goto(SITE);
  expect(await page.evaluate(send, SERVICE)).toBe("blocked");
});

test("the form fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openForm(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});
