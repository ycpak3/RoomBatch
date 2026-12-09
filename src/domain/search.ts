import { FURNITURE_LIMITS, type Furniture, type Project } from './types';
import type { ComparisonCriterion } from './comparison';
import {
  furnitureInsideRoom,
  furnitureOverlap,
  validatePlacement,
  validatePolygon,
} from './geometry';
import { allowedRotations, conditionErrors, conditionsOf, zoneFootprint } from './conditions';
import { doorSpaces } from './openings';
import { positionAxes } from './positions';
import { layoutsSimilar, rankCandidates } from './comparison';

/** 탐색 과정의 실제 집계값과 제한 종료 정보 */

export type SearchResult = {
  candidates: Project[];
  pool: Project[];
  attempts: number;
  elapsedMs: number;
  status: 'found' | 'exhausted' | 'limit' | 'invalid';
  reason: 'enough' | 'exhausted' | 'limit' | 'invalid';
  message: string;
};

export type SearchOptions = {
  maxAttempts?: number;
  maxMs?: number;
  criterion?: ComparisonCriterion;
};
const MAX_RESULTS = 3;
const MAX_POOL = 24;
const MAX_ATTEMPTS = 12000;
const MAX_MS = 120;

/** 위치 전처리 → 최소 후보 수 우선 선택(MRV) → 전방 검사 기반 백트래킹 */

export function searchLayouts(
  project: Project,
  movableIds: string[],
  options: SearchOptions = {},
): SearchResult {
  const criterion = options.criterion ?? 'access';
  const started = performance.now();
  const candidates: Project[] = [];
  let attempts = 0;
  let limited = false;
  const cap = (value: number | undefined, maximum: number) =>
    value === undefined || !Number.isFinite(value)
      ? maximum
      : Math.max(0, Math.min(maximum, value));
  const maxAttempts = Math.floor(cap(options.maxAttempts, MAX_ATTEMPTS));
  const maxMs = cap(options.maxMs, MAX_MS);

  /** 검사 횟수·경과 시간의 탐색 상한 */
  function stop(): boolean {
    if (attempts >= maxAttempts || performance.now() - started >= maxMs) {
      limited = true;
      return true;
    }
    return false;
  }
  function finish(reason: SearchResult['reason'], message: string): SearchResult {
    return {
      candidates: rankCandidates(project, candidates, criterion)
        .slice(0, MAX_RESULTS)
        .map((entry) => entry.project),
      pool: candidates,
      attempts,
      elapsedMs: performance.now() - started,
      status:
        reason === 'invalid'
          ? 'invalid'
          : candidates.length
            ? 'found'
            : reason === 'limit'
              ? 'limit'
              : 'exhausted',
      reason,
      message,
    };
  }

  /** 입력과 고정 가구 조건의 사전 검사 */
  const ids = [...new Set(movableIds)];
  if (!ids.length) {
    return finish('invalid', '옮길 가구를 선택하세요.');
  }
  if (ids.some((id) => !project.furniture.some((f) => f.id === id))) {
    return finish('invalid', '선택한 가구가 현재 도면에 없습니다.');
  }
  if (
    validatePolygon(project.room.points).length ||
    !Number.isFinite(project.room.wallHeight) ||
    project.room.wallHeight <= 0
  ) {
    return finish('invalid', '방 윤곽과 높이를 먼저 확인하세요.');
  }
  if (
    project.furniture.length > FURNITURE_LIMITS.count ||
    new Set(project.furniture.map((f) => f.id)).size !== project.furniture.length ||
    project.furniture.some(
      (f) =>
        ![f.x, f.y, f.width, f.depth, f.height, f.rotation].every(Number.isFinite) ||
        f.width < FURNITURE_LIMITS.minSize ||
        f.width > FURNITURE_LIMITS.maxSize ||
        f.depth < FURNITURE_LIMITS.minSize ||
        f.depth > FURNITURE_LIMITS.maxSize ||
        f.height < FURNITURE_LIMITS.minSize ||
        f.height > FURNITURE_LIMITS.maxHeight,
    )
  ) {
    return finish('invalid', '가구의 좌표와 치수를 먼저 확인하세요.');
  }
  const errors = conditionErrors(project);
  if (errors.length) {
    return finish('invalid', errors[0]);
  }
  const moving = ids.map((id) => project.furniture.find((f) => f.id === id)!);
  const fixed = project.furniture.filter((f) => !ids.includes(f.id));
  const obstacles = [...conditionsOf(project).clearZones.map(zoneFootprint),...doorSpaces(project.room)];
  if (validatePlacement({ ...project, furniture: fixed }).length) {
    return finish(
      'invalid',
      '고정 가구의 겹침·경계 이탈을 먼저 수정하거나 이동 대상으로 선택하세요.',
    );
  }
  if (fixed.some((f) => obstacles.some((z) => furnitureOverlap(f, z)))) {
    return finish(
      'invalid',
      '비움 영역 안의 고정 가구를 이동 대상으로 선택하거나 영역을 수정하세요.',
    );
  }

  /** 가구별 허용 위치 목록의 사전 계산과 정적 충돌 제거 */
  type Domain = { item: Furniture; choices: Furniture[] };
  const domains: Domain[] = [];
  const staticObstacles = [...fixed, ...obstacles];
  preprocessing: for (const item of moving) {
    const choices: Furniture[] = [];
    for (const rotation of allowedRotations(project, item.id)) {
      const { xs, ys } = positionAxes(project, item, rotation, fixed);
      for (const y of ys) {
        for (const x of xs) {
          if (stop()) {
            break preprocessing;
          }
          attempts++;
          const candidate = { ...item, x, y, rotation };
          if (
            item.height > project.room.wallHeight ||
            !furnitureInsideRoom(candidate, project.room.points) ||
            staticObstacles.some((f) => furnitureOverlap(candidate, f))
          ) {
            continue;
          }
          choices.push(candidate);
        }
      }
    }
    choices.sort(
      (a, b) =>
        Math.hypot(a.x - item.x, a.y - item.y) - Math.hypot(b.x - item.x, b.y - item.y) ||
        Math.abs(a.rotation - item.rotation) - Math.abs(b.rotation - item.rotation),
    );
    domains.push({ item, choices });
  }

  /** 가능한 위치가 적은 가구 우선, 동률일 때 큰 가구 우선 */
  domains.sort(
    (a, b) =>
      a.choices.length - b.choices.length ||
      b.item.width * b.item.depth - a.item.width * a.item.depth,
  );
  const placed: Furniture[] = [];
  /** 남은 가구의 후보가 사라지는 조합을 제외하는 전방 검사 */
  function visit(remaining: Domain[]): void {
    if (stop()) {
      return;
    }
    if (!remaining.length) {
      if (
        layoutsSimilar(placed, project.furniture, ids, true) ||
        candidates.some((c) => layoutsSimilar(placed, c.furniture, ids))
      ) {
        return;
      } else {
        const next = structuredClone(project);
        next.furniture = next.furniture.map((f) => ({
          ...(placed.find((p) => p.id === f.id) ?? f),
        }));
        candidates.push(next);
        // 24개 수집 후 종료 대신 선택 기준에 따른 상위 후보 유지
        if (candidates.length > MAX_POOL) {
          const best = rankCandidates(project, candidates, criterion).slice(0, MAX_POOL);
          candidates.splice(0, candidates.length, ...best.map((entry) => entry.project));
        }
      }
      return;
    }
    const [domain, ...rest] = remaining;
    for (const choice of domain.choices) {
      if (stop()) {
        return;
      }
      attempts++;
      const nextDomains: Domain[] = [];
      let blocked = false;
      for (const next of rest) {
        const choices: Furniture[] = [];
        for (const other of next.choices) {
          if (stop()) {
            return;
          }
          attempts++;
          if (!furnitureOverlap(choice, other)) {
            choices.push(other);
          }
        }
        if (!choices.length) {
          blocked = true;
          break;
        }
        nextDomains.push({ item: next.item, choices });
      }
      if (blocked) {
        continue;
      }
      nextDomains.sort((a, b) => a.choices.length - b.choices.length);
      placed.push(choice);
      visit(nextDomains);
      placed.pop();
    }
  }
  if (!limited && domains.length === moving.length) {
    visit(domains);
  }
  const reason = limited ? 'limit' : 'exhausted';
  return finish(
    reason,
    candidates.length
      ? `${candidates.length}개 보관 후보 중 선택 기준의 상위 3개를 표시합니다.${limited ? ' 탐색 한도에 도달했습니다.' : ''}`
      : '현재 조건·위치·탐색 한도에서 후보를 찾지 못했습니다. 실제 배치 불가능을 뜻하지 않습니다.',
  );
}
