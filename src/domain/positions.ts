/** 방과 가구의 모서리에서 배치할 위치 후보를 계산한다. */
import type { Furniture, Project } from './types';
import { furnitureCorners } from './geometry';
import { conditionsOf, zoneFootprint } from './conditions';

/** 일정 간격 위치와 벽·장애물 경계 맞춤 위치의 합집합 */

function axisPositions(
  min: number,
  max: number,
  half: number,
  original: number,
  anchors: number[],
): number[] {
  const low = min + half;
  const high = max - half;
  if (high < low - 1e-8) {
    return [];
  }
  const values = [low, high, original];
  for (let v = Math.ceil(low / 0.5) * 0.5; v <= high + 1e-8; v += 0.5) {
    values.push(v);
  }
  for (const edge of anchors) {
    values.push(edge - half, edge + half);
  }
  return values
    .filter((v) => v >= low - 1e-8 && v <= high + 1e-8)
    .sort((a, b) => a - b)
    .filter((v, i, all) => !i || Math.abs(v - all[i - 1]) > 1e-9)
    .sort((a, b) => Math.abs(a - original) - Math.abs(b - original) || a - b);
}

/** 오목한 방 모서리·고정 가구·비움 영역 경계를 이용한 후보 좌표 생성 */

export function positionAxes(
  project: Project,
  item: Furniture,
  rotation: number,
  fixed: Furniture[],
) {
  const corners = fixed.flatMap(furnitureCorners);
  const zones = conditionsOf(project).clearZones.flatMap((z) =>
    furnitureCorners(zoneFootprint(z)),
  );
  const anchors = [...project.room.points, ...corners, ...zones];
  const xs = project.room.points.map((p) => p.x);
  const ys = project.room.points.map((p) => p.y);
  const a = (rotation * Math.PI) / 180;
  const halfX = (Math.abs(Math.cos(a)) * item.width + Math.abs(Math.sin(a)) * item.depth) / 2;
  const halfY = (Math.abs(Math.sin(a)) * item.width + Math.abs(Math.cos(a)) * item.depth) / 2;
  return {
    xs: axisPositions(
      Math.min(...xs),
      Math.max(...xs),
      halfX,
      item.x,
      anchors.map((p) => p.x),
    ),
    ys: axisPositions(
      Math.min(...ys),
      Math.max(...ys),
      halfY,
      item.y,
      anchors.map((p) => p.y),
    ),
  };
}
