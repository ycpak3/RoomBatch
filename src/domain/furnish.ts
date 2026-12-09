/** 벽, 출입구, 가구의 사용 방향을 기준으로 가구를 놓고 사람이 접근할 자리가 남는지 검사한다. */
import type { Furniture, Project, Vec2 } from './types';
import { furnitureInsideRoom, furnitureOverlap } from './geometry';
import { conditionsOf, zoneFootprint } from './conditions';
import { doorSpaces, openingFrame } from './openings';
import { useArea } from './useArea';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
const chair = (f: Furniture) => /의자|스툴/.test(f.name);
function seatPair(a: Furniture, b: Furniture) {
  return (
    (chair(a) && (b.kind === 'desk' || b.kind === 'table')) ||
    (chair(b) && (a.kind === 'desk' || a.kind === 'table'))
  );
}
function offset(f: Furniture, dx: number, dy: number, width: number, depth: number): Furniture {
  const rad = (f.rotation * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad);
  return { ...f, x: f.x + dx * c - dy * s, y: f.y + dx * s + dy * c, width, depth };
}

/** 각 묶음에서 한 면은 비워야 한다. 침대는 양옆 중 하나, 식탁은 마주 보는 두 자리, 책상은 의자 자리다. */
export function accessGroups(f: Furniture): Furniture[][] {
  if (f.kind === 'bed')
    return [
      [-1, 1].map((d) => offset(f, d * (f.width / 2 + 0.3), 0, 0.6, Math.min(1.25, f.depth))),
    ];
  if (f.kind === 'table' && f.asset !== 'tableCoffee')
    return [-1, 1].map((d) => [
      offset(f, 0, d * (f.depth / 2 + 0.3), Math.min(0.75, f.width), 0.6),
    ]);
  if (chair(f))
    return [
      [
        useArea(f),
        ...[-1, 1].map((sign) => offset(f, sign * (f.width / 2 + 0.25), 0, 0.5, 0.5)),
      ],
    ];
  return [[useArea(f)]];
}
function usable(project: Project, f: Furniture, others: Furniture[]) {
  return accessGroups(f).map((group) =>
    group.filter(
      (area) =>
        furnitureInsideRoom(area, project.room.points) &&
        !others.some((o) => o.id !== f.id && !seatPair(f, o) && furnitureOverlap(area, o)),
    ),
  );
}

function extent(project: Project) {
  const xs = project.room.points.map((p) => p.x),
    ys = project.room.points.map((p) => p.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

/** 판정용 작은 정사각형이 통과할 수 있는 격자를 문에서부터 탐색한다. 문이 없으면 서로 같은 통로에 연결되는지 본다. */
export function reachableFurniture(
  project: Project,
  items: Furniture[] = project.furniture,
): boolean {
  if (!items.length) return true;
  const b = extent(project),
    step = Math.max(0.18, (b.right - b.left) / 85, (b.bottom - b.top) / 85);
  const cols = Math.floor((b.right - b.left) / step),
    rows = Math.floor((b.bottom - b.top) / step);
  if (!cols || !rows) return false;
  const door = doorSpaces(project.room)[0];
  const groups = items.flatMap((f) =>
    usable(project, f, project.furniture).map((group) =>
      group.flatMap((area) => {
        // 책상 앞에 의자가 놓였다면 그 의자에 다가갈 수 있는 옆 공간까지 연결하면 된다.
        const seat = project.furniture.find(
          (o) => chair(o) && seatPair(f, o) && furnitureOverlap(area, o),
        );
        return seat ? usable(project, seat, project.furniture).flat() : [area];
      }),
    ),
  );
  if (!groups.length) return true;
  const passable = new Uint8Array(cols * rows);
  const point = (i: number) => ({
    x: b.left + ((i % cols) + 0.5) * step,
    y: b.top + (Math.floor(i / cols) + 0.5) * step,
  });
  const probe = { ...items[0], width: 0.38 + step, depth: 0.38 + step, rotation: 0 };
  let start = -1,
    nearest = Infinity;
  const origin = door ?? groups[0][0];
  if (!origin) return false;
  for (let i = 0; i < passable.length; i++) {
    const p = point(i),
      body = { ...probe, ...p };
    if (
      !furnitureInsideRoom(body, project.room.points) ||
      project.furniture.some((o) => furnitureOverlap(o, body))
    )
      continue;
    passable[i] = 1;
    const d = distance(p, origin);
    if (d < nearest) {
      start = i;
      nearest = d;
    }
  }
  if (start < 0 || (door && nearest > Math.max(0.5, step))) return false;
  const queue = [start];
  passable[start] = 2;
  for (let j = 0; j < queue.length; j++) {
    const i = queue[j];
    const neighbors = [i - cols, i + cols];
    if (i % cols) neighbors.push(i - 1);
    if (i % cols !== cols - 1) neighbors.push(i + 1);
    for (const n of neighbors)
      if (passable[n] === 1) {
        passable[n] = 2;
        queue.push(n);
      }
  }
  // 접근 지점과 연결된 격자 사이의 마지막 짧은 구간도 가구를 관통하면 안 된다.
  return groups.every((group) =>
    group.some((area) => {
      const cx = Math.floor((area.x - b.left) / step),
        cy = Math.floor((area.y - b.top) / step);
      const radius = Math.ceil(0.45 / step);
      for (let y = Math.max(0, cy - radius); y <= Math.min(rows - 1, cy + radius); y++)
        for (let x = Math.max(0, cx - radius); x <= Math.min(cols - 1, cx + radius); x++) {
          const i = y * cols + x,
            p = point(i);
          if (passable[i] !== 2 || distance(area, p) > 0.45) continue;
          const bridge = {
            ...probe,
            x: (area.x + p.x) / 2,
            y: (area.y + p.y) / 2,
            width: 0.38 + Math.abs(area.x - p.x),
            depth: 0.38 + Math.abs(area.y - p.y),
          };
          if (
            furnitureInsideRoom(bridge, project.room.points) &&
            !project.furniture.some((f) => furnitureOverlap(f, bridge))
          )
            return true;
        }
      return false;
    }),
  );
}

function poses(project: Project, f: Furniture) {
  const b = extent(project),
    result: Furniture[] = [];
  const allowed = conditionsOf(project).rotations[f.id];
  // 긴 벽에 등을 둔 자세를 먼저 만든다. 각 벽의 끝과 중간도 포함하므로 작은 틈에 들어갈 수 있다.
  for (let wall = 0; wall < project.room.points.length; wall++) {
    const w = openingFrame(project.room, { kind: 'window', wall, at: 0, width: 1 });
    const rotation = ((((Math.atan2(-w.nx, w.ny) * 180) / Math.PI) % 360) + 360) % 360;
    if (allowed && !allowed.some((a) => Math.abs(a - rotation) < 1e-5)) continue;
    const lo = f.width / 2 + 0.07,
      hi = w.length - lo;
    if (hi < lo) continue;
    const steps = Math.max(1, Math.min(26, Math.ceil((hi - lo) / 0.34)));
    for (let i = 0; i <= steps; i++) {
      const t = lo + ((hi - lo) * i) / steps,
        back = f.depth / 2 + 0.08;
      result.push({
        ...f,
        rotation,
        x: w.x + w.tx * t + w.nx * back,
        y: w.y + w.ty * t + w.ny * back,
      });
    }
  }
  const step = Math.max(0.36, (b.right - b.left) / 24, (b.bottom - b.top) / 24);
  for (const rotation of allowed ?? [0, 90, 180, 270])
    for (let y = b.top + step / 2; y < b.bottom; y += step)
      for (let x = b.left + step / 2; x < b.right; x += step)
        result.push({ ...f, rotation, x, y });
  return result;
}
function wallDistance(project: Project, p: Vec2) {
  let best = Infinity;
  project.room.points.forEach((a, i) => {
    const b = project.room.points[(i + 1) % project.room.points.length],
      dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)),
    );
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  });
  return best;
}
function quality(
  project: Project,
  f: Furniture,
  others: Furniture[],
  entry: Vec2 | undefined,
  window: Vec2 | undefined,
) {
  const back = offset(f, 0, -f.depth / 2, 0.01, 0.01);
  let score = 0;
  if (f.kind !== 'table' && !chair(f)) score -= 5 * wallDistance(project, back);
  if (f.kind === 'bed') {
    score += entry ? Math.min(6, distance(f, entry)) * 0.8 : 0;
    score -=
      Math.min(
        ...[-1, 1].map((s) =>
          wallDistance(project, offset(f, (s * f.width) / 2, 0, 0.01, 0.01)),
        ),
      ) * 0.9;
  }
  if (f.kind === 'desk' && window) score -= 1.8 * distance(f, window);
  if ((f.kind === 'wardrobe' || f.kind === 'shelf') && window)
    score -= Math.max(0, 1.35 - distance(f, window)) * 5;
  if (f.kind === 'table' && entry) score -= 0.65 * Math.abs(distance(f, entry) - 1.85);
  for (const o of others) {
    const d = distance(f, o);
    const kinds = [f.kind, o.kind];
    if (kinds.includes('desk') && kinds.includes('shelf')) score -= 1.25 * Math.abs(d - 1.5);
    if (kinds.includes('table') && kinds.includes('bed')) score += Math.min(d, 3.5) * 0.6;
    if (seatPair(f, o))
      score += Math.max(0, 2 - distance(chair(f) ? f : o, useArea(chair(f) ? o : f))) * 2;
    if (
      (f.asset === 'cabinetBedDrawer' && o.kind === 'bed') ||
      (o.asset === 'cabinetBedDrawer' && f.kind === 'bed')
    )
      score -= Math.abs(d - 1.05);
    if (
      furnitureOverlap({ ...f, width: f.width + 0.6, depth: f.depth + 0.6 }, o) &&
      !seatPair(f, o)
    )
      score -= 2.5;
  }
  return score;
}

/** 기존 가구는 고정한 채 지정한 가구만 배치한다. 여러 배치 순서를 시도한 뒤 실제로 접근 가능한 안을 채택한다. */
export function furnish(project: Project, moving: Furniture[]): Furniture[] {
  if (!moving.length) return [];
  const ids = new Set(moving.map((f) => f.id)),
    fixed = project.furniture.filter((f) => !ids.has(f.id));
  const reserved = [
    ...doorSpaces(project.room),
    ...conditionsOf(project).clearZones.map(zoneFootprint),
  ];
  const entry = doorSpaces(project.room)[0],
    win = project.room.openings?.find((o) => o.kind === 'window');
  const window = win ? openingFrame(project.room, win) : undefined;
  const candidates = new Map(
    moving.map((f) => [
      f.id,
      poses(project, f).filter(
        (p) =>
          p.height <= project.room.wallHeight &&
          furnitureInsideRoom(p, project.room.points) &&
          !reserved.some((o) => furnitureOverlap(p, o)),
      ),
    ]),
  );
  const priority = (f: Furniture) =>
    f.kind === 'bed'
      ? 6
      : f.kind === 'desk'
        ? 5
        : f.kind === 'table'
          ? 4
          : f.kind === 'sofa'
            ? 3
            : chair(f)
              ? 0
              : 1;
  const ordered = [...moving].sort(
    (a, b) => priority(b) - priority(a) || b.width * b.depth - a.width * a.depth,
  );
  const orders = [
    ordered,
    [...ordered].sort((a, b) => b.width * b.depth - a.width * a.depth),
    [...ordered.slice(1), ordered[0]],
  ];
  const protectPaths = fixed.length > 0 && reachableFurniture({ ...project, furniture: fixed });
  const tried = new Set<string>();
  let failed = moving[0].name;
  for (const order of orders) {
    const key = order.map((o) => o.id).join(',');
    if (tried.has(key)) continue;
    tried.add(key);
    const placed = [...fixed];
    for (const f of order) {
      // 이미 막혀 있던 옛 도면도 열 수 있다. 새 가구가 기존의 쓸 수 있는 면을 모두 막지는 않게 한다.
      const protectedAreas = placed.map((o) => ({
        o,
        groups: usable(project, o, placed).filter((g) => g.length),
      }));
      const finalists: { pose: Furniture; score: number }[] = [];
      const last = f === order[order.length - 1];
      let best: Furniture | undefined,
        high = -Infinity;
      for (const p of candidates.get(f.id)!) {
        const padded = { ...p, width: p.width + 0.28, depth: p.depth + 0.28 };
        if (placed.some((o) => furnitureOverlap(seatPair(p, o) ? p : padded, o))) continue;
        if (usable(project, p, placed).some((group) => !group.length)) continue;
        if (
          protectedAreas.some(
            ({ o, groups }) =>
              !seatPair(o, p) &&
              groups.some((group) => group.every((a) => furnitureOverlap(a, p))),
          )
        )
          continue;
        const score = quality(project, p, placed, entry, window);
        if (last) finalists.push({ pose: p, score });
        if (score > high) {
          high = score;
          best = p;
        }
      }
      if (!best) {
        failed = f.name;
        break;
      }
      if (last) {
        finalists.sort((a, b) => b.score - a.score);
        // 여러 각도가 같은 중심을 공유한다. 상위 안과 넓게 표본화한 대안도 검사해 첫 위치가 막혀 있어도 계속 시도한다.
        const stride = Math.max(1, Math.ceil(finalists.length / 22));
        const choices = finalists.filter((_, i) => i < 12 || i % stride === 0);
        for (const { pose } of choices) {
          const layout = [...placed, pose],
            result = layout.slice(fixed.length);
          if (
            !reachableFurniture(
              { ...project, furniture: layout },
              protectPaths ? layout : result,
            )
          )
            continue;
          const byId = new Map(result.map((item) => [item.id, item]));
          return moving.map((item) => byId.get(item.id)!);
        }
        failed = f.name;
      } else placed.push(best);
    }
  }
  throw new Error(
    failed +
      ' 등 요청한 가구의 사용 공간과 접근 통로를 함께 확보하는 배치를 찾지 못했습니다. 가구 크기나 수를 조정할 수 있습니다.',
  );
}
