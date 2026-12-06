package ulevelp.note

import org.junit.jupiter.api.Test
import ulevelp.api.ApiException
import ulevelp.api.InvalidInputException
import ulevelp.service.NoteFileType
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder.LITTLE_ENDIAN
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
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

    @Test
    fun `NF1-V1 all approved types and input aliases`() {
        for (type in NoteFileType.entries) {
            for (extension in type.fileExts) {
                assertEquals(type, NoteFileValidator.detect("자료.${extension.uppercase()}", sample(type)))
            }
        }
    }

    @Test
    fun `NF1-V1 content outside the declared format is rejected`() {
        val gif = sample(NoteFileType.GIF)
        val xlsx = sample(NoteFileType.XLSX)
        val cases = listOf(
            "text.txt" to byteArrayOf(0xc3.toByte(), 0x28),
            "text.csv" to byteArrayOf(1, 0),
            "text.md" to byteArrayOf(0xf0.toByte(), 0x9f.toByte()),
            "short.gif" to gif.copyOf(12),
            "empty.gif" to gif.copyOf().apply { this[6] = 0; this[7] = 0 },
            "a.docx" to xlsx,
            "a.xlsx" to xlsx.copyOf(xlsx.size - 2),
            "a.xlsx" to zip("xl/workbook.xml" to "stub"),
            "a.xlsx" to office("xl/workbook.xml", "application/vnd.ms-excel.sheet.macroEnabled.main+xml"),
            "a.xlsx" to office("xl/workbook.xml", NoteFileType.XLSX.mime + ".main+xml", "<!DOCTYPE Types []>"),
            "a.xlsx" to office("xl/workbook.xml", NoteFileType.XLSX.mime + ".main+xml", " ".repeat(257 * 1024)),
            "a.zip" to xlsx,
            "a.doc" to sample(NoteFileType.XLS),
            "a.doc" to compound("WordDocument").apply { ByteBuffer.wrap(this).order(LITTLE_ENDIAN).putInt(516, 1) },
            "a.hwp" to compound("FileHeader"),
            "a.hwp" to compound("FileHeader", hwp = true, second = "WordDocument"),
            "a.hwpx" to zip("mimetype" to NoteFileType.HWPX.mime, "content.xml" to "stub"),
            "a.odt" to sample(NoteFileType.ODS),
            "a.rtf" to "{\\rtfx".encodeToByteArray(),
            "a.svg" to "<svg/>".encodeToByteArray(),
        )
        for ((name, bytes) in cases) {
            assertEquals("INVALID_NOTE_FILE", assertFailsWith<ApiException>(name) { NoteFileValidator.detect(name, bytes) }.code)
        }
    }

    companion object {
        fun sample(type: NoteFileType): ByteArray = when (type) {
            NoteFileType.PDF -> "%PDF-1.7".encodeToByteArray()
            NoteFileType.PNG -> NoteFileApiTest.PNG
            NoteFileType.JPEG -> byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte())
            NoteFileType.WEBP -> "RIFF0000WEBP".encodeToByteArray()
            NoteFileType.GIF -> "GIF89a".encodeToByteArray() + byteArrayOf(1, 0, 1, 0, 0, 0, 0)
            NoteFileType.MARKDOWN, NoteFileType.TEXT, NoteFileType.CSV -> "\uFEFF한글,글자\n".encodeToByteArray()
            NoteFileType.RTF -> "{\\rtf1 Practice notes}".encodeToByteArray()
            NoteFileType.HWP -> compound("FileHeader", hwp = true)
            NoteFileType.DOC -> compound("WordDocument")
            NoteFileType.XLS -> compound("Workbook")
            NoteFileType.PPT -> compound("PowerPoint Document")
            NoteFileType.HWPX -> zip("mimetype" to type.mime, "Contents/content.hpf" to "<package/>")
            NoteFileType.ODT, NoteFileType.ODS, NoteFileType.ODP -> zip("mimetype" to type.mime, "content.xml" to "<content/>")
            NoteFileType.DOCX -> office("word/document.xml", type.mime + ".main+xml")
            NoteFileType.XLSX -> office("xl/workbook.xml", type.mime + ".main+xml")
            NoteFileType.PPTX -> office("ppt/presentation.xml", type.mime + ".main+xml")
        }

        private fun office(part: String, mime: String, prefix: String = "") = zip(
            "[Content_Types].xml" to
                """${prefix}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                    <Override PartName="/$part" ContentType="$mime"/>
                </Types>""",
            part to "<content/>",
        )

        private fun zip(vararg parts: Pair<String, String>): ByteArray {
            val out = ByteArrayOutputStream()
            ZipOutputStream(out).use { zip ->
                for ((name, content) in parts) {
                    zip.putNextEntry(ZipEntry(name))
                    zip.write(content.encodeToByteArray())
                    zip.closeEntry()
                }
            }
            return out.toByteArray()
        }

        /** FAT, directory, MiniFAT and one mini stream sector. */
        private fun compound(name: String, hwp: Boolean = false, second: String? = null): ByteArray {
            val data = ByteBuffer.allocate(5 * 512).order(LITTLE_ENDIAN)
            data.put(byteArrayOf(0xd0.toByte(), 0xcf.toByte(), 0x11, 0xe0.toByte(), 0xa1.toByte(), 0xb1.toByte(), 0x1a, 0xe1.toByte()))
            data.putShort(24, 0x3e).putShort(26, 3).putShort(28, 0xfffe.toShort()).putShort(30, 9).putShort(32, 6)
            data.putInt(44, 1).putInt(48, 1).putInt(56, 4096).putInt(60, 2).putInt(64, 1).putInt(68, -2)
            repeat(109) { data.putInt(76 + it * 4, if (it == 0) 0 else -1) }
            repeat(128) { data.putInt(512 + it * 4, when (it) { 0 -> -3; 1, 2, 3 -> -2; else -> -1 }) }
            fun entry(at: Int, label: String, kind: Byte, right: Int, child: Int, first: Int, length: Long) {
                val text = (label + "\u0000").toByteArray(Charsets.UTF_16LE)
                text.copyInto(data.array(), at)
                data.putShort(at + 64, text.size.toShort()).put(at + 66, kind)
                data.putInt(at + 68, -1).putInt(at + 72, right).putInt(at + 76, child)
                data.putInt(at + 116, first).putLong(at + 120, length)
            }
            entry(1024, "Root Entry", 5, -1, 1, 3, 512)
            entry(1152, name, 2, if (second == null) -1 else 2, -1, 0, 64)
            if (second != null) entry(1280, second, 2, -1, -1, 1, 64)
            repeat(128) { data.putInt(1536 + it * 4, if (it < 2) -2 else -1) }
            if (hwp) {
                "HWP Document File".encodeToByteArray().copyInto(data.array(), 2048)
                data.put(2083, 5)
            }
            return data.array()
        }
    }
}
