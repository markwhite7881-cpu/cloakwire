package app.cloakwire.client.vpn

import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Test

class SubscriptionTransportTest {
  private fun server() = ServerSocket(0, 5, InetAddress.getByName("127.0.0.1")).apply { soTimeout = 4000 }

  private fun serve(socket: ServerSocket, reply: String) = CompletableFuture.supplyAsync {
    socket.accept().use { client ->
      client.soTimeout = 4000
      val request = client.getInputStream().bufferedReader()
      val lines = generateSequence { request.readLine() }.takeWhile { it.isNotEmpty() }.toList()
      client.getOutputStream().write("HTTP/1.1 $reply\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray())
      lines.joinToString("\n").lowercase()
    }
  }

  @Test fun redirectPolicyRejectsDowngradesAndLocalTargetsFromPublicProviders() {
    val provider = URL("https://provider.test/profile")
    assertTrue(SubscriptionTransport.allowed(URL("https://cdn.test/file"), provider))
    assertFalse(SubscriptionTransport.allowed(URL("http://cdn.test/file"), provider))
    assertFalse(SubscriptionTransport.allowed(URL("https://localhost/file"), provider))
    assertFalse(SubscriptionTransport.allowed(URL("http://127.0.0.1/file"), provider))
    assertFalse(SubscriptionTransport.allowed(URL("https://user:pw@cdn.test/file"), provider))
    assertFalse(SubscriptionTransport.allowed(URL("file:///private")))
    assertTrue(SubscriptionTransport.allowed(URL("http://[::1]/demo")))
  }

  @Test fun redirectToAnotherPortDoesNotSendProviderIdentity() {
    server().use { provider ->
      server().use { cdn ->
        val first = serve(provider, "302 Found\r\nLocation: http://127.0.0.1:${cdn.localPort}/file")
        val second = serve(cdn, "200 OK")
        val url = URL("http://127.0.0.1:${provider.localPort}/private?key=test")
        val connection = SubscriptionTransport.open(url, "test-agent", "fixture", "Android")
        try { assertEquals(200, connection.responseCode) } finally { connection.disconnect() }
        assertTrue(first.get(5, TimeUnit.SECONDS).contains("x-hwid: fixture"))
        val forwarded = second.get(5, TimeUnit.SECONDS)
        assertTrue(forwarded.contains("user-agent: test-agent"))
        assertFalse(forwarded.contains("x-hwid:"))
        assertFalse(forwarded.contains("x-device-"))
        assertFalse(forwarded.contains("referer:"))
      }
    }
  }
}
