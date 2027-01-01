package app.cloakwire.client.vpn

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class StartupVerificationTest {
  private val raw = """{
    "outbounds":[
      {"type":"urltest","tag":"auto","outbounds":["node"]},
      {"type":"selector","tag":"proxy","outbounds":["auto","node"],"default":"node"},
      {"type":"vless","tag":"node","server":"example.test","server_port":443,"uuid":"account",
       "flow":"xtls-rprx-vision","tls":{"enabled":true,"server_name":"test.invalid",
       "utls":{"enabled":true,"fingerprint":"edge"},"reality":{"enabled":true,"public_key":"key","short_id":"ab"}}}],
    "route":{"final":"proxy","rules":[{"ip_is_private":true,"outbound":"direct"}]},
    "dns":{"servers":[{"tag":"remote","type":"tcp","server":"1.1.1.1","detour":"proxy"}]}
  }"""
  private fun nodes(config:String) = JSONObject(config).getJSONArray("outbounds").let { entries ->
    (0 until entries.length()).map { entries.getJSONObject(it) }.associateBy { it.getString("tag") }
  }

  @Test fun preservesOriginalAndRoutesWhileAddingOnlyAnInMemoryAlternative() {
    val plan = RealityChoice.prepare(raw,"node")!!
    val entries = nodes(plan.runtime)
    assertEquals(plan.primary,entries["node"]!!.getString("default"))
    assertEquals("node",entries["proxy"]!!.getString("default"))
    assertEquals("node",entries["auto"]!!.getJSONArray("outbounds").getString(0))
    for ((tag,fp) in listOf(plan.primary to "edge",plan.alternate to "chrome")) {
      val expected=nodes(raw)["node"]!!
      expected.put("tag",tag)
      expected.getJSONObject("tls").getJSONObject("utls").put("fingerprint",fp)
      assertTrue(expected.similar(entries[tag]))
    }
    for (key in listOf("route","dns")) {
      assertTrue(JSONObject(raw).getJSONObject(key).similar(JSONObject(plan.runtime).getJSONObject(key)))
    }
    assertEquals("edge",nodes(raw)["node"]!!.getJSONObject("tls").getJSONObject("utls").getString("fingerprint"))
    assertEquals("chrome",nodes(plan.confirmed(raw))["node"]!!.getJSONObject("tls").getJSONObject("utls").getString("fingerprint"))
    assertNotEquals(RealityChoice.prepare(raw,"node")!!.alternate,plan.alternate)
  }
  @Test fun neverChangesNonRealityOtherFingerprintsOrUntrustedSelection() {
    assertNull(RealityChoice.prepare(raw.replace("edge","firefox"),"node"))
    assertNull(RealityChoice.prepare(raw.replace("reality","dummy"),"node"))
    assertNull(RealityChoice.prepare(raw.replace("vless","vmess"),"node"))
    assertNull(RealityChoice.prepare(raw.replace("\"flow\":","\"detour\":\"other\",\"flow\":"),"node"))
    assertNull(RealityChoice.prepare(raw.replace("\"tls\":{","\"tls\":{\"insecure\":true,"),"node"))
    assertNull(RealityChoice.prepare(raw,"proxy"))
    assertNull(RealityChoice.prepare(raw,"missing"))
  }
  @Test fun dnsEndpointAndTlsErrorsAreDistinctAndContainNoUserData() {
    for ((msg,kind) in listOf(
      "lookup private.example: dns: exchange failed: i/o timeout" to HealthIssue.DNS,
      "dns: lookup example: no such host" to HealthIssue.DNS,
      "dial tcp 127.0.0.1:99: connect: connection refused" to HealthIssue.ENDPOINT_UNREACHABLE,
      "tls: failed to verify certificate: x509: certificate has expired" to HealthIssue.TLS_VERIFICATION,
      "REALITY verification failed" to HealthIssue.REALITY_VERIFICATION,
      "REALITY: received real certificate" to HealthIssue.REALITY_VERIFICATION,
      "context deadline exceeded" to HealthIssue.TIMEOUT,
      "network is unreachable" to HealthIssue.NETWORK_UNAVAILABLE,
      "unknown private.example /?token=secret" to HealthIssue.PROBE_TARGET_UNAVAILABLE,
    )) assertEquals(kind, StartupVerification.classify(msg))
  }
  @Test fun onlySwitchesWhenBothOriginalTargetsFailAndAlternateActuallyWorks() {
    val attempts=mutableListOf<String>()
    var switches=0
    val outcome=StartupVerification.run("node","alt",{true},{tag,fallback->
      attempts.add(tag+fallback)
      if(tag=="alt")null else HealthIssue.REALITY_VERIFICATION
    },{switches++;true})
    assertEquals(listOf("nodefalse","nodetrue","altfalse"),attempts)
    assertEquals(1,switches)
    assertNull(outcome)
  }
  @Test fun healthyOrInconclusiveConnectionsNeverSwitch() {
    for (reason in listOf(null,HealthIssue.DNS,HealthIssue.TIMEOUT,HealthIssue.TLS_VERIFICATION,
        HealthIssue.NETWORK_UNAVAILABLE,HealthIssue.ENDPOINT_UNREACHABLE,HealthIssue.PROBE_TARGET_UNAVAILABLE)) {
      val result=StartupVerification.run("node","alt",{true},{tag,_->assertEquals("node",tag);reason},{error("unexpected switch")})
      assertEquals(reason,result)
    }
    assertNull(StartupVerification.run("node","alt",{true},{_,second->if(second)null else HealthIssue.REALITY_VERIFICATION},{error("unexpected switch")}))
    assertEquals(HealthIssue.REALITY_VERIFICATION, StartupVerification.run("node","alt",{true},{_,_->HealthIssue.REALITY_VERIFICATION},{error("broken alternative")}))
    assertEquals(HealthIssue.REALITY_VERIFICATION, StartupVerification.run("node","alt",{true},{tag,_->if(tag=="node")HealthIssue.REALITY_VERIFICATION else null},{false}))
  }
  @Test fun onlyWireEligibleGeneratedProfilesAndKeepConfirmedPolicyOnRecovery() {
    val wire = RecoveryRuntimeConfig.wire(raw,"sing-box",19850,"probe-password")!!
    assertSame(wire,wire.withRealityChoice(ProfileRef.Ready("sub","ready")) { })
    assertSame(wire,wire.withRealityChoice(null) { })
    assertSame(wire,wire.withRealityChoice(ProfileRef.Subscription("sub","link")) { error("unsupported selector") })
    val wired=wire.withRealityChoice(ProfileRef.Subscription("sub","link")) { }
    val choice=wired.choice!!
    val snap=RecoverySnapshot("id",raw,"[]","exclude","sing-box","off",false,"Node",null,"run",wired)
    val next=snap.confirmedReality(choice)
    assertEquals("run",next.runId)
    assertEquals(wire.endpoints,next.runtime!!.endpoints)
    assertNull(next.runtime.choice)
    for (s in listOf(next.config,next.runtime.config)) {
      assertEquals("chrome",nodes(s)["node"]!!.getJSONObject("tls").getJSONObject("utls").getString("fingerprint"))
      assertFalse(s.contains(choice.alternate))
    }
    assertEquals(raw,snap.config)
    assertEquals(3,nodes(snap.runtime!!.config).size)
  }

  @Test fun oldWarningDoesNotSurviveAStopOrReplacementAndCannotResetTheClock() {
    val session=StartupNotice()
    session.accept("one")
    session.report("one",HealthIssue.DNS)
    assertEquals("dns",session.issue("one"))
    session.accept("two")
    session.report("one",HealthIssue.ENDPOINT_UNREACHABLE)
    assertNull(session.issue("two"))
    session.report("two",HealthIssue.TLS_VERIFICATION)
    assertEquals("tls_verification",session.issue("two"))
    session.accept(null)
    assertNull(session.issue("two"))
  }

  @Test fun secondaryTargetSuccessDoesNotRequestAnAlternateAndMixedErrorsStayInconclusive() {
    val mixed=StartupVerification.run("node","alt",{true},{_,second->
      if(second) HealthIssue.DNS else HealthIssue.REALITY_VERIFICATION
    },{error("mixed reasons")})
    assertEquals(HealthIssue.PROBE_TARGET_UNAVAILABLE,mixed)
    val unsupported=StartupVerification.run("node",null,{true},{_,_->HealthIssue.REALITY_VERIFICATION},{error("no alternate")})
    assertEquals(HealthIssue.REALITY_VERIFICATION,unsupported)
    assertEquals(HealthIssue.TLS_VERIFICATION,StartupVerification.classify("x509: certificate signed by unknown authority"))
    assertEquals(HealthIssue.DNS,StartupVerification.classify("dial tcp: lookup example.test: i/o timeout"))
  }
  @Test fun cancellationDiscardsLateOutcomesAndDoesNotSelect() {
    var valid=true
    assertNull(StartupVerification.run("node","alt",{valid},{tag,_->
      if(tag=="alt"){valid=false;null}else HealthIssue.REALITY_VERIFICATION
    },{error("stale switch")}))
  }

  @Test fun onlyTimesTheSuccessfulHttpsRequestAndNeverTheFailedTries() {
    var clock = 0L
    val ok = StartupVerification.timed("base","second",{true},{tag, _ ->
      if (tag == "second") { clock += 137; null }
      else { clock += 2500; HealthIssue.REALITY_VERIFICATION }
    },{ clock += 300; true },{ clock })
    assertNull(ok.issue)
    assertEquals(137L, ok.latencyMs)
    val failed = StartupVerification.timed("base",null,{true},{_,_->HealthIssue.DNS},{false},{clock})
    assertNotNull(failed.issue)
    assertNull(failed.latencyMs)
    var owns = true
    val cancelled = StartupVerification.timed("base",null,{owns},{_,_-> owns = false; null },{false},{clock})
    assertNull(cancelled.latencyMs)
  }

  @Test fun latencyBelongsToAcceptedSessionAndIsClearedOnError() {
    val notice = StartupNotice()
    notice.accept("one")
    notice.report("one",null,114L,17000L)
    assertEquals(114L,notice.sample("one")?.latencyMs)
    assertEquals(17000L,notice.sample("one")?.at)
    notice.report("old",null,2L,18000L)
    assertEquals(114L,notice.sample("one")?.latencyMs)
    notice.report("one", HealthIssue.TIMEOUT)
    assertNull(notice.sample("one"))
    notice.accept("two")
    notice.report("one",null,1L,19000L)
    assertNull(notice.sample("two"))
  }
}
