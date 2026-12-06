package ulevelp.service

import java.nio.ByteBuffer
import java.nio.ByteOrder.LITTLE_ENDIAN

/** Reads only CFB allocation tables, the root directory and the HWP identification prefix. */
internal object NoteCompoundFile {
    private const val END = -2
    private const val FREE = -1
    private const val MAX_DIRECTORY = 8 * 1024 * 1024
    private val MAGIC = byteArrayOf(0xd0.toByte(), 0xcf.toByte(), 0x11, 0xe0.toByte(), 0xa1.toByte(), 0xb1.toByte(), 0x1a, 0xe1.toByte())
    private val names = mapOf(
        "fileheader" to NoteFileType.HWP, "worddocument" to NoteFileType.DOC,
        "workbook" to NoteFileType.XLS, "book" to NoteFileType.XLS, "powerpoint document" to NoteFileType.PPT,
    )

    fun matches(type: NoteFileType, bytes: ByteArray): Boolean = try {
        require(bytes.size >= 512 && MAGIC.indices.all { bytes[it] == MAGIC[it] })
        Reader(bytes).matches(type)
    } catch (_: IllegalArgumentException) {
        false
    }

    private class Reader(private val bytes: ByteArray) {
        private val data = ByteBuffer.wrap(bytes).order(LITTLE_ENDIAN)
        private val version = u16(26)
        private val size = when (version) {
            3 -> 512
            4 -> 4096
            else -> throw IllegalArgumentException("CFB version")
        }
        private val sectors = bytes.size / size - 1
        private val fat = mutableListOf<Int>()
        private val occupied = mutableSetOf<Int>()

        init {
            require(u16(28) == 0xfffe && u16(30) == (if (version == 3) 9 else 12) && u16(32) == 6 && data.getInt(56) == 4096)
            require(sectors > 0 && bytes.size % size == 0)
            val count = data.getInt(44)
            val difCount = data.getInt(72)
            require(count in 1..sectors && difCount in 0..sectors && count >= (sectors + size / 4 - 1) / (size / 4))
            fun add(id: Int) {
                if (id == FREE) return
                require(id in 0 until sectors && fat.size < count && occupied.add(id))
                fat.add(id)
            }
            repeat(109) { add(data.getInt(76 + it * 4)) }
            var dif = data.getInt(68)
            repeat(difCount) {
                require(occupied.add(dif))
                val at = offset(dif)
                repeat(size / 4 - 1) { add(data.getInt(at + it * 4)) }
                dif = data.getInt(at + size - 4)
            }
            require(fat.size == count && (dif == END || difCount == 0 && dif == FREE))
            val fatIds = fat.toSet()
            require(occupied.all { next(it) == if (it in fatIds) -3 else -4 })
        }

        private fun offset(id: Int): Int {
            require(id in 0 until sectors)
            return (id + 1) * size
        }
        private fun next(id: Int): Int {
            offset(id)
            return data.getInt(offset(fat[id / (size / 4)]) + id % (size / 4) * 4)
        }
        private fun u16(at: Int) = data.getShort(at).toInt() and 0xffff

        private fun chain(first: Int, maximum: Int): List<Int> {
            val ids = mutableListOf<Int>()
            var id = first
            while (id != END) {
                offset(id)
                require(ids.size < maximum && occupied.add(id))
                ids.add(id)
                id = next(id)
            }
            return ids
        }

        private fun entriesFor(length: Long, unit: Int): Int {
            require(length in 1..bytes.size.toLong())
            return ((length + unit - 1) / unit).toInt()
        }

        fun matches(type: NoteFileType): Boolean {
            val directory = chain(data.getInt(48), MAX_DIRECTORY / size)
            require(directory.isNotEmpty() && (version != 4 || data.getInt(40) == directory.size))
            fun entry(id: Int): Int {
                require(id in 0 until directory.size * (size / 128))
                return offset(directory[id / (size / 128)]) + id % (size / 128) * 128
            }
            val root = entry(0)
            require(bytes[root + 66] == 5.toByte())
            val pending = ArrayDeque<Int>()
            val seen = mutableSetOf(0)
            val candidates = mutableListOf<Pair<NoteFileType, Int>>()
            pending.add(data.getInt(root + 76))
            while (pending.isNotEmpty()) {
                val id = pending.removeLast()
                if (id == FREE) continue
                require(seen.add(id))
                val at = entry(id)
                val kind = bytes[at + 66].toInt()
                val length = u16(at + 64)
                require(kind in 1..2 && length in 4..64 && length % 2 == 0 && u16(at + length - 2) == 0)
                pending.add(data.getInt(at + 68))
                pending.add(data.getInt(at + 72))
                if (kind != 2) continue
                val name = String(bytes, at, length - 2, Charsets.UTF_16LE).lowercase()
                names[name]?.let { candidates.add(it to at) }
            }
            val (detected, at) = candidates.singleOrNull() ?: return false
            if (detected != type) return false
            val length = data.getLong(at + 120)
            val first = data.getInt(at + 116)
            val firstOffset = if (length >= 4096) {
                val count = entriesFor(length, size)
                val stream = chain(first, count)
                require(stream.size == count)
                offset(stream.first())
            } else {
                val count = entriesFor(length, 64)
                val miniFat = chain(data.getInt(60), data.getInt(64).also { require(it in 1..sectors) })
                require(miniFat.size == data.getInt(64))
                val rootLength = data.getLong(root + 120)
                val rootCount = entriesFor(rootLength, size)
                val miniStream = chain(data.getInt(root + 116), rootCount)
                require(miniStream.size == rootCount)
                val miniSeen = mutableSetOf<Int>()
                var id = first
                repeat(count) {
                    require(id >= 0 && id.toLong() * 64 + 64 <= rootLength && id / (size / 4) < miniFat.size && miniSeen.add(id))
                    id = data.getInt(offset(miniFat[id / (size / 4)]) + id % (size / 4) * 4)
                }
                require(id == END)
                val position = first * 64
                offset(miniStream[position / size]) + position % size
            }
            if (type != NoteFileType.HWP) return true
            val signature = "HWP Document File".encodeToByteArray()
            return length >= 36 && signature.indices.all { signature[it] == bytes[firstOffset + it] } &&
                (signature.size until 32).all { bytes[firstOffset + it] == 0.toByte() } && bytes[firstOffset + 35] == 5.toByte()
        }
    }
}
