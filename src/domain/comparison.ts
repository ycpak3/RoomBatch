import type { Furniture, Project } from './types';
import { furnitureInsideRoom, furnitureOverlap } from './geometry';

export type ComparisonCriterion = 'access' | 'distance';

export type FurnitureChange = {
  id: string;
  name: string;
  before: Furniture;
  after: Furniture;
  distance: number;
  rotation: number;
  changed: boolean;
};

export type LayoutMetrics = {
  totalDistance: number;
  usableFronts: number;
  changedCount: number;
  rotatedCount: number;
  changes: FurnitureChange[];
};

export type RankedCandidate = {
  project: Project;
  metrics: LayoutMetrics;
  sourceIndex: number;
};

/** 가구의 로컬 +Y 방향에 놓인 너비 × 60cm 비교용 사용 영역 */
export function frontArea(item: Furniture): Furniture {
  const angle = (item.rotation * Math.PI) / 180;
  const offset = item.depth / 2 + 0.3;
  return {
    ...item,
    x: item.x - Math.sin(angle) * offset,
    y: item.y + Math.cos(angle) * offset,
    depth: 0.6,
  };
}

/** 방 안에 있고 다른 가구와 겹치지 않는 전면 영역 여부 */
export function frontAvailability(project: Project): boolean[] {
  return project.furniture.map((item) => {
    const area = frontArea(item);
    return (
      furnitureInsideRoom(area, project.room.points) &&
      !project.furniture.some((other) => other.id !== item.id && furnitureOverlap(area, other))
    );
  });
}

/** 0° 경계를 고려한 두 방향 사이의 최소 회전각 */

export function rotationDifference(a: number, b: number): number {
  const delta = (((a - b) % 360) + 360) % 360;
  return Math.min(delta, 360 - delta);
}

/** 원본 대비 가구 중심의 직선 이동량과 방향 변경 집계 */

export function evaluateLayout(base: Project, candidate: Project): LayoutMetrics {
  const originals = new Map(base.furniture.map((item) => [item.id, item]));
  if (
    originals.size !== candidate.furniture.length ||
    new Set(candidate.furniture.map((item) => item.id)).size !== originals.size
  ) {
    throw new Error('같은 가구 목록을 가진 배치만 비교할 수 있습니다.');
  }
  const changes = candidate.furniture.map((after) => {
    const before = originals.get(after.id);
    if (!before) {
      throw new Error('원본에 없는 가구는 배치 후보와 비교할 수 없습니다.');
    }
    const distance = Math.hypot(after.x - before.x, after.y - before.y);
    const rotation = rotationDifference(after.rotation, before.rotation);
    return {
      id: after.id,
      name: after.name,
      before,
      after,
      distance,
      rotation,
      changed: distance > 0.01 || rotation > 0.01,
    };
  });
  return {
    usableFronts: frontAvailability(candidate).filter(Boolean).length,
    totalDistance: changes.reduce((sum, item) => sum + item.distance, 0),
    changedCount: changes.filter((item) => item.changed).length,
    rotatedCount: changes.filter((item) => item.rotation > 0.01).length,
    changes,
  };
}

/** 비교 기준에 따른 사전식 정렬과 동률 시 원래 수집 순서 유지 */

export function rankCandidates(
  base: Project,
  candidates: Project[],
  criterion: ComparisonCriterion,
): RankedCandidate[] {
  const entries = candidates.map((project, sourceIndex) => ({
    project,
    sourceIndex,
    metrics: evaluateLayout(base, project),
  }));
  return entries.sort((a, b) => {
    const distance = a.metrics.totalDistance - b.metrics.totalDistance;
    const changes = a.metrics.changedCount - b.metrics.changedCount;
    const rotations = a.metrics.rotatedCount - b.metrics.rotatedCount;
    if (criterion === 'access') {
      return (
        b.metrics.usableFronts - a.metrics.usableFronts ||
        distance ||
        changes ||
        rotations ||
        a.sourceIndex - b.sourceIndex
      );
    }
    return distance || changes || rotations || a.sourceIndex - b.sourceIndex;
  });
}

/** 가구 크기에 비례한 위치 간격과 실제 방향 차이를 이용한 유사 배치 판정 */

export function layoutsSimilar(
  a: Furniture[],
  b: Furniture[],
  ids: string[],
  exact = false,
): boolean {
  return ids.every((id) => {
    const first = a.find((item) => item.id === id);
    const second = b.find((item) => item.id === id);
    if (!first || !second) {
      return false;
    }
    const tolerance = exact
      ? 0.01
      : Math.max(0.25, Math.min(0.75, Math.min(first.width, first.depth) * 0.5));
    return (
      rotationDifference(first.rotation, second.rotation) < 0.01 &&
      Math.hypot(first.x - second.x, first.y - second.y) < tolerance
    );
  });
}
