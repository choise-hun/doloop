package ulevelp.service

import io.ktor.http.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.SqlExpressionBuilder.lessEq
import org.jetbrains.exposed.sql.vendors.ForUpdateOption
import org.slf4j.LoggerFactory
import ulevelp.api.ApiException
import ulevelp.api.NotFoundException
import ulevelp.db.*
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * 티어별 한도 (개발산출물/결과/M1-1_스키마설계.md §1-2). null = 제한 없음. DB에 넣지 않는 코드 상수
 */
data class TierLimits(
    val songs: Int?,
    val categories: Int?,
    val takeBytes: Long,
    val takeSongs: Int?,
    val takeDurationSec: Int?,
    val drive: Boolean,
    val ai: Boolean,
    val communityWrite: Boolean,
    /** 30일 주기 월 지급 크레딧(Q4, `결과/M1-3a_크레딧수치.md` §5, 주기는 M1-3d) */
    val monthlyCredits: Int = 0,
    /** TB-1 T1: TAB 곡 수. null = 제한 없음(곡 한도 안) */
    val tabSongs: Int? = null,
    /** TB-1 T2: TAB 파일 총량(bytes). null = 제한 없음. NT-1부터는 [fileBytes]와 같은 값(옛 클라이언트 표시용) */
    val tabBytes: Long? = null,
    /** NT-1 N2·N3: 노트북 수. 0 = 만들 수 없음(무료), null = 제한 없음 */
    val noteFolders: Int? = null,
    /** NT-1 N4: 자료·블록 노트 수(AI 노트 제외). null = 제한 없음 */
    val noteDocs: Int? = null,
    /** NT-1: 자료 노트·첨부 업로드 가능 여부 */
    val noteFiles: Boolean = true,
    /** NT-1 N5: 파일 총량 = TAB 파일 + 노트 첨부(Supabase). null = 제한 없음 */
    val fileBytes: Long? = null,
    /** LB-1 D3-1a: 커뮤니티 폴더 참조(핀) 수. categories 쿼터와 별개. null = 제한 없음 */
    val pinnedFolders: Int? = 10
) {
    companion object {
        const val FREE = "free"
        const val PRO = "pro"
        const val PRO_PLUS = "pro_plus"
        val TIERS = listOf(FREE, PRO, PRO_PLUS)

        private val BY_TIER = mapOf(
            FREE to TierLimits(100, 5, 5_242_880L, 2, 120, drive = false, ai = false, communityWrite = false,
                tabSongs = 5, tabBytes = 20_971_520L,
                noteFolders = 0, noteDocs = 30, noteFiles = false, fileBytes = 20_971_520L, pinnedFolders = 10),
            PRO to TierLimits(1000, 15, 104_857_600L, null, null, drive = true, ai = true, communityWrite = true, monthlyCredits = 170,
                tabSongs = null, tabBytes = 524_288_000L,
                noteFolders = 15, noteDocs = 1000, noteFiles = true, fileBytes = 524_288_000L, pinnedFolders = 50),
            PRO_PLUS to TierLimits(2000, 30, 209_715_200L, null, null, drive = true, ai = true, communityWrite = true, monthlyCredits = 350,
                tabSongs = null, tabBytes = 1_073_741_824L,
                noteFolders = 30, noteDocs = 2000, noteFiles = true, fileBytes = 1_073_741_824L, pinnedFolders = 50)
        )

        /** 관리자(role == "owner")용 한도: 크레딧만 기존 티어 정책 유지, 곡·분류·녹음·Drive·AI·커뮤니티·TAB·노트(NT-1) 제약 전면 해제 */
        fun ownerLimits(tier: String): TierLimits = TierLimits(
            songs = null,
            categories = null,
            takeBytes = 10_737_418_240L,
            takeSongs = null,
            takeDurationSec = null,
            drive = true,
            ai = true,
            communityWrite = true,
            monthlyCredits = of(tier).monthlyCredits,
            noteFolders = null,
            noteDocs = null,
            noteFiles = true,
            fileBytes = null,
            pinnedFolders = null
        )

        fun of(tier: String): TierLimits = BY_TIER[tier] ?: BY_TIER.getValue(FREE)

        /** 바로 위 티어. 맨 위면 null (A4 업그레이드 안내) */
        fun nextTier(tier: String): String? = when (tier) {
            FREE -> PRO
            PRO -> PRO_PLUS
            else -> null
        }

        fun isPaid(tier: String): Boolean = tier != FREE
    }
}

@Serializable
data class TierLimitsDto(
    val songs: Int?,
    val categories: Int?,
    val takeBytes: Long,
    val takeSongs: Int?,
    val takeDurationSec: Int?,
    val drive: Boolean,
    val ai: Boolean,
    val communityWrite: Boolean,
    val tabSongs: Int? = null,
    val tabBytes: Long? = null,
    val noteFolders: Int? = null,
    val noteDocs: Int? = null,
    val noteFiles: Boolean = true,
    val fileBytes: Long? = null,
    val pinnedFolders: Int? = null
)

@Serializable
data class TierUsageDto(
    val songs: Long,
    val categories: Long,
    val takeBytes: Long,
    val takeSongs: Long,
    val tabSongs: Long = 0,
    val tabBytes: Long = 0,
    val noteFolders: Long = 0,
    val noteDocs: Long = 0,
    val noteFileBytes: Long = 0,
    val fileBytes: Long = 0,
    val pinnedFolders: Long = 0
)

@Serializable
data class CreditsDto(val monthly: Int, val purchased: Int)

fun TierLimits.toDto() = TierLimitsDto(
    songs, categories, takeBytes, takeSongs, takeDurationSec, drive, ai, communityWrite, tabSongs, tabBytes,
    noteFolders, noteDocs, noteFiles, fileBytes, pinnedFolders
)

/**
 * 실제 티어 = 기한 안의 tier_override, 아니면 billing_tier (§1-1). 서버 코드는 이 함수로만 계산한다
 */
fun effectiveTier(billingTier: String, override: String?, overrideUntil: OffsetDateTime?, now: OffsetDateTime): String =
    if (override != null && (overrideUntil == null || overrideUntil.isAfter(now))) override else billingTier

/** 결제·override 기준 티어(유예 미반영). 다음 주기에 무엇을 지급할지 판단할 때만 쓴다 */
fun baseTier(row: ResultRow, now: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC)): String =
    effectiveTier(row[ProfilesTable.billingTier], row[ProfilesTable.tierOverride], row[ProfilesTable.tierOverrideUntil], now)

/**
 * 유료 → 무료 유예(M1-3e): 기준 티어가 무료여도 크레딧 주기(`credit_cycle_next_at`)가 남아 있으면
 * 그 주기의 유료 티어(`credit_cycle_tier`)를 그대로 쓴다 — 다음 충전 시각에 무료가 된다(일반 구독 해지와 같게)
 */
fun graceTier(base: String, cycleTier: String?, cycleNextAt: OffsetDateTime?, now: OffsetDateTime): String =
    if (!TierLimits.isPaid(base) && cycleTier != null && TierLimits.isPaid(cycleTier) && cycleNextAt != null && cycleNextAt.isAfter(now)) {
        cycleTier
    } else {
        base
    }

/** 유예 중인지 = 기준 티어는 무료인데 실제 티어는 유료 */
fun inPaidGrace(row: ResultRow, now: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC)): Boolean =
    !TierLimits.isPaid(baseTier(row, now)) && TierLimits.isPaid(effectiveTier(row, now))

/** 실제 티어 = 기준 티어 + 유예(M1-3e). 한도·AI·`/me` tier는 모두 이 값 */
fun effectiveTier(row: ResultRow, now: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC)): String =
    graceTier(baseTier(row, now), row[ProfilesTable.creditCycleTier], row[ProfilesTable.creditCycleNextAt], now)

/** 한도 검사에 쓰는 사용자 티어 문맥. lock=true면 profiles 행을 FOR UPDATE로 잠가 동시 추가를 줄 세운다 */
data class TierContext(val userId: UUID, val tier: String, val role: String = "user") {
    val isOwner: Boolean get() = role == "owner"
    val limits: TierLimits get() = if (isOwner) TierLimits.ownerLimits(tier) else TierLimits.of(tier)
}

fun Transaction.tierContext(userId: UUID, lock: Boolean = false): TierContext {
    val query = ProfilesTable.selectAll().where { ProfilesTable.id eq userId }
    if (lock) query.forUpdate(ForUpdateOption.ForUpdate)
    val row = query.singleOrNull() ?: throw NotFoundException("사용자 프로필을 찾을 수 없습니다.")
    return TierContext(userId, effectiveTier(row), row[ProfilesTable.role])
}

// ---------- 사용량 ----------

fun Transaction.songCount(userId: UUID): Long =
    SongsTable.selectAll().where { SongsTable.userId eq userId }.count()

/** TB-1: TAB 곡 수 */
fun Transaction.tabSongCount(userId: UUID): Long =
    SongsTable.selectAll().where { (SongsTable.userId eq userId) and (SongsTable.mediaType eq SongsTable.MEDIA_TAB) }.count()

/** TB-1: TAB 파일 총량(bytes) */
fun Transaction.tabBytesUsed(userId: UUID): Long {
    val sumExpr = SongsTable.tabFileSize.sum()
    return SongsTable.select(sumExpr)
        .where { (SongsTable.userId eq userId) and (SongsTable.mediaType eq SongsTable.MEDIA_TAB) }
        .singleOrNull()?.get(sumExpr) ?: 0L
}

/** NT-1: 노트북 수 */
fun Transaction.noteFolderCount(userId: UUID): Long =
    NoteFoldersTable.selectAll().where { NoteFoldersTable.userId eq userId }.count()

/** NT-1: 자료·블록 노트 수(AI 노트 제외) */
fun Transaction.noteDocCount(userId: UUID): Long =
    NoteDocsTable.selectAll().where { NoteDocsTable.userId eq userId }.count()

/** NT-1: 노트 첨부 중 서버(Supabase)에 둔 파일 총량. Drive 참조는 세지 않는다 */
fun Transaction.noteFileBytesUsed(userId: UUID): Long {
    val sumExpr = NoteFilesTable.sizeBytes.sum()
    return NoteFilesTable.select(sumExpr)
        .where { (NoteFilesTable.userId eq userId) and (NoteFilesTable.storage eq "supabase") }
        .singleOrNull()?.get(sumExpr) ?: 0L
}

/** NT-1 N5: 파일 총량 = TAB 파일 + 노트 첨부(Supabase) */
fun Transaction.fileBytesUsed(userId: UUID): Long = tabBytesUsed(userId) + noteFileBytesUsed(userId)

/** LB-1: 커뮤니티 폴더 참조(핀) 수(원본이 지워진 참조 행도 센다 — 해제해야 칸이 빈다) */
fun Transaction.pinnedFolderCount(userId: UUID): Long =
    UserPinnedFoldersTable.selectAll().where { UserPinnedFoldersTable.userId eq userId }.count()

fun Transaction.categoryCount(userId: UUID): Long =
    CategoriesTable.selectAll().where { CategoriesTable.userId eq userId }.count()

fun Transaction.serverTakeBytes(userId: UUID): Long {
    val sumExpr = TakesTable.sizeBytes.sum()
    return TakesTable.select(sumExpr)
        .where { (TakesTable.userId eq userId) and (TakesTable.storage eq "supabase") }
        .singleOrNull()?.get(sumExpr) ?: 0L
}

fun Transaction.serverTakeSongIds(userId: UUID): Set<UUID> =
    TakesTable.select(TakesTable.songId)
        .where { (TakesTable.userId eq userId) and (TakesTable.storage eq "supabase") }
        .withDistinct()
        .map { it[TakesTable.songId] }
        .toSet()

// ---------- 에러 (§6, detail에 nextTier·nextLimit — A4) ----------

private fun limitDetail(used: Long, limit: Number?, tier: String, nextLimit: Number?): JsonObject = buildJsonObject {
    put("limit", limit)
    put("used", used)
    put("tier", tier)
    put("nextTier", TierLimits.nextTier(tier))
    put("nextLimit", nextLimit)
}

private fun nextLimitOf(tier: String, pick: (TierLimits) -> Number?): Number? =
    TierLimits.nextTier(tier)?.let { pick(TierLimits.of(it)) }

fun tierUpgradeRequired(feature: String, tier: String, message: String): ApiException = ApiException(
    HttpStatusCode.Forbidden,
    "TIER_UPGRADE_REQUIRED",
    message,
    detail = buildJsonObject {
        put("feature", feature)
        put("tier", tier)
        put("nextTier", TierLimits.nextTier(tier))
    }
)

// ---------- 한도 검사 (추가하려는 순간에만 — 다운그레이드 데이터는 유지, Q8) ----------

/** 곡 [adding]개를 더 넣을 수 있는지. 넘으면 통째 403 `SONG_LIMIT_EXCEEDED` (A3) */
fun Transaction.requireSongSlots(ctx: TierContext, adding: Int) {
    val limit = ctx.limits.songs ?: return
    val used = songCount(ctx.userId)
    if (used + adding > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "SONG_LIMIT_EXCEEDED",
            "곡은 ${limit}곡까지 등록할 수 있습니다.",
            detail = limitDetail(used, limit, ctx.tier, nextLimitOf(ctx.tier) { it.songs })
        )
    }
}

/** 남은 곡 칸 수. 제한 없으면 null (재생목록 가져오기·복제의 "남은 칸까지") */
fun Transaction.remainingSongSlots(ctx: TierContext): Long? =
    ctx.limits.songs?.let { (it - songCount(ctx.userId)).coerceAtLeast(0) }

fun Transaction.requireCategorySlot(ctx: TierContext) {
    val limit = ctx.limits.categories ?: return
    val used = categoryCount(ctx.userId)
    if (used + 1 > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "CATEGORY_LIMIT_EXCEEDED",
            "분류는 ${limit}개까지 만들 수 있습니다.",
            detail = limitDetail(used, limit, ctx.tier, nextLimitOf(ctx.tier) { it.categories })
        )
    }
}

/** LB-1 D3-1a: 폴더 참조를 하나 더 할 수 있는지. 넘으면 403 `PINNED_FOLDER_LIMIT_EXCEEDED` */
fun Transaction.requirePinnedFolderSlot(ctx: TierContext) {
    val limit = ctx.limits.pinnedFolders ?: return
    val used = pinnedFolderCount(ctx.userId)
    if (used + 1 > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "PINNED_FOLDER_LIMIT_EXCEEDED",
            "폴더 참조는 ${limit}개까지 할 수 있습니다.",
            detail = buildJsonObject {
                put("feature", "pinned_folders")
                put("limit", limit)
                put("used", used)
                put("tier", ctx.tier)
                put("nextTier", TierLimits.nextTier(ctx.tier))
                put("nextLimit", nextLimitOf(ctx.tier) { it.pinnedFolders })
            }
        )
    }
}

/** TB-1 T1: TAB 곡을 하나 더 넣을 수 있는지. 넘으면 403 `TAB_LIMIT_EXCEEDED` */
fun Transaction.requireTabSlots(ctx: TierContext) {
    val limit = ctx.limits.tabSongs ?: return
    val used = tabSongCount(ctx.userId)
    if (used + 1 > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "TAB_LIMIT_EXCEEDED",
            "TAB 악보 곡은 ${limit}곡까지 등록할 수 있습니다.",
            detail = limitDetail(used, limit, ctx.tier, nextLimitOf(ctx.tier) { it.tabSongs })
        )
    }
}

/**
 * TB-1 T2: TAB 파일 [adding]바이트를 더 넣을 수 있는지. 넘으면 413 `TAB_QUOTA_EXCEEDED`.
 * NT-1 N5부터 총량은 노트 첨부와 합산한 파일 풀이다(코드·상태·detail 모양은 그대로)
 */
fun Transaction.requireTabBytes(ctx: TierContext, adding: Long) {
    val limit = ctx.limits.fileBytes ?: return
    val used = fileBytesUsed(ctx.userId)
    if (used + adding > limit) {
        throw ApiException(
            HttpStatusCode.PayloadTooLarge,
            "TAB_QUOTA_EXCEEDED",
            "TAB 악보 저장 한도(${limit / 1_048_576}MB)를 넘습니다. 쓰지 않는 TAB 곡을 지운 뒤 다시 올려 주세요.",
            detail = buildJsonObject {
                put("limitBytes", limit)
                put("usedBytes", used)
                put("tier", ctx.tier)
                put("nextTier", TierLimits.nextTier(ctx.tier))
                put("nextLimit", nextLimitOf(ctx.tier) { it.tabBytes })
            }
        )
    }
}

/** NT-1: 노트북을 하나 더 만들 수 있는지. 무료(0) 403 `TIER_UPGRADE_REQUIRED`, 넘으면 403 `NOTE_FOLDER_LIMIT_EXCEEDED` */
fun Transaction.requireNoteFolderSlot(ctx: TierContext) {
    val limit = ctx.limits.noteFolders ?: return
    if (limit == 0) {
        throw tierUpgradeRequired("note_folders", ctx.tier, "노트북은 유료 플랜에서 만들 수 있습니다.")
    }
    val used = noteFolderCount(ctx.userId)
    if (used + 1 > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "NOTE_FOLDER_LIMIT_EXCEEDED",
            "노트북은 ${limit}개까지 만들 수 있습니다.",
            detail = limitDetail(used, limit, ctx.tier, nextLimitOf(ctx.tier) { it.noteFolders })
        )
    }
}

/** NT-1: 자료·블록 노트를 하나 더 만들 수 있는지. 넘으면 403 `NOTE_DOC_LIMIT_EXCEEDED` */
fun Transaction.requireNoteDocSlot(ctx: TierContext) {
    val limit = ctx.limits.noteDocs ?: return
    val used = noteDocCount(ctx.userId)
    if (used + 1 > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "NOTE_DOC_LIMIT_EXCEEDED",
            "노트는 ${limit}개까지 만들 수 있습니다.",
            detail = limitDetail(used, limit, ctx.tier, nextLimitOf(ctx.tier) { it.noteDocs })
        )
    }
}

/** NT-1: 자료 노트·첨부 업로드는 유료. 무료 403 `TIER_UPGRADE_REQUIRED`(feature `note_files`) */
fun requireNoteFiles(ctx: TierContext) {
    if (!ctx.limits.noteFiles) {
        throw tierUpgradeRequired("note_files", ctx.tier, "PDF·이미지 자료 노트는 유료 플랜에서 쓸 수 있습니다.")
    }
}

/** NT-1 N5: 노트 첨부 [adding]바이트를 더 넣을 수 있는지(TAB과 합산). 넘으면 413 `FILE_QUOTA_EXCEEDED` */
fun Transaction.requireFileBytes(ctx: TierContext, adding: Long) {
    val limit = ctx.limits.fileBytes ?: return
    val used = fileBytesUsed(ctx.userId)
    if (used + adding > limit) {
        throw ApiException(
            HttpStatusCode.PayloadTooLarge,
            "FILE_QUOTA_EXCEEDED",
            "파일 저장 한도(${limit / 1_048_576}MB)를 넘습니다. 쓰지 않는 파일을 지운 뒤 다시 올려 주세요.",
            detail = buildJsonObject {
                put("limitBytes", limit)
                put("usedBytes", used)
                put("tier", ctx.tier)
                put("nextTier", TierLimits.nextTier(ctx.tier))
                put("nextLimit", nextLimitOf(ctx.tier) { it.fileBytes })
            }
        )
    }
}

/** 서버 녹음 총량. 넘으면 413 `TAKE_QUOTA_EXCEEDED`(기존 코드·상태 유지) */
fun takeQuotaExceeded(ctx: TierContext, usedBytes: Long): ApiException {
    val limit = ctx.limits.takeBytes
    return ApiException(
        HttpStatusCode.PayloadTooLarge,
        "TAKE_QUOTA_EXCEEDED",
        "녹음 저장 한도(${limit / 1_048_576}MB)를 넘습니다. 오래된 녹음을 지운 뒤 다시 올려 주세요.",
        detail = buildJsonObject {
            put("limitBytes", limit)
            put("usedBytes", usedBytes)
            put("tier", ctx.tier)
            put("nextTier", TierLimits.nextTier(ctx.tier))
            put("nextLimit", nextLimitOf(ctx.tier) { it.takeBytes })
        }
    )
}

/** 무료 녹음 규칙: 한 개 길이, 녹음 곡 수 (A1 — 옛 RECENT_SONG_ONLY·SINGLE_SONG_TAKE_LIMIT 대체) */
fun requireTakeDuration(ctx: TierContext, durationSec: Int) {
    val limit = ctx.limits.takeDurationSec ?: return
    if (durationSec > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "TAKE_DURATION_LIMIT_EXCEEDED",
            "녹음 한 개는 ${limit / 60}분까지 저장할 수 있습니다.",
            detail = buildJsonObject {
                put("limitSec", limit)
                put("tier", ctx.tier)
                put("nextTier", TierLimits.nextTier(ctx.tier))
            }
        )
    }
}

/** [existingSongIds] = 지금 서버 녹음이 있는 곡들, [songId] = 이번에 녹음을 더할 곡 */
fun requireTakeSongs(ctx: TierContext, existingSongIds: Set<UUID>, songId: UUID) {
    val limit = ctx.limits.takeSongs ?: return
    if (songId !in existingSongIds && existingSongIds.size + 1 > limit) {
        throw ApiException(
            HttpStatusCode.Forbidden,
            "FREE_TAKE_SONG_LIMIT_EXCEEDED",
            "무료 플랜은 ${limit}곡까지 녹음을 저장할 수 있습니다.",
            detail = limitDetail(existingSongIds.size.toLong(), limit, ctx.tier, nextLimitOf(ctx.tier) { it.takeSongs })
        )
    }
}

fun requireDrive(ctx: TierContext) {
    if (!ctx.limits.drive) {
        throw tierUpgradeRequired("drive", ctx.tier, "Google Drive 저장소는 유료 플랜에서 쓸 수 있습니다.")
    }
}

/**
 * 다운그레이드 정리 (§1-3). 실제 티어가 유료 → free가 된 그 트랜잭션에서 부른다.
 * - 학습 기록 공유 끄기(A8)
 * - 저장소를 서버로 되돌림 — Drive 녹음은 재생 유지, 새 업로드는 무료 한도의 서버 저장으로 받는다
 * - 공개 폴더 비공개 + 자동 연동 정지(Q8, M1-4a). 행·좋아요는 남고, 재구독 뒤 "다시 게시"로 되살린다
 */
fun Transaction.downgradeCleanup(userId: UUID) {
    pauseEpisodeCards(userId)
    ProfilesTable.update({ ProfilesTable.id eq userId }) {
        it[sharePracticeLog] = false
        it[storageProvider] = "supabase"
    }
    SharedFoldersTable.update({ (SharedFoldersTable.ownerId eq userId) and (SharedFoldersTable.kind eq SharedFolderSync.KIND_USER) }) {
        it[isPublic] = false
        it[autoSync] = false
    }
}

/** profile 잠금을 가진 호출부에서만 실행. 숨김과 철회 이력을 유지한다. */
fun Transaction.pauseEpisodeCards(userId: UUID, now: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC)) {
    val c = SharedPracticeCardsTable
    val rows = c.selectAll().where { c.userId eq userId }.orderBy(c.id to SortOrder.ASC)
        .forUpdate(ForUpdateOption.ForUpdate).toList()
    for (row in rows) {
        if (row[c.tierPausedAt] != null) continue
        c.update({ c.id eq row[c.id] }) {
            it[tierPausedAt] = now
            if (row[c.status] != "moderation_hidden") it[status] = "tier_paused"
        }
    }
    with(ShareAttachmentService(db, null, StorageTrashService(db, null))) {
        removeShareAttachments { ulevelp.db.SharedCardAttachmentsTable.userId eq userId }
    }
}

/** cron 지연 중 무료 구간을 지난 override를 새 유료 값으로 덮기 전에 호출한다. */
fun Transaction.pauseExpiredEpisodeCards(userId: UUID, row: ResultRow, now: OffsetDateTime) {
    if (TierLimits.isPaid(effectiveTier(row, now))) return
    val expiredOverride = row[ProfilesTable.tierOverride]?.let(TierLimits::isPaid) == true &&
        row[ProfilesTable.tierOverrideUntil]?.let { !it.isAfter(now) } == true
    val expiredCycle = row[ProfilesTable.creditCycleTier]?.let(TierLimits::isPaid) == true &&
        row[ProfilesTable.creditCycleNextAt]?.let { !it.isAfter(now) } == true
    if (expiredOverride || expiredCycle) pauseEpisodeCards(userId, now)
}

/** 커뮤니티 쓰기(폴더 공개·다시 게시·통째 복제·자동 연동 켜기)는 유료(Q10). 무료 403 `TIER_UPGRADE_REQUIRED` */
fun requireCommunityWrite(ctx: TierContext) {
    if (!ctx.limits.communityWrite) {
        throw tierUpgradeRequired("community", ctx.tier, "커뮤니티 공개·복제는 유료 플랜에서 쓸 수 있습니다.")
    }
}

@Serializable
data class TierExpireResult(val expired: Int, val downgraded: Int)

class TierService(private val db: Database?) {
    private val log = LoggerFactory.getLogger(TierService::class.java)

    private fun requireDb(): Database =
        db ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "DB_UNAVAILABLE", "데이터베이스가 연결되어 있지 않습니다.")

    /**
     * `POST /internal/cron/tier-expire` (매일 00:05 KST). 기한 지난 override를 NULL로 바꾸고,
     * 그 결과 실제 티어가 유료 → free가 된 계정을 정리한다
     */
    suspend fun expireOverrides(now: OffsetDateTime = OffsetDateTime.now(ZoneOffset.UTC)): TierExpireResult {
        val database = requireDb()
        return DatabaseFactory.dbQuery(database) {
            val rows = ProfilesTable.selectAll()
                .where { ProfilesTable.tierOverride.isNotNull() and (ProfilesTable.tierOverrideUntil lessEq now) }
                .orderBy(ProfilesTable.id to SortOrder.ASC)
                .forUpdate(ForUpdateOption.ForUpdate)
                .toList()
            var downgraded = 0
            for (row in rows) {
                val userId = row[ProfilesTable.id]
                // 기한이 지났으므로 지금 실제 티어는 billing_tier. 만료 직전 티어 = override
                val before = row[ProfilesTable.tierOverride]!!
                val after = row[ProfilesTable.billingTier]
                ProfilesTable.update({ ProfilesTable.id eq userId }) {
                    it[tierOverride] = null
                    it[tierOverrideUntil] = null
                }
                // 크레딧 주기가 남아 있으면 유예(M1-3e) — 정리는 충전 시각의 monthly-credits가 한다
                val afterEffective = graceTier(after, row[ProfilesTable.creditCycleTier], row[ProfilesTable.creditCycleNextAt], now)
                if (TierLimits.isPaid(before) && !TierLimits.isPaid(afterEffective)) {
                    downgradeCleanup(userId)
                    downgraded++
                }
            }
            if (rows.isNotEmpty()) log.info("tier-expire: expired=${rows.size}, downgraded=$downgraded")
            TierExpireResult(expired = rows.size, downgraded = downgraded)
        }
    }
}
