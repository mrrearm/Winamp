package it.mrrearm.winamponline

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.FilterInputStream
import java.io.InputStream
import java.lang.ref.WeakReference
import java.net.URLDecoder
import java.text.Normalizer

class MainActivity : AppCompatActivity() {

    companion object {
        private var webViewRef: WeakReference<WebView>? = null

        fun dispatchMediaAction(action: String) {
            val wv = webViewRef?.get() ?: return
            wv.post {
                wv.evaluateJavascript(
                    "window.__winampAndroidControl && window.__winampAndroidControl('$action');",
                    null
                )
            }
        }
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var isAudioPlaying = false

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ -> }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileUploadCallback
        fileUploadCallback = null
        if (callback == null) return@registerForActivityResult

        if (result.resultCode == RESULT_OK && result.data != null) {
            val data = result.data!!
            val uris = mutableListOf<Uri>()
            val clipData = data.clipData
            if (clipData != null) {
                for (i in 0 until clipData.itemCount) {
                    clipData.getItemAt(i).uri?.let { uris.add(it) }
                }
            } else {
                data.data?.let { uris.add(it) }
            }
            callback.onReceiveValue(uris.toTypedArray())
        } else {
            callback.onReceiveValue(null)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Ensure app content NEVER overlaps top status bar (battery/clock) or bottom navigation bar
        WindowCompat.setDecorFitsSystemWindows(window, true)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.parseColor("#0E131E")
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.parseColor("#0B0F17")

        val insetsController = WindowCompat.getInsetsController(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0F17"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Strict system bar inset padding so Android 15+ edge-to-edge never draws behind status/nav bars
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0B0F17"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            isHorizontalScrollBarEnabled = false
            isVerticalScrollBarEnabled = true
            overScrollMode = View.OVER_SCROLL_NEVER
        }

        configureWebView(webView)
        rootContainer.addView(webView)
        setContentView(rootContainer)
        ViewCompat.requestApplyInsets(rootContainer)

        webViewRef = WeakReference(webView)
        requestAppPermissions()

        // Minimize instead of closing when music is playing so audio continues smoothly
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isAudioPlaying) {
                    moveTaskToBack(true)
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        // Serve Vite dist/ from root of virtual https origin so /assets/*.js and /assets/*.css resolve cleanly
        webView.loadUrl("https://appassets.androidplatform.net/index.html")
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(wv: WebView) {
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        wv.addJavascriptInterface(WinampJsBridge(), "AndroidWinamp")

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val url = request.url
                if (url.host == "appassets.androidplatform.net" &&
                    url.path?.startsWith("/local-audio/") == true
                ) {
                    return serveLocalMediaStoreAudio(request)
                }

                val response = assetLoader.shouldInterceptRequest(url) ?: return null
                val path = url.path.orEmpty().lowercase()
                if ((path.endsWith(".js") || path.endsWith(".mjs")) &&
                    (response.mimeType.isNullOrBlank() || response.mimeType == "text/plain")
                ) {
                    response.mimeType = "application/javascript"
                }
                return response
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url.toString()
                if (url.startsWith("https://appassets.androidplatform.net/")) {
                    return false
                }
                // Open external links (such as www.mrrearm.it) in system browser
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Exception) {
                }
                return true
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback

                val acceptTypes = fileChooserParams?.acceptTypes?.filter { it.isNotBlank() } ?: emptyList()
                val acceptsPlaylist = acceptTypes.any {
                    it.contains("m3u", ignoreCase = true) ||
                        it.contains("pls", ignoreCase = true) ||
                        it.contains("mpegurl", ignoreCase = true)
                }
                val acceptsAudio = acceptTypes.any {
                    it.contains("audio", ignoreCase = true) || it.contains("mp3", ignoreCase = true)
                }
                val allowMultiple =
                    fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE || acceptsAudio

                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    // Use */* whenever playlists (.m3u/.m3u8/.pls) are allowed so Android never hides old .m3u files
                    type = if (acceptsPlaylist || !acceptsAudio) "*/*" else "audio/*"
                    if (allowMultiple) {
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                    if (acceptsAudio && !acceptsPlaylist) {
                        putExtra(
                            Intent.EXTRA_MIME_TYPES,
                            arrayOf(
                                "audio/*",
                                "audio/mpeg",
                                "audio/wav",
                                "audio/ogg",
                                "audio/flac",
                                "audio/mp4"
                            )
                        )
                    }
                }

                return try {
                    fileChooserLauncher.launch(Intent.createChooser(intent, "Seleziona file audio o playlist"))
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }
    }

    private fun serveLocalMediaStoreAudio(request: WebResourceRequest): WebResourceResponse? {
        val rawId = request.url.path?.removePrefix("/local-audio/")?.substringBefore(".") ?: return null
        val mediaId = rawId.toLongOrNull() ?: return null
        val contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId)

        return try {
            val mime = contentResolver.getType(contentUri) ?: "audio/mpeg"
            val afd = contentResolver.openAssetFileDescriptor(contentUri, "r")
            val totalLength = afd?.length ?: -1L
            afd?.close()

            val rangeHeader = request.requestHeaders["Range"] ?: request.requestHeaders["range"]
            if (rangeHeader != null && rangeHeader.startsWith("bytes=") && totalLength > 0) {
                val rangeSpec = rangeHeader.removePrefix("bytes=").substringBefore(",").trim()
                val parts = rangeSpec.split("-")
                val start = parts.getOrNull(0)?.toLongOrNull() ?: 0L
                val requestedEnd = parts.getOrNull(1)?.toLongOrNull()
                val end = (requestedEnd ?: (totalLength - 1)).coerceAtMost(totalLength - 1)
                if (start in 0..end) {
                    val stream = contentResolver.openInputStream(contentUri) ?: return null
                    skipFully(stream, start)
                    val chunkLength = end - start + 1
                    val bounded = BoundedInputStream(stream, chunkLength)
                    val headers = mapOf(
                        "Accept-Ranges" to "bytes",
                        "Content-Range" to "bytes $start-$end/$totalLength",
                        "Content-Length" to chunkLength.toString(),
                        "Access-Control-Allow-Origin" to "*"
                    )
                    return WebResourceResponse(mime, null, 206, "Partial Content", headers, bounded)
                }
            }

            val stream = contentResolver.openInputStream(contentUri) ?: return null
            val headers = mutableMapOf(
                "Accept-Ranges" to "bytes",
                "Access-Control-Allow-Origin" to "*"
            )
            if (totalLength > 0) {
                headers["Content-Length"] = totalLength.toString()
            }
            WebResourceResponse(mime, null, 200, "OK", headers, stream)
        } catch (_: Exception) {
            null
        }
    }

    private fun skipFully(stream: InputStream, bytesToSkip: Long) {
        var remaining = bytesToSkip
        while (remaining > 0) {
            val skipped = stream.skip(remaining)
            if (skipped > 0) {
                remaining -= skipped
            } else {
                if (stream.read() == -1) break
                remaining--
            }
        }
    }

    private class BoundedInputStream(
        input: InputStream,
        private var remaining: Long
    ) : FilterInputStream(input) {
        override fun read(): Int {
            if (remaining <= 0) return -1
            val b = super.read()
            if (b != -1) remaining--
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (remaining <= 0) return -1
            val toRead = minOf(len.toLong(), remaining).toInt()
            val count = super.read(b, off, toRead)
            if (count > 0) remaining -= count
            return count
        }
    }

    private fun normalizeTrackKey(raw: String): String {
        val decoded = try {
            URLDecoder.decode(raw, "UTF-8")
        } catch (_: Exception) {
            raw
        }
        val noExt = decoded.trim().replace(
            Regex("\\.(mp3|wav|ogg|flac|m4a|aac|webm|wma|opus|aiff|alac)$", RegexOption.IGNORE_CASE),
            ""
        )
        val noAccents = Normalizer.normalize(noExt, Normalizer.Form.NFD)
            .replace(Regex("[\\p{InCombiningDiacriticalMarks}]"), "")
        return noAccents
            .lowercase()
            .replace(Regex("\\s*[(\\[]\\d+[)\\]]\\s*$"), "")
            .replace(Regex("[_\\-.,;:!?'\"()\\[\\]{}/\\\\|°]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun requestAppPermissions() {
        val needed = mutableListOf<String>()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS)
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_AUDIO)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.READ_MEDIA_AUDIO)
            }
        } else {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            }
        }

        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    override fun onPause() {
        super.onPause()
        // CRITICAL: Keep WebView active while music plays so background & screen-off playback never stops!
        if (!isAudioPlaying) {
            webView.onPause()
        } else {
            webView.onResume()
            webView.resumeTimers()
        }
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        webView.resumeTimers()
    }

    override fun onDestroy() {
        stopService(Intent(this, MediaPlaybackService::class.java))
        webViewRef?.clear()
        webView.destroy()
        super.onDestroy()
    }

    inner class WinampJsBridge {

        @JavascriptInterface
        fun updatePlaybackState(playing: Boolean, title: String, artist: String, album: String) {
            isAudioPlaying = playing
            runOnUiThread {
                val intent = Intent(this@MainActivity, MediaPlaybackService::class.java).apply {
                    action = MediaPlaybackService.ACTION_UPDATE
                    putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, playing)
                    putExtra(MediaPlaybackService.EXTRA_TITLE, title)
                    putExtra(MediaPlaybackService.EXTRA_ARTIST, artist)
                    putExtra(MediaPlaybackService.EXTRA_ALBUM, album)
                }
                if (playing) {
                    ContextCompat.startForegroundService(this@MainActivity, intent)
                } else {
                    startService(intent)
                }
            }
        }

        @JavascriptInterface
        fun saveM3uFile(fileName: String, content: String): Boolean {
            val safeName = if (fileName.lowercase().endsWith(".m3u")) fileName else "$fileName.m3u"
            return try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, "audio/x-mpegurl")
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return false
                    contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(content.toByteArray(Charsets.UTF_8))
                    }
                } else {
                    @Suppress("DEPRECATION")
                    val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    if (!downloadsDir.exists()) downloadsDir.mkdirs()
                    val file = File(downloadsDir, safeName)
                    FileOutputStream(file).use { out ->
                        out.write(content.toByteArray(Charsets.UTF_8))
                    }
                }
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Playlist salvata in Download: $safeName",
                        Toast.LENGTH_LONG
                    ).show()
                }
                true
            } catch (_: Exception) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Errore durante il salvataggio in Download",
                        Toast.LENGTH_SHORT
                    ).show()
                }
                false
            }
        }

        @JavascriptInterface
        fun resolveLocalAudioTracks(entriesJson: String): String {
            data class DeviceAudio(
                val id: Long,
                val displayName: String,
                val displayLower: String,
                val displayNorm: String,
                val title: String,
                val artist: String,
                val album: String,
                val artistTitleNorm: String,
                val titleNorm: String,
                val durationSec: Int
            )

            val results = JSONArray()
            try {
                val queries = JSONArray(entriesJson)
                if (queries.length() == 0) return "[]"

                val deviceTracks = mutableListOf<DeviceAudio>()
                val projection = arrayOf(
                    MediaStore.Audio.Media._ID,
                    MediaStore.Audio.Media.DISPLAY_NAME,
                    MediaStore.Audio.Media.TITLE,
                    MediaStore.Audio.Media.ARTIST,
                    MediaStore.Audio.Media.ALBUM,
                    MediaStore.Audio.Media.DURATION
                )

                contentResolver.query(
                    MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                    projection,
                    null,
                    null,
                    null
                )?.use { cursor ->
                    val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                    val nameIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME)
                    val titleIdx = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE)
                    val artistIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST)
                    val albumIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM)
                    val durIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION)

                    while (cursor.moveToNext()) {
                        val id = cursor.getLong(idIdx)
                        val displayName = if (nameIdx >= 0) cursor.getString(nameIdx).orEmpty() else ""
                        val title = if (titleIdx >= 0) cursor.getString(titleIdx).orEmpty() else ""
                        val artistRaw = if (artistIdx >= 0) cursor.getString(artistIdx).orEmpty() else ""
                        val artist = if (artistRaw.equals("<unknown>", ignoreCase = true)) "" else artistRaw
                        val album = if (albumIdx >= 0) cursor.getString(albumIdx).orEmpty() else ""
                        val durMs = if (durIdx >= 0) cursor.getLong(durIdx) else 0L
                        val durSec = if (durMs > 1000L) (durMs / 1000L).toInt() else 180

                        deviceTracks.add(
                            DeviceAudio(
                                id = id,
                                displayName = displayName,
                                displayLower = displayName.lowercase(),
                                displayNorm = normalizeTrackKey(displayName),
                                title = title,
                                artist = artist,
                                album = album,
                                artistTitleNorm = normalizeTrackKey("$artist $title"),
                                titleNorm = normalizeTrackKey(title),
                                durationSec = durSec
                            )
                        )
                    }
                }

                if (deviceTracks.isEmpty()) return "[]"

                for (i in 0 until queries.length()) {
                    val q = queries.getJSONObject(i)
                    val qIndex = q.optInt("index", i)
                    val qFileName = q.optString("fileName", "")
                    val qExtinf = q.optString("extinfTitle", "")
                    val qFileLower = qFileName.lowercase()
                    val qFileNorm = normalizeTrackKey(qFileName)
                    val qTitleNorm = if (qExtinf.isNotBlank()) normalizeTrackKey(qExtinf) else ""

                    var matched: DeviceAudio? = null

                    // Tier 1: exact lowercase filename match
                    if (qFileLower.isNotBlank()) {
                        matched = deviceTracks.firstOrNull { it.displayLower == qFileLower }
                    }
                    // Tier 2: normalized filename match
                    if (matched == null && qFileNorm.isNotBlank()) {
                        matched = deviceTracks.firstOrNull { it.displayNorm == qFileNorm }
                    }
                    // Tier 3: normalized artist+title or title match
                    if (matched == null) {
                        val keys = listOf(qFileNorm, qTitleNorm).filter { it.isNotBlank() }
                        for (k in keys) {
                            matched = deviceTracks.firstOrNull {
                                (it.artistTitleNorm.isNotBlank() && it.artistTitleNorm == k) ||
                                    (it.titleNorm.isNotBlank() && it.titleNorm == k)
                            }
                            if (matched != null) break
                        }
                    }
                    // Tier 4: containment match for slightly renamed files
                    if (matched == null) {
                        val keys = listOf(qFileNorm, qTitleNorm).filter { it.length >= 4 }
                        for (k in keys) {
                            matched = deviceTracks.firstOrNull {
                                (it.displayNorm.length >= 4 && (it.displayNorm.contains(k) || k.contains(it.displayNorm))) ||
                                    (it.titleNorm.length >= 4 && (it.titleNorm.contains(k) || k.contains(it.titleNorm)))
                            }
                            if (matched != null) break
                        }
                    }

                    if (matched != null) {
                        val obj = JSONObject().apply {
                            put("index", qIndex)
                            put("mediaId", matched.id)
                            put("url", "https://appassets.androidplatform.net/local-audio/${matched.id}")
                            put("fileName", matched.displayName)
                            put("title", matched.title)
                            put("artist", matched.artist)
                            put("album", matched.album)
                            put("durationSec", matched.durationSec)
                        }
                        results.put(obj)
                    }
                }
            } catch (_: Exception) {
                return "[]"
            }
            return results.toString()
        }
    }
}
