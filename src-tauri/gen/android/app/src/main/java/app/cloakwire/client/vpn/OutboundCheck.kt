package app.cloakwire.client.vpn

import io.nekohasekai.libbox.Libbox
import java.net.Socket

/** HTTPS only, fixed targets. No response body, hostname, credentials or core error goes to the UI. */
internal object OutboundCheck {
  fun singBox(tag: String, fallback: Boolean): HealthIssue? {
    val url = if (fallback) "https://www.cloudflare.com/cdn-cgi/trace" else "https://www.gstatic.com/generate_204"
    val control = Libbox.newStandaloneCommandClient()
    try {
      val reply = control.getURLViaOutbound(tag, url, 3500, 4096, null)
      if (!reply.truncated() && reply.redirects()?.hasNext() != true &&
          ProbeHttp.accepts(fallback, reply.status(), if (fallback) reply.content().orEmpty() else "")) return null
      return HealthIssue.PROBE_TARGET_UNAVAILABLE
    } catch (e: Exception) {
      return StartupVerification.classify(e.message)
    } finally {
      runCatching { control.disconnect() }
    }
  }

  fun proxy(port: Int, password: String, fallback: Boolean, onSocket: (Socket?) -> Unit): HealthIssue? {
    return try {
      if (ProbeHttp.request(port, password, fallback, onSocket)) null else HealthIssue.PROBE_TARGET_UNAVAILABLE
    } catch (e: Exception) {
      StartupVerification.classify(e.javaClass.simpleName + " " + e.message.orEmpty())
    }
  }
}
