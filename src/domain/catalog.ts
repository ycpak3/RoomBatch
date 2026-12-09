/** 설치된 가구 모델을 이름·종류·실제 치수와 연결한다. 모든 치수는 m 단위다. */
import data from './catalog.json';
import { createFurniture, type Furniture, type FurnitureKind } from './types';

type Entry = {
  id: string;
  name: string;
  kind: FurnitureKind;
  width: number;
  depth: number;
  height: number;
};
export const catalog = data as Entry[];

export function makeItem(id: string): Furniture {
  const item = catalog.find((entry) => entry.id === id);
  if (!item) throw new Error('등록되지 않은 가구입니다.');
  const { kind, name, width, depth, height } = item;
  return { ...createFurniture(kind), name, width, depth, height, asset: id };
}
