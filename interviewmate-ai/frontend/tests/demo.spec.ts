import { test, expect } from "@playwright/test";
test("responsive preview", async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByText("Try Sample Interview")).toBeVisible();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: "test-results/home-" + width + ".png" });
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByLabel("Next question").click();
    await expect(page.getByText(/slow landing page/)).toBeVisible();
  }
});
test("daily challenge opens its project prompt and returns to the sample", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Practice this challenge" }).click();
  const preview = page.locator("#preview");
  await expect(preview.getByRole("heading")).toHaveText(
    /Introduce one project/,
  );
  await preview.getByLabel("Demo transcript").fill("My project");
  await preview.getByLabel("Next question").click();
  await expect(preview.getByText("Question 1 of 5")).toBeVisible();
  await expect(preview.getByLabel("Demo transcript")).toHaveValue("");
});

test("studio theme persists across reloads", async ({ page }) => {
  await page.goto("/");
  for (const theme of ["coffee", "midnight", "sage"]) {
    await page.getByLabel("Studio theme").selectOption(theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByLabel("Studio theme")).toHaveValue(theme);
  }
});

test("fresh local fixture through report and sharing", async ({
  page,
  request,
}) => {
  test.skip(process.env.RUN_LOCAL_FLOW !== "true", "Uses a fresh demo wallet");
  const user = await request.get("http://127.0.0.1:8000/api/me", {
    headers: { Authorization: "Bearer demo-1" },
  });
  expect((await user.json()).wallet.balance).toBe(200);
  await page.setViewportSize({ width: 390, height: 844 });
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto("/dashboard");
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Skip for now");
  await page.getByText("Start new interview").click();
  for (let n = 0; n < 6; n++) await click("Continue");
  await page.getByRole("checkbox").check();
  await page.getByText(/Start Interview —/).click();
  await click("Continue to interview");
  await click("Confirm & Start");
  for (let n = 1; n <= 5; n++) {
    await expect(page.getByText("Question " + n + " of 5")).toBeVisible({
      timeout: 12000,
    });
    await page
      .getByLabel("Live transcript")
      .fill(
        "I would check the evidence and compare two possible explanations.",
      );
    if (n === 1) {
      await expect(page.getByText("Draft saved")).toBeVisible();
      await page.reload();
      await expect(page.getByLabel("Live transcript")).toHaveValue(/evidence/);
    }
    await click("Submit answer");
  }
  await expect(page.getByText("Very Good")).toBeVisible({ timeout: 15000 });
  await click("Share report");
  const url = await page.locator("output").innerText();
  const download = page.waitForEvent("download");
  await click("Download PDF report");
  expect((await download).suggestedFilename()).toContain(
    "AI_Smart_Interviewer",
  );
  await page.goto(url);
  await expect(page.getByText("Very Good")).toBeVisible();
  await expect(page.getByText("Download PDF report")).toHaveCount(0);
});
