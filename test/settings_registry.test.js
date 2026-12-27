'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('auth methods deep link resolves to the account disclosure', async () => {
  const { SETTINGS_GROUPS, resolveSettingsHash } = await import('../frontend/src/lib/settingsRegistry.mts');
  assert.deepEqual(resolveSettingsHash('#authMethodsPanel', SETTINGS_GROUPS), {
    groupId: 'accountStorage', renderKey: 'account', targetId: 'authMethodsPanel',
  });
});

test('all three locales cover email auth, including the browser reset handoff', async () => {
  const [{ KO }, { EN }, { JA }] = await Promise.all([
    import('../frontend/src/lib/i18n/ko.mts'),
    import('../frontend/src/lib/i18n/en.mts'),
    import('../frontend/src/lib/i18n/ja.mts'),
  ]);
  const keys = Object.keys(KO).filter(key => key.startsWith('auth.') && !key.startsWith('auth.native'));
  for (const key of keys) {
    for (const dictionary of [KO, EN, JA]) {
      assert.ok(dictionary[key]?.trim(), key);
      assert.deepEqual(dictionary[key].match(/\{\w+\}/g), KO[key].match(/\{\w+\}/g), key);
    }
  }
  assert.match(JA['auth.resetSameBrowser'], /同じ.*ブラウザ/);
  assert.match(JA['auth.titleSignup'], /アカウントをつくる/);
});

test('HM3 W01 appearance order and exact targets', async () => {
  const { SETTINGS_GROUPS, resolveSettingsHash } = await import('../frontend/src/lib/settingsRegistry.mts');
  const { items } = SETTINGS_GROUPS.find(group => group.id === 'appearanceLanguage');
  assert.deepEqual(items.map(item => item.id), ['screen', 'weekView', 'language']);
  assert.deepEqual(items[1], {
    id: 'weekView', titleKey: 'settings.secWeekView', renderKey: 'weekView', targetId: 'weekView',
    aliases: ['hWeekView'], availability: 'always', kind: 'fixed',
  });
  for (const targetId of ['weekView', 'hWeekView']) {
    assert.deepEqual(resolveSettingsHash('#' + targetId, SETTINGS_GROUPS),
      { groupId: 'appearanceLanguage', renderKey: 'weekView', targetId });
  }
});
