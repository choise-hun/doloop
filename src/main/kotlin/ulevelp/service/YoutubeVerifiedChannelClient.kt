package ulevelp.service

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.future.await
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import org.slf4j.LoggerFactory
import ulevelp.service.YoutubeDataPlaylistClient.Companion.youtubeApiError
import ulevelp.service.YoutubeDataPlaylistClient.Companion.youtubeUnavailable
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets.UTF_8
import java.time.Duration

data class YoutubeChannelLookup(val parameter: String, val value: String)
data class YoutubeChannelMetadata(val id: String, val uploadsId: String?, val title: String, val customUrl: String?)
data class YoutubeChannelCandidate(val videoId: String, val title: String, val sourceLabel: String, val isUploadFallback: Boolean)
data class YoutubeChannelScan(
    val items: List<YoutubeChannelCandidate>,
    val matchedPlaylists: Int,
    val scannedUploadPages: Int,
    val uploadsTruncated: Boolean
)
data class YoutubeVideoMetadata(val title: String, val channelTitle: String, val isAvailable: Boolean)

interface YoutubeChannelClient {
    suspend fun resolveChannel(lookup: YoutubeChannelLookup): YoutubeChannelMetadata?
    suspend fun scanChannelOnDemand(
        channelId: String,
        uploadsPlaylistId: String,
        keywords: List<String>,
        uploadsMaxPages: Int
    ): YoutubeChannelScan
    suspend fun fetchVideos(videoIds: List<String>): Map<String, YoutubeVideoMetadata>
}

class YoutubeVerifiedChannelClient(
    private val apiKey: String? = System.getenv("YOUTUBE_DATA_API_KEY")?.takeIf { it.isNotBlank() },
    private val endpoint: String = "https://www.googleapis.com/youtube/v3",
    private val timeout: Duration = Duration.ofSeconds(5),
    private val httpClient: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()
) : YoutubeChannelClient {
    private val logger = LoggerFactory.getLogger(javaClass)

    override suspend fun resolveChannel(lookup: YoutubeChannelLookup): YoutubeChannelMetadata? {
        val item = page("channels", mapOf("part" to "snippet,contentDetails", lookup.parameter to lookup.value))
            .items.firstOrNull() ?: return null
        return YoutubeChannelMetadata(
            item.str("id") ?: throw youtubeApiError(),
            item.obj("contentDetails")?.obj("relatedPlaylists")?.str("uploads"),
            item.obj("snippet")?.str("title") ?: throw youtubeApiError(),
            item.obj("snippet")?.str("customUrl")
        )
    }

    override suspend fun scanChannelOnDemand(
        channelId: String,
        uploadsPlaylistId: String,
        keywords: List<String>,
        uploadsMaxPages: Int
    ): YoutubeChannelScan {
        require(uploadsMaxPages in 1..20)
        val playlists = linkedMapOf<String, String>()
        scanPages("playlists", mapOf("part" to "snippet,contentDetails", "channelId" to channelId), maxPages = 2) { items ->
            for (item in items) {
                if (playlists.size == 5) break
                val id = item.str("id") ?: continue
                val title = item.obj("snippet")?.str("title") ?: continue
                if (keywords.any { title.contains(it, ignoreCase = true) }) playlists.putIfAbsent(id, title)
            }
        }

        val candidates = linkedMapOf<String, YoutubeChannelCandidate>()
        for ((id, title) in playlists) {
            scanPlaylist(id, maxPages = 4) { videoId, videoTitle ->
                candidates.putIfAbsent(videoId, YoutubeChannelCandidate(videoId, videoTitle, "재생목록: $title", false))
            }
        }
        val (uploadPages, truncated) = scanPlaylist(uploadsPlaylistId, uploadsMaxPages) { videoId, title ->
            if (keywords.any { title.contains(it, ignoreCase = true) }) {
                candidates.putIfAbsent(videoId, YoutubeChannelCandidate(videoId, title, "uploads 누락 보완", true))
            }
        }
        return YoutubeChannelScan(candidates.values.toList(), playlists.size, uploadPages, truncated)
    }

    override suspend fun fetchVideos(videoIds: List<String>): Map<String, YoutubeVideoMetadata> {
        require(videoIds.size in 1..50)
        return page("videos", mapOf("part" to "snippet,status", "id" to videoIds.joinToString(",")))
            .items.associate { item ->
                val id = item.str("id") ?: throw youtubeApiError()
                val privacy = item.obj("status")?.str("privacyStatus") ?: throw youtubeApiError()
                val snippet = item.obj("snippet")
                if (privacy != "private" && snippet == null) throw youtubeApiError()
                id to YoutubeVideoMetadata(
                    snippet?.str("title").orEmpty(),
                    snippet?.str("channelTitle").orEmpty(),
                    privacy != "private"
                )
            }
    }

    private suspend fun scanPlaylist(id: String, maxPages: Int, consume: (String, String) -> Unit): Pair<Int, Boolean> =
        scanPages("playlistItems", mapOf("part" to "snippet,status", "playlistId" to id), maxPages) { items ->
            for (item in items) {
                val snippet = item.obj("snippet") ?: continue
                val videoId = snippet.obj("resourceId")?.str("videoId") ?: continue
                val privacy = item.obj("status")?.str("privacyStatus")
                if (!SongService.VIDEO_ID_REGEX.matches(videoId) || privacy !in setOf("public", "unlisted")) continue
                val title = snippet.str("title")?.trim()?.take(300).orEmpty()
                if (title.isNotEmpty()) consume(videoId, title)
            }
        }

    private suspend fun scanPages(
        resource: String,
        params: Map<String, String>,
        maxPages: Int,
        consume: (List<JsonObject>) -> Unit
    ): Pair<Int, Boolean> {
        var token: String? = null
        repeat(maxPages) { index ->
            val query = params + ("maxResults" to "50")
            val page = page(resource, token?.let { query + ("pageToken" to it) } ?: query)
            consume(page.items)
            token = page.nextToken ?: return (index + 1) to false
        }
        return maxPages to true
    }

    private data class Page(val items: List<JsonObject>, val nextToken: String?)

    private suspend fun page(resource: String, params: Map<String, String>): Page = withContext(Dispatchers.IO) {
        val key = apiKey ?: throw youtubeUnavailable()
        val query = (params + ("key" to key)).entries.joinToString("&") { (name, value) ->
            "$name=" + URLEncoder.encode(value, UTF_8)
        }
        val request = HttpRequest.newBuilder(URI("$endpoint/$resource?$query"))
            .timeout(timeout)
            .header("Accept", "application/json")
            .GET()
            .build()
        val response = try {
            httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString(UTF_8)).await()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logger.warn("YouTube {} 요청 실패 ({})", resource, e.javaClass.simpleName)
            throw youtubeApiError()
        }
        if (response.statusCode() != 200) {
            logger.warn("YouTube {} 오류: HTTP {}", resource, response.statusCode())
            throw youtubeApiError()
        }
        try {
            val body = Json.parseToJsonElement(response.body()).jsonObject
            val items = body["items"]?.jsonArray ?: throw youtubeApiError()
            Page(items.map { it.jsonObject }, body.str("nextPageToken")?.takeIf { it.isNotBlank() })
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logger.warn("YouTube {} 응답 형식 오류 ({})", resource, e.javaClass.simpleName)
            throw youtubeApiError()
        }
    }

    private fun JsonObject.str(name: String): String? =
        (this[name] as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun JsonObject.obj(name: String): JsonObject? = this[name] as? JsonObject
}
