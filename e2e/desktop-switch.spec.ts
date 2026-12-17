import { expect, test, type Page } from "playwright/test";
import { openFixture, records, settings, settingsKey } from "./fixtures";

test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop"));

const lastSelection = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("cloakwire.desktop.lastServer.v1")!));

async function choose(page: Page, row: RegExp, subscription = false) {
  const menu = page.locator(".atlas-popover");
  await page.locator(".atlas-server-trigger").click();
  if (subscription) await menu.getByRole("button", { name: /Provider A/ }).click();
  await menu.getByRole("button", { name: row }).click();
}

async function submitted(page: Page) {
  return page.evaluate(() => (window as any).nativeRequests
    .filter(({cmd}: any) => cmd === "start_managed_singbox").map(({args}: any) => args.input));
}

async function expectNoTeardown(page: Page) {
  expect(await page.evaluate(() => (window as any).nativeCalls
    .filter((cmd: string) => ["stop_singbox", "clear_system_proxy", "apply_system_proxy"].includes(cmd)))).toEqual([]);
}

for (const kind of ["manual", "subscription", "ready", "auto"] as const) {
  test(`rejected ${kind} switch leaves the accepted session and selection intact`, async ({page}, info) => {
    const sub = kind === "ready" || kind === "subscription";
    await openFixture(page, info, {running: true, selectedFirst: true, tab: "home",
      subscription: sub, subscriptionLink: kind === "subscription", startError: true});
    const picker = page.locator(".atlas-server-trigger");
    await expect(page.getByRole("button", {name: "Disconnect", exact: true})).toBeEnabled();
    await expect(picker).toContainText("First");
    const previous = await lastSelection(page);
    const previousSettings = await settings(page);
    const rows = {manual: /Second/, subscription: /Link server A/, ready: /Ready server A/, auto: /best latency/};
    await choose(page, rows[kind], sub);
    await expect.poll(() => submitted(page)).toHaveLength(1);
    await expect(picker).toBeEnabled();
    await expect(picker).toContainText("First");
    await expect(page.getByRole("button", {name: "Disconnect", exact: true})).toBeEnabled();
    await expect(page.getByRole("button", {name: "Reconnect now", exact: true})).toHaveCount(0);
    expect(await lastSelection(page)).toEqual(previous);
    expect(await settings(page)).toEqual(previousSettings);
    const [request] = await submitted(page);
    expect(request.expectedRunId).toBe("7");
    expect(request.selectAllSubscriptionLinks).toBe(kind === "auto");
    expect(request.settings.default_outbound).toBe(({manual: "Second", subscription: "Link server A", ready: null, auto: null})[kind]);
    if (kind === "manual") expect(request.manualProfileId).toBe((await records(page))[1].id);
    if (kind === "subscription") expect(request.subscriptionLinks).toEqual([{subscription_id: "sub-a", link_key: "link-0"}]);
    if (kind === "ready") expect(request.profile).toEqual({subscription_id: "sub-a", child_key: "child-0"});
    await expectNoTeardown(page);
  });
}

test("retry after rollback uses the restored run and saves the rejected target only after acceptance", async ({page}, info) => {
  await openFixture(page, info, {tab: "home", selectedFirst: true, health: "healthy", boundSource: true});
  await expect(page.getByRole("button", {name: "Disconnect", exact: true})).toBeEnabled();
  await page.evaluate(() => {
    const w = window as any, original = w.__TAURI_INTERNALS__.invoke;
    let reject = true;
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, args: unknown) => {
      const result = await original(cmd, args);
      if (cmd === "start_managed_singbox") {
        if (reject) {
          reject = false;
          w.fixtureRun = w.fixtureHealth.session.run_id = "9";
          throw {kind: "validation", message: "profile_check_invalid"};
        }
        w.statusOverride = result.status;
      }
      return result;
    };
  });
  const [first, second] = await records(page);
  await choose(page, /Second/);
  const retry = page.getByTestId("profile-error-actions").getByRole("button", {name: "Reconnect this server"});
  await expect(retry).toBeEnabled();
  await expect(page.locator(".atlas-server-trigger")).toContainText("First");
  await page.evaluate(() => {
    const w = window as any;
    w.fixtureHealth.session.network_generation = "network-b";
    w.fixtureHealth.session.effective_outbound_revision = "member-b";
    w.fixtureHealth.session.display_name = "Restored server A";
  });
  await expect(page.getByText("Restored server A", {exact: false}).first()).toBeVisible();
  await retry.click();
  await expect(page.locator(".atlas-server-trigger")).toContainText("Second");
  await expect.poll(() => lastSelection(page)).toEqual({kind: "profile", version: 2, key: "manual:" + second.id});
  expect((await settings(page)).default_outbound).toBe("Second");
  const calls = await submitted(page);
  expect(calls).toHaveLength(2);
  expect(calls.map((input: any) => input.expectedRunId)).toEqual(["7", "9"]);
  expect(calls[1].expectedSession).toMatchObject({
    network_generation: "network-b", effective_outbound_revision: "member-b",
  });
  for (const input of calls) expect(input).toMatchObject({
    expectedSession: {profile_ref: {kind: "manual", id: first.id}},
    manualProfileId: second.id, settings: {default_outbound: "Second"},
  });
  await expectNoTeardown(page);
});

test("old settings default verification on, and explicit opt-out survives reload and launch", async ({page}, info) => {
  await openFixture(page, info, {tab: "config", selectedFirst: true, customRouting: true});
  const toggle = page.getByRole("switch", {name: "Check the connection after starting"});
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect.poll(() => settings(page)).toMatchObject({verify_after_start: false});
  await page.evaluate(key => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({...saved, default_outbound: "Stale", tunnel_mode: "system_proxy"}));
  }, settingsKey);
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await page.getByRole("tab", {name: "Home"}).click();
  await page.getByRole("button", {name: "Connect", exact: true}).click();
  await expect.poll(() => submitted(page)).toHaveLength(1);
  expect((await submitted(page))[0]).toMatchObject({
    expectedIdle: true, settings: {default_outbound: "First", verify_after_start: false, tunnel_mode: "system_proxy"},
  });
  await expectNoTeardown(page);
});


test("rejected mode change retains the current mode and sends no separate proxy commands", async ({page}, info) => {
  await openFixture(page, info, {tab: "home", selectedFirst: true, running: true, startError: true});
  await expect(page.getByRole("button", {name: "Disconnect", exact: true})).toBeEnabled();
  const proxy = page.getByRole("button", {name: "Proxy", exact: true});
  await proxy.click();
  await expect.poll(() => submitted(page)).toHaveLength(1);
  await expect(proxy).toBeEnabled();
  await expect(proxy).toHaveAttribute("aria-pressed", "false");
  expect((await submitted(page))[0].settings.tunnel_mode).toBe("system_proxy");
  expect((await settings(page)).tunnel_mode).toBe("tun");
  await expectNoTeardown(page);
});

for (const held of ["profile_catalog_epoch", "start_managed_singbox"]) {
  test("tray disconnect supersedes a switch delayed at " + held, async ({page}, info) => {
    await openFixture(page, info, {tab: "home", selectedFirst: true, running: true});
    const disconnect = page.getByRole("button", {name: "Disconnect", exact: true});
    await expect(disconnect).toBeEnabled();
    const previous = await lastSelection(page);
    await page.evaluate(held => {
      const w = window as any, original = w.__TAURI_INTERNALS__.invoke;
      w.__TAURI_INTERNALS__.invoke = async (cmd: string, args: unknown) => {
        const result = await original(cmd, args);
        if (cmd === held) await new Promise<void>(resolve => { w.releaseSwitch = resolve; });
        if (cmd === "stop_singbox") return w.statusOverride = {status: "stopped", run_id: null};
        return result;
      };
    }, held);
    await choose(page, /Second/);
    await page.waitForFunction(() => !!(window as any).releaseSwitch);
    await expect(disconnect).toBeEnabled();
    await page.evaluate(() => (window as any).toggleTray());
    const connect = page.getByRole("button", {name: "Connect", exact: true});
    await expect(connect).toBeEnabled();
    await page.evaluate(() => (window as any).releaseSwitch());
    await expect(connect).toBeEnabled();
    await expect(page.locator(".atlas-server-trigger")).toContainText("First");
    expect(await lastSelection(page)).toEqual(previous);
    expect(await submitted(page)).toHaveLength(held === "profile_catalog_epoch" ? 0 : 1);
    expect(await page.evaluate(() => (window as any).nativeCalls.filter((cmd: string) => cmd === "stop_singbox"))).toHaveLength(1);
  });
}
