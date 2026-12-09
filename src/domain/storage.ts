/** 프로젝트 JSON 검증·복원·직렬화 */
import type {
  Furniture,
  FurnitureKind,
  Blueprint,
  Opening,
  LayoutConditions,
  Project,
  Vec2,
} from './types';
import { FURNITURE_PRESETS } from './types';
import { openingError } from './openings';
import catalog from './catalog.json';
import { validatePolygon } from './geometry';

const MAX_FILE = 16 * 1024 * 1024;

/** 객체 형태와 배열 여부 검사 */

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} 형식이 올바르지 않습니다.`);
  }
  return value as Record<string, unknown>;
}

/** 유한 숫자와 허용 범위 검사 */

function number(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} 값은 ${min}~${max} 범위여야 합니다.`);
  }
  return value;
}

/** 문자열 길이와 빈 값 검사 */

function text(value: unknown, max: number, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`${label}이(가) 비어 있거나 너무 깁니다.`);
  }
  return value;
}

/** 미터 단위 좌표 검증 */

function vector(value: unknown, label: string): Vec2 {
  const p = object(value, label);
  return {
    x: number(p.x, -100, 100, `${label} X`),
    y: number(p.y, -100, 100, `${label} Y`),
  };
}

/** 가구 종류·치수·색상 검증 */

export function validateBlueprintDataUrl(dataUrl: string): boolean {
  return (
    dataUrl.length <= 12 * 1024 * 1024 &&
    /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/\r\n]+=*$/.test(dataUrl)
  );
}

function blueprint(value: unknown): Blueprint | null {
  if (value === null) return null;
  const b = object(value, '평면도');
  if (typeof b.dataUrl !== 'string' || !validateBlueprintDataUrl(b.dataUrl))
    throw new Error('평면도는 프로젝트에 포함된 PNG·JPEG·WebP 이미지여야 합니다.');
  return {
    dataUrl: b.dataUrl,
    width: number(b.width, 1, 16000, '이미지 너비'),
    height: number(b.height, 1, 16000, '이미지 높이'),
    metersPerPixel: number(b.metersPerPixel, 0.000001, 10, '평면도 축척'),
    origin: vector(b.origin, '평면도 원점'),
    opacity: number(b.opacity, 0, 1, '평면도 불투명도'),
  };
}

function furniture(value: unknown): Furniture {
  const f = object(value, '가구');
  if (
    typeof f.kind !== 'string' ||
    !Object.prototype.hasOwnProperty.call(FURNITURE_PRESETS, f.kind)
  ) {
    throw new Error('지원하지 않는 가구 종류입니다.');
  }
  if (typeof f.color !== 'string' || !/^#[a-fA-F0-9]{6}$/.test(f.color)) {
    throw new Error('가구 색상 형식이 올바르지 않습니다.');
  }
  return {
    id: text(f.id, 100, '가구 ID'),
    kind: f.kind as FurnitureKind,
    ...(typeof f.asset === 'string' &&
    catalog.some((entry) => entry.id === f.asset && entry.kind === f.kind)
      ? { asset: f.asset }
      : {}),
    name: text(f.name, 80, '가구 이름'),
    x: number(f.x, -100, 100, '가구 X'),
    y: number(f.y, -100, 100, '가구 Y'),
    width: number(f.width, 0.05, 30, '가구 너비'),
    depth: number(f.depth, 0.05, 30, '가구 깊이'),
    height: number(f.height, 0.05, 10, '가구 높이'),
    rotation: number(f.rotation, -36000, 36000, '가구 회전'),
    color: f.color,
  };
}

/** 비움 영역·회전 조건의 저장 형식 검사와 이전 파일 호환 */

function conditions(value: unknown, items: Furniture[]): LayoutConditions | undefined {
  if (value === undefined) {
    return undefined;
  }
  const c = object(value, '배치 조건');
  if (!Array.isArray(c.clearZones) || c.clearZones.length > 12) {
    throw new Error('비움 영역은 12개 이하여야 합니다.');
  }
  const clearZones = c.clearZones.map((raw) => {
    const z = object(raw, '비움 영역');
    return {
      id: text(z.id, 100, '영역 ID'),
      name: text(z.name, 80, '영역 이름'),
      x: number(z.x, -100, 100, '영역 X'),
      y: number(z.y, -100, 100, '영역 Y'),
      width: number(z.width, 0.1, 200, '영역 너비'),
      depth: number(z.depth, 0.1, 200, '영역 깊이'),
    };
  });
  if (new Set(clearZones.map((z) => z.id)).size !== clearZones.length) {
    throw new Error('영역 ID가 중복됩니다.');
  }
  const rotationData = object(c.rotations, '회전 조건');
  const rotations: Record<string, number[]> = Object.create(null);
  for (const [id, values] of Object.entries(rotationData)) {
    if (!items.some((f) => f.id === id)) {
      throw new Error('회전 조건의 가구를 찾을 수 없습니다.');
    }
    if (!Array.isArray(values) || !values.length || values.length > 8) {
      throw new Error('허용 각도는 1~8개여야 합니다.');
    }
    rotations[id] = [...new Set(values.map((v) => number(v, 0, 359.999999, '허용 각도')))];
  }
  return { clearZones, rotations };
}

/** 알려진 필드의 검증·재구성 및 이전 파일의 도면 이미지 필드 제외 */

export function parseProject(raw: string): Project {
  if (raw.length > MAX_FILE) {
    throw new Error('프로젝트 파일은 16MB 이하로 가져와 주세요.');
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    throw new Error('올바른 RoomBatch JSON 파일이 아닙니다.');
  }
  const p = object(decoded, '프로젝트');
  if (p.schemaVersion !== 1) {
    throw new Error('지원하지 않는 프로젝트 버전입니다.');
  }
  const room = object(p.room, '방');
  if (!Array.isArray(room.points)) {
    throw new Error('방 모서리 목록이 없습니다.');
  }
  const points = room.points.map((point: unknown) => vector(point, '방 모서리'));
  const errors = validatePolygon(points);
  if (errors.length) {
    throw new Error(errors[0]);
  }
  if (!Array.isArray(p.furniture) || p.furniture.length > 100) {
    throw new Error('가구는 100개 이하로 저장할 수 있습니다.');
  }
  const items = p.furniture.map((item: unknown) => furniture(item));
  if (new Set(items.map((f) => f.id)).size !== items.length) {
    throw new Error('같은 ID를 가진 가구가 있습니다.');
  }
  const openings: Opening[] = [];
  if (room.openings !== undefined) {
    if (!Array.isArray(room.openings) || room.openings.length > 2)
      throw new Error('출입문과 창문은 하나씩 저장할 수 있습니다.');
    for (const value of room.openings) {
      const o = object(value, '문·창문');
      if ((o.kind !== 'door' && o.kind !== 'window') || openings.some((v) => v.kind === o.kind))
        throw new Error('문·창문 종류를 확인하세요.');
      openings.push({
        kind: o.kind,
        wall: number(o.wall, 0, points.length - 1, '벽 번호'),
        at: number(o.at, 0, 1, '벽 위치'),
        width: number(o.width, 0.3, 3, '너비'),
      });
    }
    const problem = openingError({ points, openings, wallHeight: 2.4, wallThickness: 0.12 });
    if (problem) throw new Error(problem);
  }
  return {
    schemaVersion: 1,
    ...(typeof p.prompt === 'string' ? { prompt: p.prompt.slice(0, 2000) } : {}),
    id: text(p.id, 100, '프로젝트 ID'),
    name: text(p.name, 100, '프로젝트 이름'),
    room: {
      points,
      ...(openings.length ? { openings } : {}),
      wallHeight: number(room.wallHeight, 0.5, 10, '벽 높이'),
      wallThickness: number(room.wallThickness, 0.03, 1, '벽 두께'),
    },
    furniture: items,
    ...(p.blueprint===undefined?{}:{blueprint:blueprint(p.blueprint)}),
    ...(p.conditions === undefined ? {} : { conditions: conditions(p.conditions, items) }),
  };
}

/** 검증된 프로젝트의 들여쓰기 JSON 변환 */

export function serializeProject(project: Project): string {
  const valid = parseProject(JSON.stringify(project));
  return JSON.stringify(valid, null, 2);
}
