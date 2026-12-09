/** 문·창문의 벽 번호와 상대 위치를 평면도, 3D, 배치 검사에서 공유할 좌표로 변환한다. */
import { signedPolygonArea, furnitureInsideRoom } from './geometry';
import type { Furniture, Room, Opening } from './types';

export function openingFrame(room: Room, o: Opening) {
  const a = room.points[o.wall],
    b = room.points[(o.wall + 1) % room.points.length];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const tx = (b.x - a.x) / length,
    ty = (b.y - a.y) / length;
  const sign = Math.sign(signedPolygonArea(room.points));
  return {
    length,
    tx,
    ty,
    nx: -ty * sign,
    ny: tx * sign,
    x: a.x + (b.x - a.x) * o.at,
    y: a.y + (b.y - a.y) * o.at,
    rotation: (Math.atan2(ty, tx) * 180) / Math.PI,
  };
}
export function doorSpace(room: Room, o: Opening): Furniture {
  const f = openingFrame(room, o);
  return {
    id: 'door-' + o.wall,
    kind: 'custom',
    name: '출입문 앞',
    color: '#87ae96',
    height: 0.01,
    x: f.x + f.nx * 0.4,
    y: f.y + f.ny * 0.4,
    rotation: f.rotation,
    width: o.width,
    depth: 0.8,
  };
}
export function doorSpaces(room: Room) {
  return (room.openings ?? []).filter((o) => o.kind === 'door').map((o) => doorSpace(room, o));
}
export function openingError(room: Room): string {
  const all = room.openings ?? [];
  for (const o of all) {
    if (
      !Number.isInteger(o.wall) ||
      o.wall < 0 ||
      o.wall >= room.points.length ||
      !Number.isFinite(o.at) ||
      !Number.isFinite(o.width) ||
      o.width < 0.3 ||
      o.width > 3 ||
      (o.kind !== 'window' && o.kind !== 'door')
    )
      return '문·창문 위치를 확인하세요.';
    const f = openingFrame(room, o);
    if (o.at * f.length < o.width / 2 - 1e-8 || (1 - o.at) * f.length < o.width / 2 - 1e-8)
      return '문이나 창문이 벽 끝을 벗어납니다.';
    if (
      all.some(
        (other) =>
          other !== o &&
          other.wall === o.wall &&
          Math.abs(other.at - o.at) * f.length < (o.width + other.width) / 2 + 0.04,
      )
    )
      return '문·창문이 서로 겹칩니다.';
    if (o.kind === 'door' && !furnitureInsideRoom(doorSpace(room, o), room.points))
      return '문 앞 80cm를 확보할 수 있는 벽을 선택하세요.';
  }
  return '';
}
