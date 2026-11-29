package com.example.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.DownloadListener
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView

private val TRUSTED_LOCAL_HOSTS = setOf("127.0.0.1", "localhost", "appassets.androidplatform.net")

private fun isTrustedLocalHost(host: String?): Boolean {
    return host != null && TRUSTED_LOCAL_HOSTS.contains(host.lowercase())
}

private fun isTrustedMainFrameOrigin(rawUrl: String?): Boolean {
    if (rawUrl.isNullOrBlank()) return false
    val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
    val scheme = uri.scheme?.lowercase() ?: return false
    if (scheme != "http" && scheme != "https") return false
    return isTrustedLocalHost(uri.host)
}

private fun sanitizeBundledAssetPath(rawPath: String?): String {
    var path = rawPath ?: "/index.html"
    if (path == "/" || path.isEmpty()) path = "/index.html"
    while (path.startsWith("/") || path.startsWith("./")) {
        path = if (path.startsWith("./")) path.substring(2) else path.substring(1)
    }
    val cleanSegments = path.split("/").filter { it.isNotEmpty() && it != "." && it != ".." }
    val normalized = cleanSegments.joinToString("/")
    return if (normalized.isEmpty()) "index.html" else normalized
}

private class AndroidHapticBridge(private val webView: WebView) {
    @Volatile
    var currentMainFrameOriginAllowed: Boolean = true

    @JavascriptInterface
    fun performHaptic(kind: String) {
        if (!currentMainFrameOriginAllowed) return
        val code = when (kind) {
            "selection" -> HapticFeedbackConstants.CLOCK_TICK
            "impact_light" -> HapticFeedbackConstants.KEYBOARD_TAP
            "impact_medium" -> HapticFeedbackConstants.CONTEXT_CLICK
            "impact_heavy" -> HapticFeedbackConstants.LONG_PRESS
            "success" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.CONFIRM
            } else {
                HapticFeedbackConstants.KEYBOARD_TAP
            }
            "warning" -> HapticFeedbackConstants.LONG_PRESS
            "error" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.REJECT
            } else {
                HapticFeedbackConstants.LONG_PRESS
            }
            else -> HapticFeedbackConstants.KEYBOARD_TAP
        }
        webView.post {
            if (isTrustedMainFrameOrigin(webView.url)) {
                webView.performHapticFeedback(code)
            }
        }
    }

    @JavascriptInterface
    fun getNativeAppInfo(): String {
        if (!currentMainFrameOriginAllowed) return "{}"
        val ctx = webView.context
        val pkgName = ctx.packageName
        var versionName = com.example.BuildConfig.VERSION_NAME
        var versionCode = com.example.BuildConfig.VERSION_CODE.toLong()
        var installerPkg: String? = null
        try {
            val pm = ctx.packageManager
            val pInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkgName, android.content.pm.PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkgName, 0)
            }
            versionName = pInfo.versionName ?: versionName
            versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pInfo.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                pInfo.versionCode.toLong()
            }
            installerPkg = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                pm.getInstallSourceInfo(pkgName).installingPackageName
            } else {
                @Suppress("DEPRECATION")
                pm.getInstallerPackageName(pkgName)
            }
        } catch (_: Exception) {
            // fallback to compiled defaults
        }
        val safeInstaller = installerPkg?.replace("\"", "") ?: ""
        return """{"packageName":"$pkgName","versionName":"$versionName","versionCode":$versionCode,"installerPackageName":"$safeInstaller","playInAppUpdateAvailable":false,"bundledWebView":true}"""
    }
}

private fun isExternalReleaseOrApkUri(uri: Uri?): Boolean {
    if (uri == null || uri.scheme?.lowercase() != "https") return false
    val path = uri.path?.lowercase() ?: ""
    val host = uri.host?.lowercase() ?: ""
    return path.endsWith(".apk") ||
        (host == "github.com" && path.contains("/releases/")) ||
        host.endsWith("githubusercontent.com")
}

private fun openExternalReleaseUrl(context: Context, rawUrl: String?): Boolean {
    if (rawUrl.isNullOrBlank()) return false
    val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
    if (!isExternalReleaseOrApkUri(uri)) return false
    return runCatching {
        val intent = Intent(Intent.ACTION_VIEW, uri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
    }.getOrDefault(false)
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun DentalCareWebView(
    url: String,
    modifier: Modifier = Modifier,
    onWebViewCreated: ((WebView) -> Unit)? = null
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var webViewInstance by remember { mutableStateOf<WebView?>(null) }
    var loadingProgress by remember { mutableIntStateOf(0) }
    var isLoading by remember { mutableStateOf(true) }
    var uploadMessage by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }

    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val uri = result.data?.data
            val clipData = result.data?.clipData
            val results = when {
                clipData != null -> Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
                uri != null -> arrayOf(uri)
                else -> null
            }
            uploadMessage?.onReceiveValue(results)
        } else {
            uploadMessage?.onReceiveValue(null)
        }
        uploadMessage = null
    }

    // Handle back button for in-app web navigation
    BackHandler(enabled = webViewInstance?.canGoBack() == true) {
        webViewInstance?.goBack()
    }

    Box(modifier = modifier.fillMaxSize()) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(android.graphics.Color.parseColor("#0a0e27"))
                    isHapticFeedbackEnabled = true
                    val bridge = AndroidHapticBridge(this)
                    addJavascriptInterface(bridge, "AndroidBridge")

                    // GE-0036B N0 (NEXT-001 / NEXT-002): Least-privilege WebView hardening
                    // - allowFileAccess = false, allowFileAccessFromFileURLs = false, allowUniversalAccessFromFileURLs = false
                    // - allowContentAccess = true preserved strictly for content:// Android document/photo picker URIs
                    // - mixedContentMode = MIXED_CONTENT_NEVER_ALLOW
                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        allowFileAccess = false
                        allowContentAccess = true
                        @Suppress("DEPRECATION")
                        allowFileAccessFromFileURLs = false
                        @Suppress("DEPRECATION")
                        allowUniversalAccessFromFileURLs = false
                        loadWithOverviewMode = true
                        useWideViewPort = true
                        setSupportZoom(false)
                        cacheMode = WebSettings.LOAD_NO_CACHE
                        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    }
                    clearCache(true)

                    webViewClient = object : WebViewClient() {
                        override fun shouldInterceptRequest(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): android.webkit.WebResourceResponse? {
                            val reqUrl = request?.url ?: return super.shouldInterceptRequest(view, request)
                            val host = reqUrl.host ?: ""
                            if (isTrustedLocalHost(host)) {
                                val path = sanitizeBundledAssetPath(reqUrl.path)
                                val assetPath = "www/$path"
                                val isStatic = path.contains(".") && !path.endsWith(".html")

                                val mime = when {
                                    path.endsWith(".html") -> "text/html"
                                    path.endsWith(".js") || path.endsWith(".mjs") -> "application/javascript"
                                    path.endsWith(".css") -> "text/css"
                                    path.endsWith(".svg") -> "image/svg+xml"
                                    path.endsWith(".json") || path.endsWith(".webmanifest") -> "application/json"
                                    path.endsWith(".png") -> "image/png"
                                    path.endsWith(".webp") -> "image/webp"
                                    path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg"
                                    path.endsWith(".ico") -> "image/x-icon"
                                    path.endsWith(".woff2") -> "font/woff2"
                                    path.endsWith(".woff") -> "font/woff"
                                    path.endsWith(".ttf") -> "font/ttf"
                                    path.endsWith(".apk") -> "application/vnd.android.package-archive"
                                    path.endsWith(".mobileconfig") -> "application/x-apple-aspen-config"
                                    else -> "text/html"
                                }

                                val stream = try {
                                    ctx.assets.open(assetPath)
                                } catch (e: Exception) {
                                    if (isStatic) null else {
                                        try { ctx.assets.open("www/index.html") } catch (e2: Exception) { null }
                                    }
                                }

                                if (stream != null) {
                                    val headers = mapOf(
                                        "Access-Control-Allow-Origin" to "https://appassets.androidplatform.net",
                                        "X-Content-Type-Options" to "nosniff",
                                        "Cache-Control" to "no-store, no-cache, must-revalidate"
                                    )
                                    return android.webkit.WebResourceResponse(
                                        mime,
                                        "UTF-8",
                                        200,
                                        "OK",
                                        headers,
                                        stream
                                    )
                                }
                            }
                            return super.shouldInterceptRequest(view, request)
                        }

                        override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                            bridge.currentMainFrameOriginAllowed = isTrustedMainFrameOrigin(url)
                            isLoading = true
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            bridge.currentMainFrameOriginAllowed = isTrustedMainFrameOrigin(url)
                            isLoading = false
                        }

                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                            val reqUri = request?.url ?: return false
                            val scheme = reqUri.scheme?.lowercase() ?: ""
                            val host = reqUri.host ?: ""
                            // GE-0036B N0 (NEXT-005): Strict navigation allowlist
                            if ((scheme == "http" || scheme == "https") && isTrustedLocalHost(host)) {
                                bridge.currentMainFrameOriginAllowed = true
                                return false
                            }
                            if (scheme == "tel" || scheme == "sms" || scheme == "mailto") {
                                runCatching {
                                    ctx.startActivity(Intent(Intent.ACTION_VIEW, reqUri).apply {
                                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                    })
                                }
                                return true
                            }
                            if (isExternalReleaseOrApkUri(reqUri)) {
                                openExternalReleaseUrl(ctx, reqUri.toString())
                                return true
                            }
                            // Block all other untrusted top-level navigations inside the WebView
                            return true
                        }

                        override fun onReceivedError(
                            view: WebView?,
                            request: WebResourceRequest?,
                            error: android.webkit.WebResourceError?
                        ) {
                            super.onReceivedError(view, request, error)
                            if (request?.isForMainFrame == true) {
                                android.util.Log.e("DentalCareWebView", "Main frame load error: ${error?.description}")
                                view?.postDelayed({
                                    view.reload()
                                }, 400)
                            }
                        }
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            loadingProgress = newProgress
                            if (newProgress >= 100) isLoading = false
                        }

                        override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                            return true
                        }

                        override fun onShowFileChooser(
                            view: WebView?,
                            filePathCallback: ValueCallback<Array<Uri>>?,
                            fileChooserParams: FileChooserParams?
                        ): Boolean {
                            uploadMessage?.onReceiveValue(null)
                            uploadMessage = filePathCallback
                            val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                                type = "*/*"
                                addCategory(Intent.CATEGORY_OPENABLE)
                            }
                            try {
                                filePickerLauncher.launch(intent)
                            } catch (e: Exception) {
                                uploadMessage?.onReceiveValue(null)
                                uploadMessage = null
                                return false
                            }
                            return true
                        }
                    }

                    setDownloadListener(DownloadListener { downloadUrl, _, _, mimetype, _ ->
                        val isApkMime = mimetype?.equals("application/vnd.android.package-archive", ignoreCase = true) == true
                        if (isApkMime || isExternalReleaseOrApkUri(runCatching { Uri.parse(downloadUrl) }.getOrNull())) {
                            openExternalReleaseUrl(ctx, downloadUrl)
                        }
                    })

                    loadUrl(url)
                    webViewInstance = this
                    onWebViewCreated?.invoke(this)
                }
            },
            update = { view ->
                // Keep view active
            }
        )
    }

    DisposableEffect(lifecycleOwner, webViewInstance) {
        var skippedInitialResume = false
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (!skippedInitialResume) {
                    skippedInitialResume = true
                    return@LifecycleEventObserver
                }
                webViewInstance?.post {
                    webViewInstance?.evaluateJavascript(
                        "window.dispatchEvent(new Event('minadental:native-resume'));",
                        null
                    )
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            webViewInstance?.destroy()
        }
    }
}
