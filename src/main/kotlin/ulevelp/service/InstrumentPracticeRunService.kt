package ulevelp.service

import io.ktor.http.HttpStatusCode
import org.jetbrains.exposed.sql.Database
import ulevelp.api.ApiException
import ulevelp.api.ConflictException
import ulevelp.db.DatabaseFactory
import java.sql.Connection
import java.time.DayOfWeek
import java.time.LocalDate
import java.util.UUID

class InstrumentPracticeRunService(private val db: Database?) {
    private suspend fun <T> query(block: (Connection) -> T): T {
        val database = db ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "DB_UNAVAILABLE", "데이터베이스가 연결되어 있지 않습니다.")
        return DatabaseFactory.dbQuery(database) { block(connection.connection as Connection) }
    }

    suspend fun save(user: UUID, id: UUID, date: LocalDate, seconds: Int) = query { con ->
        // The conflict predicate runs under the row lock, including concurrent first writes.
        con.prepareStatement("""
            INSERT INTO instrument_practice_runs AS r (user_id, app_id, id, date, seconds)
            VALUES (?, 'ulevelp', ?, ?, ?)
            ON CONFLICT (user_id, app_id, id) DO UPDATE
            SET seconds = greatest(r.seconds, excluded.seconds)
            WHERE r.date = excluded.date
        """.trimIndent()).use {
            it.setObject(1, user)
            it.setObject(2, id)
            it.setObject(3, date)
            it.setInt(4, seconds)
            if (it.executeUpdate() == 0) throw ConflictException("연습 기록의 날짜가 일치하지 않습니다.")
        }
    }

    suspend fun summary(user: UUID, today: LocalDate): Long = query { con ->
        val start = today.with(DayOfWeek.MONDAY)
        con.prepareStatement("""
            SELECT coalesce(sum(seconds), 0) FROM instrument_practice_runs
            WHERE user_id = ? AND app_id = 'ulevelp' AND date >= ? AND date < ?
        """.trimIndent()).use {
            it.setObject(1, user)
            it.setObject(2, start)
            it.setObject(3, start.plusWeeks(1))
            it.executeQuery().use { rows ->
                check(rows.next())
                rows.getLong(1)
            }
        }
    }
}
