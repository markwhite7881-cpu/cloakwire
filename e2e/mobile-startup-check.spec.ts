import { expect, test, type Page } from "playwright/test";
import { openFixture } from "./fixtures";

async function sendStatus(page:Page, issue:string|null, run="run-a"){
  await page.evaluate(({issue,run})=>{
    const w=window as any;
    w.mobileStatus={...w.mobileStatus,run_id:run,startup_issue:issue};
    w.statusListener.onmessage(w.mobileStatus);
  },{issue,run});
}

test("mobile startup warnings stay quiet, dismiss with the session and leave the VPN connected",async({page},info)=>{
  test.skip(info.project.name!=="mobile");
  await openFixture(page,info,{mobileLifecycle:true,running:true,selectedFirst:true,tab:"home"});
  await expect.poll(()=>page.evaluate(()=>Boolean((window as any).statusListener))).toBe(true);
  const message=page.getByRole("status").filter({hasText:/DNS settings/});
  await sendStatus(page,null);
  await expect(message).toHaveCount(0);
  await sendStatus(page,"dns");
  await expect(message).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await message.getByRole("button",{name:"Close"}).click();
  await sendStatus(page,"dns");
  await expect(message).toHaveCount(0);
  await sendStatus(page,"tls_verification","run-b");
  await expect(page.getByText(/server certificate could not be verified/)).toBeVisible();
  await sendStatus(page,"endpoint_unreachable","run-c");
  await expect(page.getByText(/refused a connection/)).toBeVisible();
  await sendStatus(page,null,"run-d");
  await expect(page.getByText(/refused a connection/)).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Disconnect",exact:true})).toBeEnabled();
  expect(await page.evaluate(()=>(window as any).nativeCalls.filter((cmd:string)=>["plugin:vpn|start","plugin:vpn|stop","plugin:vpn|probe"].includes(cmd)))).toEqual([]);
});

test("Android keeps TCP and HTTPS distinct for two profiles at the same address",async({page},info)=>{
  test.skip(info.project.name!=="mobile");
  await openFixture(page,info,{mobileLifecycle:true,running:true,profileProbe:true,selectedFirst:true,tab:"home",fixturePingMs:2});
  const rows=page.locator(".atlas-server-entry");
  const first=rows.filter({hasText:"First"}).first(),second=rows.filter({hasText:"Second"}).first();
  await expect(first).toContainText("TCP2ms");
  await expect(second).toContainText("TCP2ms");
  await page.evaluate(()=>{
    const w=window as any;
    const id=JSON.parse(localStorage.getItem("singbox-client.manual-profiles.v2")!).records[0].id;
    w.mobileStatus={...w.mobileStatus,source:{profile_ref:{kind:"manual",id},source_revision:"a".repeat(64)},
      startup_sample:{latency_ms:171,checked_at:Date.now()}};
    w.statusListener.onmessage(w.mobileStatus);
  });
  await expect(first).toContainText("HTTPS171ms");
  await expect(page.locator(".atlas-server-trigger").first()).toContainText("HTTPS171ms");
  await expect(second).toContainText("TCP2ms");
  await second.getByTestId("profile-probe-button").click();
  await expect(second).toContainText("HTTPS25ms");
  await page.locator(".atlas-bottom-nav button").nth(1).click();
  await expect(first).toContainText("HTTPS171ms");
  await expect(second).toContainText("HTTPS25ms");
  await page.evaluate(()=>{
    const w=window as any;
    w.mobileStatus={...w.mobileStatus,state:"stopped",run_id:null};
    w.statusListener.onmessage(w.mobileStatus);
  });
  await expect(first).toContainText("TCP2ms");
  const calls=await page.evaluate(()=>(window as any).nativeCalls as string[]);
  expect(calls.filter(c=>c==="ping_endpoint")).toHaveLength(1);
  expect(calls.filter(c=>["plugin:vpn|start","plugin:vpn|stop"].includes(c))).toHaveLength(0);
});
