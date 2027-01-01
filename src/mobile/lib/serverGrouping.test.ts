import assert from "node:assert/strict";
import { test } from "vitest";
import { buildGroupedServerProfiles, profilesForConnection } from "./serverGrouping.ts";
import { DEFAULT_SETTINGS } from "../../lib/defaults.ts";
import type { Outbound, Subscription } from "../../lib/types.ts";

function profile(tag: string, server: string, port = 443): Outbound {
  return {
    protocol: "vless",
    tag,
    server,
    port,
    uuid: "test-uuid",
    transport: { kind: "tcp" },
    tls: {
      enabled: true,
      alpn: [],
      allow_insecure: false,
    },
  };
}

function subscription(id: string, name: string): Subscription {
  return {
    id,
    name,
    url: "",
    intervalMinutes: 60,
    lastFetchedAt: null,
    lastCount: 0,
    lastError: null,
    lastErrorKind: null,
    kind: "link_list",
    engine: null,
    activeChildKey: null,
    children: [],
  };
}

test("keeps manual first and groups subscription results in subscription order", () => {
  const result = buildGroupedServerProfiles(
    [profile("manual", "manual.example")],
    [subscription("sub-a", "Alpha"), subscription("sub-b", "Beta")],
    {
      "sub-a": { outbounds: [profile("alpha", "alpha.example")] },
      "sub-b": { outbounds: [profile("beta", "beta.example")] },
    },
  );

  assert.deepEqual(
    result.profiles.map((p) => (p.protocol === "unsupported" ? "unsupported" : p.tag)),
    ["manual", "alpha", "beta"],
  );
  assert.deepEqual(result.groups.map((g) => [g.id, g.label, g.entries.map((e) => e.profileIndex)]), [
    ["manual", "Manual", [0]],
    ["subscription:sub-a", "Alpha", [1]],
    ["subscription:sub-b", "Beta", [2]],
  ]);
});

test("a pinned subscription server is isolated from unrelated invalid links, even across groups", () => {
  const broken = profile("Invalid", "bad.example");
  if (broken.protocol !== "vless") throw Error("invalid fixture");
  broken.tls.fingerprint = "invalid-test-fingerprint";
  const picked = profile("Picked", "picked.example");
  const { profiles } = buildGroupedServerProfiles(
    [profile("Manual", "manual.example")], [subscription("sub", "Provider")],
    { sub: { outbounds: [broken, picked] } },
  );
  assert.deepEqual(profilesForConnection(profiles, 2, DEFAULT_SETTINGS.routing), [picked]);
  // Selecting the bad entry itself must still validate it, never substitute the good one.
  assert.deepEqual(profilesForConnection(profiles, 1, DEFAULT_SETTINGS.routing), [broken]);
  assert.equal(profiles.length, 3);
});

test("auto selection and auto routing retain the candidate pool", () => {
  const a = profile("First", "a.example"), b = profile("Second", "b.example");
  const routing = DEFAULT_SETTINGS.routing;
  assert.deepEqual(profilesForConnection([a, b], -1, routing), [a, b]);
  assert.deepEqual(profilesForConnection([a, b], 1, { ...routing, final_outbound: "auto" }), [b, a]);
  assert.deepEqual(profilesForConnection([a, b], 1, { ...routing, rules: [
    { id: "r", enabled: true, matchers: { domain: ["test.example"] }, action: { kind: "route", outbound: "auto" } },
  ] }), [b, a]);
});

test("include each enabled routing target while leaving unused profiles out of preflight", () => {
  const a = profile("Pinned", "a.example"), b = profile("Rule", "b.example");
  const c = profile("Off", "c.example"), d = profile("Final", "d.example");
  const routing = { ...DEFAULT_SETTINGS.routing, final_outbound: "Final", rules: [
    { id: "work", enabled: true, matchers: { domain: ["work.example"] }, action: { kind: "route" as const, outbound: "Rule" } },
    { id: "off", enabled: false, matchers: { domain: ["off.example"] }, action: { kind: "route" as const, outbound: "Off" } },
  ] };
  assert.deepEqual(profilesForConnection([b, c, d, a], 3, routing), [a, b, d]);
});

test("built-in routing names do not pull in a different server using the same label", () => {
  const picked = profile("Pinned", "pinned.example");
  const profiles = [picked, profile("proxy", "p.example"), profile("direct", "d.example")];
  assert.deepEqual(profilesForConnection(profiles, 0, DEFAULT_SETTINGS.routing), [picked]);
  const direct = { ...DEFAULT_SETTINGS.routing, final_outbound: "direct" };
  assert.deepEqual(profilesForConnection(profiles, 0, direct), [picked]);
});

test("maps Home group entries back to the flat selection profile list", () => {
  const result = buildGroupedServerProfiles(
    [profile("Manual server", "manual.example")],
    [subscription("sub-work", "Work")],
    { "sub-work": { outbounds: [profile("Subscription server", "work.example")] } },
  );

  assert.deepEqual(
    result.groups.flatMap((group) =>
      group.entries.map((entry) => {
        const profile = result.profiles[entry.profileIndex];
        return profile?.protocol === "unsupported" ? undefined : profile?.tag;
      }),
    ),
    ["Manual server", "Subscription server"],
  );
  assert.deepEqual(result.groups.map((group) => group.label), ["Manual", "Work"]);
});


test("deduplicates endpoints and disambiguates repeated tags while preserving flat indices", () => {
  const result = buildGroupedServerProfiles(
    [profile("Shared", "same.example"), profile("Shared", "manual-2.example")],
    [subscription("sub-a", "Provider")],
    { "sub-a": { outbounds: [profile("Shared", "manual-2.example"), profile("Shared", "sub.example")] } },
  );

  assert.equal(result.profiles.length, 3);
  assert.deepEqual(
    result.profiles.map((p) => (p.protocol === "unsupported" ? "unsupported" : p.tag)),
    ["Shared", "Shared @manual-2.example:443", "Shared @sub.example:443"],
  );
  assert.deepEqual(result.groups.map((g) => g.entries.map((e) => e.profileIndex)), [[0, 1], [2]]);
});

test("keeps empty subscription groups and uses a safe fallback label", () => {
  const result = buildGroupedServerProfiles([], [subscription("empty", "   ")], {});

  assert.deepEqual(result.profiles, []);
  assert.deepEqual(result.groups, [
    {
      id: "manual",
      label: "Manual",
      kind: "manual",
      entries: [],
    },
    {
      id: "subscription:empty",
      label: "Subscription",
      kind: "subscription",
      subscriptionId: "empty",
      entries: [],
    },
  ]);
});

test("keeps unsupported entries in their owning group without endpoint assumptions", () => {
  const unsupported: Outbound = {
    protocol: "unsupported",
    raw: "not-a-link",
    reason: "unsupported",
  };
  const result = buildGroupedServerProfiles([unsupported], [], {});

  assert.equal(result.profiles[0], unsupported);
  assert.deepEqual(result.groups[0]?.entries.map((e) => e.profileIndex), [0]);
});

test("manual IDs retain two users at the same endpoint and give each row its owner", () => {
  const first = profile("Same", "same.example");
  const second = { ...profile("Same", "same.example"), uuid: "other-user" } as Outbound;
  const result = buildGroupedServerProfiles([first, second], [], {}, ["manual-1", "manual-2"]);
  assert.equal(result.profiles.length, 2);
  assert.deepEqual(result.groups[0].entries.map(e => e.manualId), ["manual-1", "manual-2"]);
});
