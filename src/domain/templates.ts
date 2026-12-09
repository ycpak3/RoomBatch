/** 보관소의 예시 세 개를 미터 좌표로 정의한다. 열 때마다 새 ID를 부여해 독립된 사본으로 편집한다. */
import { emptyProject } from './types';
import { makeItem } from './catalog';

type Placement = [model: string, x: number, y: number, angle?: number];
type Template = {
  id: string;
  name: string;
  size: [number, number];
  items: Placement[];
};
export const templates: Template[] = [
  {
    id: 'studio',
    name: '하루를 보내는 원룸',
    size: [5, 4],
    items: [
      ['bedSingle', 0.65, 1.2],
      ['desk', 3.6, 0.55],
      ['chairDesk', 3.6, 1.48],
      ['bookcaseClosedDoors', 4.5, 3.2, 270],
      ['pottedPlant', 0.5, 3.5],
    ],
  },
  {
    id: 'study',
    name: '집중하는 공부방',
    size: [5, 4],
    items: [
      ['desk', 1.15, 0.6],
      ['bookcaseOpen', 2.7, 0.5],
      ['bedSingle', 4.25, 2.7],
      ['pottedPlant', 0.45, 3.5],
    ],
  },
  {
    id: 'living',
    name: '함께 쉬는 거실',
    size: [6, 4.5],
    items: [
      ['loungeSofaLong', 3.8, 0.75],
      ['tableCoffee', 3.85, 2.1],
      ['loungeChairRelax', 4.9, 3.45, 180],
      ['lampRoundFloor', 0.55, 0.55],
      ['table', 1.25, 3.4],
    ],
  },
];
export function fromTemplate(t: Template) {
  const p = emptyProject();
  const [w, d] = t.size;
  p.name = t.name;
  p.room.points = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ];
  p.room.openings = [
    { kind: 'door', wall: 2, at: 0.5, width: 0.9 },
    { kind: 'window', wall: 0, at: 0.55, width: 1.2 },
  ];
  p.furniture = t.items.map(([id, x, y, rotation = 0]) => ({
    ...makeItem(id),
    x,
    y,
    rotation,
  }));
  return p;
}
