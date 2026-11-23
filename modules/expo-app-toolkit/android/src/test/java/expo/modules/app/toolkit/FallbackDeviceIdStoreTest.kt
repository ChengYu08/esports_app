package expo.modules.app.toolkit

import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FallbackDeviceIdStoreTest {
  @Test
  fun generatesAndReusesValidId() {
    val store = FallbackDeviceIdStore()
    var saved: String? = null
    val first = store.getOrCreate({ saved }) { saved = it; true }
    assertTrue(first.matches(Regex("^pzdj[0-9a-z]{44}$")))
    assertEquals(first, store.getOrCreate({ saved }) { saved = it; true })
  }

  @Test
  fun invalidCacheIsReplacedAndFailedSaveReturnsEmpty() {
    val store = FallbackDeviceIdStore()
    var saved: String? = "invalid"
    val generated = store.getOrCreate({ saved }) { saved = it; true }
    assertTrue(generated.matches(Regex("^pzdj[0-9a-z]{44}$")))
    assertEquals("", store.getOrCreate({ null }) { false })
  }

  @Test
  fun concurrentCallsReuseOneId() {
    val store = FallbackDeviceIdStore()
    val executor = Executors.newFixedThreadPool(8)
    val start = CountDownLatch(1)
    val results = Collections.synchronizedList(mutableListOf<String>())
    var saved: String? = null
    try {
      val tasks = (1..32).map {
        executor.submit {
          start.await()
          results.add(store.getOrCreate({ saved }) { saved = it; true })
        }
      }
      start.countDown()
      tasks.forEach { it.get(5, TimeUnit.SECONDS) }
      assertEquals(1, results.toSet().size)
      assertEquals(32, results.size)
    } finally {
      executor.shutdownNow()
    }
  }
}
