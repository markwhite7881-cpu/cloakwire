import { expect, test } from "playwright/test";
import { openFixture } from "./fixtures";

test("tab motion restores the list position without issuing connection commands", async ({ page }, info) => {
  const { mobile, verify } = await openFixture(page, info, { tab: "servers", selectedFirst: true,
    serverNames: Array.from({length: 55}, (_, i) => "Route " + i) });
  const nav = mobile ? page.locator(".atlas-bottom-nav button") : page.getByRole("tab");
  const main = page.locator("main");
  await expect(main.locator(".atlas-heading")).toBeVisible();
  const top = await main.evaluate(el => { el.scrollTop = 480; return el.scrollTop; });
  expect(top).toBeGreaterThan(100);
  const requests = () => page.evaluate(() => (window as any).nativeRequests.filter((r: {cmd: string}) =>
    /^(start_managed_singbox|start_singbox|start_singbox_with_config|stop_singbox|plugin:vpn\|(start|stop))$/.test(r.cmd)).length);
  const count = await requests();
  const beforeLeave = await main.evaluate(el => el.scrollTop);
  await nav.first().click();
  await expect(page.locator(".atlas-power")).toBeVisible();
  await nav.nth(1).click();
  await expect.poll(() => main.evaluate(el => el.scrollTop)).toBe(beforeLeave);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => page.locator("[data-atlas-page]").evaluate(el =>
    el.getAnimations().filter(a => a.playState === "running").length)).toBe(0);
  expect(await requests()).toBe(count);
  await verify();
});

test("an accent selected during a pending reveal keeps the chosen theme", async ({page}, info) => {
  const {verify} = await openFixture(page, info, {tab:info.project.name === "mobile" ? "settings" : "config",theme:"light"});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.evaluate(() => {
    Object.defineProperty(document,"startViewTransition",{configurable:true,value:(draw:()=>void)=>{
      let finish!:()=>void;
      const finished=new Promise<void>(resolve => finish=resolve);
      (window as any).finishPalette=()=>{draw();finish();};
      return {finished,ready:Promise.resolve(),skipTransition:()=>{},updateCallbackDone:finished};
    }});
  });
  await page.getByRole("combobox",{name:"Theme Mode"}).click();
  await page.getByRole("option",{name:/^OLED/}).click();
  await page.getByRole("combobox",{name:"Accent Color"}).click();
  await page.getByRole("option",{name:"Coral",exact:true}).click();
  await page.evaluate(()=>(window as any).finishPalette());
  await expect(page.locator("html")).toHaveClass(/oled/);
  await expect(page.locator("html")).toHaveAttribute("data-accent","coral");
  await verify();
});

test("restoring an existing session keeps the hood without repeating the seam particles", async ({page},info) => {
  await page.addInitScript(() => {
    const animate=Element.prototype.animate;
    (window as any).seamBursts=0;
    Element.prototype.animate=function(...args) {
      if (this.matches(".atlas-seam-sparks circle")) (window as any).seamBursts++;
      return animate.apply(this,args);
    };
  });
  const {verify}=await openFixture(page,info,{tab:"home",running:true,selectedFirst:true});
  await expect(page.locator(".atlas-hood-stage")).toHaveAttribute("data-hood","on");
  expect(await page.evaluate(()=>(window as any).seamBursts)).toBe(0);
  await verify();
});

test("large server list frame sample", async ({ page }, info) => {
  const { verify } = await openFixture(page, info, { tab: "servers", selectedFirst: true, running: true,
    serverNames: Array.from({length: 80}, (_, i) => "Frame " + i) });
  const main = page.locator("main");
  await expect(main.locator(".atlas-heading")).toBeVisible();
  const p95 = await main.evaluate(el => new Promise<number>(resolve => {
    let previous = 0;
    const frames: number[] = [];
    function step(now: number) {
      if (previous) frames.push(now - previous);
      previous = now;
      el.scrollTop += 5;
      if (frames.length < 45) requestAnimationFrame(step);
      else resolve(frames.sort((a,b) => a-b)[Math.floor(frames.length*.95)]);
    }
    requestAnimationFrame(step);
  }));
  console.log(info.project.name, "list p95 frame (ms)", p95.toFixed(1));
  await verify();
});
