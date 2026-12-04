-- SEC-1: 보안 점검 반영
-- 1) 탈퇴한 사용자 기록. 서버 재시작·여러 인스턴스에서도 남은 JWT로 users 행이 다시 생기지 않게 판정한다.
--    Supabase Auth 계정 삭제 연동(TODO) 전까지 쓰며, 사용자 ID 외 개인정보는 남기지 않는다
CREATE TABLE deleted_users (
  user_id    UUID PRIMARY KEY,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2) Supabase Data API(anon·authenticated)로 public 표에 닿지 않게 한다.
--    앱 서버는 소유자 역할로 접속해 RLS를 우회하므로 영향이 없다. 정책은 만들지 않는다(= 외부 역할 전부 거부)
DO $$
DECLARE t record;
BEGIN
  -- flyway_schema_history는 마이그레이션 중 Flyway가 잡고 있어 건드리지 않는다(Supabase에선 자동 RLS로 이미 켜짐)
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'flyway_schema_history' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

-- 3) 트리거 함수의 search_path 고정(Supabase 린트 function_search_path_mutable)
ALTER FUNCTION public.set_updated_at() SET search_path = pg_catalog, public;
ALTER FUNCTION public.songs_default_sort_order() SET search_path = pg_catalog, public;

-- 4) Supabase 역할이 있는 DB에서만: 표·함수 권한 회수(심층 방어). 로컬 Postgres에는 이 역할이 없어 건너뛴다
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
  -- 대시보드 "RLS 자동 켜기"가 만든 이벤트 트리거 함수. PUBLIC 실행 권한까지 회수한다(이벤트 트리거 동작에는 영향 없음)
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
  END IF;
END $$;
