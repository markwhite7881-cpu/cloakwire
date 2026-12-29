package app.cloakwire.client.vpn

import java.net.HttpURLConnection
import java.net.ProtocolException
import java.net.SocketTimeoutException
import java.net.URL
import java.util.concurrent.TimeUnit

/** Fetch one provider response with a bounded redirect chain. The caller owns the final connection. */
internal object SubscriptionTransport {
  private val redirects = setOf(301, 302, 303, 307, 308)
  private const val MAX_REDIRECTS = 10

  // Do not resolve a provider hostname to authorize a cleartext request.
  private fun loopback(host: String): Boolean {
    if (host.equals("localhost", true) || host == "[::1]" || host == "[0:0:0:0:0:0:0:1]") return true
    val parts = host.split('.')
    return parts.size == 4 && parts[0] == "127" &&
      parts.all { it.length in 1..3 && it.all { digit -> digit in '0'..'9' } && it.toInt() in 0..255 }
  }

  internal fun allowed(url: URL, previous: URL? = null): Boolean {
    val local = loopback(url.host)
    if (url.host.isBlank() || (url.protocol != "https" && !(local && url.protocol == "http"))) return false
    if (previous != null && (url.userInfo != null || (local && !loopback(previous.host)))) return false
    return true
  }

  private fun URL.effectivePort() = if (port == -1) defaultPort else port

  private fun sameOrigin(a: URL, b: URL): Boolean =
    a.protocol == b.protocol && a.host.equals(b.host, true) && a.effectivePort() == b.effectivePort()

  fun open(url: URL, userAgent: String, hwid: String, os: String): HttpURLConnection {
    if (!allowed(url)) throw ProtocolException("invalid subscription URL")
    var current = url
    var identify = true
    val started = System.nanoTime()
    for (hop in 0..MAX_REDIRECTS) {
      val remaining = 20_000L - TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)
      if (remaining <= 0) throw SocketTimeoutException()
      val connection = current.openConnection() as HttpURLConnection
      var returned = false
      try {
        connection.instanceFollowRedirects = false
        connection.connectTimeout = minOf(10_000, remaining.toInt())
        connection.readTimeout = remaining.toInt()
        connection.setRequestProperty("User-Agent", userAgent)
        if (identify) {
          connection.setRequestProperty("X-HWID", hwid)
          connection.setRequestProperty("X-Device-OS", os)
          connection.setRequestProperty("X-Device-Model", "Cloakwire")
        }
        if (connection.responseCode !in redirects) {
          returned = true
          return connection
        }
        val location = connection.getHeaderField("Location")?.takeIf { it.isNotBlank() }
          ?: throw ProtocolException("invalid subscription redirect")
        val next = URL(current, location)
        if (!allowed(next, current)) throw ProtocolException("invalid subscription redirect")
        identify = identify && sameOrigin(current, next)
        current = next
      } finally {
        if (!returned) connection.disconnect()
      }
    }
    throw ProtocolException("too many subscription redirects")
  }
}
