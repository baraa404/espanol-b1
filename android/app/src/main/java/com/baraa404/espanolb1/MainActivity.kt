package com.baraa404.espanolb1

import android.annotation.SuppressLint
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: View
    private lateinit var webView: WebView
    private lateinit var loadingOverlay: View
    private lateinit var loadingProgress: ProgressBar
    private lateinit var loadingStatus: TextView
    private lateinit var btnSkipOffline: TextView

    private lateinit var updater: OtaUpdater
    private lateinit var assetResolver: LocalWebAssetResolver

    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var startupJob: Job? = null
    private var skipRevealJob: Job? = null
    private var pageLoaded = false
    private var loadingDismissed = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        rootContainer = findViewById(R.id.rootContainer)
        webView = findViewById(R.id.webView)
        loadingOverlay = findViewById(R.id.loadingOverlay)
        loadingProgress = findViewById(R.id.loadingProgress)
        loadingStatus = findViewById(R.id.loadingStatus)
        btnSkipOffline = findViewById(R.id.btnSkipOffline)

        applySystemBarInsets()
        applySystemBarAppearance(isSystemNightMode())

        updater = OtaUpdater(applicationContext)
        assetResolver = LocalWebAssetResolver(applicationContext, updater)

        configureServiceWorkerInterceptor()
        configureWebView()
        configureBackNavigation()

        btnSkipOffline.setOnClickListener {
            btnSkipOffline.visibility = View.GONE
            loadingStatus.setText(R.string.status_loading)
            updater.cancel()
        }

        startLoadingAnimation()
        runStartupFlow()
    }

    private fun startLoadingAnimation() {
        val logo = findViewById<View>(R.id.loadingLogo)
        val title = findViewById<View>(R.id.loadingTitle)
        val subtitle = findViewById<View>(R.id.loadingSubtitle)
        // Logo pops in, then gently floats.
        logo.alpha = 0f; logo.scaleX = 0.7f; logo.scaleY = 0.7f
        logo.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(550)
            .setInterpolator(android.view.animation.OvershootInterpolator(1.6f))
            .withEndAction {
                if (!loadingDismissed) {
                    android.animation.ObjectAnimator.ofFloat(logo, "translationY", 0f, -16f).apply {
                        duration = 1100
                        repeatMode = android.animation.ValueAnimator.REVERSE
                        repeatCount = android.animation.ValueAnimator.INFINITE
                        interpolator = android.view.animation.AccelerateDecelerateInterpolator()
                        start()
                    }
                }
            }.start()
        listOf(title, subtitle, loadingProgress, loadingStatus).forEachIndexed { i, v ->
            v.alpha = 0f; v.translationY = 24f
            v.animate().alpha(1f).translationY(0f).setStartDelay(180L + i * 110L)
                .setDuration(450).start()
        }
    }

    private fun applySystemBarInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    private fun isSystemNightMode(): Boolean {
        val mode = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        return mode == Configuration.UI_MODE_NIGHT_YES
    }

    @Suppress("DEPRECATION")
    private fun applySystemBarAppearance(isDark: Boolean) {
        val barColor = if (isDark) Color.BLACK else Color.parseColor("#F2F2F7")
        window.statusBarColor = barColor
        window.navigationBarColor = barColor
        rootContainer.setBackgroundColor(barColor)
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !isDark
        controller.isAppearanceLightNavigationBars = !isDark
    }

    private fun configureServiceWorkerInterceptor() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                ServiceWorkerController.getInstance().setServiceWorkerClient(
                    object : ServiceWorkerClient() {
                        override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? {
                            return assetResolver.shouldIntercept(request)
                        }
                    }
                )
            } catch (_: Exception) {
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.overScrollMode = View.OVER_SCROLL_NEVER

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
        }

        webView.addJavascriptInterface(NativeBridge(), "EspanolNative")
        webView.webChromeClient = WebChromeClient()

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetResolver.shouldIntercept(request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val uri: Uri = request.url ?: return false
                // Stay inside WebView for our app host; open external links in the system browser.
                if (BuildConfig.SITE_HOST.equals(uri.host, ignoreCase = true)) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }
            }

            override fun onPageFinished(view: WebView, url: String?) {
                super.onPageFinished(view, url)
                if (!pageLoaded) {
                    pageLoaded = true
                    // Wait one frame after initial paint so the course UI is visibly ready before fading out splash.
                    view.postDelayed({ dismissLoadingOverlay() }, 120L)
                }
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                super.onReceivedError(view, request, error)
                if (request.isForMainFrame && !loadingDismissed) {
                    dismissLoadingOverlay()
                }
            }
        }
    }

    private fun configureBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!loadingDismissed) {
                    // Let the user skip an ongoing check or exit cleanly during splash.
                    updater.cancel()
                    return
                }
                val js = """
                    (function() {
                      function vis(id) {
                        var el = document.getElementById(id);
                        return el && !el.classList.contains('hidden');
                      }
                      if (vis('wordPop')) { document.getElementById('wpClose').click(); return 'handled'; }
                      if (vis('tryPop')) { document.getElementById('tryPopSkip').click(); return 'handled'; }
                      if (vis('welcome')) { document.getElementById('welcomeSkip').click(); return 'handled'; }
                      if (vis('topBack')) { document.getElementById('topBack').click(); return 'handled'; }
                      if (window.EspanolApp && window.EspanolApp.state && window.EspanolApp.state.view !== 'path') {
                        window.EspanolApp.showView('path');
                        return 'handled';
                      }
                      return 'exit';
                    })();
                """.trimIndent()
                webView.evaluateJavascript(js) { result ->
                    if (result?.contains("handled") != true) {
                        if (webView.canGoBack()) {
                            webView.goBack()
                        } else {
                            isEnabled = false
                            onBackPressedDispatcher.onBackPressed()
                        }
                    }
                }
            }
        })
    }

    private fun runStartupFlow() {
        // Show "Open offline now" if the network check/update takes longer than 2 seconds.
        skipRevealJob = uiScope.launch {
            delay(2000L)
            if (!loadingDismissed) {
                btnSkipOffline.visibility = View.VISIBLE
            }
        }

        startupJob = uiScope.launch {
            val result = withContext(Dispatchers.IO) {
                updater.checkAndUpdate { message, percent ->
                    runOnUiThread {
                        loadingStatus.text = message
                        if (percent == null) {
                            loadingProgress.isIndeterminate = true
                        } else {
                            loadingProgress.isIndeterminate = false
                            loadingProgress.progress = percent
                        }
                    }
                }
            }

            skipRevealJob?.cancel()
            btnSkipOffline.visibility = View.GONE

            when (result) {
                is UpdateResult.Updated -> {
                    // Clear Chromium HTTP cache so fresh OTA chunks are never shadowed; preserves localStorage & IndexedDB.
                    webView.clearCache(true)
                    loadingStatus.text = "Updated to update #${updater.currentLocalManifest()?.update ?: 0}! Loading course…"
                }
                is UpdateResult.Offline -> {
                    loadingStatus.setText(R.string.status_offline)
                }
                is UpdateResult.TimedOut -> {
                    loadingStatus.text = "Connection slow — opening saved course…"
                }
                is UpdateResult.Skipped -> {
                    loadingStatus.setText(R.string.status_loading)
                }
                is UpdateResult.UpToDate -> {
                    loadingStatus.text = "On latest update #${updater.currentLocalManifest()?.update ?: 0}. Loading course…"
                }
                is UpdateResult.Failed -> {
                    loadingStatus.setText(R.string.status_loading)
                }
            }
            loadingProgress.isIndeterminate = true

            // Load the app on its real origin; LocalWebAssetResolver serves everything from disk/assets.
            webView.loadUrl("${BuildConfig.SITE_URL}/")

            // Safety deadline so the loading screen can never stay stuck.
            delay(4000L)
            dismissLoadingOverlay()
        }
    }

    private fun dismissLoadingOverlay() {
        if (loadingDismissed) return
        loadingDismissed = true
        skipRevealJob?.cancel()
        webView.visibility = View.VISIBLE
        loadingOverlay.animate()
            .alpha(0f)
            .setDuration(240L)
            .withEndAction {
                loadingOverlay.visibility = View.GONE
            }
            .start()
    }

    override fun onDestroy() {
        updater.cancel()
        uiScope.cancel()
        webView.destroy()
        super.onDestroy()
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun isAndroidApp(): Boolean = true

        @JavascriptInterface
        fun hasBundledTts(): Boolean = BuildConfig.BUNDLED_TTS

        @JavascriptInterface
        fun listSavedTtsClips(): String {
            val arr = org.json.JSONArray()
            for (name in assetResolver.listSavedTtsFilenames()) {
                arr.put(name)
            }
            return arr.toString()
        }

        @JavascriptInterface
        fun getBundleVersion(): String = updater.currentVersion()

        @JavascriptInterface
        fun setAppearance(isDark: Boolean) {
            runOnUiThread {
                applySystemBarAppearance(isDark)
            }
        }
    }
}
