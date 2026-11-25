// 미터 단위 공간 데이터와 가구 중심 좌표 정의

export type Vec2 = { x: number; y: number };

// 편집·저장·탐색에서 공유하는 가구 입력 범위
export const FURNITURE_LIMITS = { count: 100, minSize: 0.05, maxSize: 30, maxHeight: 10 };

export type FurnitureKind = 'bed' | 'desk' | 'sofa' | 'wardrobe' | 'table';

export type Furniture = {
  id: string;
  kind: FurnitureKind;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  // 수학적 X·Y 좌표계의 반시계 방향 양수 회전
  rotation: number;
  color: string;
};

export type Room = { points: Vec2[]; wallHeight: number; wallThickness: number };

// 좌측 상단 좌표와 실제 치수 기준의 비움 영역
export type ClearZone = {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
};

// 탐색 시 적용할 공간 조건과 가구별 허용 각도
export type LayoutConditions = {
  clearZones: ClearZone[];
  rotations: Record<string, number[]>;
};

export type Project = {
  schemaVersion: 1;
  id: string;
  name: string;
  room: Room;
  furniture: Furniture[];
  conditions?: LayoutConditions;
};

export type Issue = {
  kind: 'boundary' | 'overlap' | 'clearance';
  ids: string[];
  message: string;
};

// 가구 종류별 기본 치수와 표시 색상
export const FURNITURE_PRESETS: Record<
  FurnitureKind,
  { name: string; width: number; depth: number; height: number; color: string }
> = {
  bed: { name: '침대', width: 1.5, depth: 2, height: 0.5, color: '#789899' },
  desk: { name: '책상', width: 1.2, depth: 0.6, height: 0.75, color: '#C49D74' },
  sofa: { name: '소파', width: 1.8, depth: 0.8, height: 0.8, color: '#8A9A80' },
  wardrobe: { name: '옷장', width: 1.2, depth: 0.6, height: 1.9, color: '#B69A80' },
  table: { name: '테이블', width: 0.9, depth: 0.6, height: 0.45, color: '#C2AA87' },
};

function newId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `rb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

// 기본 치수를 적용한 새 가구 생성
export function createFurniture(kind: FurnitureKind): Furniture {
  return { id: newId(), kind, x: 2, y: 2, rotation: 0, ...FURNITURE_PRESETS[kind] };
}

// 직사각형 빈 프로젝트 생성
export function emptyProject(): Project {
  return {
    schemaVersion: 1,
    id: newId(),
    name: '나의 공간',
    room: {
      points: [
        { x: 0, y: 0 },
        { x: 6, y: 0 },
        { x: 6, y: 4 },
        { x: 0, y: 4 },
      ],
      wallHeight: 2.4,
      wallThickness: 0.12,
    },
    furniture: [],
  };
}

// 첫 실행용 ㄱ자 방과 기본 가구 구성
export function defaultProject(): Project {
  const p = emptyProject();
  p.name = 'ㄱ자 방 배치';
  p.room.points = [
    { x: 0, y: 0 },
    { x: 6, y: 0 },
    { x: 6, y: 3 },
    { x: 4, y: 3 },
    { x: 4, y: 5 },
    { x: 0, y: 5 },
  ];
  p.furniture = [
    { ...createFurniture('bed'), x: 1.05, y: 1.5 },
    { ...createFurniture('desk'), x: 4.7, y: 0.65 },
    { ...createFurniture('sofa'), x: 1.3, y: 4.35 },
    { ...createFurniture('wardrobe'), x: 3.3, y: 0.65 },
  ];
  return p;
}
