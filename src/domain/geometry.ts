/** 2D 공간 좌표와 충돌 판정의 공통 기하 함수 */
import type { Furniture, Issue, Project, Vec2 } from './types';

const EPS = 1e-8;
const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
const distanceSquared = (a: Vec2, b: Vec2): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** 신발끈 공식 기반 부호 있는 다각형 면적 계산 */

export function signedPolygonArea(points: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    area += cross(points[i], points[(i + 1) % points.length]);
  }
  return area / 2;
}

/** 다각형의 절대 면적 계산 */

export function polygonArea(points: Vec2[]): number {
  return Math.abs(signedPolygonArea(points));
}

/** 오차 허용 범위를 적용한 선분 위 점 판정 */

function onSegment(p: Vec2, a: Vec2, b: Vec2): boolean {
  const ab = sub(b, a);
  const ap = sub(p, a);
  return (
    Math.abs(cross(ab, ap)) <= EPS * Math.max(1, Math.hypot(ab.x, ab.y)) &&
    dot(ap, ab) >= -EPS &&
    dot(sub(p, b), ab) <= EPS
  );
}

/** 벽 접촉을 허용하는 경계 포함 광선 교차법 기반 내부 판정 */

export function pointInPolygon(p: Vec2, points: Vec2[]): boolean {
  if (points.length < 3) {
    return false;
  }
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j];
    const b = points[i];
    if (onSegment(p, a, b)) {
      return true;
    }
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** 선분 교차·끝점 접촉·동일 선상 겹침 판정 */

function segmentsMeet(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const ab = sub(b, a);
  const cd = sub(d, c);
  const u = cross(ab, sub(c, a));
  const v = cross(ab, sub(d, a));
  const w = cross(cd, sub(a, c));
  const z = cross(cd, sub(b, c));
  return (
    (((u > EPS && v < -EPS) || (u < -EPS && v > EPS)) &&
      ((w > EPS && z < -EPS) || (w < -EPS && z > EPS))) ||
    onSegment(a, c, d) ||
    onSegment(b, c, d) ||
    onSegment(c, a, b) ||
    onSegment(d, a, b)
  );
}

/** 방 윤곽의 개수·좌표·면적·자기 교차 검사 */

export function validatePolygon(points: Vec2[]): string[] {
  if (points.length < 3) {
    return ['모서리를 세 개 이상 지정해 주세요.'];
  }
  if (points.length > 64) {
    return ['방 모서리는 64개까지 지정할 수 있습니다.'];
  }
  if (
    points.some(
      (p) =>
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        Math.abs(p.x) > 100 ||
        Math.abs(p.y) > 100,
    )
  ) {
    return ['방 좌표는 원점에서 100m 이내의 유한한 값이어야 합니다.'];
  }
  const errors: string[] = [];
  if (polygonArea(points) < 0.1) {
    errors.push('방 면적은 0.1㎡ 이상이어야 합니다.');
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (distanceSquared(a, b) < 0.01 ** 2) {
      errors.push('벽 길이는 1cm 이상이어야 합니다.');
      break;
    }
  }
  for (let i = 0; i < points.length; i++) {
    // 연속한 벽의 끝점 공유 허용과 역방향 겹침 제외
    const a = points[(i + points.length - 1) % points.length];
    const b = points[i];
    const c = points[(i + 1) % points.length];
    if (Math.abs(cross(sub(a, b), sub(c, b))) < EPS && dot(sub(a, b), sub(c, b)) > EPS) {
      errors.push('벽이 같은 선 위로 되돌아가 겹칩니다.');
      break;
    }
  }
  outer: for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) {
        continue;
      }
      if (
        segmentsMeet(
          points[i],
          points[(i + 1) % points.length],
          points[j],
          points[(j + 1) % points.length],
        )
      ) {
        errors.push('방 윤곽이 서로 교차하거나 겹칩니다. 모서리를 옮겨 주세요.');
        break outer;
      }
    }
  }
  return errors;
}

/** 중심 좌표·치수·회전 행렬에 따른 가구 꼭짓점 계산 */

export function furnitureCorners(f: Furniture): Vec2[] {
  const a = (f.rotation * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x, y]) => ({
    x: f.x + ((x * f.width) / 2) * c - ((y * f.depth) / 2) * s,
    y: f.y + ((x * f.width) / 2) * s + ((y * f.depth) / 2) * c,
  }));
}

/** 가구 변과 벽의 교점 위치 계산 및 일직선 끝점 포함 */

function intersectionParameters(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number[] {
  const r = sub(b, a);
  const s = sub(d, c);
  const denom = cross(r, s);
  const q = sub(c, a);
  if (Math.abs(denom) > EPS) {
    const t = cross(q, s) / denom;
    const u = cross(q, r) / denom;
    return t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS
      ? [Math.max(0, Math.min(1, t))]
      : [];
  }
  if (Math.abs(cross(q, r)) > EPS) {
    return [];
  }
  const length = dot(r, r);
  if (length < EPS) {
    return [];
  }
  return [dot(sub(c, a), r) / length, dot(sub(d, a), r) / length].filter(
    (t) => t >= 0 && t <= 1,
  );
}

/** 회전 가구 전체의 다각형 방 포함 여부 검사 */

export function furnitureInsideRoom(f: Furniture, points: Vec2[]): boolean {
  const corners = furnitureCorners(f);
  if (!corners.every((p) => pointInPolygon(p, points))) {
    return false;
  }

  // 오목한 방에서 꼭짓점 검사만으로 놓치는 돌출 구간의 추가 검사

  // 가구 변을 벽 교점으로 분할한 뒤 각 구간의 중점 확인
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const cuts = [0, 1];
    for (let j = 0; j < points.length; j++) {
      cuts.push(...intersectionParameters(a, b, points[j], points[(j + 1) % points.length]));
    }
    cuts.sort((x, y) => x - y);
    for (let k = 1; k < cuts.length; k++) {
      if (cuts[k] - cuts[k - 1] > EPS) {
        const t = (cuts[k] + cuts[k - 1]) / 2;
        if (!pointInPolygon({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, points)) {
          return false;
        }
      }
    }
  }
  return true;
}

/** 분리축 정리(SAT) 기반 회전 사각형 겹침 검사와 단순 접촉 허용 */

export function furnitureOverlap(a: Furniture, b: Furniture): boolean {
  const aa = furnitureCorners(a);
  const bb = furnitureCorners(b);
  for (const polygon of [aa, bb]) {
    for (let i = 0; i < 2; i++) {
      const edge = sub(polygon[i + 1], polygon[i]);
      const length = Math.hypot(edge.x, edge.y);
      const axis = { x: -edge.y / length, y: edge.x / length };
      const u = aa.map((p) => dot(p, axis));
      const v = bb.map((p) => dot(p, axis));
      if (Math.max(...u) <= Math.min(...v) + EPS || Math.max(...v) <= Math.min(...u) + EPS) {
        return false;
      }
    }
  }
  return true;
}

/** 가구별 방 경계 및 모든 가구 쌍의 겹침 검사 */

export function validatePlacement(project: Project): Issue[] {
  const issues: Issue[] = [];
  for (let i = 0; i < project.furniture.length; i++) {
    const a = project.furniture[i];
    if (!furnitureInsideRoom(a, project.room.points) || a.height > project.room.wallHeight) {
      issues.push({
        kind: 'boundary',
        ids: [a.id],
        message: `${a.name}이(가) 방 경계를 벗어납니다.`,
      });
    }
    for (let j = i + 1; j < project.furniture.length; j++) {
      const b = project.furniture[j];
      if (furnitureOverlap(a, b)) {
        issues.push({
          kind: 'overlap',
          ids: [a.id, b.id],
          message: `${a.name}과(와) ${b.name}이(가) 겹칩니다.`,
        });
      }
    }
  }
  return issues;
}
