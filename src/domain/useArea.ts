/** 가구의 회전 방향을 따라 앞쪽 사용 면적을 계산한다. */
import type {Furniture} from './types';
export function useArea(item: Furniture): Furniture {
  const depth = item.kind === 'desk' ? 0.8 : 0.6;
  const offset = (item.depth + depth) / 2;
  const angle = (item.rotation * Math.PI) / 180;
  return {
    ...item,
    x: item.x - Math.sin(angle) * offset,
    y: item.y + Math.cos(angle) * offset,
    width: Math.min(item.width, 0.65),
    depth,
  };
}

