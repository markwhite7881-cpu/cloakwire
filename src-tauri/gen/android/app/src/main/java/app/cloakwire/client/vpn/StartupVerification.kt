package app.cloakwire.client.vpn

import java.util.Locale
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

/**
 * Preserve every route and DNS reference to the public tag. The private selector
 * and its two members exist only in the running core, never in a subscription.
 */
internal class RealityChoice private constructor(
  val tag: String, val primary: String, val alternate: String, val runtime: String,
) {
  fun confirmed(original: String): String {
    val config = JSONObject(original)
    val leaf = find(config, tag) ?: error("missing_selected_outbound")
    leaf.getJSONObject("tls").getJSONObject("utls").put("fingerprint", "chrome")
    return config.toString()
  }

  companion object {
    private fun find(root: JSONObject, tag: String): JSONObject? {
      val out = root.getJSONArray("outbounds")
      return (0 until out.length()).map { out.getJSONObject(it) }.singleOrNull { it.optString("tag") == tag }
    }

    fun prepare(original: String, tag: String): RealityChoice? {
      val config = JSONObject(original)
      val node = find(config, tag) ?: return null
      if (node.optString("type") != "vless" || node.has("detour")) return null
      val tls = node.optJSONObject("tls") ?: return null
      if (!tls.optBoolean("enabled") || tls.optBoolean("insecure")) return null
      if (tls.optJSONObject("reality")?.optBoolean("enabled") != true) return null
      val hello = tls.optJSONObject("utls") ?: return null
      if (!hello.optBoolean("enabled") || hello.optString("fingerprint") != "edge") return null
      val primary = "cw-original-" + UUID.randomUUID()
      val alternate = "cw-retry-" + UUID.randomUUID()
      node.put("tag", primary)
      val chrome = JSONObject(node.toString()).put("tag", alternate)
      chrome.getJSONObject("tls").getJSONObject("utls").put("fingerprint", "chrome")
      val selector = JSONObject().put("type", "selector").put("tag", tag)
        .put("outbounds", JSONArray().put(primary).put(alternate)).put("default", primary)
      config.getJSONArray("outbounds").put(chrome).put(selector)
      return RealityChoice(tag, primary, alternate, config.toString())
    }
  }
}

/** A failed test site is not proof that the tunnel is broken. Never return raw core text. */
internal object StartupVerification {
  fun classify(message: String?): HealthIssue {
    val m = message.orEmpty().take(4096).lowercase(Locale.ROOT)
    fun has(vararg fragments: String) = fragments.any { m.contains(it) }
    return when {
      has("network is unreachable", "network unreachable", "no available network", "network lost", "no route to host") ->
        HealthIssue.NETWORK_UNAVAILABLE
      has("dns:", "lookup ", "resolve domain", "no such host", "nxdomain", "exchange failed", "resolve server address", "unknownhostexception") ->
        HealthIssue.DNS
      has("reality verification failed", "reality: received real certificate", "reality: authentication failed") ->
        HealthIssue.REALITY_VERIFICATION
      has("handshake timeout", "timed out", "i/o timeout", "context deadline exceeded", "sockettimeoutexception") ->
        HealthIssue.TIMEOUT
      has("x509:", "certificate", "tls:", "tls handshake", "sslhandshakeexception", "sslpeerunverifiedexception") ->
        HealthIssue.TLS_VERIFICATION
      has("connection refused", "econnrefused", "connection reset by peer", "dial tcp", "connectexception") ->
        HealthIssue.ENDPOINT_UNREACHABLE
      else -> HealthIssue.PROBE_TARGET_UNAVAILABLE
    }
  }

  data class Result(val issue: HealthIssue?, val latencyMs: Long?)

  // Time only a verified response. Failed requests and switching a selector
  // are part of startup time, not latency of the working route.
  fun timed(
    selected: String, alternate: String?, current: () -> Boolean,
    request: (String, Boolean) -> HealthIssue?, selectAlternate: () -> Boolean,
    now: () -> Long = { android.os.SystemClock.elapsedRealtime() },
  ): Result {
    var elapsed: Long? = null
    val issue = run(selected, alternate, current, { tag, fallback ->
      val start = now()
      val failure = request(tag, fallback)
      val duration = (now() - start).coerceAtLeast(0)
      if (failure == null && current()) elapsed = duration
      failure
    }, selectAlternate)
    return Result(issue, elapsed.takeIf { issue == null })
  }

  /** null means no warning: either a verified reply, or a superseded request. */
  fun run(
    selected: String, alternate: String?, current: () -> Boolean,
    request: (String, Boolean) -> HealthIssue?, selectAlternate: () -> Boolean,
  ): HealthIssue? {
    if (!current()) return null
    val first = request(selected, false) ?: return null
    if (!current()) return null
    val second = request(selected, true) ?: return null
    if (!current()) return null
    if (first != second) return HealthIssue.PROBE_TARGET_UNAVAILABLE
    if (first == HealthIssue.REALITY_VERIFICATION && alternate != null) {
      val failure = request(alternate, false)
      if (!current()) return null
      if (failure == null && selectAlternate()) return null
    }
    return first
  }
}

// Keep persisted configuration and provider JSON separate from experimental wiring.
internal fun RecoveryRuntimeConfig.Wired.withRealityChoice(
  source: ProfileRef?, check: (String) -> Unit,
): RecoveryRuntimeConfig.Wired {
  if (source !is ProfileRef.Subscription && source !is ProfileRef.Manual) return this
  val selected = endpoints.keys.singleOrNull() ?: return this
  return runCatching {
    val plan = RealityChoice.prepare(config, selected) ?: return this
    check(plan.runtime)
    copy(choice = plan)
  }.getOrDefault(this)
}

internal fun RecoverySnapshot.confirmedReality(plan: RealityChoice): RecoverySnapshot {
  val original = requireNotNull(runtime)
  require(original.choice === plan)
  return copy(config = plan.confirmed(config),
    runtime = original.copy(config = plan.confirmed(original.config), choice = null))
}

internal class StartupNotice {
  data class Sample(val latencyMs: Long, val at: Long)
  private var run: String? = null
  private var value: HealthIssue? = null
  private var measured: Sample? = null

  fun accept(runId: String?) {
    run = runId
    value = null
    measured = null
  }

  fun report(runId: String, issue: HealthIssue?, latencyMs: Long? = null, at: Long = System.currentTimeMillis()) {
    if (run != runId) return
    value = issue
    measured = if (issue == null && latencyMs != null && latencyMs >= 0) Sample(latencyMs, at) else null
  }

  fun sample(runId: String?): Sample? = measured.takeIf { runId != null && runId == run }

  fun issue(runId: String?): String? =
    value?.takeIf { runId != null && runId == run }?.name?.lowercase(Locale.ROOT)
}
