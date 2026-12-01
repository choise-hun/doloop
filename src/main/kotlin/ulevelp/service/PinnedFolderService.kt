package ulevelp.service

import io.ktor.http.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import ulevelp.api.ApiException
import ulevelp.api.InvalidInputException
import ulevelp.api.NotFoundException
import ulevelp.db.*
import ulevelp.service.SharedFolderSync.KIND_MONTHLY_PICK
import ulevelp.service.SharedFolderSync.KIND_USER
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.util.UUID

/**
 * 내 참조 폴더 한 줄(LB_구현명세 §1.4 B). 원본을 볼 수 없으면 `available=false`와 이유
 * (`deleted`·`hidden`·`owner_downgraded`·`private`)만 주고 원본 정보는 비운다(title = 핀 때 스냅숏)
 */
@Serializable
data class PinnedFolderDto(
    val folderId: String,
    val available: Boolean,
    val unavailableReason: String?,
    val title: String,
    val titleI18n: JsonObject,
    val kind: String?,
    val owner: PublicOwnerDto?,
    val itemCount: Int,
    val coverVideoId: String?,
    val autoSync: Boolean,
    val sortOrder: Int,
    val pinnedAt: String
)

@Serializable
data class PinnedFolderListResponse(val folders: List<PinnedFolderDto>)

@Serializable
data class PinnedFolderToggleResponse(val pinned: Boolean, val folderId: String, val pinnedCount: Long)

@Serializable
data class PinnedFolderDetailResponse(val folder: PinnedFolderDto, val items: List<PublicFolderItemDto>)

/**
 * LB-1 D1-A·D3-1a: 커뮤니티 폴더 참조(핀). 무료 포함 전 티어, `categories` 쿼터와 별개로 [TierLimits.pinnedFolders] 상한.
 * 참조 행은 원본이 비공개·숨김·삭제·소유자 무료 강등이 돼도 남는다(곡을 내 보관함에 복사하지 않는다).
 * 보이는지 판단은 [CommunityService]의 공개 규칙을 그대로 쓴다
 */
class PinnedFolderService(
    private val db: Database?,
    private val community: CommunityService
) {
    companion object {
        const val REASON_DELETED = "deleted"
        const val REASON_HIDDEN = "hidden"
        const val REASON_PRIVATE = "private"
        const val REASON_OWNER_DOWNGRADED = "owner_downgraded"

        private fun ts(dt: OffsetDateTime): String = DateTimeFormatter.ISO_INSTANT.format(dt.toInstant())
    }

    private fun requireDb(): Database =
        db ?: throw ApiException(HttpStatusCode.ServiceUnavailable, "DB_UNAVAILABLE", "데이터베이스가 연결되어 있지 않습니다.")

    /** `GET /pinned-folders` — sort_order 오름차순 → 최근 핀 순 */
    suspend fun list(userId: UUID): PinnedFolderListResponse = DatabaseFactory.dbQuery(requireDb()) {
        val rows = pinnedJoin()
            .where { UserPinnedFoldersTable.userId eq userId }
            .orderBy(UserPinnedFoldersTable.sortOrder to SortOrder.ASC, UserPinnedFoldersTable.createdAt to SortOrder.DESC)
            .toList()
        PinnedFolderListResponse(pinnedDtos(userId, rows))
    }

    /** `PUT /pinned-folders/{id}` — 멱등. 처음 참조할 때만 보이는 폴더·내 폴더 아님·상한을 검사한다 */
    suspend fun pin(userId: UUID, folderId: UUID): PinnedFolderToggleResponse = DatabaseFactory.dbQuery(requireDb()) {
        // 프로필 잠금: 동시 핀 요청이 상한을 넘지 않는다
        val ctx = tierContext(userId, lock = true)
        val already = UserPinnedFoldersTable.selectAll()
            .where { (UserPinnedFoldersTable.userId eq userId) and (UserPinnedFoldersTable.folderId eq folderId) }
            .count() > 0L
        if (already) {
            visibleFolderOrNull(folderId)?.let { row -> updateSnapshot(userId, folderId, row[SharedFoldersTable.title]) }
        } else {
            val row = with(community) { requireVisibleFolder(folderId) }
            if (row[SharedFoldersTable.ownerId] == userId) throw InvalidInputException("내 폴더는 참조할 수 없습니다.")
            requirePinnedFolderSlot(ctx)
            UserPinnedFoldersTable.insertIgnore {
                it[UserPinnedFoldersTable.userId] = userId
                it[UserPinnedFoldersTable.folderId] = folderId
                it[titleSnapshot] = row[SharedFoldersTable.title].take(UserPinnedFoldersTable.MAX_TITLE_SNAPSHOT)
            }
        }
        PinnedFolderToggleResponse(true, folderId.toString(), pinnedFolderCount(userId))
    }

    /** `DELETE /pinned-folders/{id}` — 멱등. 원본이 없거나 비공개여도 지운다 */
    suspend fun unpin(userId: UUID, folderId: UUID): PinnedFolderToggleResponse = DatabaseFactory.dbQuery(requireDb()) {
        UserPinnedFoldersTable.deleteWhere {
            (UserPinnedFoldersTable.userId eq userId) and (UserPinnedFoldersTable.folderId eq folderId)
        }
        PinnedFolderToggleResponse(false, folderId.toString(), pinnedFolderCount(userId))
    }

    /**
     * `GET /pinned-folders/{id}` — 내가 참조한 폴더만(아니면 404, 다른 사용자 참조 행 차단).
     * 원본을 볼 수 없으면 200 + `available=false` + 빈 곡 목록. 볼 수 있으면 제목을 트랜잭션 밖에서 채운 뒤 공개 곡 목록
     */
    suspend fun detail(userId: UUID, folderId: UUID): PinnedFolderDetailResponse {
        val database = requireDb()
        val available = DatabaseFactory.dbQuery(database) {
            val row = pinnedRow(userId, folderId) ?: throw NotFoundException("참조한 폴더를 찾을 수 없습니다.")
            pinnedDtos(userId, listOf(row)).single().available
        }
        if (available) community.fillTitlesForFolder(folderId)
        return DatabaseFactory.dbQuery(database) {
            val row = pinnedRow(userId, folderId) ?: throw NotFoundException("참조한 폴더를 찾을 수 없습니다.")
            val dto = pinnedDtos(userId, listOf(row)).single()
            val items = if (dto.available) with(community) { publicItems(folderId) } else emptyList()
            PinnedFolderDetailResponse(dto, items)
        }
    }

    // ---------- 내부 ----------

    private fun pinnedJoin() =
        UserPinnedFoldersTable.join(SharedFoldersTable, JoinType.LEFT, UserPinnedFoldersTable.folderId, SharedFoldersTable.id)
            .selectAll()

    private fun Transaction.pinnedRow(userId: UUID, folderId: UUID): ResultRow? =
        pinnedJoin()
            .where { (UserPinnedFoldersTable.userId eq userId) and (UserPinnedFoldersTable.folderId eq folderId) }
            .singleOrNull()

    private fun Transaction.visibleFolderOrNull(folderId: UUID): ResultRow? =
        try {
            with(community) { requireVisibleFolder(folderId) }
        } catch (_: NotFoundException) {
            null
        }

    private fun Transaction.updateSnapshot(userId: UUID, folderId: UUID, title: String) {
        val snapshot = title.take(UserPinnedFoldersTable.MAX_TITLE_SNAPSHOT)
        UserPinnedFoldersTable.update({
            (UserPinnedFoldersTable.userId eq userId) and (UserPinnedFoldersTable.folderId eq folderId) and
                (UserPinnedFoldersTable.titleSnapshot neq snapshot)
        }) { it[titleSnapshot] = snapshot }
    }

    /**
     * 원본을 볼 수 없는 이유(볼 수 있으면 null). 공개 규칙은 [CommunityService.requireVisibleFolder]와 같다.
     * 무료가 된 소유자의 폴더는 정리(`downgradeCleanup`)로 비공개가 돼도 `owner_downgraded`가 먼저다(더 정확한 안내)
     */
    private fun unavailableReason(row: ResultRow, paid: Set<UUID>, thisMonth: java.time.LocalDate): String? {
        if (row.getOrNull(SharedFoldersTable.id) == null) return REASON_DELETED
        if (row[SharedFoldersTable.hiddenAt] != null) return REASON_HIDDEN
        val kind = row[SharedFoldersTable.kind]
        if (kind == KIND_USER) {
            val owner = row[SharedFoldersTable.ownerId]
            if (owner == null || owner !in paid) return REASON_OWNER_DOWNGRADED
        }
        if (!row[SharedFoldersTable.isPublic]) return REASON_PRIVATE
        if (kind == KIND_MONTHLY_PICK && row[SharedFoldersTable.month]?.isAfter(thisMonth) == true) return REASON_PRIVATE
        return null
    }

    /** 참조 행(+원본 LEFT JOIN) → 응답. 볼 수 있는 원본은 공개 요약을 재사용하고 바뀐 제목은 스냅숏에 반영한다 */
    private fun Transaction.pinnedDtos(userId: UUID, rows: List<ResultRow>): List<PinnedFolderDto> {
        if (rows.isEmpty()) return emptyList()
        val thisMonth = OffsetDateTime.now(CommunityService.KST).toLocalDate().withDayOfMonth(1)
        val userOwners = rows.filter { it.getOrNull(SharedFoldersTable.id) != null && it[SharedFoldersTable.kind] == KIND_USER }
            .mapNotNull { it[SharedFoldersTable.ownerId] }
        val paid = with(community) { paidOwners(userOwners) }
        val reasons = rows.associate { it[UserPinnedFoldersTable.folderId] to unavailableReason(it, paid, thisMonth) }
        val visibleRows = rows.filter { reasons[it[UserPinnedFoldersTable.folderId]] == null }
        val summaries = with(community) { publicSummaries(visibleRows, userId) }.associateBy { it.id }

        return rows.map { row ->
            val folderId = row[UserPinnedFoldersTable.folderId]
            val reason = reasons[folderId]
            val summary = summaries[folderId.toString()]
            val sortOrder = row[UserPinnedFoldersTable.sortOrder]
            val pinnedAt = ts(row[UserPinnedFoldersTable.createdAt])
            if (reason != null || summary == null) {
                PinnedFolderDto(
                    folderId = folderId.toString(),
                    available = false,
                    unavailableReason = reason ?: REASON_DELETED,
                    title = row[UserPinnedFoldersTable.titleSnapshot],
                    titleI18n = CommunityService.EMPTY_OBJECT,
                    kind = null,
                    owner = null,
                    itemCount = 0,
                    coverVideoId = null,
                    autoSync = false,
                    sortOrder = sortOrder,
                    pinnedAt = pinnedAt
                )
            } else {
                if (summary.title != row[UserPinnedFoldersTable.titleSnapshot]) updateSnapshot(userId, folderId, summary.title)
                PinnedFolderDto(
                    folderId = folderId.toString(),
                    available = true,
                    unavailableReason = null,
                    title = summary.title,
                    titleI18n = summary.titleI18n,
                    kind = summary.kind,
                    owner = summary.owner,
                    itemCount = summary.itemCount,
                    coverVideoId = summary.coverVideoId,
                    autoSync = summary.autoSync,
                    sortOrder = sortOrder,
                    pinnedAt = pinnedAt
                )
            }
        }
    }
}
