# RoomBatch

방 평면도에 가구를 배치하고, 조건에 맞는 배치 후보를 원본과 비교하는 웹 편집기입니다.

## 주요 기능

- 직사각형·ㄱ자 방 선택, 다각형 방 그리기, 가구 드래그·90° 회전·치수 조정
- 3D 미리보기와 가구 겹침·방 경계·비움 영역 검사
- 이동할 가구와 허용 회전을 지정한 뒤 배치 후보 최대 3개 비교·적용
- 이동 거리 또는 앞쪽 60cm가 비어 있는 가구 수를 기준으로 후보 정렬
- 실행 취소·다시 실행, 브라우저 저장과 JSON 파일 열기·내보내기

## 실행

Node.js 22.12 이상에서 실행합니다.

```sh
npm ci
npm run dev
```

개발 화면은 http://127.0.0.1:5198/ 에서 열립니다. 배포용 빌드는 `npm run build`로 생성합니다.

## 코드 구성

- `src/App.tsx`, `src/useProject.ts` — 평면도 편집과 작업 이력
- `src/domain/` — 방·가구 데이터, 경계·충돌 검사, 배치 후보 탐색·평가
- `src/useLayoutSearch.ts`, `src/search.worker.ts` — 백그라운드 탐색과 취소
- `src/CandidatePanel.tsx`, `src/LayoutComparison.tsx` — 탐색 조건과 후보 비교
- `src/Scene3D.tsx` — Three.js 기반 3D 미리보기
