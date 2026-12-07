'use strict';
const { crc32, deflateRawSync } = require('node:zlib');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPZkAAAAASUVORK5CYII=', 'base64');

function imageZip(entries, { prefix = Buffer.alloc(0), endDisk = 0 } = {}) {
  const body = [prefix];
  const central = [];
  let offset = prefix.length;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const bytes = entry.bytes ?? png;
    const method = entry.method ?? 0;
    const packed = entry.packed ?? (method === 8 ? deflateRawSync(bytes) : bytes);
    const size = entry.size ?? bytes.length;
    const crc = entry.crc ?? crc32(bytes);
    const flags = entry.flags ?? (Buffer.isBuffer(entry.name) ? 0 : 0x800) | (entry.descriptor ? 8 : 0);
    const fields = [crc, packed.length, size];
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    if (!entry.descriptor) fields.forEach((value, i) => local.writeUInt32LE(value, 14 + i * 4));
    local.writeUInt16LE(name.length, 26);
    const descriptor = Buffer.alloc(entry.descriptor === 'signed' ? 16 : entry.descriptor ? 12 : 0);
    if (descriptor.length === 16) descriptor.writeUInt32LE(0x08074b50);
    if (descriptor.length) fields.forEach((value, i) => descriptor.writeUInt32LE(value, descriptor.length - 12 + i * 4));
    body.push(local, name, packed, descriptor);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50);
    header.writeUInt16LE(0x314, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(flags, 8);
    header.writeUInt16LE(method, 10);
    fields.forEach((value, i) => header.writeUInt32LE(value, 16 + i * 4));
    header.writeUInt16LE(name.length, 28);
    header.writeUInt16LE(entry.comment?.length ?? 0, 32);
    header.writeUInt32LE(entry.attributes ?? 0, 38);
    header.writeUInt32LE(entry.offset ?? offset, 42);
    central.push(header, name, entry.comment ?? Buffer.alloc(0));
    offset += local.length + name.length + packed.length + descriptor.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(endDisk, 4);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.reduce((total, part) => total + part.length, 0), 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, ...central, end]);
}

module.exports = { imageZip, png };
