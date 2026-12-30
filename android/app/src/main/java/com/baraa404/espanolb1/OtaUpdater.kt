package com.baraa404.espanolb1

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

sealed class UpdateResult {
    data class Offline(val version: String) : UpdateResult()
    data class UpToDate(val version: String) : UpdateResult()
    data class Updated(val version: String, val downloadedFiles: Int) : UpdateResult()
    data class TimedOut(val version: String) : UpdateResult()
    data class Skipped(val version: String) : UpdateResult()
    data class Failed(val version: String, val reason: String) : UpdateResult()
}

/**
 * Checks https://espanol-b1.pages.dev/app-manifest.json on app launch with strict timeouts.
 * - Offline: returns immediately with zero network wait.
 * - Same version: returns immediately and opens the existing local copy.
 * - New version: downloads only changed shell files into a staging directory, verifies
 *   SHA-256 hashes, and swaps atomically into `web-active/`.
 * - Slow/broken network or user skip: cleans up staging and keeps the previous local copy intact.
 */
class OtaUpdater(private val context: Context) {

    companion object {
        const val MANIFEST_CONNECT_TIMEOUT_MS = 3500
        const val MANIFEST_READ_TIMEOUT_MS = 3500
        const val MANIFEST_DEADLINE_MS = 5000L

        const val FILE_CONNECT_TIMEOUT_MS = 5000
        const val FILE_READ_TIMEOUT_MS = 10000
        const val UPDATE_OVERALL_DEADLINE_MS = 25000L

        private const val ACTIVE_DIR = "web-active"
        private const val STAGING_DIR = "web-staging"
        private const val BACKUP_DIR = "web-backup"
        private const val TTS_CACHE_DIR = "tts-cache"
        private const val MANIFEST_NAME = "app-manifest.json"
        private const val ASSETS_ROOT = "web"
    }

    val activeDir: File get() = File(context.filesDir, ACTIVE_DIR)
    val stagingDir: File get() = File(context.filesDir, STAGING_DIR)
    val backupDir: File get() = File(context.filesDir, BACKUP_DIR)
    val ttsCacheDir: File get() = File(context.filesDir, TTS_CACHE_DIR)

    private val cancelled = AtomicBoolean(false)
    private val currentConnection = AtomicReference<HttpURLConnection?>(null)

    fun cancel() {
        cancelled.set(true)
        try {
            currentConnection.getAndSet(null)?.disconnect()
        } catch (_: Exception) {
        }
    }

    fun hasActiveOtaBundle(): Boolean {
        val manifestFile = File(activeDir, MANIFEST_NAME)
        val indexFile = File(activeDir, "index.html")
        return manifestFile.isFile && indexFile.isFile
    }

    fun readBundledManifest(): OtaManifest? {
        return try {
            context.assets.open("$ASSETS_ROOT/$MANIFEST_NAME").bufferedReader().use {
                OtaManifest.parse(it.readText())
            }
        } catch (_: Exception) {
            null
        }
    }

    fun readActiveOtaManifest(): OtaManifest? {
        val f = File(activeDir, MANIFEST_NAME)
        if (!f.isFile) return null
        return try {
            OtaManifest.parse(f.readText())
        } catch (_: Exception) {
            null
        }
    }

    fun currentLocalManifest(): OtaManifest? {
        return readActiveOtaManifest() ?: readBundledManifest()
    }

    fun currentVersion(): String {
        return currentLocalManifest()?.version ?: "bundled"
    }

    /**
     * If a newer APK was installed whose bundled assets are newer than an old OTA folder
     * left on disk, discard the older OTA folder so the new APK bundle is used immediately.
     */
    fun reconcileBundledUpgrade() {
        val bundled = readBundledManifest() ?: return
        val ota = readActiveOtaManifest() ?: return
        if (bundled.builtAt.isNotEmpty() && ota.builtAt.isNotEmpty() && bundled.builtAt > ota.builtAt) {
            activeDir.deleteRecursively()
        }
    }

    fun isNetworkAvailable(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    fun checkAndUpdate(
        onStatus: (message: String, percent: Int?) -> Unit
    ): UpdateResult {
        reconcileBundledUpgrade()
        val localManifest = currentLocalManifest()
        val localVersion = localManifest?.version ?: "bundled"

        if (cancelled.get()) return UpdateResult.Skipped(localVersion)

        if (!isNetworkAvailable()) {
            onStatus("Offline — opening saved course…", null)
            return UpdateResult.Offline(localVersion)
        }

        onStatus("Checking for updates… (on update #${localManifest?.update ?: 0})", null)

        val checkStart = System.currentTimeMillis()
        val manifestUrl = "${BuildConfig.SITE_URL}/$MANIFEST_NAME?t=$checkStart"
        val manifestBytes = fetchBytes(
            urlString = manifestUrl,
            connectTimeoutMs = MANIFEST_CONNECT_TIMEOUT_MS,
            readTimeoutMs = MANIFEST_READ_TIMEOUT_MS,
            deadlineAtMs = checkStart + MANIFEST_DEADLINE_MS
        )

        if (cancelled.get()) return UpdateResult.Skipped(localVersion)
        if (manifestBytes == null) {
            val timedOut = System.currentTimeMillis() - checkStart >= MANIFEST_CONNECT_TIMEOUT_MS - 200
            return if (timedOut) {
                UpdateResult.TimedOut(localVersion)
            } else {
                UpdateResult.Failed(localVersion, "unreachable")
            }
        }

        val remoteJson = manifestBytes.toString(Charsets.UTF_8)
        val remoteManifest = OtaManifest.parse(remoteJson)
            ?: return UpdateResult.Failed(localVersion, "invalid-manifest")

        if (remoteManifest.version == localVersion) {
            return UpdateResult.UpToDate(localVersion)
        }

        // Prepare staging directory for incremental atomic update.
        val updateDeadline = System.currentTimeMillis() + UPDATE_OVERALL_DEADLINE_MS
        val staging = stagingDir
        staging.deleteRecursively()
        if (!staging.mkdirs()) {
            return UpdateResult.Failed(localVersion, "staging-mkdir")
        }

        val totalFiles = remoteManifest.files.size
        var completed = 0
        var downloadedCount = 0

        try {
            val localFiles = localManifest?.files.orEmpty()
            val hasOta = hasActiveOtaBundle()

            for ((relPath, entry) in remoteManifest.files) {
                if (cancelled.get()) {
                    staging.deleteRecursively()
                    return UpdateResult.Skipped(localVersion)
                }
                if (System.currentTimeMillis() > updateDeadline) {
                    staging.deleteRecursively()
                    return UpdateResult.TimedOut(localVersion)
                }

                val targetFile = File(staging, relPath)
                if (!targetFile.canonicalPath.startsWith(staging.canonicalPath + File.separator)) {
                    staging.deleteRecursively()
                    return UpdateResult.Failed(localVersion, "unsafe-path")
                }
                targetFile.parentFile?.mkdirs()

                val pct = ((completed * 100) / totalFiles.coerceAtLeast(1)).coerceIn(0, 99)
                onStatus("Updating to update #${remoteManifest.update} (${completed + 1}/$totalFiles)…", pct)

                // Reuse unchanged files locally when SHA-256 matches.
                val reused = localFiles[relPath]?.hash == entry.hash &&
                    copyLocalIfValid(relPath, targetFile, entry.hash, hasOta)

                if (!reused) {
                    val remaining = (updateDeadline - System.currentTimeMillis()).coerceAtLeast(1000L)
                    val ok = downloadFileVerified(
                        urlString = "${BuildConfig.SITE_URL}/$relPath",
                        dest = targetFile,
                        expectedHash = entry.hash,
                        connectTimeoutMs = minOf(FILE_CONNECT_TIMEOUT_MS, remaining.toInt()),
                        readTimeoutMs = minOf(FILE_READ_TIMEOUT_MS, remaining.toInt()),
                        deadlineAtMs = updateDeadline
                    )
                    if (!ok) {
                        staging.deleteRecursively()
                        return if (cancelled.get()) {
                            UpdateResult.Skipped(localVersion)
                        } else if (System.currentTimeMillis() > updateDeadline) {
                            UpdateResult.TimedOut(localVersion)
                        } else {
                            UpdateResult.Failed(localVersion, "download-failed:$relPath")
                        }
                    }
                    downloadedCount++
                }
                completed++
            }

            // Write verified manifest into staging.
            File(staging, MANIFEST_NAME).writeText(remoteJson, Charsets.UTF_8)
            onStatus("Applying update…", 100)

            // Atomic swap: active -> backup, staging -> active, delete backup.
            backupDir.deleteRecursively()
            if (activeDir.exists() && !activeDir.renameTo(backupDir)) {
                staging.deleteRecursively()
                return UpdateResult.Failed(localVersion, "swap-backup-failed")
            }
            if (!staging.renameTo(activeDir)) {
                // Roll back so the user always has a working app.
                if (backupDir.exists()) backupDir.renameTo(activeDir)
                staging.deleteRecursively()
                return UpdateResult.Failed(localVersion, "swap-activate-failed")
            }
            backupDir.deleteRecursively()

            return UpdateResult.Updated(remoteManifest.version, downloadedCount)
        } catch (e: Exception) {
            staging.deleteRecursively()
            return if (cancelled.get()) {
                UpdateResult.Skipped(localVersion)
            } else {
                UpdateResult.Failed(localVersion, e.message ?: "error")
            }
        }
    }

    private fun copyLocalIfValid(
        relPath: String,
        dest: File,
        expectedHash: String,
        hasOta: Boolean
    ): Boolean {
        try {
            if (hasOta) {
                val src = File(activeDir, relPath)
                if (src.isFile) {
                    val hash = copyAndHash(src.inputStream(), dest)
                    if (hash == expectedHash) return true
                }
            }
            context.assets.open("$ASSETS_ROOT/$relPath").use { input ->
                val hash = copyAndHash(input, dest)
                if (hash == expectedHash) return true
            }
        } catch (_: Exception) {
        }
        dest.delete()
        return false
    }

    private fun fetchBytes(
        urlString: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
        deadlineAtMs: Long
    ): ByteArray? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                useCaches = false
                instanceFollowRedirects = true
                setRequestProperty("Cache-Control", "no-cache")
            }
            currentConnection.set(conn)
            val code = conn.responseCode
            if (code != HttpURLConnection.HTTP_OK) return null

            val out = ByteArrayOutputStream()
            val buf = ByteArray(8192)
            BufferedInputStream(conn.inputStream).use { input ->
                while (true) {
                    if (cancelled.get() || System.currentTimeMillis() > deadlineAtMs) return null
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                }
            }
            out.toByteArray()
        } catch (_: Exception) {
            null
        } finally {
            currentConnection.compareAndSet(conn, null)
            try {
                conn?.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun downloadFileVerified(
        urlString: String,
        dest: File,
        expectedHash: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
        deadlineAtMs: Long
    ): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                useCaches = false
                instanceFollowRedirects = true
                setRequestProperty("Cache-Control", "no-cache")
            }
            currentConnection.set(conn)
            val code = conn.responseCode
            if (code != HttpURLConnection.HTTP_OK) return false

            val digest = MessageDigest.getInstance("SHA-256")
            val buf = ByteArray(16384)
            BufferedInputStream(conn.inputStream).use { input ->
                FileOutputStream(dest).use { output ->
                    while (true) {
                        if (cancelled.get() || System.currentTimeMillis() > deadlineAtMs) {
                            dest.delete()
                            return false
                        }
                        val n = input.read(buf)
                        if (n < 0) break
                        output.write(buf, 0, n)
                        digest.update(buf, 0, n)
                    }
                }
            }
            val actualHash = digest.digest().toHexString()
            if (actualHash != expectedHash) {
                dest.delete()
                return false
            }
            true
        } catch (_: Exception) {
            dest.delete()
            false
        } finally {
            currentConnection.compareAndSet(conn, null)
            try {
                conn?.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun copyAndHash(input: InputStream, dest: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buf = ByteArray(16384)
        input.use { src ->
            FileOutputStream(dest).use { dst ->
                while (true) {
                    val n = src.read(buf)
                    if (n < 0) break
                    dst.write(buf, 0, n)
                    digest.update(buf, 0, n)
                }
            }
        }
        return digest.digest().toHexString()
    }

    private fun ByteArray.toHexString(): String {
        val sb = StringBuilder(size * 2)
        for (b in this) {
            val v = b.toInt() and 0xFF
            sb.append(HEX_CHARS[v ushr 4])
            sb.append(HEX_CHARS[v and 0x0F])
        }
        return sb.toString()
    }
}

private const val HEX_CHARS = "0123456789abcdef"
