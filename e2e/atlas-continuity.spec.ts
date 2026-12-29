import { expect, test } from "playwright/test";
import { openFixture } from "./fixtures";

test("search uses localized countries and providers without changing the selected profile", async ({page}, info) => {
  const { mobile, verify } = await openFixture(page, info, {
    tab: "home", locale: "ru", subscription: true, selectedFirst: true,
    serverNames: ["First", "🇯🇵 Токио", "🇩🇪 Франкфурт"],
  });
  const trigger = page.locator(".atlas-server-trigger");
  const picker = page.locator(mobile ? ".atlas-sheet" : ".atlas-popover");
  const search = picker.getByRole("searchbox");
  await trigger.click();
  if (!mobile) await expect(search).toBeFocused();
  const group = picker.getByRole("button", {name: /Provider A/});
  if (!mobile) await expect(group).toHaveAttribute("aria-expanded", "false");
  await search.fill("provider a");
  await expect(picker.getByText("Ready server A", {exact:true})).toBeVisible();
  await search.fill("нет такого узла");
  await expect(picker.getByRole("status")).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveValue("");
  if (!mobile) await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toContainText("First");
  await search.fill("  ГЕРМАНИЯ ");
  const hit = picker.locator("button.atlas-pick-row:visible");
  await expect(hit).toHaveCount(1);
  await expect(hit).toContainText("Франкфурт");
  await hit.click();
  await expect(picker).not.toBeVisible();
  await expect(trigger).toContainText("Франкфурт");
  await expect(trigger).toBeFocused();
  await expect(page.locator(".atlas-recent button").first()).toContainText("Франкфурт");
  await trigger.click();
  await expect(search).toHaveValue("");
  await search.press("Escape");
  await expect(picker).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await verify();
});

test("first run offers a single import action before an empty connection", async ({page}, info) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("fixture-seeded","1");
    localStorage.setItem("singbox.tab","home");
    localStorage.setItem("singbox.mobile.tab","home");
  });
  const {verify} = await openFixture(page, info);
  await expect(page.locator(".atlas-power")).toBeDisabled();
  await page.locator(".atlas-add-first").click();
  await expect(page.getByRole("dialog").locator("textarea")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await verify();
});

test("idle globe respects changes to reduced motion without restarting a session", async ({page}, info) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  const {verify} = await openFixture(page, info, { tab:"home", selectedFirst:true });
  const globe = page.locator(".atlas-scene canvas");
  await expect(globe).toHaveAttribute("data-center", /,/);
  const center = await globe.getAttribute("data-center");
  await page.evaluate(() => new Promise<void>(resolve => {
    let frames = 0;
    const tick = () => { if (++frames === 12) resolve(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }));
  expect(await globe.getAttribute("data-center")).toBe(center);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await expect.poll(() => globe.getAttribute("data-center")).not.toBe(center);
  await verify();
});

test("desktop keyboard focus follows the highlighted tab", async ({page}, info) => {
  test.skip(info.project.name !== "desktop");
  const {verify} = await openFixture(page, info, {tab:"home"});
  const tabs = page.getByRole("tab");
  await page.setViewportSize({width:800, height:650});
  const rail = page.locator(".atlas-nav");
  expect(await rail.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await tabs.first().focus();
  for (const [key, index] of [["ArrowDown",1], ["End",4], ["ArrowRight",0], ["ArrowUp",4], ["Home",0]] as const) {
    await page.keyboard.press(key);
    await expect(tabs.nth(index)).toBeFocused();
    await expect(tabs.nth(index)).toHaveAttribute("aria-selected","true");
    await expect(page.locator(".atlas-nav-surface")).toHaveCount(1);
  }
  await verify();
});

test("Android shows three recent choices in one row and keeps Russian options legible", async ({page}, info) => {
  test.skip(info.project.name !== "mobile");
  const { verify } = await openFixture(page, info, {
    tab:"servers", locale:"ru", selectedFirst:true, fixturePingMs:38,
    serverNames:["First","🇸🇪 Стокгольм","🇳🇱 Амстердам"],
  });
  for (const city of ["Стокгольм","Амстердам"])
    await page.locator("button.atlas-pick-row").filter({hasText:city}).click();
  const nav = page.locator(".atlas-bottom-nav button");
  await nav.first().click();
  const rows = page.locator(".atlas-recent button");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("38ms");
  for (const width of [320,360,390,412]) {
    await page.setViewportSize({width,height:800});
    const cards = await rows.evaluateAll(buttons => buttons.map(b=>b.getBoundingClientRect()));
    expect(cards.every(rect=>rect.x>=0 && rect.right<=width && rect.y===cards[0].y)).toBe(true);
  }
  await nav.last().click();
  await expect(page.locator("#atlas-android-appearance .atlas-pref-trigger")).toHaveCount(3);
  // Measure the final layout once the incoming panel has finished translating.
  await page.locator("[data-atlas-page]").evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)).then(() => undefined));
  for (const width of [320,360,390,412]) {
    await page.setViewportSize({width,height:800});
    const overflow = await page.locator(".atlas-pref-trigger span:not(.atlas-color-sample)").evaluateAll(labels =>
      labels.filter(label=>label.scrollWidth>label.clientWidth+1).map(label=>label.textContent));
    expect(overflow).toEqual([]);
    expect(await page.locator("main").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await verify();
});
