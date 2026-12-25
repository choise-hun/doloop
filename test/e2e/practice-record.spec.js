// SR-1 연습 화면 곡별 연습 기록·녹음 동작 및 무료 한도 모달 검증 (SR1-1 ~ SR1-6)
// 명세: 개발산출물/명세/SR-1_구현명세.md §5
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, FIXTURES } = require('./support/mock-app');
const { AUDIO, audioRoute } = require('./support/take-audio');

const SONGS = FIXTURES.longSongs(2);
const SONG_1 = { ...SONGS[0], id: '00000000-0000-4000-8000-000000000101', videoId: 'jNQXAC9IVRw', title: '첫 번째 연습 곡' };
const SONG_2 = { ...SONGS[1], id: '00000000-0000-4000-8000-000000000102', videoId: 'dQw4w9WgXcQ', title: '두 번째 연습 곡' };

const DETAIL_1 = {
  song: SONG_1,
  takes: [
    {
      id: '00000000-0000-4000-8000-000000000901',
      sessionId: '00000000-0000-4000-8000-000000000801',
      recordedAt: '2026-11-05T10:00:00Z',
      a: 12,
      b: 48,
      rate: 0.75,
      durationSec: 25,
      mime: 'audio/webm',
      sizeBytes: 12000,
      storage: 'supabase',
      storageKey: 'u1/tk1.weba',
      memo: '',
    },
    {
      id: '00000000-0000-4000-8000-000000000902',
      sessionId: '00000000-0000-4000-8000-000000000802',
      recordedAt: '2026-11-06T11:30:00Z',
      a: 12,
      b: 48,
      rate: 1,
      durationSec: 36,
      mime: 'audio/webm',
      sizeBytes: 18000,
      storage: 'supabase',
      storageKey: 'u1/tk2.weba',
      memo: '',
    },
  ],
  sessions: Array.from({ length: 6 }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000080${i + 1}`,
    date: `2026-11-0${6 - i}`,
    seconds: (6 - i) * 180,
    minutes: (6 - i) * 3,
    loops: (6 - i) * 2,
    a: 12,
    b: 48,
    segment: '0:12–0:48',
    rate: 0.75,
    memo: '',
  })),
};

const DETAIL_2 = {
  song: SONG_2,
  takes: [
    {
      id: '00000000-0000-4000-8000-000000000999',
      sessionId: '00000000-0000-4000-8000-000000000899',
      recordedAt: '2026-11-06T15:45:00Z',
      a: 0,
      b: 30,
      rate: 0.5,
      durationSec: 42,
      mime: 'audio/webm',
      sizeBytes: 20000,
      storage: 'supabase',
      storageKey: 'u1/tk999.weba',
      memo: '',
    },
  ],
  sessions: [
    {
      id: '00000000-0000-4000-8000-000000000899',
      date: '2026-11-06',
      seconds: 420,
      minutes: 7,
      loops: 4,
      a: 0,
      b: 30,
      segment: '0:00–0:30',
      rate: 0.5,
      memo: '',
    },
  ],
};

function json(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
}

test('SR1-1·SR1-2: userData + 곡 상세(녹음 2·세션 6) 위치·내용·더 보기·기록 링크 검증', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, {
    ...STATES.userData,
    songs: [SONG_1, SONG_2],
    songDetail: DETAIL_1,
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');

  const songRecord = page.locator('#songRecord');
  await expect(songRecord).toBeVisible();

  // 계기판 아래, 폴더 위
  const record = await songRecord.boundingBox();
  const cells = await page.locator('#playerCells').boundingBox();
  expect(record.y).toBeGreaterThanOrEqual(cells.y + cells.height - 1);
  expect((await page.locator('#ppFolderPanel').boundingBox()).y).toBeGreaterThanOrEqual(record.y + record.height - 1);
  const positions = { footTop: (await page.locator('footer').boundingBox()).y, srBottom: record.y + record.height };
  expect(positions.footTop).toBeGreaterThanOrEqual(positions.srBottom - 1);

  // SR1-2: 테이크 제목이 곡 기록으로 가는 링크
  await expect(page.locator('#srTitle')).toHaveAttribute('href', `log.html?song=${SONG_1.id}`);

  // SR1-1: 녹음 2줄 + 녹음 없는 세션 4줄. 처음 5줄, 더 보기를 누르면 6줄
  const lines = page.locator('#srTimeline .take-row, #srTimeline .session-row');
  await expect(page.locator('#songRecord .take-row')).toHaveCount(2);
  await expect(lines).toHaveCount(5);

  const moreBtn = songRecord.locator('button', { hasText: '더 보기' });
  await expect(moreBtn).toBeVisible();
  await moreBtn.click();
  await expect(lines).toHaveCount(6);
  await expect(moreBtn).toBeHidden();
});

test('SR1-3: guest 비로그인 시 한 줄 안내만 보이고 테이크 행 없음, 빈 화면(#emptyState)에서는 #songRecord 없음', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, STATES.guest);

  // 1) 영상 없는 빈 화면(#emptyState)
  await page.goto('/practice.html', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await expect(page.locator('#emptyState')).toBeVisible();
  await expect(page.locator('#songRecord')).toHaveCount(0);

  // 2) 영상 있는 비로그인 화면
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  await expect(page.locator('#songRecord')).toBeVisible();
  await expect(page.locator('#songRecord')).toContainText('로그인하면 이 곡의 연습 기록과 녹음이 여기에 모여요');
  await expect(page.locator('#songRecord .take-row')).toHaveCount(0);
});

test('SR1-4: 곡 전환 비동기 레이스 — 첫 곡 응답이 늦게 도착해도 둘째 곡 기록만 보임', async ({ page }) => {
  let resolveFirstSong;
  const firstSongDelayed = new Promise((r) => {
    resolveFirstSong = r;
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, {
    ...STATES.userData,
    songs: [SONG_1, SONG_2],
    routes: [
      [
        (url) => url.pathname === `/api/v1/songs/${SONG_1.id}`,
        async (route) => {
          await firstSongDelayed;
          return json(route, DETAIL_1);
        },
      ],
      [
        (url) => url.pathname === `/api/v1/songs/${SONG_2.id}`,
        (route) => json(route, DETAIL_2),
      ],
    ],
  });

  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');

  // 서랍을 열어 둘째 곡으로 전환
  await page.locator('#libBtn').click();
  const song2Btn = page.locator('#songs button', { hasText: SONG_2.title });
  await expect(song2Btn).toBeVisible();
  const song2DetailResp = page.waitForResponse((res) => res.url().includes(`/api/v1/songs/${SONG_2.id}`));
  await song2Btn.click();
  await song2DetailResp;

  // 둘째 곡 녹음(0:42)이 보임
  await expect(page.locator('#songRecord .take-row')).toHaveCount(1);
  await expect(page.locator('#songRecord')).toContainText('0:42');

  // 이제 첫 곡의 지연된 응답을 풀어줌
  const song1DetailResp = page.waitForResponse((res) => res.url().includes(`/api/v1/songs/${SONG_1.id}`));
  resolveFirstSong();
  await song1DetailResp;

  // 여전히 둘째 곡 기록만 보여야 함
  await expect(page.locator('#songRecord .take-row')).toHaveCount(1);
  await expect(page.locator('#songRecord')).toContainText('0:42');
  await expect(page.locator('#songRecord')).not.toContainText('0:25');
});

test('SR1-5: 무료 녹음 한도 초과(403 FREE_TAKE_SONG_LIMIT_EXCEEDED) 모달·Drive 버튼 숨김·확인창 후 replaceOldSongTakes 재업로드', async ({ page }) => {
  // 가짜 MediaRecorder + getUserMedia 주입
  await page.addInitScript(() => {
    navigator.mediaDevices = navigator.mediaDevices || {};
    navigator.mediaDevices.getUserMedia = async () => ({
      getTracks: () => [{ stop: () => {} }],
    });
    window.MediaRecorder = class FakeMediaRecorder {
      constructor(stream, opts) {
        this.state = 'inactive';
        this.mimeType = (opts && opts.mimeType) || 'audio/webm';
        this.ondataavailable = null;
        this.onstop = null;
      }
      start() {
        this.state = 'recording';
        if (this.ondataavailable) {
          this.ondataavailable({ data: new Blob(['fake-audio-bytes'], { type: this.mimeType }) });
        }
      }
      stop() {
        this.state = 'inactive';
        if (this.onstop) this.onstop();
      }
      static isTypeSupported() {
        return true;
      }
    };
  });

  const uploadMetas = [];
  let detailCalls = 0;

  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, {
    ...STATES.userData,
    songs: [SONG_1],
    routes: [
      [
        (url) => url.pathname === `/api/v1/songs/${SONG_1.id}`,
        (route) => {
          detailCalls++;
          const extraTake =
            uploadMetas.length >= 2
              ? [
                  {
                    id: '00000000-0000-4000-8000-000000000950',
                    sessionId: '00000000-0000-4000-8000-000000000801',
                    recordedAt: '2026-11-06T12:00:00Z',
                    a: null,
                    b: null,
                    rate: 1,
                    durationSec: 5,
                    mime: 'audio/webm',
                    sizeBytes: 4000,
                    storage: 'supabase',
                    storageKey: 'u1/tk950.weba',
                    memo: '',
                  },
                ]
              : [];
          return json(route, {
            ...DETAIL_1,
            takes: [...extraTake, ...DETAIL_1.takes],
          });
        },
      ],
      [
        (url) => url.pathname === '/api/v1/takes' && true,
        async (route) => {
          if (route.request().method() !== 'POST') return json(route, { ok: true });
          const buf = route.request().postDataBuffer() || Buffer.from('');
          const raw = buf.toString('utf8');
          const m = raw.match(/\{[^\r\n]*"songId"[^\r\n]*\}/);
          const meta = m ? JSON.parse(m[0]) : {};
          uploadMetas.push(meta);
          if (uploadMetas.length === 1) {
            return json(
              route,
              {
                ok: false,
                status: 403,
                code: 'FREE_TAKE_SONG_LIMIT_EXCEEDED',
                message: '무료 플랜은 2곡까지 녹음을 저장할 수 있습니다.',
                detail: { limit: 2, used: 2, tier: 'free', nextTier: 'pro', nextLimit: null },
              },
              403
            );
          }
          return json(
            route,
            {
              ok: true,
              take: {
                id: '00000000-0000-4000-8000-000000000950',
                sessionId: '00000000-0000-4000-8000-000000000801',
                recordedAt: meta.recordedAt || '2026-11-06T12:00:00Z',
                a: null,
                b: null,
                rate: 1,
                durationSec: 5,
                mime: 'audio/webm',
                sizeBytes: 4000,
                storage: 'supabase',
                storageKey: 'u1/tk950.weba',
                memo: '',
              },
            },
            201
          );
        },
      ],
    ],
  });

  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await expect(page.locator('#songRecord .take-row')).toHaveCount(2);
  expect(detailCalls).toBe(1);

  // 녹음 시작 → 정지 (자동 업로드 → 403 FREE_TAKE_SONG_LIMIT_EXCEEDED)
  await page.clock.install();
  await page.locator('#recBtn').click();
  await expect(page.locator('#recordingSheet')).toBeVisible();
  await page.clock.fastForward(1100);
  await page.locator('#stopRecording').click();

  const modal = page.locator('#takeLimitModal');
  await expect(modal).toBeVisible();
  await expect(page.locator('#takeLimitDesc')).toContainText('무료 플랜은 2곡까지 녹음을 저장할 수 있어요');
  // 무료일 때 Google Drive 연결 버튼 숨김
  await expect(page.locator('#btnTakeLimitConnectDrive')).toBeHidden();

  const replaceBtn = page.locator('#btnTakeLimitReplaceOld');
  await expect(replaceBtn).toHaveText('다른 곡 녹음 지우고 이 곡 녹음 저장');

  // 확인 모달(UXP D6) 수락 후 재업로드
  await replaceBtn.click();
  await expect(page.locator('#confirmDialog')).toBeVisible();
  await page.locator('#confirmDialogOk').click();

  await expect(modal).toBeHidden();
  expect(uploadMetas).toHaveLength(2);
  expect(uploadMetas[1].replaceOldSongTakes).toBe(true);
  // 업로드 성공 후 목록 갱신으로 녹음 3개
  await expect(page.locator('#songRecord .take-row')).toHaveCount(3);
});

test('SR1-6: 곡 상세 500 오류 시 영역 안 오류 문구 + 다시 시도, 플레이어는 그대로', async ({ page }) => {
  let shouldFail = true;
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, {
    ...STATES.userData,
    songs: [SONG_1],
    routes: [
      [
        (url) => url.pathname === `/api/v1/songs/${SONG_1.id}`,
        (route) => {
          if (shouldFail) {
            return json(route, { error: 'INTERNAL_ERROR', message: '서버 오류' }, 500);
          }
          return json(route, DETAIL_1);
        },
      ],
    ],
  });

  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');

  // 플레이어는 정상 표시
  await expect(page.locator('#videoBox')).toBeVisible();
  await expect(page.locator('#songTitle')).toHaveText(SONG_1.title);

  // 영역 안 오류 문구 + 다시 시도 버튼
  const songRecord = page.locator('#songRecord');
  await expect(songRecord).toContainText('기록을 불러오지 못했어요');
  const retryBtn = songRecord.locator('button', { hasText: '다시 시도' });
  await expect(retryBtn).toBeVisible();

  // 다시 시도 클릭 시 정상 로드
  shouldFail = false;
  await retryBtn.click();
  await expect(page.locator('#songRecord .take-row')).toHaveCount(2);
});

test('SR1-7 (회귀): 곡 상세 응답 대기 중에는 "불러오는 중…" 표시 및 빈 상태 문구 미노출, 응답 완료 후 빈 상태 표시', async ({ page }) => {
  let resolveDetail;
  const detailPromise = new Promise((resolve) => {
    resolveDetail = resolve;
  });

  const EMPTY_DETAIL = {
    song: { id: SONG_1.id, videoId: 'jNQXAC9IVRw', title: '현재 곡', totalSeconds: 0, lastDate: null },
    takes: [],
    sessions: [],
  };

  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, {
    ...STATES.userData,
    songs: [SONG_1],
    routes: [
      [
        (url) => url.pathname === `/api/v1/songs/${SONG_1.id}`,
        async (route) => {
          await detailPromise;
          return json(route, EMPTY_DETAIL);
        },
      ],
    ],
  });

  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');

  // 응답 도착 전: #songRecord는 표시되고, #srTimeline에는 "불러오는 중…"이 표시되며 빈 상태 문구·개수·비교 단추는 없어야 함
  const songRecord = page.locator('#songRecord');
  await expect(songRecord).toBeVisible();

  const srTimeline = page.locator('#srTimeline');
  await expect(srTimeline).toContainText('불러오는 중…');
  await expect(srTimeline).not.toContainText('아직 연습 세션 기록이 없어요.');
  await expect(page.locator('#srTitle')).not.toContainText('0');
  await expect(page.locator('#srCompareBtn')).toHaveCount(0);

  // 응답 지연 해제
  resolveDetail();

  // 응답 도착 후: "불러오는 중…"은 사라지고 빈 상태 문구가 정상 표시됨
  await expect(srTimeline).toContainText('아직 연습 세션 기록이 없어요.');
  await expect(srTimeline).not.toContainText('불러오는 중…');
  await expect(page.locator('#songRecord .take-row')).toHaveCount(0);
  await expect(page.locator('#srCompareBtn')).toHaveCount(0);
});

// ───────────────────────── UXR-1: 연습 기록 단일화 · A/B 교차 비교 ─────────────────────────
// 명세: 개발산출물/명세/UXR-1_구현명세.md §8
const UX_IDS = {
  t1: '00000000-0000-4000-8000-000000000901', // 세션 801(표시 5개 안)
  t2: '00000000-0000-4000-8000-000000000902', // 세션 802
  t3: '00000000-0000-4000-8000-000000000903', // 미연결(세션 ID가 응답 sessions에 없음)
  t4: '00000000-0000-4000-8000-000000000904', // 세션 806(더 보기 전 숨은 세션)
};
function uxTake(id, sessionId, recordedAt, durationSec) {
  return {
    id, sessionId, recordedAt, a: 12, b: 48, rate: 1, durationSec,
    mime: 'audio/webm', sizeBytes: 9000, storage: 'supabase', storageKey: `u1/${id}.weba`, memo: '',
  };
}
const UX_DETAIL = {
  song: SONG_1,
  takes: [
    uxTake(UX_IDS.t1, '00000000-0000-4000-8000-000000000801', '2026-11-05T10:00:00Z', 25),
    uxTake(UX_IDS.t2, '00000000-0000-4000-8000-000000000802', '2026-11-06T11:30:00Z', 36),
    uxTake(UX_IDS.t3, '00000000-0000-4000-8000-0000000008ff', '2026-11-07T09:00:00Z', 41),
    uxTake(UX_IDS.t4, '00000000-0000-4000-8000-000000000806', '2026-11-04T08:00:00Z', 19),
  ],
  sessions: DETAIL_1.sessions,
};

const takeUrls = (gate) => [
  [(url) => /\/api\/v1\/takes\/[^/]+\/url$/.test(url.pathname), async (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[4];
    if (gate && id === UX_IDS.t1) await gate;
    return json(route, { url: AUDIO + id, expiresIn: 3600 });
  }],
  audioRoute,
];

async function openUx(page, extra = {}) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, { ...STATES.userData, songs: [SONG_1], songDetail: UX_DETAIL, routes: takeUrls(), ...extra });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await expect(page.locator('#songRecord .take-row')).toHaveCount(4);
}
const rowOf = (page, id) => page.locator(`.take-row[data-take-id="${id}"]`);
const headOf = (page, id) => rowOf(page, id).locator('.take-head');
const slotOf = (page, slot) => page.locator(`[data-slot="${slot}"]`);
/** 비교를 켜고 순서대로 고른다 */
async function compare(page, ...ids) {
  await page.locator('#srCompareBtn, #detailCompareBtn').click();
  for (const id of ids) await headOf(page, id).click();
}

test('UXR1-1: 테이크는 세션에 연결됐든 아니든 한 번만 보인다', async ({ page }) => {
  await openUx(page);
  const lines = page.locator('#srTimeline .take-row, #srTimeline .session-row');
  await expect(lines).toHaveCount(5);
  await page.locator('#songRecord').getByRole('button', { name: '더 보기' }).click();
  // 녹음 4줄 + 녹음 없는 세션 3줄
  await expect(lines).toHaveCount(7);
  await expect(page.locator('#srTimeline .session-row')).toHaveCount(3);
  for (const id of Object.values(UX_IDS)) await expect(rowOf(page, id)).toHaveCount(1);
});

test('UXR1-2·4: 세션 테이크↔미연결 테이크 교차 비교, 고른 순서 유지, 다시 고르면 자리가 바뀐다', async ({ page }) => {
  await openUx(page);
  // 늦은 녹음 t3를 먼저 골라도 시각순으로 다시 세우지 않는다
  await compare(page, UX_IDS.t3);
  await expect(page.locator('.compare-hint')).toBeVisible();
  await expect(page.locator('[data-slot]')).toHaveCount(0);
  await headOf(page, UX_IDS.t1).click();
  await expect(page.locator('.compare-hint')).toHaveCount(0);
  await expect(slotOf(page, 'a')).toContainText('0:41');
  await expect(slotOf(page, 'b')).toContainText('0:25');
  // A를 빼면 B는 제자리에 남고, 다음에 고른 것이 빈 A로 들어간다
  await headOf(page, UX_IDS.t3).click();
  await expect(page.locator('.compare-hint')).toBeVisible();
  await expect(headOf(page, UX_IDS.t1).locator('i')).toHaveText('B');
  await headOf(page, UX_IDS.t2).click();
  await expect(slotOf(page, 'a')).toContainText('0:36');
  await expect(slotOf(page, 'b')).toContainText('0:25');
});

test('UXR1-3: 비교 중 A가 속한 세션을 지우면 B는 B 자리에 남고 비교가 닫힌다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const detail = { ...UX_DETAIL };
  await mockApp(page, { ...STATES.userData, songs: [SONG_1], routes: [
    ...takeUrls(),
    [(url) => url.pathname === `/api/v1/songs/${SONG_1.id}`, (route) => json(route, detail)],
    [(url) => url.pathname === `/api/v1/sessions/${UX_DETAIL.sessions[0].id}`, (route) => {
      detail.sessions = UX_DETAIL.sessions.slice(1);
      detail.takes = UX_DETAIL.takes.slice(1);
      return json(route, { ok: true });
    }],
  ] });
  await page.goto(`/log.html?song=${SONG_1.id}`, { waitUntil: 'load' });
  await compare(page, UX_IDS.t1, UX_IDS.t3);
  await expect(page.locator('[data-slot]')).toHaveCount(2);
  page.once('dialog', (d) => d.accept());
  await page.locator(`#sessionMenu-detail-${UX_DETAIL.sessions[0].id}`).click();
  await page.locator('[data-menu-item="delete-session"]').click();
  await expect(rowOf(page, UX_IDS.t1)).toHaveCount(0);
  await expect(headOf(page, UX_IDS.t3).locator('i')).toHaveText('B');
  await expect(page.locator('.compare-hint')).toBeVisible();
  await expect(page.locator('[data-slot]')).toHaveCount(0);
});

test('UXR1-5: 삭제·완료 실패(500) 시 행과 완료 상태를 유지한다', async ({ page }) => {
  await openUx(page, {
    routes: [[
      (url) => url.pathname.startsWith('/api/v1/takes/'),
      (route) => json(route, { error: 'INTERNAL_ERROR', message: '서버 오류' }, 500),
    ]],
  });
  await headOf(page, UX_IDS.t3).click();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.type()); void d.accept(); });
  await rowOf(page, UX_IDS.t3).locator('.btnDelete').click();
  await expect.poll(() => dialogs.filter((x) => x === 'alert').length).toBe(1);
  await rowOf(page, UX_IDS.t3).locator('.btnComplete').click();
  await expect.poll(() => dialogs.filter((x) => x === 'alert').length).toBe(2);
  await expect(headOf(page, UX_IDS.t3)).toHaveAttribute('aria-expanded', 'true');
  await expect(rowOf(page, UX_IDS.t3).locator('.btnComplete')).toHaveAttribute('aria-pressed', 'false');
});

test('UXR1-6: 세션 0·미연결만 있어도 목록과 재생이 동작한다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, {
    ...STATES.userData,
    songs: [SONG_1],
    songDetail: { song: SONG_1, sessions: [], takes: [UX_DETAIL.takes[2]] },
    routes: takeUrls(),
  });
  await page.goto('/practice.html?v=jNQXAC9IVRw', { waitUntil: 'load' });
  test.skip((await page.locator('#root').count()) === 0, 'legacy 모드: React 화면 아님');
  await expect(page.locator('#songRecord .take-row')).toHaveCount(1);
  await expect(page.locator('#songRecord .btnMore')).toHaveCount(0);
  await headOf(page, UX_IDS.t3).click();
  await rowOf(page, UX_IDS.t3).locator('.btnPlay').click();
  await expect.poll(() => rowOf(page, UX_IDS.t3).locator('audio').evaluate((el) => !el.paused && el.src.startsWith('blob:'))).toBe(true);
});

test('UXR1-7: 늦게 도착한 A 재생 URL은 고른 테이크가 바뀐 뒤 audio에 할당되지 않는다', async ({ page }) => {
  let release;
  const gate = new Promise((r) => { release = r; });
  await openUx(page, { routes: takeUrls(gate) });
  await compare(page, UX_IDS.t1, UX_IDS.t3);
  const audio = page.locator('#songRecord audio');
  // 기준선: B는 즉시 응답 → src 할당됨(URL이 유효함을 증명)
  await slotOf(page, 'b').click();
  await expect(audio).toHaveAttribute('data-take-id', UX_IDS.t3);
  await expect(audio).toHaveAttribute('src', /^blob:/);
  await slotOf(page, 'a').click();
  // A를 붙잡은 채 셋째를 골라 A를 뺀다
  await headOf(page, UX_IDS.t2).click();
  await expect(slotOf(page, 'a')).toContainText('0:41');
  const answered = page.waitForResponse((r) => r.url().includes(`${UX_IDS.t1}/url`));
  release();
  await answered;
  // 응답 처리 후 렌더가 끝나도록 두 프레임 대기(이벤트 기반)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(audio).not.toHaveAttribute('src', /./);
});

// RECFIX-1(F1): 고른 테이크가 그대로면 연습 화면이 다시 그려져도(영상 재생 중 250ms 갱신 등) 진행 중 A 재생 요청이 버려지면 안 된다
test('RECFIX1-1: A 재생 URL 대기 중 부모 재렌더가 일어나도 응답 후 A audio에 src가 할당된다', async ({ page }) => {
  let release;
  const gate = new Promise((r) => { release = r; });
  await openUx(page, { routes: takeUrls(gate) });
  await compare(page, UX_IDS.t1, UX_IDS.t3);
  await slotOf(page, 'a').click();
  // 고른 테이크는 그대로 두고 연습 화면(부모) 상태만 바꿔 다시 그린다
  const rateBtn = page.locator('#rates');
  const previous = await rateBtn.getAttribute('data-value');
  await rateBtn.click();
  await expect(rateBtn).not.toHaveAttribute('data-value', previous);
  release();
  const audio = page.locator('#songRecord audio');
  await expect(audio).toHaveAttribute('data-take-id', UX_IDS.t1);
  await expect(audio).toHaveAttribute('src', /^blob:/);
});

test('UXR1-8: TRAILS 곡 상세는 비교를 켜기 전에 고르기 표시가 없고, 켜면 세션 카드의 녹음도 고를 수 있다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockApp(page, { ...STATES.userData, songs: [SONG_1], songDetail: UX_DETAIL, routes: takeUrls() });
  await page.goto(`/log.html?song=${SONG_1.id}`, { waitUntil: 'load' });
  await expect(page.locator('#detailTimeline .take-row').first()).toBeVisible();
  await expect(page.locator('.take-head[aria-pressed]')).toHaveCount(0);
  await compare(page, UX_IDS.t1);
  await expect(page.locator('#detailTimeline .take-head[aria-pressed="true"]')).toHaveCount(1);
});
