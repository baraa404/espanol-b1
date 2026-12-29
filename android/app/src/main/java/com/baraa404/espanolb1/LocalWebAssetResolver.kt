package com.baraa404.espanolb1

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL

/**
 * Intercepts WebView requests for the Español B1 host (https://espanol-b1.pages.dev)
 * so the app runs 100% offline on the same real origin (preserving localStorage and
 * IndexedDB progress across updates and offline/online sessions).
 *
 * Resolution order:
 * - /sw.js       -> self-unregistering stub (native OTA replaces SW caching)
 * - /audio/...   -> null (WebView streams / saves to IndexedDB directly from the website)
 * - /tts/...     -> local tts-cache -> bundled APK assets/web/tts -> fetch & cache to disk (with Range 206 support)
 * - App shell    -> filesDir/web-active/ (latest OTA) -> bundled APK assets/web/
 */
class LocalWebAssetResolver(
    private val context: Context,
    private val updater: OtaUpdater
) {
    companion object {
        private const val ASSETS_ROOT = "web"
        private val RANGE_REGEX = Regex("^bytes=(\\d+)-(\\d*)$")
        private const val NOOP_SW_JS =
            "self.addEventListener('install',function(){self.skipWaiting()});" +
            "self.addEventListener('activate',function(e){e.waitUntil(self.registration.unregister())});"
    }

    fun shouldIntercept(request: WebResourceRequest): WebResourceResponse? {
        if (!request.method.equals("GET", ignoreCase = true)) return null
        val uri: Uri = request.url ?: return null
        if (!BuildConfig.SITE_HOST.equals(uri.host, ignoreCase = true)) return null

        val rawPath = (uri.path ?: "/").trimStart('/')
        val relPath = if (rawPath.isEmpty()) "index.html" else rawPath

        if (!OtaManifest.isSafeRelativePath(relPath)) return null

        // Never let a Service Worker hijack local OTA bundles inside the Android container.
        if (relPath == "sw.js") {
            val bytes = NOOP_SW_JS.toByteArray(Charsets.UTF_8)
            return WebResourceResponse(
                "application/javascript",
                "UTF-8",
                200,
                "OK",
                mapOf(
                    "Cache-Control" to "no-store",
                    "Content-Length" to bytes.size.toString()
                ),
                ByteArrayInputStream(bytes)
            )
        }

        // Lesson MP3 tracks (1.2 GB) are streamed or downloaded into IndexedDB in-app.
        if (relPath.startsWith("audio/")) {
            return null
        }

        val rangeHeader = request.requestHeaders?.entries
            ?.firstOrNull { it.key.equals("Range", ignoreCase = true) }
            ?.value

        // Voice clips: check disk cache -> APK bundled assets -> fetch on demand and cache.
        if (relPath.startsWith("tts/")) {
            return serveTtsClip(relPath, rangeHeader)
        }

        // App shell files: check active OTA directory first, then bundled APK assets.
        return serveAppShellFile(relPath, rangeHeader)
    }

    private fun serveAppShellFile(relPath: String, rangeHeader: String?): WebResourceResponse? {
        val mime = guessMimeType(relPath)
        val encoding = if (isTextMime(mime)) "UTF-8" else null

        if (updater.hasActiveOtaBundle()) {
            val otaFile = File(updater.activeDir, relPath)
            if (otaFile.isFile) {
                return buildFileResponse(otaFile, mime, encoding, rangeHeader)
            }
        }

        return buildAssetResponse("$ASSETS_ROOT/$relPath", mime, encoding, rangeHeader)
    }

    private fun serveTtsClip(relPath: String, rangeHeader: String?): WebResourceResponse? {
        val clipName = relPath.removePrefix("tts/")
        if (!OtaManifest.isSafeRelativePath(clipName)) return null
        val mime = guessMimeType(relPath)

        // 1. Check on-device TTS cache (for any new clips added after APK build).
        val cached = File(updater.ttsCacheDir, clipName)
        if (cached.isFile && cached.length() > 0L) {
            return buildFileResponse(cached, mime, null, rangeHeader)
        }

        // 2. Check bundled APK assets (all 4,050 pre-packaged clips).
        val assetResp = buildAssetResponse("$ASSETS_ROOT/$relPath", mime, null, rangeHeader)
        if (assetResp != null) return assetResp

        // 3. Fallback: fetch newly added clip from website & persist locally for future offline use.
        val downloaded = fetchAndCacheTtsClip(relPath, cached)
        if (downloaded) {
            return buildFileResponse(cached, mime, null, rangeHeader)
        }
        return null
    }

    @Volatile
    private var cachedBundledTts: Set<String>? = null

    /**
     * Returns all TTS clip filenames available offline right now:
     * the clips bundled in the APK (`assets/web/tts/`) plus any newly added clips
     * previously downloaded to `filesDir/tts-cache/`.
     */
    fun listSavedTtsFilenames(): Set<String> {
        val bundled = cachedBundledTts ?: run {
            val loaded = try {
                context.assets.list("$ASSETS_ROOT/tts")?.toSet().orEmpty()
            } catch (_: Exception) {
                emptySet()
            }
            cachedBundledTts = loaded
            loaded
        }

        val out = HashSet<String>(bundled.size + 64)
        out.addAll(bundled)
        try {
            updater.ttsCacheDir.listFiles()?.forEach { f ->
                if (f.isFile && !f.name.endsWith(".tmp") && f.length() > 0L) {
                    out.add(f.name)
                }
            }
        } catch (_: Exception) {
        }
        return out
    }

    private fun fetchAndCacheTtsClip(relPath: String, dest: File): Boolean {
        var conn: HttpURLConnection? = null
        val tmp = File(dest.parentFile ?: updater.ttsCacheDir, "${dest.name}.${Thread.currentThread().id}.tmp")
        return try {
            dest.parentFile?.mkdirs()
            conn = (URL("${BuildConfig.SITE_URL}/$relPath").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 4000
                readTimeout = 6000
                instanceFollowRedirects = true
            }
            if (conn.responseCode != HttpURLConnection.HTTP_OK) return false
            val ct = (conn.contentType ?: "").lowercase()
            if (ct.contains("text/html")) return false

            conn.inputStream.use { input ->
                FileOutputStream(tmp).use { output ->
                    input.copyTo(output)
                }
            }
            if (tmp.length() <= 0L) {
                tmp.delete()
                return false
            }
            if (dest.exists()) dest.delete()
            tmp.renameTo(dest)
        } catch (_: Exception) {
            tmp.delete()
            false
        } finally {
            try {
                conn?.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun buildFileResponse(
        file: File,
        mime: String,
        encoding: String?,
        rangeHeader: String?
    ): WebResourceResponse? {
        val total = file.length()
        val range = parseRange(rangeHeader, total)
        if (range != null) {
            val (start, end) = range
            val sliceLen = (end - start + 1).toInt()
            val bytes = ByteArray(sliceLen)
            RandomAccessFile(file, "r").use { raf ->
                raf.seek(start)
                raf.readFully(bytes)
            }
            return WebResourceResponse(
                mime,
                encoding,
                206,
                "Partial Content",
                mapOf(
                    "Content-Range" to "bytes $start-$end/$total",
                    "Content-Length" to sliceLen.toString(),
                    "Accept-Ranges" to "bytes",
                    "Cache-Control" to "no-store"
                ),
                ByteArrayInputStream(bytes)
            )
        }
        return WebResourceResponse(
            mime,
            encoding,
            200,
            "OK",
            mapOf(
                "Content-Length" to total.toString(),
                "Accept-Ranges" to "bytes",
                "Cache-Control" to "no-store"
            ),
            FileInputStream(file)
        )
    }

    private fun buildAssetResponse(
        assetPath: String,
        mime: String,
        encoding: String?,
        rangeHeader: String?
    ): WebResourceResponse? {
        if (rangeHeader != null) {
            // Try zero-copy uncompressed AssetFileDescriptor first (all .m4a files are noCompress).
            try {
                context.assets.openFd(assetPath).use { afd ->
                    val total = afd.length
                    val range = parseRange(rangeHeader, total)
                    if (range != null) {
                        val (start, end) = range
                        val sliceLen = (end - start + 1).toInt()
                        val bytes = ByteArray(sliceLen)
                        afd.createInputStream().use { stream ->
                            skipFully(stream, start)
                            readFully(stream, bytes)
                        }
                        return WebResourceResponse(
                            mime,
                            encoding,
                            206,
                            "Partial Content",
                            mapOf(
                                "Content-Range" to "bytes $start-$end/$total",
                                "Content-Length" to sliceLen.toString(),
                                "Accept-Ranges" to "bytes",
                                "Cache-Control" to "no-store"
                            ),
                            ByteArrayInputStream(bytes)
                        )
                    }
                }
            } catch (_: Exception) {
                // Fall back to reading asset bytes if compressed.
            }

            return try {
                val all = context.assets.open(assetPath).use { it.readBytes() }
                val total = all.size.toLong()
                val range = parseRange(rangeHeader, total)
                if (range != null) {
                    val (start, end) = range
                    val slice = all.copyOfRange(start.toInt(), (end + 1).toInt())
                    WebResourceResponse(
                        mime,
                        encoding,
                        206,
                        "Partial Content",
                        mapOf(
                            "Content-Range" to "bytes $start-$end/$total",
                            "Content-Length" to slice.size.toString(),
                            "Accept-Ranges" to "bytes",
                            "Cache-Control" to "no-store"
                        ),
                        ByteArrayInputStream(slice)
                    )
                } else {
                    WebResourceResponse(
                        mime,
                        encoding,
                        200,
                        "OK",
                        mapOf(
                            "Content-Length" to total.toString(),
                            "Accept-Ranges" to "bytes",
                            "Cache-Control" to "no-store"
                        ),
                        ByteArrayInputStream(all)
                    )
                }
            } catch (_: Exception) {
                null
            }
        }

        return try {
            val stream = context.assets.open(assetPath)
            val headers = LinkedHashMap<String, String>()
            headers["Accept-Ranges"] = "bytes"
            headers["Cache-Control"] = "no-store"
            try {
                context.assets.openFd(assetPath).use { afd ->
                    headers["Content-Length"] = afd.length.toString()
                }
            } catch (_: Exception) {
            }
            WebResourceResponse(mime, encoding, 200, "OK", headers, stream)
        } catch (_: Exception) {
            null
        }
    }

    private fun parseRange(rangeHeader: String?, total: Long): Pair<Long, Long>? {
        if (rangeHeader.isNullOrBlank() || total <= 0L) return null
        val match = RANGE_REGEX.matchEntire(rangeHeader.trim()) ?: return null
        val start = match.groupValues[1].toLongOrNull() ?: return null
        val endRaw = match.groupValues[2]
        val end = if (endRaw.isEmpty()) total - 1 else (endRaw.toLongOrNull() ?: return null).coerceAtMost(total - 1)
        if (start < 0L || start > end || start >= total) return null
        return start to end
    }

    private fun skipFully(stream: java.io.InputStream, bytesToSkip: Long) {
        var remaining = bytesToSkip
        while (remaining > 0L) {
            val skipped = stream.skip(remaining)
            if (skipped <= 0L) {
                if (stream.read() == -1) break
                remaining--
            } else {
                remaining -= skipped
            }
        }
    }

    private fun readFully(stream: java.io.InputStream, dst: ByteArray) {
        var offset = 0
        while (offset < dst.size) {
            val n = stream.read(dst, offset, dst.size - offset)
            if (n < 0) break
            offset += n
        }
    }

    private fun guessMimeType(path: String): String {
        val ext = path.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "webmanifest" -> "application/manifest+json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "ico" -> "image/x-icon"
            "m4a", "mp4" -> "audio/mp4"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "ogg" -> "audio/ogg"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "txt" -> "text/plain"
            else -> "application/octet-stream"
        }
    }

    private fun isTextMime(mime: String): Boolean {
        return mime.startsWith("text/") ||
            mime == "application/javascript" ||
            mime == "application/json" ||
            mime == "application/manifest+json" ||
            mime == "image/svg+xml"
    }
}
