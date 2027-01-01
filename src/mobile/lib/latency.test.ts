import { expect, test } from "vitest";
import type { ProfileEvidence, ProfileSource } from "@/lib/profileEvidence";
import { latencySample, tcpTarget } from "./latency";
import type { Outbound } from "@/lib/types";

const source: ProfileSource = { profile_ref: {kind:"manual",id:"a"}, source_revision:"v1" };
const access: ProfileEvidence = {source, kind:"access", checked_at:1000, latency_ms:192, outcome:"passed"};
test("only a fresh successful HTTPS check of this exact source overrides TCP", () => {
  expect(latencySample(2,source,[access],1100)).toEqual({protocol:"HTTPS",ms:192});
  for (const other of [{...source,source_revision:"v2"}, {...source,profile_ref:{kind:"manual" as const,id:"b"}}]) {
    expect(latencySample(2,other,[access],1100)).toEqual({protocol:"TCP",ms:2});
  }
  expect(latencySample(2,source,[access],3601000)).toEqual({protocol:"TCP",ms:2});
  expect(latencySample(2,source,[{...access,kind:"preflight"}],1100)).toEqual({protocol:"TCP",ms:2});
  expect(latencySample(2,source,[access,{...access,outcome:"failed",checked_at:1050}],1100)).toBeUndefined();
  expect(latencySample(undefined,source,[access],1100)).toEqual({protocol:"HTTPS",ms:192});
  expect(latencySample(0,null,[],1100)).toEqual({protocol:"TCP",ms:0});
  for (const value of [NaN,Infinity,-1,undefined]) expect(latencySample(value,null,[],1100)).toBeUndefined();
});

test("TCP probes follow the endpoint, never labels or UDP-only profiles", () => {
  const server = (protocol:string,port=443) => ({tag:"same",protocol,server:"node.example",port} as Outbound);
  expect(tcpTarget(server("vless"))).toEqual({host:"node.example",port:443});
  expect(tcpTarget(server("vless",8443))).not.toEqual(tcpTarget(server("vless")));
  for (const protocol of ["tuic","hysteria2","unsupported"]) expect(tcpTarget(server(protocol))).toBeUndefined();
});
