package ulevelp.note

import org.junit.jupiter.api.Test
import ulevelp.api.InvalidInputException
import ulevelp.service.NoteFileValidator
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/** TX-2: TAB 검증기에 있던 파일 이름 정리를 노트 첨부 검증기로 옮기고 같은 검사를 유지한다 */
class NoteFileValidatorTest {
    @Test
    fun `파일 이름 정리`() {
        assertEquals("x.pdf", NoteFileValidator.sanitizeFileName("../../x.pdf"))
        assertEquals("b.pdf", NoteFileValidator.sanitizeFileName("C:\\a\\b.pdf"))
        assertEquals("연습곡.pdf", NoteFileValidator.sanitizeFileName("  연\u0000습\u202E곡.pdf  "))
        assertEquals("가", NoteFileValidator.sanitizeFileName("\u1100\u1161")) // NFC
        val cut = NoteFileValidator.sanitizeFileName("가".repeat(300) + ".png")
        assertEquals(200, cut.codePointCount(0, cut.length))
        assertTrue(cut.endsWith(".png"))
        assertFailsWith<InvalidInputException> { NoteFileValidator.sanitizeFileName("  /  ") }
        assertFailsWith<InvalidInputException> { NoteFileValidator.sanitizeFileName(null) }
    }
}
