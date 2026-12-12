package com.dogoffurina.homeworkshower

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * 首次下载与增量更新网页。
 *
 * APK 不内置网页。首次启动下载完整站点，之后复用哈希一致的文件。
 *   filesDir/site/            当前生效的网页（WebView 从这里加载）
 *   filesDir/site.tmp/        下载中的临时目录
 *   filesDir/site.prev/       替换时暂存的上一版
 * 下载、校验和复制全部成功后才切换目录，版本随清单一起生效。
 */
object WebUpdater {

    private const val TIMEOUT_MS = 15000
    private val FILE_HASH = Regex("[0-9a-f]{64}")
    private val ASSET_PATH = Regex("[a-zA-Z0-9._/-]+")

    private fun isAndroidAsset(path: String) =
        path != "simple" && !path.startsWith("simple/") && path != ".nojekyll" && path != "CNAME"

    private fun isAssetPath(path: String) =
        path != "manifest.json" && ASSET_PATH.matches(path) &&
            path.split('/').none { it.isEmpty() || it == "." || it == ".." }

    /** Only files that passed hash verification count toward progress. */
    class Progress(val completed: Int, val total: Int) {
        val percent: Int get() = if (total > 0) (completed * 100L / total).toInt() else 100
    }

    class Result(val updatedFiles: Int, val versionCode: Int, val applied: Boolean, val message: String)

    private fun dirs(context: Context) = File(context.filesDir, "site") to File(context.filesDir, "site.tmp")
    private fun previousSite(context: Context) = File(context.filesDir, "site.prev")

    /** 只认实际已安装的清单；文件缺失或大小不符时，交给更新流程修复。 */
    @Synchronized
    fun localVersionCode(context: Context): Int {
        val (site, _) = dirs(context)
        val previous = previousSite(context)
        // Recover if the process stopped between the two directory renames.
        if (!site.exists() && previous.isDirectory) previous.renameTo(site)
        val version = installedVersion(site)
        if (version > 0) previous.deleteRecursively()
        return version
    }

    private fun installedVersion(site: File): Int {
        val file = File(site, "manifest.json")
        if (!file.isFile) return 0
        return try {
            val manifest = JSONObject(file.readText())
            val version = manifest.optInt("versionCode")
            if (version <= 0) return 0
            val files = manifest.optJSONArray("files") ?: return 0
            var hasIndex = false
            for (index in 0 until files.length()) {
                val item = files.optJSONObject(index) ?: return 0
                val path = item.optString("path")
                if (!isAssetPath(path)) return 0
                if (!isAndroidAsset(path)) continue
                val asset = File(site, path)
                val bytes = item.optLong("bytes", -1)
                if (!asset.isFile || (bytes >= 0 && asset.length() != bytes)) return 0
                if (path == "index.html") hasIndex = true
            }
            if (hasIndex) version else 0
        } catch (error: Exception) {
            0
        }
    }

    /**
     * 首次安装与增量更新共用同一个流程。同步阻塞，必须放在后台线程。
     *
     * @param targetManifest 目标清单（已下载并解析）；null 表示清单拉不到，直接失败
     */
    @Synchronized
    fun update(
        context: Context,
        targetManifest: JSONObject?,
        targetWebVersionCode: Int,
        sources: List<String> = UpdateChecker.DEFAULT_WEB_SOURCES,
        onProgress: (Progress) -> Unit = {},
        isCancelled: () -> Boolean = { false }
    ): Result {
        if (targetManifest == null || targetWebVersionCode <= 0 ||
            targetManifest.optInt("versionCode") != targetWebVersionCode
        ) {
            return Result(0, targetWebVersionCode, false, "拿不到网页清单")
        }
        val installed = localVersionCode(context)
        if (installed >= targetWebVersionCode) return Result(0, installed, true, "已是最新")
        if (isCancelled()) return Result(0, targetWebVersionCode, false, "已取消")

        val (site, temp) = dirs(context)
        if (!temp.deleteRecursively() || !temp.mkdirs()) {
            return Result(0, targetWebVersionCode, false, "无法创建网页下载目录")
        }

        val files = targetManifest.optJSONArray("files")
        if (files == null || files.length() == 0) {
            temp.deleteRecursively()
            return Result(0, targetWebVersionCode, false, "清单里没有文件")
        }

        // 收集要下载的文件（本地哈希一致就跳过）
        val downloads = mutableListOf<Pair<String, String>>() // 路径, 哈希
        val keep = mutableMapOf<String, String>()
        val seen = mutableSetOf<String>()
        val androidFiles = JSONArray()
        for (index in 0 until files.length()) {
            val item = files.optJSONObject(index) ?: JSONObject()
            val path = item.optString("path")
            val hash = item.optString("hash")
            if (!isAssetPath(path) || !FILE_HASH.matches(hash) || !seen.add(path)) {
                temp.deleteRecursively()
                return Result(0, targetWebVersionCode, false, "网页清单中的条目无效")
            }
            if (!isAndroidAsset(path)) continue
            keep[path] = hash
            androidFiles.put(item)
            val local = File(site, path)
            if (local.isFile && sha256(local) == hash) continue
            downloads.add(path to hash)
        }
        if ("index.html" !in keep) {
            temp.deleteRecursively()
            return Result(0, targetWebVersionCode, false, "网页清单缺少首页")
        }

        var downloaded = 0
        onProgress(Progress(downloaded, downloads.size))
        for ((path, hash) in downloads) {
            if (isCancelled()) {
                temp.deleteRecursively()
                return Result(0, targetWebVersionCode, false, "已取消")
            }
            val target = File(temp, path)
            target.parentFile?.mkdirs()

            var ok = false
            for (source in sources) {
                if (isCancelled()) break
                val url = source + path
                if (download(url, target) && sha256(target) == hash) {
                    ok = true
                    break
                }
                target.delete()
            }
            if (!ok) {
                temp.deleteRecursively()
                return Result(0, targetWebVersionCode, false, "下载失败：$path")
            }
            downloaded++
            onProgress(Progress(downloaded, downloads.size))
        }

        // Assemble the entire site before swapping it in, including unchanged files.
        try {
            for ((path, hash) in keep) {
                val staged = File(temp, path)
                if (!staged.isFile) File(site, path).copyTo(staged)
                if (sha256(staged) != hash) {
                    temp.deleteRecursively()
                    return Result(0, targetWebVersionCode, false, "校验失败：$path")
                }
            }
            val androidManifest = JSONObject(targetManifest.toString()).put("files", androidFiles)
            File(temp, "manifest.json").writeText(androidManifest.toString())
        } catch (error: Exception) {
            temp.deleteRecursively()
            return Result(0, targetWebVersionCode, false, "无法准备更新后的网页")
        }

        if (isCancelled()) {
            temp.deleteRecursively()
            return Result(0, targetWebVersionCode, false, "已取消")
        }

        val previous = previousSite(context)
        if (site.exists() && (!previous.deleteRecursively() || !site.renameTo(previous))) {
            temp.deleteRecursively()
            return Result(0, targetWebVersionCode, false, "无法替换网页目录")
        }
        if (!temp.renameTo(site)) {
            if (previous.isDirectory) previous.renameTo(site)
            temp.deleteRecursively()
            return Result(0, targetWebVersionCode, false, "无法替换网页目录")
        }
        previous.deleteRecursively()

        return Result(downloaded, targetWebVersionCode, true, if (downloaded == 0) "已是最新" else "已更新 $downloaded 个文件")
    }

    private fun download(url: String, target: File): Boolean {
        var connection: HttpURLConnection? = null
        return try {
            if (!url.startsWith("https://")) return false
            connection = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                requestMethod = "GET"
                instanceFollowRedirects = true
                setRequestProperty("Accept", "*/*")
            }
            val code = connection.responseCode
            if (code !in 200..299) return false

            connection.inputStream.use { input ->
                FileOutputStream(target).use { output -> input.copyTo(output, 16 * 1024) }
            }
            true
        } catch (error: Throwable) {
            false
        } finally {
            try {
                connection?.disconnect()
            } catch (ignored: Throwable) {
                /* 忽略 */
            }
        }
    }

    /** Only accept a manifest for the version selected at startup, not a stale mirror. */
    fun fetchManifest(info: UpdateChecker.VersionInfo): JSONObject? {
        val urls = (listOf(info.manifestUrl) + info.webSources.map { it + "manifest.json" }).distinct()
        for (url in urls) {
            val text = UpdateChecker.httpGet(url, TIMEOUT_MS) ?: continue
            val json = try { JSONObject(text) } catch (error: Exception) { continue }
            if (json.optInt("versionCode") == info.webVersionCode &&
                (json.optJSONArray("files")?.length() ?: 0) > 0
            ) return json
        }
        return fromSupabase(info)
    }

    /** 回退：把 Supabase 的 app_web_manifest 表拼成同样结构的清单 */
    private fun fromSupabase(info: UpdateChecker.VersionInfo): JSONObject? {
        if (UpdateChecker.supabaseWebRelease()?.optInt("version_code") != info.webVersionCode) return null
        val files = UpdateChecker.supabaseGet("app_web_manifest?select=path,hash,bytes&limit=1000", TIMEOUT_MS)
            ?: return null
        if (files.length() == 0 ||
            UpdateChecker.supabaseWebRelease()?.optInt("version_code") != info.webVersionCode
        ) return null
        return JSONObject()
            .put("version", info.webVersion)
            .put("versionCode", info.webVersionCode)
            .put("entry", info.entry)
            .put("files", files)
    }

    private fun sha256(file: File): String? {
        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(32 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    digest.update(buffer, 0, read)
                }
            }
            digest.digest().joinToString("") { "%02x".format(it) }
        } catch (error: Throwable) {
            null
        }
    }

}
