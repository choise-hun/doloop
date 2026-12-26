// TRAILS 기록 화면 기능 E2E (T1~T7)
// 명세: 개발산출물/명세/TRAILS_기록_구현명세.md §4 · 화면계약_TRAILS기록.md
'use strict';
const { test, expect } = require('@playwright/test');
const { mockApp, STATES, DEFAULT_ME } = require('./support/mock-app');

function json(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
}

function makeSession(overrides = {}) {
  return {
    id: overrides.id || '00000000-0000-4000-8000-000000000801',
    songId: overrides.songId || '00000000-0000-4000-8000-000000000101',
    songTitle: overrides.songTitle || 'Autumn Leaves',
    songArtist: overrides.songArtist ?? 'Bill Evans',
    date: overrides.date || '2026-12-08',
    seconds: overrides.seconds ?? 1200,
    minutes: overrides.minutes ?? 20,
    loops: overrides.loops ?? 8,
    a: overrides.a ?? 10,
    b: overrides.b ?? 40,
    segment: overrides.segment ?? '0:10–0:40',
    rate: overrides.rate ?? 1,
    memo: overrides.memo ?? '',
    takes: overrides.takes || [],
    partStats: overrides.partStats ?? null,
    coveragePct: overrides.coveragePct ?? 0,
    videoId: overrides.videoId ?? 'abcdefghij1',
    mediaType: overrides.mediaType ?? 'youtube',
  };
}

function makeTake(overrides = {}) {
  return {
    id: overrides.id || '00000000-0000-4000-8000-000000000901',
    sessionId: overrides.sessionId || '00000000-0000-4000-8000-000000000801',
    recordedAt: overrides.recordedAt || '2026-12-08T01:30:00Z',
    a: 10,
    b: 40,
    rate: 1,
    durationSec: 25,
    mime: 'audio/webm',
    sizeBytes: 8000,
    storage: 'supabase',
    storageKey: 'u1/tk1.webm',
    memo: '',
  };
}

test('T1: 2026-12-08(화) 선행 빈 칸 1개·31일·초기 선택 오늘(8일)·목록 6~10일·응답 첫 항목(7일) 무시', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-08T03:00:00Z'));
  await mockApp(page, {
    ...STATES.userData,
    sessions: {
      summary: { thisWeekSeconds: 2400, thisMonthSeconds: 3600 },
      calendar: [{ date: '2026-12-07', totalSeconds: 1800, level: 2 }],
      sessions: [makeSession({ id: 's-dec7', date: '2026-12-07', songTitle: '12월 7일 연습곡' })],
    },
  });
  await page.goto('/log.html', { waitUntil: 'load' });
  await page.locator('#calGrid').waitFor();

  await expect(page.locator('#calGrid [data-blank-day="true"]')).toHaveCount(1);
  await expect(page.locator('#calGrid button[data-date]')).toHaveCount(31);
  await expect(page.locator('#calGrid button[aria-pressed="true"]')).toHaveAttribute('data-date', '2026-12-08');
  await expect(page.locator('#selectedDay')).toHaveText('08');
  await expect(page.locator('#calendarMonth')).toBeHidden();

  const agendaDates = await page.locator('#agendaPanel button[data-date]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-date'))
  );
  expect(agendaDates).toEqual(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
  await expect(page.locator('#agendaPanel button[aria-pressed="true"]')).toHaveAttribute('data-date', '2026-12-08');
  await expect(page.locator('#daySessions')).toContainText('이 날짜에는 연습 기록이 없어요.');
});

test('T2: 월말 마지막 7일 다음 달 날짜 부착 및 윤년·점선 경계', async ({ page }) => {
  const cases = [
    { now: '2026-12-24T03:00:00Z', total: 31, next: [] },
    { now: '2026-12-25T03:00:00Z', total: 34, next: ['2027-01-01', '2027-01-02', '2027-01-03'] },
    { now: '2021-02-22T03:00:00Z', total: 35, next: ['2021-03-01', '2021-03-02', '2021-03-03', '2021-03-04', '2021-03-05', '2021-03-06', '2021-03-07'] },
    { now: '2024-02-23T03:00:00Z', total: 32, next: ['2024-03-01', '2024-03-02', '2024-03-03'] },
    { now: '2026-02-22T03:00:00Z', total: 29, next: ['2026-03-01'] },
  ];
  for (const c of cases) {
    await page.clock.setFixedTime(new Date(c.now));
    await mockApp(page, STATES.user);
    await page.goto('/log.html', { waitUntil: 'load' });
    await page.locator('#calGrid').waitFor();

    await expect(page.locator('#calGrid button[data-date]')).toHaveCount(c.total);
    const nextButtons = page.locator('#calGrid button[data-next-month="true"]');
    const nextDates = await nextButtons.evaluateAll((els) => els.map((el) => el.getAttribute('data-date')));
    expect(nextDates, c.now).toEqual(c.next);

    // 점선은 다음 달 날짜에만 적용
    const curBorder = await page.locator('#calGrid button[data-next-month="false"]').first().evaluate((el) => getComputedStyle(el).borderTopStyle);
    expect(curBorder, c.now).toBe('solid');
    if (c.next.length > 0) {
      const nextBorder = await nextButtons.first().evaluate((el) => getComputedStyle(el).borderTopStyle);
      expect(nextBorder, c.now).toBe('dashed');
    }
  }
});

test('T3: 양방향 선택 동기화·다음 달 표시·포커스 유지·추가 요청 없음', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T03:00:00Z'));
  let sessionRequests = 0;
  await mockApp(page, {
    ...STATES.user,
    routes: [
      [
        (url) => url.pathname === '/api/v1/sessions',
        (route) => {
          sessionRequests++;
          return json(route, { summary: { thisWeekSeconds: 0, thisMonthSeconds: 0 }, calendar: [], sessions: [] });
        },
      ],
    ],
  });
  await page.goto('/log.html', { waitUntil: 'load' });
  await page.locator('#calGrid').waitFor();
  expect(sessionRequests).toBe(1);

  // 1) 달력 12/31 클릭
  const calDec31 = page.locator('#calGrid button[data-date="2026-12-31"]');
  await calDec31.click();
  await expect(calDec31).toHaveAttribute('aria-pressed', 'true');
  await expect(calDec31).toBeFocused();
  await expect(page.locator('#selectedDay')).toHaveText('31');
  await expect(page.locator('#agendaPanel button[aria-pressed="true"]')).toHaveAttribute('data-date', '2026-12-31');
  await expect(page.locator('#daySessions')).toHaveCount(1);

  // 2) 목록 1/1 클릭
  const agendaJan1 = page.locator('#agendaPanel button[data-date="2027-01-01"]');
  await agendaJan1.click();
  await expect(page.locator('#agendaPanel button[data-date="2027-01-01"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#agendaPanel button[data-date="2027-01-01"]')).toBeFocused();
  await expect(page.locator('#calGrid button[data-date="2027-01-01"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#selectedDay')).toHaveText('01');
  await expect(page.locator('#calendarMonth')).toBeVisible();
  // 선택 상태에서도 다음 달 점선 유지
  expect(await page.locator('#calGrid button[data-date="2027-01-01"]').evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('dashed');

  // 3) 달력 1/3 클릭
  const calJan3 = page.locator('#calGrid button[data-date="2027-01-03"]');
  await calJan3.click();
  await expect(calJan3).toHaveAttribute('aria-pressed', 'true');
  await expect(calJan3).toBeFocused();
  await expect(page.locator('#selectedDay')).toHaveText('03');
  const finalAgendaDates = await page.locator('#agendaPanel button[data-date]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-date'))
  );
  expect(finalAgendaDates).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  await expect(page.locator('#daySessions')).toHaveCount(1);
  expect(sessionRequests).toBe(1);
});

test('T4: 타임존(Asia/Seoul vs America/Los_Angeles) 기준 오늘·요청 범위·DTO date 우선', async ({ browser }) => {
  const fixedUtc = new Date('2026-12-08T01:00:00Z');
  for (const [tz, expectedToday, expectedFrom] of [
    ['Asia/Seoul', '2026-12-08', '2026-12-01'],
    ['America/Los_Angeles', '2026-12-07', '2026-12-01'],
  ]) {
    const context = await browser.newContext({ timezoneId: tz, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.clock.setFixedTime(fixedUtc);
    const queries = [];
    await mockApp(page, {
      ...STATES.user,
      routes: [
        [
          (url) => url.pathname === '/api/v1/sessions',
          (route) => {
            const u = new URL(route.request().url());
            queries.push({ from: u.searchParams.get('from'), to: u.searchParams.get('to'), today: u.searchParams.get('today') });
            return json(route, {
              summary: { thisWeekSeconds: 120, thisMonthSeconds: 120 },
              calendar: [{ date: expectedToday, totalSeconds: 120, level: 1 }],
              sessions: [
                makeSession({
                  id: 's-tz',
                  date: expectedToday,
                  songTitle: `TZ-${tz}`,
                  takes: [makeTake({ id: 'tk-tz', sessionId: 's-tz', recordedAt: '2026-12-08T23:55:00Z' })],
                }),
              ],
            });
          },
        ],
      ],
    });
    await page.goto('/log.html', { waitUntil: 'load' });
    await page.locator('#calGrid').waitFor();

    expect(queries[0]).toEqual({ from: expectedFrom, to: expectedToday, today: expectedToday });
    await expect(page.locator('#calGrid button[aria-pressed="true"]')).toHaveAttribute('data-date', expectedToday);
    await expect(page.locator('#daySessions')).toContainText(`TZ-${tz}`);
    await context.close();
  }
});

test('T5: 2026-05-01 요청 파라미터·서버 주/월 합계 불변·1초 기록 주황 점', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-01T03:00:00Z'));
  const queries = [];
  await mockApp(page, {
    ...STATES.user,
    routes: [
      [
        (url) => url.pathname === '/api/v1/sessions',
        (route) => {
          const u = new URL(route.request().url());
          queries.push({ from: u.searchParams.get('from'), to: u.searchParams.get('to'), today: u.searchParams.get('today') });
          return json(route, {
            summary: { thisWeekSeconds: 60, thisMonthSeconds: 40 },
            calendar: [
              { date: '2026-05-01', totalSeconds: 40, level: 1 },
              { date: '2026-05-02', totalSeconds: 1, level: 1 },
            ],
            sessions: [makeSession({ id: 's-may1', date: '2026-05-01', seconds: 40, minutes: 0.7 })],
          });
        },
      ],
    ],
  });
  await page.goto('/log.html', { waitUntil: 'load' });
  await page.locator('#calGrid').waitFor();

  expect(queries).toEqual([{ from: '2026-05-01', to: '2026-05-01', today: '2026-05-01' }]);
  await expect(page.locator('#sumWeek')).toHaveText('1분');
  await expect(page.locator('#sumMonth')).toHaveText('40초');

  // 1초 기록 날에도 주황 점이 있음
  await expect(page.locator('#agendaPanel button[data-date="2026-05-02"] [data-practice-dot="true"]')).toHaveCount(1);

  // 선택 변경해도 주/월 합계 불변
  await page.locator('#calGrid button[data-date="2026-05-03"]').click();
  await expect(page.locator('#sumWeek')).toHaveText('1분');
  await expect(page.locator('#sumMonth')).toHaveText('40초');
});

test('T6: 0초 녹음 전용·0초 세션·여러 곡·마지막 테이크 삭제 후 기록 있음 전환', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-08T03:00:00Z'));
  await mockApp(page, {
    ...STATES.user,
    sessions: {
      summary: { thisWeekSeconds: 600, thisMonthSeconds: 600 },
      calendar: [{ date: '2026-12-08', totalSeconds: 600, level: 1 }],
      sessions: [
        makeSession({ id: 's-a', date: '2026-12-08', songTitle: 'Song A', seconds: 300 }),
        makeSession({ id: 's-b', date: '2026-12-08', songTitle: 'Song B', seconds: 300 }),
        makeSession({
          id: 's-rec',
          date: '2026-12-07',
          songTitle: 'Recording Only Song',
          seconds: 0,
          minutes: 0,
          takes: [makeTake({ id: 'tk-only', sessionId: 's-rec' })],
        }),
        makeSession({ id: 's-zero', date: '2026-12-06', songTitle: 'Zero Sec Song', seconds: 0, minutes: 0, takes: [] }),
      ],
    },
    routes: [
      [
        (url) => url.pathname === '/api/v1/takes/tk-only',
        (route) => json(route, { ok: true }),
      ],
    ],
  });
  await page.goto('/log.html', { waitUntil: 'load' });
  await page.locator('#calGrid').waitFor();

  // 12/8: 2개 카드
  await expect(page.locator('#daySessions [data-session-id]')).toHaveCount(2);

  // 12/7: 0초 녹음 전용 -> '녹음', 주황 점 없음
  const row7 = page.locator('#agendaPanel button[data-date="2026-12-07"]');
  await expect(row7).toContainText('녹음');
  await expect(row7.locator('[data-practice-dot="true"]')).toHaveCount(0);

  // 12/6: 0초 세션 -> '기록 있음', 주황 점 없음
  const row6 = page.locator('#agendaPanel button[data-date="2026-12-06"]');
  await expect(row6).toContainText('기록 있음');
  await expect(row6.locator('[data-practice-dot="true"]')).toHaveCount(0);

  // 12/7 선택 후 마지막 테이크 삭제 -> 세션은 남고 행 표시가 '기록 있음'으로 변경
  await row7.click();
  await expect(page.locator('#daySessions [data-session-id="s-rec"]')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.locator('#daySessions .take-head').click();
  await page.locator('#daySessions .take-row .btnDelete').click();
  await expect(page.locator('#daySessions .take-row')).toHaveCount(0);
  await expect(page.locator('#daySessions [data-session-id="s-rec"]')).toBeVisible();
  await expect(page.locator('#agendaPanel button[data-date="2026-12-07"]')).toContainText('기록 있음');
});

test('T7: 지연·오류 상태 자리표시(—), 기록 재진입 재조회, 계정 A→B 전환 시 이전 지연 응답 폐기', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-08T03:00:00Z'));
  let releaseFirst;
  const firstGate = new Promise((r) => { releaseFirst = r; });
  let reqCount = 0;
  let mode = 'hold-a';

  const userA = { ...DEFAULT_ME, id: '00000000-0000-4000-8000-00000000000a', email: 'a@example.com' };
  const userB = { ...DEFAULT_ME, id: '00000000-0000-4000-8000-00000000000b', email: 'b@example.com' };
  let activeMe = userA;

  await mockApp(page, {
    ...STATES.user,
    me: userA,
    routes: [
      [(url) => url.pathname === '/api/v1/me', (route) => json(route, activeMe)],
      [
        (url) => url.pathname === '/api/v1/sessions',
        async (route) => {
          reqCount++;
          if (mode === 'hold-a' && reqCount === 1) {
            await firstGate;
            return json(route, {
              summary: { thisWeekSeconds: 3600, thisMonthSeconds: 3600 },
              calendar: [{ date: '2026-12-08', totalSeconds: 3600, level: 4 }],
              sessions: [makeSession({ id: 's-user-a', date: '2026-12-08', songTitle: 'SECRET_USER_A_SONG' })],
            });
          }
          if (mode === 'error') {
            return json(route, { ok: false, status: 500, code: 'INTERNAL_ERROR', message: '기록 조회 오류' }, 500);
          }
          return json(route, {
            summary: { thisWeekSeconds: 180, thisMonthSeconds: 180 },
            calendar: [{ date: '2026-12-08', totalSeconds: 180, level: 1 }],
            sessions: [makeSession({ id: 's-user-b', date: '2026-12-08', songTitle: 'USER_B_SONG' })],
          });
        },
      ],
    ],
  });

  await page.goto('/log.html', { waitUntil: 'load' });
  await page.locator('#calGrid').waitFor();

  // 1) 초기 지연(loading): 합계는 '—', 빈 기록 판정 미노출
  await expect(page.locator('#sumWeek')).toHaveText('—');
  await expect(page.locator('#sumMonth')).toHaveText('—');
  await expect(page.locator('#logMsg')).toContainText('불러오는 중');
  await expect(page.locator('#agendaPanel')).not.toContainText('기록 없음');
  await expect(page.locator('#daySessions')).toHaveCount(0);

  // 2) 계정 A→B 전환 후 A의 지연 응답을 풀어도 A 데이터가 B 화면에 나타나면 안 됨
  activeMe = userB;
  mode = 'user-b';
  const bResp = page.waitForResponse((r) => r.url().includes('/api/v1/sessions'));
  await page.evaluate((u) => {
    window.__supabaseAuthListener('SIGNED_IN', { access_token: 'fake-b', user: { id: u.id, email: u.email, user_metadata: {} } });
  }, userB);
  await bResp;
  await expect(page.locator('#sumWeek')).toHaveText('3분');
  await expect(page.locator('#daySessions')).toContainText('USER_B_SONG');

  // A의 지연 요청 해제
  releaseFirst();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#sumWeek')).toHaveText('3분');
  await expect(page.locator('#daySessions')).toContainText('USER_B_SONG');
  await expect(page.locator('#pane-log')).not.toContainText('SECRET_USER_A_SONG');

  // 3) 곡 탭 이동 후 오류 상태에서 기록 탭 재진입 시 재조회 & 오류 표시
  mode = 'error';
  await page.locator('#tab-songs').click();
  await page.locator('#pane-songs').waitFor();
  const errResp = page.waitForResponse((r) => r.url().includes('/api/v1/sessions') && r.status() === 500);
  await page.locator('#tab-log').click();
  await errResp;
  await expect(page.locator('#sumWeek')).toHaveText('—');
  await expect(page.locator('#logMsg')).toContainText('기록 조회 오류');
  await expect(page.locator('#agendaPanel')).not.toContainText('기록 없음');
});
