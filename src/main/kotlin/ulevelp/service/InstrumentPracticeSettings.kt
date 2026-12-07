package ulevelp.service

import io.ktor.http.HttpStatusCode
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import ulevelp.api.ApiException
import ulevelp.api.UnauthorizedException
import ulevelp.db.DatabaseFactory
import ulevelp.db.InstrumentPracticeSettingsTable as Settings
import ulevelp.db.ProfilesTable
import java.util.UUID

@Serializable
data class PracticeSettingsSnapshot(val revision: Int, val preferences: JsonObject)

internal data class PracticeSettingsUpdate(val expectedRevision: Int, val preferences: JsonObject)

private const val APP_ID = "ulevelp"
private val defaults = Json.parseToJsonElement("""
    {
      "instrument":"guitar","tunings":{"guitar":"g6","bass":"b4"},
      "groups":{"basics":[{"id":"scale","enabled":true},{"id":"tf","enabled":true}],
                "advanced":[{"id":"tone","enabled":true},{"id":"ds","enabled":true}]},
      "scale":{"label":"deg","hand":"right","range":"oct","rootOnly":false,"cagedBlock":1,"npsPosition":1},
      "tf":{"kind":"major"},"doubleStop":{"scale":"major","interval":"3rd","stringPair":[4,5]}
    }
""").jsonObject

private fun invalid(field: String): Nothing = throw ApiException(
    HttpStatusCode.BadRequest, "INVALID_INPUT", "설정 값이 올바르지 않습니다.",
    detail = buildJsonObject { put("field", field) }
)

private class SettingsInput(value: JsonElement?, private val path: String, vararg keys: String) {
    val obj = value as? JsonObject ?: invalid(path)
    private fun field(key: String) = if (path.isEmpty()) key else "$path.$key"

    init {
        (obj.keys - keys.toSet()).firstOrNull()?.let { invalid(field(it)) }
        keys.firstOrNull { it !in obj }?.let { invalid(field(it)) }
    }

    fun child(key: String, vararg keys: String) = SettingsInput(obj[key], field(key), *keys)
    fun choice(key: String, vararg options: String): String {
        val value = obj[key] as? JsonPrimitive
        return value?.takeIf { it.isString && it.content in options }?.content ?: invalid(field(key))
    }
    fun int(key: String, range: IntRange): Int = integer(obj[key], field(key), range)
    fun bool(key: String): Boolean = when (obj[key]) {
        JsonPrimitive(true) -> true
        JsonPrimitive(false) -> false
        else -> invalid(field(key))
    }
    fun array(key: String): JsonArray =
        (obj[key] as? JsonArray)?.takeIf { it.size == 2 } ?: invalid(field(key))
}

private val jsonInteger = Regex("-?(0|[1-9][0-9]*)")

private fun integer(value: JsonElement?, path: String, range: IntRange): Int {
    val primitive = value as? JsonPrimitive ?: invalid(path)
    return primitive.takeIf { !it.isString && jsonInteger.matches(it.content) }
        ?.intOrNull?.takeIf { it in range } ?: invalid(path)
}

internal fun parsePracticeSettings(body: JsonObject): PracticeSettingsUpdate {
    val input = SettingsInput(body, "", "expectedRevision", "preferences")
    val expected = input.int("expectedRevision", 0..Int.MAX_VALUE)
    val prefs = input.child("preferences", "instrument", "tunings", "groups", "scale", "tf", "doubleStop")
    val instrument = prefs.choice("instrument", "guitar", "bass", "keyboard")
    val tuning = prefs.child("tunings", "guitar", "bass")
    val strings = if (tuning.choice("guitar", "g6", "g7") == "g6") 6 else 7
    tuning.choice("bass", "b4", "b5", "b6")
    val groups = prefs.child("groups", "basics", "advanced")
    val supported = when (instrument) {
        "bass" -> setOf("scale", "tone")
        "keyboard" -> setOf("scale", "tf", "tone")
        else -> setOf("scale", "tf", "tone", "ds")
    }
    for ((group, ids) in mapOf("basics" to listOf("scale", "tf"), "advanced" to listOf("tone", "ds"))) {
        val path = "preferences.groups.$group"
        val entries = groups.array(group).mapIndexed { index, value ->
            val entry = SettingsInput(value, "$path[$index]", "id", "enabled")
            entry.choice("id", *ids.toTypedArray()) to entry.bool("enabled")
        }
        if (entries.map { it.first }.toSet().size != 2 || entries.none { it.second && it.first in supported }) invalid(path)
    }
    val scale = prefs.child("scale", "label", "hand", "range", "rootOnly", "cagedBlock", "npsPosition")
    scale.choice("label", "deg", "name", "none")
    scale.choice("hand", "right", "left")
    scale.choice("range", "oct", "pos")
    scale.bool("rootOnly")
    scale.int("cagedBlock", 0..5)
    scale.int("npsPosition", 0..7)
    prefs.child("tf", "kind").choice("kind", "major", "minor")
    val doubleStop = prefs.child("doubleStop", "scale", "interval", "stringPair")
    doubleStop.choice("scale", "major", "minor", "dorian", "mixolydian", "pentMaj", "pentMin")
    doubleStop.choice("interval", "3rd", "6th", "4th")
    val pair = doubleStop.array("stringPair")
    val pairPath = "preferences.doubleStop.stringPair"
    val low = integer(pair[0], pairPath, 0 until strings)
    val high = integer(pair[1], pairPath, 0 until strings)
    if (high - low !in 1..2) invalid(pairPath)
    return PracticeSettingsUpdate(expected, prefs.obj)
}

class InstrumentPracticeSettingsService(private val db: Database?) {
    internal suspend fun access(userId: UUID, update: PracticeSettingsUpdate? = null): PracticeSettingsSnapshot {
        val database = db ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "DB_UNAVAILABLE", "데이터베이스가 연결되어 있지 않습니다.")
        return DatabaseFactory.dbQuery(database) {
            ProfilesTable.select(ProfilesTable.id).where { ProfilesTable.id eq userId }
                .forUpdate().singleOrNull() ?: throw UnauthorizedException()

            val owner = (Settings.userId eq userId) and (Settings.appId eq APP_ID)
            val current = Settings.selectAll().where { owner }.singleOrNull()?.let {
                PracticeSettingsSnapshot(it[Settings.revision], it[Settings.preferences])
            } ?: PracticeSettingsSnapshot(0, defaults)
            if (update == null) return@dbQuery current
            if (update.expectedRevision != current.revision) {
                throw ApiException(
                    HttpStatusCode.Conflict, "PRACTICE_SETTINGS_CONFLICT", "다른 기기에서 설정을 변경했습니다.",
                    detail = Json.encodeToJsonElement(PracticeSettingsSnapshot.serializer(), current).jsonObject
                )
            }
            if (current.revision == Int.MAX_VALUE) throw ApiException(
                HttpStatusCode.Conflict, "PRACTICE_SETTINGS_REVISION_EXHAUSTED", "설정 리비전 한도에 도달했습니다."
            )

            val next = PracticeSettingsSnapshot(current.revision + 1, update.preferences)
            if (current.revision == 0) {
                Settings.insert {
                    it[Settings.userId] = userId
                    it[appId] = APP_ID
                    it[revision] = next.revision
                    it[preferences] = next.preferences
                }
            } else {
                Settings.update({ owner }) {
                    it[revision] = next.revision
                    it[preferences] = next.preferences
                }
            }
            next
        }
    }
}
