'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const CT = require('../frontend/src/lib/engine/theory.mjs').default;
const GE = require('../frontend/src/lib/engine/voicing.mjs').default;
const { routes } = require('../server.js');

const q = (o) => new URLSearchParams(o);

test('Cmaj7 Drop 2 기본형은 1-2-3-4번줄에서 x x 10 12 12 12', () => {
  const st = CT.dropStructure('d2')[0];
  const p = CT.placeOn(st, [2, 3, 4, 5], 0, 'maj7', {}).find((x) => x.ok);
  assert.deepEqual(p.frets, [10, 12, 12, 12]);
});

test('같은 자리에서 maj7 -> 7 은 7도 줄만 1프렛 내려간다', () => {
  const st = CT.dropStructure('d2')[0];
  const m = CT.mutation('maj7', '7', st, [2, 3, 4, 5]);
  assert.equal(m.length, 1);
  assert.equal(m[0].delta, -1);
  assert.equal(m[0].to, 'b7');
});

test('2-note-per-string 은 줄마다 정확히 두 음', () => {
  const ns = CT.arpeggio2nps(0, 0, 3);
  assert.equal(ns.length, 12);
  for (let s = 0; s < 6; s++) assert.equal(ns.filter((n) => n.s === s).length, 2);
  for (let i = 1; i < ns.length; i++) assert.ok(ns[i].pitch > ns[i - 1].pitch);
});

test('F# A C# G# 배열은 Dmaj7(#11), Ebm7(b5), Ab7sus4(b9) 로 해석된다', () => {
  const notes = [[2, 4], [3, 2], [4, 2], [5, 4]].map(([s, f]) => ({ s, f, pitch: CT.OPEN[s] + f }));
  const names = CT.interpret(notes).map((x) => x.name);
  assert.ok(names.includes('Dmaj7(#11)'));
  assert.ok(names.some((n) => n.startsWith('Ebm7(b5')));
  assert.ok(names.includes('Ab7sus4(b9)'));
});

test('5도권: F9 탑 G 는 Bb13, Eb7(3도) 로 이어지고 Ab 칸은 불가', () => {
  const st = CT.circleSteps(5, 2);
  assert.deepEqual(st.slice(0, 3).map((s) => s.deg), ['9', '13', '3']);
  assert.equal(st[3].q, null);
});

test('도미넌트 텐션 코드는 그 텐션이 실제로 들어간 폼만 나온다', () => {
  const vs = GE.genVoicings(0, '7b9', { lo: 1, hi: 12 });
  assert.ok(vs.length > 0);
  assert.ok(vs.every((v) => v.notes.some((n) => n.deg === 'b9')));
});

test('API: interpret 는 잘못된 입력에 오류를 낸다', () => {
  assert.throws(() => routes['/api/interpret'](q({ frets: '1,2' })));
  const ok = routes['/api/interpret'](q({ frets: 'x,x,4,2,2,4' }));
  assert.ok(ok.length >= 4);
});

test('API: matrix, circle, voicings 응답 형태', () => {
  assert.ok(routes['/api/matrix'](q({ root: 'C', drop: 'd2', inv: '0' }))[0].qualities.length === 9);
  assert.equal(routes['/api/circle'](q({ root: 'F', top: '2' })).length, 12);
  assert.equal(routes['/api/voicings'](q({ root: 'G', quality: '13' })).chord, 'G13');
});

test('스케일 음이름: 도수마다 글자를 하나씩 쓴다', () => {
  const names = (r, s) => CT.scaleInfo(r, s).notes.map((n) => n.name).join(' ');
  assert.equal(names(0, 'pentMaj'), 'C D E G A');
  assert.equal(names(2, 'harmMinor'), 'D E F G A Bb C#');
  assert.equal(names(6, 'major'), 'Gb Ab Bb Cb Db Eb F');
  assert.equal(names(11, 'lydian'), 'B C# D# E# F# G# A#');
});

test('5도권 순환: 메이저 스케일은 키마다 한 음만 바뀐다', () => {
  const ks = CT.scaleCircle(0, 'major', 1);
  assert.deepEqual(ks.map((k) => k.rootName).slice(0, 4), ['C', 'G', 'D', 'A']);
  assert.deepEqual([ks[1].removed, ks[1].added], [['F'], ['F#']]);
  ks.forEach((k) => assert.equal(k.added.length, 1));
  assert.deepEqual(CT.scaleCircle(0, 'major', -1).map((k) => k.rootName).slice(0, 3), ['C', 'F', 'Bb']);
});

test('지판 위 스케일: 6현 0~12프렛 C 메이저 펜타는 줄마다 5~6개', () => {
  const ns = CT.scaleOnBoard(0, 'pentMaj', CT.TUNING_BY.g6.open, 0, 12);
  for (let s = 0; s < 6; s++) { const c = ns.filter((n) => n.s === s).length; assert.ok(c >= 5 && c <= 6); }
  assert.ok(ns.filter((n) => n.isRoot).every((n) => CT.pc(n.pitch) === 0));
});

test('API: scale 기본 조회 및 화성·가락단음계 block=400 거부', () => {
  const r = routes['/api/scale'](q({ root: 'A', type: 'pentMin', tuning: 'b4', lo: '5', hi: '8' }));
  assert.equal(r.name, 'A Pentatonic Minor');
  assert.ok(r.positions.every((p) => p.fret >= 5 && p.fret <= 8 && p.string >= 1 && p.string <= 4));
  assert.equal(routes['/api/scale'](q({ root: 'C', circle: '5' })).length, 12);
  assert.throws(() => routes['/api/scale'](q({ type: 'nope' })));

  // CAGED 블럭 API 정상 호출
  const blkRes = routes['/api/scale'](q({ root: 'C', type: 'major', tuning: 'g6', block: '1' }));
  assert.equal(blkRes.block.shape, 'A');
  assert.equal(blkRes.positions.length, 16);
  assert.equal(blkRes.sequence.length, 31);

  // 화성·가락단음계는 CAGED block 요청 시 400 BadRequest 예외 발생 (전체 지판 조회는 정상)
  assert.equal(routes['/api/scale'](q({ root: 'A', type: 'harmMinor' })).name, 'A Harmonic Minor');
  assert.throws(() => routes['/api/scale'](q({ root: 'C', type: 'harmMinor', block: '1' })));
  assert.throws(() => routes['/api/scale'](q({ root: 'A', type: 'melMinor', block: '2' })));
  assert.throws(() => routes['/api/scale'](q({ root: 'C', type: 'major', block: '6' })));
});

test('CAGED 5블럭: C Major #1 (A) Shape 구성음 및 표준 루프 시퀀스 (5번줄 3f C -> 1번줄 5f A -> 6번줄 3f G -> 5번줄 3f C)', () => {
  assert.deepEqual(CT.TUNING_BY.b6.open, [23, 28, 33, 38, 43, 48]);
  assert.equal(CT.TUNING_BY.b6.frets, 20);

  const blocks = CT.scaleBlocks(0, 'major', CT.TUNING_BY.g6.open, 22);
  assert.equal(blocks.length, 5);
  const b1 = blocks[0];
  assert.equal(b1.blockId, 1);
  assert.equal(b1.shape, 'A');
  assert.equal(b1.lo, 2);
  assert.equal(b1.hi, 6);
  assert.equal(b1.notes.length, 16);

  const lowestRoot = b1.notes.find((n) => n.isLowestRoot);
  assert.deepEqual({ s: lowestRoot.s, f: lowestRoot.f, pitch: lowestRoot.pitch, name: lowestRoot.name }, { s: 1, f: 3, pitch: 48, name: 'C' });

  const seq = CT.scaleBlockSeq(b1.notes);
  assert.equal(seq.length, 31);
  assert.deepEqual({ s: seq[0].s, f: seq[0].f, name: seq[0].name }, { s: 1, f: 3, name: 'C' });
  assert.deepEqual({ s: seq[12].s, f: seq[12].f, name: seq[12].name }, { s: 5, f: 5, name: 'A' });
  assert.deepEqual({ s: seq[27].s, f: seq[27].f, name: seq[27].name }, { s: 0, f: 3, name: 'G' });
  assert.deepEqual({ s: seq[30].s, f: seq[30].f, name: seq[30].name }, { s: 1, f: 3, name: 'C' });
});

test('CAGED 5블럭: 관계장조 창 기준으로 12종 스케일 × 12키 × 5종 튜닝 전수에서 줄당 2~3음(최대 3음)을 만족한다', () => {
  const cagedScales = CT.SCALES.filter((s) => s.id !== 'harmMinor' && s.id !== 'melMinor');
  assert.equal(cagedScales.length, 12);

  for (const sc of cagedScales) {
    for (let rootPc = 0; rootPc < 12; rootPc++) {
      for (const tuning of CT.TUNINGS) {
        const blocks = CT.scaleBlocks(rootPc, sc.id, tuning.open, tuning.frets);
        assert.equal(blocks.length, 5);
        for (const blk of blocks) {
          for (let s = 0; s < tuning.open.length; s++) {
            const count = blk.notes.filter((n) => n.s === s).length;
            assert.ok(
              count >= 2 && count <= 3,
              `${sc.id} root=${rootPc} tuning=${tuning.id} block=#${blk.blockId} s=${s} count=${count}`
            );
          }
          for (let i = 1; i < blk.notes.length; i++) {
            assert.ok(blk.notes[i].pitch > blk.notes[i - 1].pitch);
          }
        }
      }
    }
  }

  // A 마이너 펜타토닉 #3 (E Shape) 누락 버그 회귀 검증: 7~10프렛, 6줄 모두 2음씩 총 12음
  const aPentMin3 = CT.scaleBlocks(9, 'pentMin', CT.TUNING_BY.g6.open, 22)[2];
  assert.equal(aPentMin3.lo, 7);
  assert.equal(aPentMin3.hi, 10);
  assert.equal(aPentMin3.notes.length, 12);

  // A 블루스 #2 (G Shape) 표준 박스1 검증: 5번줄 5f(D)·6f(Eb, b5)·7f(E)
  const aBlues2 = CT.scaleBlocks(9, 'blues', CT.TUNING_BY.g6.open, 22)[1];
  const str5 = aBlues2.notes.filter((n) => n.s === 1);
  assert.deepEqual(str5.map((n) => [n.f, n.deg]), [[5, '4'], [6, 'b5'], [7, '5']]);
});

test('더블 스탑: 3도·6도·4도 계산 및 /api/double-stops 응답 검증', () => {
  const thirds = CT.doubleStops({ rootPc: 0, scaleId: 'major', interval: '3rd', pair: [3, 4], open: CT.OPEN, lo: 0, hi: 17 });
  assert.ok(thirds.length >= 10);
  const cE = thirds.find((p) => p.notes[0].f === 5 && p.notes[1].f === 5);
  assert.ok(cE);
  assert.equal(cE.label, 'C+E');
  assert.equal(cE.isRootPair, true);

  const dF = thirds.find((p) => p.notes[0].f === 7 && p.notes[1].f === 6);
  assert.ok(dF);
  assert.equal(dF.label, 'D+F');

  const sixths = CT.doubleStops({ rootPc: 0, scaleId: 'major', interval: '6th', pair: [2, 4], open: CT.OPEN, lo: 0, hi: 17 });
  assert.ok(sixths.length >= 10);
  assert.ok(sixths.every((p) => p.span <= 3));

  const fourths = CT.doubleStops({ rootPc: 0, scaleId: 'pentMin', interval: '4th', pair: [3, 4], open: CT.OPEN, lo: 0, hi: 17 });
  assert.ok(fourths.length >= 5);

  const apiRes = routes['/api/double-stops'](q({ root: 'C', type: 'major', interval: '3rd', pair: '2-3' }));
  assert.equal(apiRes.name, 'C Major (Ionian)');
  assert.equal(apiRes.interval, '3rd');
  assert.equal(apiRes.strings, '2-3');
  assert.equal(apiRes.count, thirds.length);
  assert.throws(() => routes['/api/double-stops'](q({ interval: '2nd' })));
  assert.throws(() => routes['/api/double-stops'](q({ pair: '2-2' })));
});
// ---------- 3NPS 7포지션 (명세 E2-1_R2-2_3NPS_구현명세.md §4·§8) ----------
// 셀 = 6번줄 첫 프렛. 숫자 = low, ^n = high, xn:줄.줄 = wide (괄호 안 줄 번호)
const NPS3_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NPS3_GOLDEN = {
  harmMinor: [
    '8 9 10 11 12 ^13 ^14 ^15 ^16 ^17 x6:3.2 x7:3',
    '10 11 12 ^13 ^14 ^15 ^16 ^17 x6:5.1 x7:5 8 9',
    '11 12 ^13 ^14 ^15 ^16 ^17 x6:6.5.3 x7:6.5 8 9 10',
    '^13 ^14 ^15 ^16 x5:4.3.1 x6:4.3 x7:4.3 8 9 10 11 12',
    '^15 ^16 ^17 x6:6.2.1 x7:6 8 9 10 11 12 ^13 ^14',
    '^16 x5:6.4 x6:6.4 x7:6 8 9 10 11 12 ^13 ^14 ^15',
    'x7:5.4 x8:5.4 9 10 11 12 13 ^14 ^15 ^16 ^17 x6:5.4.2',
  ],
  melMinor: [
    '8 9 10 11 12 ^13 ^14 ^15 ^16 ^17 x6:5.3 x7:5.3',
    '10 11 12 ^13 ^14 ^15 ^16 ^17 x6:5.3.1 x7:5.3 8 9',
    '11 12 ^13 ^14 ^15 ^16 x5:6.3.1 x6:6.3 x7:6 8 9 10',
    '^13 ^14 ^15 ^16 x5:6.4.1 x6:6.4 x7:6.4 8 9 10 11 12',
    '^15 ^16 ^17 x6:6.4.2 x7:6.4 8 9 10 11 12 ^13 ^14',
    '^17 x6:4.2 x7:4 8 9 10 11 12 ^13 ^14 ^15 ^16',
    'x7:5 x8:5 9 10 11 12 13 ^14 ^15 ^16 ^17 x6:5.2',
  ],
};
// §4.1 C조 낮은 배치 프렛 (6→1번줄)
const NPS3_C_LOW = {
  harmMinor: [
    '8 10 11 8 10 11 9 10 12 8 10 12 9 12 13 10 11 13', '10 11 13 10 11 14 10 12 13 10 12 13 12 13 15 11 13 15',
    '11 13 15 11 14 15 12 13 15 12 13 16 13 15 16 13 15 16', '1 3 4 2 3 5 1 3 5 1 4 5 3 4 6 3 4 7',
    '3 4 7 3 5 6 3 5 6 4 5 7 4 6 8 4 7 8', '4 7 8 5 6 8 5 6 9 5 7 8 6 8 9 7 8 10', '7 8 10 6 8 10 6 9 10 7 8 10 8 9 12 8 10 11',
  ],
  melMinor: [
    '8 10 11 8 10 12 9 10 12 8 10 12 10 12 13 10 11 13', '10 11 13 10 12 14 10 12 13 10 12 14 12 13 15 11 13 15',
    '11 13 15 12 14 15 12 13 15 12 14 16 13 15 16 13 15 17', '1 3 5 2 3 5 1 3 5 2 4 5 3 4 6 3 5 7',
    '3 5 7 3 5 6 3 5 7 4 5 7 4 6 8 5 7 8', '5 7 8 5 6 8 5 7 9 5 7 8 6 8 10 7 8 10', '7 8 10 6 8 10 7 9 10 7 8 10 8 10 12 8 10 11',
  ],
};
const nps3Fails = (notes) => {
  const out = [];
  for (let s = 0; s < 6; s++) {
    const first = notes[s * 3].f, span = notes[s * 3 + 2].f - first;
    if (!(span <= 3 || (span === 4 && first >= 8))) out.push(s);
  }
  return out;
};

test('3NPS 엔진: g6 두 단음계 168폼이 판정표·C조 좌표·불변식·합계 70/64/34와 같다', () => {
  const tally = { low: 0, high: 0, wide: 0 };
  for (const scaleId of ['harmMinor', 'melMinor']) {
    const scPcs = new Set(CT.scaleInfo(0, scaleId).notes.map((n) => n.pc));
    NPS3_GOLDEN[scaleId].forEach((row, pi) => {
      const cells = row.split(' ');
      assert.equal(cells.length, 12);
      cells.forEach((cell, rootPc) => {
        const where = `${NPS3_KEYS[rootPc]} ${scaleId} P${pi + 1}`;
        const form = CT.scaleNps3(rootPc, scaleId, 'g6', pi + 1);
        const n = form.notes;
        let octave = 'low', fret, wideNums = [];
        if (cell[0] === '^') { octave = 'high'; fret = Number(cell.slice(1)); }
        else if (cell[0] === 'x') { const [f, ws] = cell.slice(1).split(':'); fret = Number(f); wideNums = ws.split('.').map(Number); }
        else fret = Number(cell);
        const wide = cell[0] === 'x';
        assert.equal(form.position, pi + 1, where);
        assert.equal(form.octave, octave, where);
        assert.equal(form.wide, wide, where);
        assert.equal(n[0].f, fret, where);
        assert.deepEqual(form.wideStrings, wideNums.map((x) => 6 - x).sort((a, b) => a - b), where);
        tally[wide ? 'wide' : octave]++;
        // 불변식 (§8.1-3·4)
        assert.equal(n.length, 18, where);
        for (let s = 0; s < 6; s++) assert.deepEqual(n.slice(s * 3, s * 3 + 3).map((x) => x.s), [s, s, s], where);
        for (let i = 1; i < 18; i++) assert.ok(n[i].pitch > n[i - 1].pitch, where);
        const expected = [];
        for (let p = n[0].pitch; p <= n[17].pitch; p++) if (scPcs.has(CT.pc(p - rootPc))) expected.push(p);
        assert.deepEqual(n.map((x) => x.pitch), expected, where);
        assert.ok(n.every((x) => x.f >= 1 && x.f <= 22 && x.pitch === CT.TUNING_BY.g6.open[x.s] + x.f), where);
        assert.equal(n.filter((x) => x.isLowestRoot).length, 1, where);
        assert.equal(n.find((x) => x.isRoot), n.find((x) => x.isLowestRoot), where);
        assert.equal(form.lo, Math.min(...n.map((x) => x.f)), where);
        assert.equal(form.hi, Math.max(...n.map((x) => x.f)), where);
        assert.equal(n[0].deg, form.startDegree, where);
        assert.deepEqual(nps3Fails(n), wide ? form.wideStrings : [], where);
        if (wide) {
          const up = n.map((x) => ({ f: x.f + 12 }));
          assert.ok(Math.max(...up.map((x) => x.f)) > 22 || nps3Fails(up).length > 0, where);
        }
        // §4.1 C조 낮은 배치
        if (rootPc === 0) {
          const lowFrets = n.map((x) => x.f - (octave === 'high' ? 12 : 0)).join(' ');
          assert.equal(lowFrets, NPS3_C_LOW[scaleId][pi], where);
        }
      });
    });
  }
  assert.deepEqual(tally, { low: 70, high: 64, wide: 34 });

  // 대표 사례 (§4.3)
  const frets = (f) => f.notes.map((x) => x.f).join(' ');
  const c1 = CT.scaleNps3(0, 'harmMinor', 'g6', 1);
  assert.deepEqual([c1.notes[0].pitch, c1.notes[17].pitch, c1.lo, c1.hi], [48, 77, 8, 13]);
  assert.ok(c1.notes[0].isLowestRoot);
  const c4 = CT.scaleNps3(0, 'harmMinor', 'g6', 4);
  assert.equal(frets(c4), '13 15 16 14 15 17 13 15 17 13 16 17 15 16 18 15 16 19');
  assert.deepEqual([c4.octave, c4.lo, c4.hi], ['high', 13, 19]);
  const gb7 = CT.scaleNps3(6, 'harmMinor', 'g6', 7);
  assert.equal(frets(gb7), '13 14 16 12 14 16 12 15 16 13 14 16 14 15 18 14 16 17');
  assert.equal(gb7.octave, 'low');
  const b1 = CT.scaleNps3(11, 'harmMinor', 'g6', 1);
  assert.equal(frets(b1), '7 9 10 7 9 10 8 9 11 7 9 11 8 11 12 9 10 12');
  assert.deepEqual([b1.wide, b1.wideStrings, b1.lo, b1.hi], [true, [3], 7, 12]);

  // 재생 순서 D3-B (§8.1-6)
  const s1 = CT.scaleNps3Seq(c1.notes);
  assert.equal(s1.length, 35);
  assert.equal(s1[0], c1.notes[0]); assert.equal(s1[17], c1.notes[17]); assert.equal(s1[34], c1.notes[0]);
  const s4 = CT.scaleNps3Seq(c4.notes);
  assert.equal(s4.length, 35);
  assert.equal(c4.notes[4].name, 'C');
  assert.equal(s4[0], c4.notes[4]); assert.equal(s4[34], c4.notes[4]);

  // 미지원·잘못된 포지션 (§8.1-7)
  assert.equal(CT.nps3Supported('major', 'g6'), false);
  assert.equal(CT.nps3Supported('harmMinor', 'b6'), false);
  assert.equal(CT.nps3Supported('melMinor', 'g6'), true);
  assert.equal(CT.scaleNps3(0, 'major', 'g6', 1), null);
  assert.equal(CT.scaleNps3(0, 'harmMinor', 'b6', 1), null);
  assert.throws(() => CT.scaleNps3(0, 'harmMinor', 'g6', 0));
  assert.throws(() => CT.scaleNps3(0, 'harmMinor', 'g6', 8));
});

test('API: scale position=1..7 은 3NPS 폼을 내고 잘못된 조합은 400', () => {
  const r = routes['/api/scale'](q({ root: 'B', type: 'harmMinor', tuning: 'g6', position: '1' }));
  assert.equal(r.name, 'B Harmonic Minor');
  assert.deepEqual(
    { ...r.nps, notes: undefined },
    { position: 1, startDegree: '1', octave: 'low', wide: true, wideStrings: [3], lo: 7, hi: 12, notes: undefined },
  );
  assert.deepEqual(r.nps.notes[0], { string: 6, fret: 7, pitch: 47, note: 'B', degree: '1', isRoot: true, isLowestRoot: true });
  assert.equal(r.nps.notes.length, 18);
  assert.deepEqual(r.positions, r.nps.notes);
  assert.equal(r.sequence.length, 35);
  const hb1 = routes['/api/scale'](q({ root: 'Bb', type: 'harmMinor', position: '1' }));
  assert.deepEqual(hb1.nps.wideStrings, [2, 3]); // 엔진 s=[3,4] -> 줄 번호 오름차순
  const c4 = routes['/api/scale'](q({ root: 'C', type: 'harmMinor', position: '4' }));
  assert.deepEqual([c4.nps.octave, c4.nps.lo, c4.nps.hi, c4.sequence[0].note], ['high', 13, 19, 'C']);

  const bad = [
    { type: 'harmMinor', position: '0' }, { type: 'harmMinor', position: '8' }, { type: 'harmMinor', position: 'x' },
    { type: 'major', position: '1' }, { type: 'harmMinor', tuning: 'b6', position: '1' }, { type: 'major', block: '1', position: '1' },
  ];
  const msgs = bad.map((o) => { try { routes['/api/scale'](q(o)); return 'no error'; } catch (e) { return e.constructor.name + ':' + e.message; } });
  assert.deepEqual(msgs, [
    'BadRequest:position 는 1~7 사이 정수여야 합니다',
    'BadRequest:position 는 1~7 사이 정수여야 합니다',
    'BadRequest:position 는 1~7 사이 정수여야 합니다',
    'BadRequest:3NPS 포지션(position)은 harmMinor, melMinor 만 지원합니다',
    'BadRequest:3NPS 포지션(position)은 기타 6현(g6)만 지원합니다',
    'BadRequest:block 과 position 은 함께 쓸 수 없습니다',
  ]);
  // 기존 동작 유지
  assert.equal(routes['/api/scale'](q({ root: 'C', circle: '5', position: '1' })).length, 12);
  assert.throws(() => routes['/api/scale'](q({ type: 'harmMinor', block: '1' })), /CAGED 5블럭/);
  const plain = routes['/api/scale'](q({ root: 'C', type: 'harmMinor', position: '' }));
  assert.equal(plain.nps, undefined);
  assert.ok(plain.positions.length > 18);
});
