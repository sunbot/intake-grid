package expo.modules.intakenano

import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.withTimeout

class IntakeNanoModule : Module() {
  // Opening Today or Settings must never initialize AICore or request a download.
  private val client = lazy { Generation.getClient() }

  private suspend fun status(): String = when (client.value.checkStatus()) {
    FeatureStatus.AVAILABLE -> "ready"
    FeatureStatus.DOWNLOADABLE -> "downloadable"
    FeatureStatus.DOWNLOADING -> "downloading"
    else -> "unavailable"
  }

  override fun definition() = ModuleDefinition {
    Name("IntakeNano")

    AsyncFunction("status") Coroutine { ->
      withTimeout(15000L) { status() }
    }

    AsyncFunction("download") Coroutine { ->
      if (status() == "downloadable") {
        client.value.download().collect {
          if (it is DownloadStatus.DownloadFailed) throw it.e
        }
      }
      status()
    }

    AsyncFunction("parse") Coroutine { prompt: String ->
      withTimeout(60000L) {
        check(status() == "ready")
        client.value.generateContent(prompt).candidates.firstOrNull()?.text.orEmpty()
      }
    }

    OnDestroy {
      if (client.isInitialized()) client.value.close()
    }
  }
}
