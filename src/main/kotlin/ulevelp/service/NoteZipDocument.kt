package ulevelp.service

import org.xml.sax.SAXException
import org.xml.sax.helpers.DefaultHandler
import java.io.ByteArrayInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder.LITTLE_ENDIAN
import java.util.zip.CRC32
import java.util.zip.DataFormatException
import java.util.zip.Inflater
import javax.xml.XMLConstants
import javax.xml.parsers.DocumentBuilderFactory

/** Inspects the central directory and bounded identification entries without extracting documents. */
internal object NoteZipDocument {
    private const val MAX_DIRECTORY = 8 * 1024 * 1024
    private const val CONTENT_TYPES = "[Content_Types].xml"
    private const val TYPES_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
    private val mainParts = mapOf(
        NoteFileType.DOCX to "word/document.xml",
        NoteFileType.XLSX to "xl/workbook.xml",
        NoteFileType.PPTX to "ppt/presentation.xml",
    )

    fun matches(type: NoteFileType, bytes: ByteArray): Boolean {
        return try {
            val part = mainParts[type]
            val marker = if (part == null) "mimetype" else CONTENT_TYPES
            val content = part ?: if (type == NoteFileType.HWPX) "Contents/content.hpf" else "content.xml"
            val entries = findEntries(bytes, setOf(marker, content), marker)
            val identifier = entries.getValue(marker)
            if (part == null) {
                identifier.contentEquals(type.mime.encodeToByteArray())
            } else {
                identifiesMainPart(identifier, part, type.mime + ".main+xml")
            }
        } catch (_: IllegalArgumentException) {
            false
        } catch (_: DataFormatException) {
            false
        } catch (_: SAXException) {
            false
        }
    }

    private fun findEntries(bytes: ByteArray, required: Set<String>, marker: String): Map<String, ByteArray> {
        val zip = ByteBuffer.wrap(bytes).order(LITTLE_ENDIAN)
        val end = (bytes.size - 22 downTo maxOf(0, bytes.size - 65_557)).firstOrNull {
            zip.getInt(it) == 0x06054b50 && it + 22 + zip.u16(it + 20) == bytes.size
        } ?: throw IllegalArgumentException("ZIP end")
        val count = zip.u16(end + 10)
        val length = zip.getInt(end + 12)
        val start = zip.getInt(end + 16)
        require(zip.u16(end + 4) == 0 && zip.u16(end + 6) == 0 && zip.u16(end + 8) == count)
        require(count in 1..10_000 && length in 46..MAX_DIRECTORY && start == end - length && start >= 0)

        val found = mutableMapOf<String, ByteArray>()
        var at = start
        repeat(count) {
            require(at <= end - 46 && zip.getInt(at) == 0x02014b50)
            val nameLength = zip.u16(at + 28)
            val next = at + 46 + nameLength + zip.u16(at + 30) + zip.u16(at + 32)
            require(next <= end && nameLength > 0 && zip.u16(at + 34) == 0)
            val local = zip.getInt(at + 42)
            require(local in 0..(start - 30))
            val name = bytes.decodeToString(at + 46, at + 46 + nameLength)
            if (name in required) {
                require(name !in found)
                found[name] = identifyEntry(zip, at, local, start, name, name == marker)
            }
            at = next
        }
        require(at == end && found.keys == required)
        return found
    }

    private fun identifyEntry(zip: ByteBuffer, at: Int, local: Int, directory: Int, name: String, read: Boolean): ByteArray {
        val flags = zip.u16(at + 8)
        val method = zip.u16(at + 10)
        val packed = zip.getInt(at + 20)
        val size = zip.getInt(at + 24)
        val crc = zip.getInt(at + 16)
        require(flags and 0x2041 == 0 && method in setOf(0, 8) && size > 0 && packed > 0)
        require(zip.getInt(local) == 0x04034b50 && zip.u16(local + 6) == flags && zip.u16(local + 8) == method)
        val nameLength = zip.u16(local + 26)
        val data = local + 30 + nameLength + zip.u16(local + 28)
        require(data <= directory && packed <= directory - data)
        require(nameLength == name.length && zip.array().decodeToString(local + 30, local + 30 + nameLength) == name)
        if (flags and 8 == 0) {
            require(zip.getInt(local + 14) == crc && zip.getInt(local + 18) == packed && zip.getInt(local + 22) == size)
        }
        if (!read) return ByteArray(0)
        val limit = if (name == CONTENT_TYPES) 256 * 1024 else 128
        require(size <= limit && packed <= limit + 1024)
        val bytes = if (method == 0) {
            require(size == packed)
            zip.array().copyOfRange(data, data + packed)
        } else {
            val inflater = Inflater(true)
            try {
                val output = ByteArray(size + 1)
                inflater.setInput(zip.array(), data, packed)
                val count = inflater.inflate(output)
                require(count == size && inflater.finished() && inflater.remaining == 0)
                output.copyOf(size)
            } finally {
                inflater.end()
            }
        }
        require(CRC32().apply { update(bytes) }.value.toInt() == crc)
        return bytes
    }

    private fun identifiesMainPart(xml: ByteArray, part: String, mime: String): Boolean {
        val factory = DocumentBuilderFactory.newInstance().apply {
            isNamespaceAware = true
            setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
            setFeature("http://xml.org/sax/features/external-general-entities", false)
            setFeature("http://xml.org/sax/features/external-parameter-entities", false)
            setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "")
            setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "")
        }
        val root = factory.newDocumentBuilder().apply { setErrorHandler(DefaultHandler()) }
            .parse(ByteArrayInputStream(xml)).documentElement
        if (root.namespaceURI != TYPES_NS || root.localName != "Types") return false
        var matches = 0
        for (index in 0 until root.childNodes.length) {
            val element = root.childNodes.item(index) as? org.w3c.dom.Element ?: continue
            if (element.namespaceURI != TYPES_NS || element.localName != "Override") continue
            if (element.getAttribute("PartName") != "/$part") continue
            if (element.getAttribute("ContentType") != mime) return false
            matches++
        }
        return matches == 1
    }

    private fun ByteBuffer.u16(at: Int) = getShort(at).toInt() and 0xffff
}
