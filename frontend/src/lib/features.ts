// frontend/src/lib/features.ts
// 화면에서 잠시 가리는 기능 스위치.
// CV-3 opens community entry points by default. Local storage can override either direction.

const COMMUNITY_DEFAULT = true;
export const COMMUNITY_FEATURE_KEY = 'ulp-feature-community';

export function communityEnabled(): boolean {
  try {
    const override = globalThis.localStorage?.getItem(COMMUNITY_FEATURE_KEY);
    if (override === '0') return false;
    if (override === '1') return true;
  } catch {
    // Storage may be unavailable in restricted browsing contexts.
  }
  return COMMUNITY_DEFAULT;
}
