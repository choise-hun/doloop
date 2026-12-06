package ulevelp.service

import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import ulevelp.api.ApiException
import ulevelp.api.InvalidInputException
import java.text.Normalizer
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException

/** 정규 MIME과 저장 키 확장자. */
enum class NoteFileType(val mime: String, val ext: String, val fileExts: Set<String> = setOf(ext)) {
    PDF("application/pdf", "pdf"),
    PNG("image/png", "png"),
    JPEG("image/jpeg", "jpg", setOf("jpg", "jpeg")),
    WEBP("image/webp", "webp"),
    GIF("image/gif", "gif"),
    MARKDOWN("text/markdown", "md"),
    TEXT("text/plain", "txt"),
    CSV("text/csv", "csv"),
    HWP("application/x-hwp", "hwp"),
    HWPX("application/hwp+zip", "hwpx"),
    DOC("application/msword", "doc"),
    DOCX("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
    XLS("application/vnd.ms-excel", "xls"),
    XLSX("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"),
    PPT("application/vnd.ms-powerpoint", "ppt"),
    PPTX("application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx"),
    ODT("application/vnd.oasis.opendocument.text", "odt"),
    ODS("application/vnd.oasis.opendocument.spreadsheet", "ods"),
    ODP("application/vnd.oasis.opendocument.presentation", "odp"),
    RTF("application/rtf", "rtf");

    companion object {
        val allowed = entries.flatMap { it.fileExts }.joinToString(",")

        fun byMime(mime: String): NoteFileType? = entries.firstOrNull { it.mime == mime }
        fun byFileName(fileName: String): NoteFileType? {
            val ext = fileName.substringAfterLast('.', "").lowercase()
            return entries.firstOrNull { ext in it.fileExts }
        }
    }
}

/** 순수 함수(I/O 없음). 확장자와 매직바이트가 둘 다 맞아야 받는다. SVG·HEIC 등은 받지 않는다 */
object NoteFileValidator {
    const val MAX_FILE_BYTES = 20_971_520L          // 20MB (N6)
    const val MAX_REQUEST_BYTES = 22_020_096L       // 21MB (Content-Length 사전 거부·formFieldLimit)
    const val MAX_FILES_PER_DOC = 20                // N6
    const val MAX_DRIVE_BYTES = 2_147_483_648L      // Drive 참조 자기 신고 크기 상한(2GB)
    const val MAX_FILE_NAME = 200

    private val RTF_MAGIC = byteArrayOf(123, 92, 114, 116, 102)
    private val PDF_MAGIC = byteArrayOf(0x25, 0x50, 0x44, 0x46, 0x2D)                                  // %PDF-
    private val PNG_MAGIC = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
    private val JPEG_MAGIC = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte())
    private val RIFF = byteArrayOf(0x52, 0x49, 0x46, 0x46)
    private val WEBP = byteArrayOf(0x57, 0x45, 0x42, 0x50)

    fun invalid(message: String): ApiException = ApiException(
        HttpStatusCode.BadRequest,
        "INVALID_NOTE_FILE",
        message,
        detail = buildJsonObject { put("allowed", NoteFileType.allowed) }
    )

    fun detect(fileName: String, bytes: ByteArray): NoteFileType {
        val type = NoteFileType.byFileName(fileName)
            ?: throw invalid("지원하는 파일 형식을 확인하세요.")
        val ok = when (type) {
            NoteFileType.PDF -> bytes.startsWith(PDF_MAGIC)
            NoteFileType.PNG -> bytes.startsWith(PNG_MAGIC)
            NoteFileType.JPEG -> bytes.startsWith(JPEG_MAGIC)
            NoteFileType.WEBP -> bytes.startsWith(RIFF) && bytes.size >= 12 && bytes.copyOfRange(8, 12).contentEquals(WEBP)
            NoteFileType.GIF -> bytes.size >= 13 &&
                (bytes.startsWith("GIF87a".encodeToByteArray()) || bytes.startsWith("GIF89a".encodeToByteArray())) &&
                (bytes[6].toInt() or bytes[7].toInt()) != 0 && (bytes[8].toInt() or bytes[9].toInt()) != 0
            NoteFileType.MARKDOWN, NoteFileType.TEXT, NoteFileType.CSV -> validText(bytes)
            NoteFileType.RTF -> bytes.size >= 6 && bytes.startsWith(RTF_MAGIC) && bytes[5] in 48..57
            NoteFileType.HWP, NoteFileType.DOC, NoteFileType.XLS, NoteFileType.PPT -> NoteCompoundFile.matches(type, bytes)
            else -> NoteZipDocument.matches(type, bytes)
        }
        if (!ok) throw invalid("파일 내용이 확장자(${type.ext})와 맞지 않습니다.")
        return type
    }

    private fun validText(bytes: ByteArray): Boolean {
        if (bytes.any { it == 0.toByte() }) return false
        return try {
            Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes))
            true
        } catch (_: CharacterCodingException) {
            false
        }
    }

    /** 표시용 파일 이름: 마지막 경로 조각, 제어·서식 문자 제거, NFC, 앞뒤 공백 제거, 200자(코드 포인트) 이내 */
    fun sanitizeFileName(raw: String?): String {
        val last = (raw ?: "").substringAfterLast('/').substringAfterLast('\\')
        val cleaned = buildString {
            last.codePoints().forEach { cp ->
                val type = Character.getType(cp)
                if (type != Character.CONTROL.toInt() && type != Character.FORMAT.toInt()) appendCodePoint(cp)
            }
        }
        val name = Normalizer.normalize(cleaned, Normalizer.Form.NFC).trim()
        if (name.isEmpty()) throw InvalidInputException("파일 이름이 필요합니다.")
        val count = name.codePointCount(0, name.length)
        if (count <= MAX_FILE_NAME) return name
        val dot = name.lastIndexOf('.')
        val ext = if (dot > 0) name.substring(dot) else ""
        val extCount = ext.codePointCount(0, ext.length)
        if (extCount >= MAX_FILE_NAME) return name.substring(0, name.offsetByCodePoints(0, MAX_FILE_NAME))
        val keep = MAX_FILE_NAME - extCount
        val base = if (dot > 0) name.substring(0, dot) else name
        val end = base.offsetByCodePoints(0, minOf(keep, base.codePointCount(0, base.length)))
        return base.substring(0, end).trimEnd() + ext
    }

    private fun ByteArray.startsWith(prefix: ByteArray): Boolean =
        size >= prefix.size && prefix.indices.all { this[it] == prefix[it] }
}
