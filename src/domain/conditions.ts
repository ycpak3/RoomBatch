/** 비움 영역과 회전 조건을 읽고 현재 배치를 검사한다. */
import { doorSpaces, openingError } from './openings';
import type { ClearZone, Furniture, Issue, LayoutConditions, Project } from './types';
import { furnitureInsideRoom, furnitureOverlap, validatePlacement } from './geometry';

/** 조건 미지정 프로젝트의 기본 설정 */

export function conditionsOf(project: Project): LayoutConditions {
  return project.conditions ?? { clearZones: [], rotations: {} };
}

/** SAT·경계 검사 재사용을 위한 비움 영역의 사각형 표현 */

export function zoneFootprint(zone: ClearZone): Furniture {
  return {
    id: zone.id,
    name: zone.name,
    kind: 'table',
    color: '#e6a34b',
    x: zone.x + zone.width / 2,
    y: zone.y + zone.depth / 2,
    width: zone.width,
    depth: zone.depth,
    height: 0.01,
    rotation: 0,
  };
}

/** 영역 크기·방 내부 여부와 회전 조건의 유효성 검사 */

export function conditionErrors(project: Project): string[] {
  const { clearZones, rotations } = conditionsOf(project);
  const errors: string[] = [];
  const issue = openingError(project.room);
  if (issue) errors.push(issue);
  if (clearZones.length > 12) {
    errors.push('비움 영역은 최대 12개까지 지정할 수 있습니다.');
  }
  if (new Set(clearZones.map((z) => z.id)).size !== clearZones.length) {
    errors.push('비움 영역 ID가 중복됩니다.');
  }
  for (const zone of clearZones) {
    if (
      ![zone.x, zone.y, zone.width, zone.depth].every(Number.isFinite) ||
      Math.abs(zone.x) > 100 ||
      Math.abs(zone.y) > 100 ||
      zone.width < 0.1 ||
      zone.depth < 0.1 ||
      zone.width > 200 ||
      zone.depth > 200
    ) {
      errors.push(`${zone.name}: 영역의 좌표와 크기를 확인하세요.`);
    } else if (!furnitureInsideRoom(zoneFootprint(zone), project.room.points)) {
      errors.push(`${zone.name}: 방 안에 영역을 지정하세요.`);
    }
  }
  for (const [id, angles] of Object.entries(rotations)) {
    if (!project.furniture.some((f) => f.id === id)) {
      errors.push('삭제된 가구의 회전 조건이 있습니다.');
    }
    if (
      !angles.length ||
      angles.length > 8 ||
      angles.some((a) => !Number.isFinite(a) || a < 0 || a >= 360)
    ) {
      errors.push('허용 각도는 0° 이상 360° 미만으로 1~8개 지정하세요.');
    }
  }
  return errors;
}

/** 편집 화면과 후보 적용에서 공유하는 배치·비움 영역 검사 */

export function validateLayout(project: Project): Issue[] {
  const issues = validatePlacement(project);
  for (const space of doorSpaces(project.room)) {
    for (const f of project.furniture.filter((f) => furnitureOverlap(f, space))) {
      issues.push({
        kind: 'clearance',
        ids: [f.id],
        message: f.name + '이(가) 출입문 앞 80cm 공간을 막고 있습니다.',
      });
    }
  }
  for (const zone of conditionsOf(project).clearZones) {
    for (const furniture of project.furniture) {
      if (furnitureOverlap(furniture, zoneFootprint(zone))) {
        issues.push({
          kind: 'clearance',
          ids: [furniture.id],
          message: `${furniture.name}이(가) ${zone.name} 영역을 차지합니다.`,
        });
      }
    }
  }
  return issues;
}

/** 회전 조건 미지정 시 0°·90° 기본 탐색 */

export function allowedRotations(project: Project, id: string): number[] {
  const rotations = conditionsOf(project).rotations;
  return [...new Set(Object.hasOwn(rotations, id) ? rotations[id] : [0, 90])];
}
