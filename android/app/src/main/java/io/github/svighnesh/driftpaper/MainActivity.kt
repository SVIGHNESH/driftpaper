package io.github.svighnesh.driftpaper

import android.annotation.SuppressLint
import android.app.WallpaperManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import java.io.File
import kotlin.concurrent.thread

private const val HOST = "appassets.androidplatform.net"

/** Hosts the editor, the same web app the desktop runs. */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private var chosen: ValueCallback<Array<Uri>>? = null

    private val open = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        chosen?.onReceiveValue(uri?.let { arrayOf(it) } ?: emptyArray())
        chosen = null
    }

    private val save = registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        if (uri != null) thread {
            val ok = runCatching {
                contentResolver.openOutputStream(uri, "wt")!!.use { out -> outgoing().inputStream().use { it.copyTo(out) } }
            }.isSuccess
            runOnUiThread { toast(if (ok) R.string.saved else R.string.not_saved) }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        val assets = WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web = WebView(this).apply {
            setBackgroundColor(getColor(R.color.desk))
            settings.javaScriptEnabled = true
            settings.allowFileAccess = false
            addJavascriptInterface(Bridge(), "DriftpaperAndroid")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                    assets.shouldInterceptRequest(request.url)

                // The bridge is exposed to whatever page is shown, so only ever show ours.
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                    request.url.host != HOST
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                    chosen?.onReceiveValue(emptyArray())
                    chosen = callback
                    // Project files have no type of their own and arrive as plain bytes or JSON.
                    open.launch(arrayOf("image/*", "application/octet-stream", "application/json"))
                    return true
                }
            }
        }
        setContentView(web)
        ViewCompat.setOnApplyWindowInsetsListener(web) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            (view.parent as android.view.View).setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        web.loadUrl("https://$HOST/assets/web/index.html")
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    private fun toast(message: Int) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    /** Where a project lands while the page hands it over in pieces. */
    private fun outgoing() = File(cacheDir, "outgoing.drift")

    /** Called by the page, off the main thread, one call at a time. */
    inner class Bridge {
        private var purpose = ""
        private var name = ""

        @JavascriptInterface
        fun begin(purpose: String, name: String) {
            this.purpose = purpose
            this.name = name
            outgoing().writeText("")
        }

        @JavascriptInterface
        fun append(chunk: String) = outgoing().appendText(chunk)

        @JavascriptInterface
        fun commit(): String {
            if (purpose == "save") {
                runOnUiThread { save.launch("$name.drift") }
                return ""
            }
            SceneFile.replace(this@MainActivity, outgoing())
            val ours = ComponentName(this@MainActivity, DriftWallpaper::class.java)
            if (WallpaperManager.getInstance(this@MainActivity).wallpaperInfo?.component == ours) {
                return getString(R.string.wallpaper_updated)
            }
            val intent = Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
                .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, ours)
            return try {
                startActivity(intent)
                getString(R.string.finish_in_preview)
            } catch (_: ActivityNotFoundException) {
                getString(R.string.no_live_wallpapers)
            }
        }
    }
}
