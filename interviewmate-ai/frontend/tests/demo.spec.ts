import { test, expect } from "@playwright/test";

test("device check keeps distinct voices when the browser repeats a URI", async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on("pageerror", (error) => console.error(error.message));
  page.on("console", (message) => {
    if (message.text().includes("same key")) warnings.push(message.text());
  });
  await page.addInitScript(() => {
    const name = "Microsoft David - English (United States)";
    const voice = { name, voiceURI: name, lang: "en-US", localService: true };
    Object.defineProperty(speechSynthesis, "getVoices", {
      value: () => [voice, { ...voice }, { ...voice, lang: "en-GB" }],
    });
    localStorage.voice ??= name;
    sessionStorage.setup = JSON.stringify({
      request_id: "voice-test",
      language: "English",
    });
  });
  const { createServer } = await import("vite");
  const server = await createServer({
    configFile: false,
    envDir: false,
    server: { host: "127.0.0.1", port: 0 },
    define: {
      "process.env": JSON.stringify({
        NEXT_PUBLIC_LOCAL_DEMO: "true",
        NEXT_PUBLIC_API_URL: "/api",
      }),
    },
    plugins: [
      {
        name: "device-test",
        resolveId(id) {
          if (id === "/device-test.js") return id;
        },
        load(id) {
          if (id === "/device-test.js")
            return `
          import React from "react";
          import {createRoot} from "react-dom/client";
          import {Device} from "/features/Room.tsx";
          createRoot(document.querySelector("#root")).render(
            React.createElement(Device, {u: {wallet: {available: 200}, interview_cost: 50}})
          );
        `;
        },
      },
    ],
  });
  await server.listen();
  try {
    const url = server.resolvedUrls!.local[0] + "device-test";
    await page.route(url, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<script>window.process = {env: {NODE_ENV: "development"}}</script><main id="root"></main><script type="module" src="/device-test.js"></script>',
      }),
    );
    await page.goto(url);
    const picker = page.getByLabel("Playback voice");
    await expect(picker.locator("option")).toHaveCount(3, { timeout: 20000 });
    await expect(picker.locator("option:checked")).toContainText("en-US");
    await picker.selectOption({
      label: "Microsoft David - English (United States) · en-GB",
    });
    await page.evaluate(() =>
      speechSynthesis.dispatchEvent(new Event("voiceschanged")),
    );
    await page.reload();
    await expect(picker.locator("option:checked")).toContainText("en-GB");
    expect(warnings).toEqual([]);
  } finally {
    await server.close();
  }
});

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
