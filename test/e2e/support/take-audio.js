// 테이크 재생 시험용 서명 주소와 8초 8kHz 모노 WAV
'use strict';
const AUDIO = 'https://vefrfhafmiiivpgjhqiu.supabase.co/storage/v1/object/sign/takes/';

function wav() {
  const count = 64000;
  const out = Buffer.alloc(44 + count * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + count * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(8000, 24); out.writeUInt32LE(16000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) out.writeInt16LE(Math.round(Math.sin(i / 3) * 20000 * (i / count)), 44 + i * 2);
  return out;
}

/** mockApp routes 항목: 서명 주소를 열면 WAV를 준다 */
const audioRoute = [(url) => url.href.startsWith(AUDIO), (route) => route.fulfill({
  contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' }, body: wav() })];

module.exports = { AUDIO, wav, audioRoute };
