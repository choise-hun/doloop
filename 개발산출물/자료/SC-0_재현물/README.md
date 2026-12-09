# SC-0 재현물 — 악보 마디 자동 자르기 규칙

결과·판정: [결과/SC-0_스파이크.md](../../결과/SC-0_스파이크.md)

| 파일 | 내용 |
| --- | --- |
| `measureDetect.mjs` | 검출 규칙 본체. `detectPage({width,height,gray})` → 단(TAB·오선)·마디 상자. DOM·라이브러리 없음(제품에서 Web Worker로 옮길 예정) |
| `run.mjs` | 이미지형 PDF(쪽마다 이미지 1장)를 pdf.js로 열어 정답표와 대조. 그림 출력 폴더를 주면 쪽마다 검출 상자를 그린 PNG 저장 |
| `run_png.mjs` | 다른 출판사 캡처 PNG를 확대해 같은 규칙으로 대조(일반화 확인) |
| `truth_tsuyume.json` | 정답표(쪽·단별 마디 수, 225마디). 사람이 쪽 이미지를 보고 작성 |

## 실행

샘플 악보는 구매 저작물이라 저장소에 넣지 않는다. 고정 경로 `C:/seokhunchoi_Ax_Fullstack/_sc0_samples/`(win)에 둔다.

```bash
cd 개발산출물/자료/SC-0_재현물
node run.mjs ../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs <샘플.pdf> truth_tsuyume.json [그림출력폴더]
node run_png.mjs 2 <1.png>=1 <2.png>=3 <3.png>=3 <4.png>=2
```

- 환경 변수 `TH=<0~255>`: 잉크 기준 밝기 강제(기본은 종이 밝기 − 25 자동). `SC_DEBUG=1`: 단 머리 잉크 값 경고 출력
- Node에는 캔버스가 없어 **벡터 PDF는 이 실행기로 그리지 못한다.** 제품은 브라우저 pdf.js 캔버스로 그린 픽셀을 같은 함수에 넣는다
