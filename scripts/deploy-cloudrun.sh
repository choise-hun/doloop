#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Google Cloud Run 서비스, Job(analyze), IAM 권한, Cloud Scheduler 1분 크론 배포 스크립트
#
# ⚠ 최초 구축 전용. 운영 재배포에 쓰지 않는다 — 기본값이 운영 ALLOWED_ORIGINS(4개)를 1개로 덮고
#   스케줄러를 다시 쓴다. 운영 재배포는 .github/workflows/deploy-cloudrun.yml(이미지 교체만)이 맡는다.
#
# 배포 실행 주체(배포 SA 또는 사용자) 필수 IAM 권한:
#   - roles/run.admin             : 서비스/Job 배포 및 setIamPolicy(--allow-unauthenticated, Job IAM)
#   - roles/iam.serviceAccountUser: 런타임 SA 및 크론 SA를 리소스에 연결
#   - roles/cloudscheduler.admin  : Cloud Scheduler 크론 작업 생성 및 갱신
#   - roles/artifactregistry.writer: Artifact Registry 이미지 푸시
#
# 사전 생성 필요 리소스:
#   - Artifact Registry Docker 저장소 'ulevelp':
#     gcloud artifacts repositories create ulevelp --repository-format=docker --location=<region>
#   - Secret Manager 시크릿 (DATABASE_URL, SUPABASE_SECRET_KEY, APP_MASTER_KEY, SYSTEM_GEMINI_API_KEY, YOUTUBE_DATA_API_KEY)
#     각 시크릿에 RUNTIME_SA_EMAIL의 roles/secretmanager.secretAccessor 필요(없으면 배포 실패)
#
# 필요 환경변수:
#   GCP_PROJECT_ID       : GCP 프로젝트 ID (필수)
#   RUNTIME_SA_EMAIL     : Cloud Run 런타임 서비스 계정 이메일 (필수)
#   CRON_SA_EMAIL        : Cloud Scheduler OIDC 호출용 서비스 계정 이메일 (필수)
#   IMAGE_URI            : 배포할 컨테이너 이미지 URI ($1 인자로도 전달 가능)
#
# 선택 환경변수 (기본값 제공):
#   GCP_REGION           : 배포 리전 (기본: asia-northeast3)
#   CLOUD_RUN_SERVICE    : Cloud Run 서비스 이름 (기본: ulevelp)
#   CLOUD_RUN_JOB        : Cloud Run Job 이름 (기본: analyze)
#   SUPABASE_URL         : Supabase 프로젝트 URL (기본: https://vefrfhafmiiivpgjhqiu.supabase.co)
#   PUBLIC_APP_URL       : 공개 앱 기본 URL (기본: https://ulevelp-d5ympfsmfq-du.a.run.app/ — Pages는 R1-A2에서 이동 페이지로 바뀜)
#   ALLOWED_ORIGINS      : CORS 허용 오리진 (기본: https://ulevelp-d5ympfsmfq-du.a.run.app)
#   CRON_AUDIENCE        : OIDC 대상 (기본: 서비스 URL과 1:1 일치)
# ==============================================================================

IMAGE_URI="${1:-${IMAGE_URI:-}}"

if [ -z "${IMAGE_URI}" ]; then
  echo "ERROR: IMAGE_URI가 지정되지 않았습니다. 인자(\$1) 또는 환경변수 IMAGE_URI를 설정하세요." >&2
  exit 1
fi

if [ -z "${GCP_PROJECT_ID:-}" ]; then
  echo "ERROR: GCP_PROJECT_ID 환경변수가 설정되지 않았습니다." >&2
  exit 1
fi

if [ -z "${RUNTIME_SA_EMAIL:-}" ]; then
  echo "ERROR: RUNTIME_SA_EMAIL 환경변수가 설정되지 않았습니다." >&2
  exit 1
fi

if [ -z "${CRON_SA_EMAIL:-}" ]; then
  echo "ERROR: CRON_SA_EMAIL 환경변수가 설정되지 않았습니다." >&2
  exit 1
fi

GCP_REGION="${GCP_REGION:-asia-northeast3}"
CLOUD_RUN_SERVICE="${CLOUD_RUN_SERVICE:-ulevelp}"
CLOUD_RUN_JOB="${CLOUD_RUN_JOB:-analyze}"
SUPABASE_URL="${SUPABASE_URL:-https://vefrfhafmiiivpgjhqiu.supabase.co}"
PUBLIC_APP_URL="${PUBLIC_APP_URL:-https://ulevelp-d5ympfsmfq-du.a.run.app/}"
ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-https://ulevelp-d5ympfsmfq-du.a.run.app}"

echo "=============================================================================="
echo "Google Cloud Run 배포 시작"
echo "  Project  : ${GCP_PROJECT_ID}"
echo "  Region   : ${GCP_REGION}"
echo "  Service  : ${CLOUD_RUN_SERVICE}"
echo "  Job      : ${CLOUD_RUN_JOB}"
echo "  Image    : ${IMAGE_URI}"
echo "  Runtime  : ${RUNTIME_SA_EMAIL}"
echo "  Cron SA  : ${CRON_SA_EMAIL}"
echo "=============================================================================="

# 1. Cloud Run Job 'analyze' 생성/갱신 (KC-D6, gcloud run jobs deploy는 없으면 생성, 있으면 갱신)
echo "==> [1/6] Cloud Run Job '${CLOUD_RUN_JOB}' 구성"
gcloud run jobs deploy "${CLOUD_RUN_JOB}" \
  --project="${GCP_PROJECT_ID}" \
  --region="${GCP_REGION}" \
  --image="${IMAGE_URI}" \
  --service-account="${RUNTIME_SA_EMAIL}" \
  --task-timeout=3600s \
  --max-retries=0 \
  --cpu=1 \
  --memory=1Gi \
  --set-secrets="DATABASE_URL=DATABASE_URL:latest,APP_MASTER_KEY=APP_MASTER_KEY:latest,SYSTEM_GEMINI_API_KEY=SYSTEM_GEMINI_API_KEY:latest"

# 2. 런타임 서비스 계정(RUNTIME_SA_EMAIL)의 Job 실행 IAM 권한 부여 (docs/03-api-spec.md 7.3절)
echo "==> [2/6] Job '${CLOUD_RUN_JOB}'에 대한 roles/run.developer 권한 부여"
gcloud run jobs add-iam-policy-binding "${CLOUD_RUN_JOB}" \
  --project="${GCP_PROJECT_ID}" \
  --region="${GCP_REGION}" \
  --member="serviceAccount:${RUNTIME_SA_EMAIL}" \
  --role="roles/run.developer" \
  --quiet

# 3. Cloud Run 서비스 'ulevelp' 배포 (KC-D1, KC-D3)
ANALYZE_JOB_URI="https://run.googleapis.com/v2/projects/${GCP_PROJECT_ID}/locations/${GCP_REGION}/jobs/${CLOUD_RUN_JOB}:run"
echo "==> [3/6] Cloud Run 서비스 '${CLOUD_RUN_SERVICE}' 배포 (ANALYZE_JOB_URI=${ANALYZE_JOB_URI})"

# 기존 서비스 URL 확인 및 초기 CRON_AUDIENCE 결정
EXISTING_URL=$(gcloud run services describe "${CLOUD_RUN_SERVICE}" --region="${GCP_REGION}" --project="${GCP_PROJECT_ID}" --format='value(status.url)' 2>/dev/null || true)
TARGET_CRON_AUDIENCE="${CRON_AUDIENCE:-${EXISTING_URL:-}}"

gcloud run deploy "${CLOUD_RUN_SERVICE}" \
  --project="${GCP_PROJECT_ID}" \
  --region="${GCP_REGION}" \
  --image="${IMAGE_URI}" \
  --service-account="${RUNTIME_SA_EMAIL}" \
  --allow-unauthenticated \
  --port=3000 \
  --min-instances=0 \
  --max-instances=1 \
  --cpu-boost \
  --timeout=300s \
  --set-env-vars="^|^SUPABASE_URL=${SUPABASE_URL}|PUBLIC_APP_URL=${PUBLIC_APP_URL}|ALLOWED_ORIGINS=${ALLOWED_ORIGINS}|CRON_AUDIENCE=${TARGET_CRON_AUDIENCE}|CRON_SA_EMAIL=${CRON_SA_EMAIL}|CLOUD_RUN_ANALYZE_JOB_URI=${ANALYZE_JOB_URI}" \
  --set-secrets="DATABASE_URL=DATABASE_URL:latest,SUPABASE_SECRET_KEY=SUPABASE_SECRET_KEY:latest,APP_MASTER_KEY=APP_MASTER_KEY:latest,SYSTEM_GEMINI_API_KEY=SYSTEM_GEMINI_API_KEY:latest,YOUTUBE_DATA_API_KEY=YOUTUBE_DATA_API_KEY:latest"

SERVICE_URL=$(gcloud run services describe "${CLOUD_RUN_SERVICE}" --region="${GCP_REGION}" --project="${GCP_PROJECT_ID}" --format='value(status.url)')
echo "--> 배포된 서비스 URL: ${SERVICE_URL}"

# 첫 배포 등 TARGET_CRON_AUDIENCE가 비어있었을 경우 배포된 실제 SERVICE_URL로 1회 갱신
FINAL_CRON_AUDIENCE="${TARGET_CRON_AUDIENCE}"
if [ -z "${FINAL_CRON_AUDIENCE}" ]; then
  FINAL_CRON_AUDIENCE="${SERVICE_URL}"
  echo "--> 첫 배포: CRON_AUDIENCE를 배포된 서비스 URL(${SERVICE_URL})로 갱신"
  gcloud run services update "${CLOUD_RUN_SERVICE}" \
    --project="${GCP_PROJECT_ID}" \
    --region="${GCP_REGION}" \
    --update-env-vars="CRON_AUDIENCE=${FINAL_CRON_AUDIENCE}"
fi

# 4. Cloud Scheduler 1분 크론 'ulevelp-notion-push' 생성/갱신 (KC-D7)
# 서버 env(CRON_AUDIENCE)와 Scheduler(--oidc-token-audience)를 FINAL_CRON_AUDIENCE로 완전 일치시켜 401 방지
SCHEDULER_JOB_NAME="ulevelp-notion-push"
CRON_URI="${SERVICE_URL}/internal/cron/notion-push"
echo "==> [4/6] Cloud Scheduler 크론 '${SCHEDULER_JOB_NAME}' 구성 (URI: ${CRON_URI}, Audience: ${FINAL_CRON_AUDIENCE})"

if gcloud scheduler jobs describe "${SCHEDULER_JOB_NAME}" --location="${GCP_REGION}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  echo "--> 기존 Scheduler Job '${SCHEDULER_JOB_NAME}' 갱신"
  gcloud scheduler jobs update http "${SCHEDULER_JOB_NAME}" \
    --project="${GCP_PROJECT_ID}" \
    --location="${GCP_REGION}" \
    --schedule="* * * * *" \
    --uri="${CRON_URI}" \
    --http-method=POST \
    --oidc-service-account-email="${CRON_SA_EMAIL}" \
    --oidc-token-audience="${FINAL_CRON_AUDIENCE}"
else
  echo "--> 신규 Scheduler Job '${SCHEDULER_JOB_NAME}' 생성"
  gcloud scheduler jobs create http "${SCHEDULER_JOB_NAME}" \
    --project="${GCP_PROJECT_ID}" \
    --location="${GCP_REGION}" \
    --schedule="* * * * *" \
    --uri="${CRON_URI}" \
    --http-method=POST \
    --oidc-service-account-email="${CRON_SA_EMAIL}" \
    --oidc-token-audience="${FINAL_CRON_AUDIENCE}"
fi

# 5. Cloud Scheduler 'ulevelp-tier-expire' — 매일 00:05 KST, 기한 지난 tier_override 해제·다운그레이드 정리 (M1-2a)
TIER_JOB_NAME="ulevelp-tier-expire"
TIER_CRON_URI="${SERVICE_URL}/internal/cron/tier-expire"
echo "==> [5/6] Cloud Scheduler 크론 '${TIER_JOB_NAME}' 구성 (URI: ${TIER_CRON_URI})"
if gcloud scheduler jobs describe "${TIER_JOB_NAME}" --location="${GCP_REGION}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  TIER_JOB_VERB=update
else
  TIER_JOB_VERB=create
fi
gcloud scheduler jobs "${TIER_JOB_VERB}" http "${TIER_JOB_NAME}"   --project="${GCP_PROJECT_ID}"   --location="${GCP_REGION}"   --schedule="5 0 * * *"   --time-zone="Asia/Seoul"   --uri="${TIER_CRON_URI}"   --http-method=POST   --oidc-service-account-email="${CRON_SA_EMAIL}"   --oidc-token-audience="${FINAL_CRON_AUDIENCE}"

# 6. Cloud Scheduler 'ulevelp-monthly-credits' — 매시 정각, 충전 시각이 지난 계정의 월 지급분 소멸 → 유료면 30일 주기 충전 (M1-3d)
CREDIT_JOB_NAME="ulevelp-monthly-credits"
CREDIT_CRON_URI="${SERVICE_URL}/internal/cron/monthly-credits"
echo "==> [6/6] Cloud Scheduler 크론 '${CREDIT_JOB_NAME}' 구성 (URI: ${CREDIT_CRON_URI})"
if gcloud scheduler jobs describe "${CREDIT_JOB_NAME}" --location="${GCP_REGION}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  CREDIT_JOB_VERB=update
else
  CREDIT_JOB_VERB=create
fi
gcloud scheduler jobs "${CREDIT_JOB_VERB}" http "${CREDIT_JOB_NAME}" \
  --project="${GCP_PROJECT_ID}" \
  --location="${GCP_REGION}" \
  --schedule="0 * * * *" \
  --time-zone="Asia/Seoul" \
  --uri="${CREDIT_CRON_URI}" \
  --http-method=POST \
  --oidc-service-account-email="${CRON_SA_EMAIL}" \
  --oidc-token-audience="${FINAL_CRON_AUDIENCE}"

# Shared attachment cleanup (registration only when a human runs this deployment script).
STORAGE_TRASH_JOB_NAME="ulevelp-storage-trash"
STORAGE_TRASH_CRON_URI="${SERVICE_URL}/internal/cron/storage-trash"
if gcloud scheduler jobs describe "${STORAGE_TRASH_JOB_NAME}" --location="${GCP_REGION}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  STORAGE_TRASH_JOB_VERB="update"
else
  STORAGE_TRASH_JOB_VERB="create"
fi
gcloud scheduler jobs "${STORAGE_TRASH_JOB_VERB}" http "${STORAGE_TRASH_JOB_NAME}" \
  --project="${GCP_PROJECT_ID}" \
  --location="${GCP_REGION}" \
  --schedule="* * * * *" \
  --time-zone="Asia/Seoul" \
  --uri="${STORAGE_TRASH_CRON_URI}" \
  --http-method=POST \
  --oidc-service-account-email="${CRON_SA_EMAIL}" \
  --oidc-token-audience="${FINAL_CRON_AUDIENCE}"

# video_titles refresh (daily 00:15 KST)
VIDEO_TITLES_JOB_NAME="ulevelp-video-titles-refresh"
if gcloud scheduler jobs describe "${VIDEO_TITLES_JOB_NAME}" --location="${GCP_REGION}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  VIDEO_TITLES_JOB_VERB=update
else
  VIDEO_TITLES_JOB_VERB=create
fi
gcloud scheduler jobs "${VIDEO_TITLES_JOB_VERB}" http "${VIDEO_TITLES_JOB_NAME}" \
  --project="${GCP_PROJECT_ID}" \
  --location="${GCP_REGION}" \
  --schedule="15 0 * * *" \
  --time-zone="Asia/Seoul" \
  --uri="${SERVICE_URL}/internal/cron/video-titles-refresh" \
  --http-method=POST \
  --oidc-service-account-email="${CRON_SA_EMAIL}" \
  --oidc-token-audience="${FINAL_CRON_AUDIENCE}"

echo "=============================================================================="
echo "배포 완료!"
echo "  서비스 URL: ${SERVICE_URL}"
echo "  OIDC 대상 : ${FINAL_CRON_AUDIENCE}"
echo "  헬스체크 : curl -fsS ${SERVICE_URL}/api/health"
echo "  SPA 확인 : curl -fsSL \"${SERVICE_URL}/\" | grep -q 'id=\"root\"'"
echo "=============================================================================="
