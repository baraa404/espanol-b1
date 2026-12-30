package com.baraa404.espanolb1

import org.json.JSONObject

data class ManifestFile(
    val hash: String,
    val size: Long
)

data class OtaManifest(
    val schema: Int,
    val version: String,
    val update: Int = 0,
    val builtAt: String,
    val files: Map<String, ManifestFile>
) {
    companion object {
        fun parse(jsonText: String): OtaManifest? {
            return try {
                val root = JSONObject(jsonText)
                val schema = root.optInt("schema", -1)
                val version = root.optString("version", "").trim()
                val builtAt = root.optString("builtAt", "").trim()
                val update = root.optInt("update", 0)
                val filesObj = root.optJSONObject("files") ?: return null
                if (schema != 1 || version.isEmpty()) return null

                val map = LinkedHashMap<String, ManifestFile>()
                val keys = filesObj.keys()
                while (keys.hasNext()) {
                    val relPath = keys.next()
                    if (!isSafeRelativePath(relPath)) return null
                    val entry = filesObj.optJSONObject(relPath) ?: return null
                    val hash = entry.optString("hash", "").trim().lowercase()
                    val size = entry.optLong("size", -1L)
                    if (hash.length != 64 || size < 0L) return null
                    map[relPath] = ManifestFile(hash = hash, size = size)
                }
                if (map.isEmpty() || !map.containsKey("index.html")) return null
                OtaManifest(schema = schema, version = version, update = update, builtAt = builtAt, files = map)
            } catch (_: Exception) {
                null
            }
        }

        fun isSafeRelativePath(relPath: String): Boolean {
            if (relPath.isEmpty() || relPath.startsWith("/") || relPath.contains("\\") || relPath.contains("\u0000")) {
                return false
            }
            val segments = relPath.split("/")
            for (seg in segments) {
                if (seg.isEmpty() || seg == "." || seg == "..") return false
            }
            return true
        }
    }
}
