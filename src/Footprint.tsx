/** 저장한 도면과 적용 전 수정안의 가구·문·창문을 같은 축척으로 보여준다. */
import { furnitureCorners, type Project } from './domain';
import ClearZoneOverlay from './ClearZoneOverlay';
import FurnitureDetail from './FurnitureDetail';
import { OpeningsOverlay } from './OpeningsPanel';
export default function Footprint({ p }: { p: Project }) {
  const xs = p.room.points.map((v) => v.x),
    ys = p.room.points.map((v) => v.y);
  const points = (pts: typeof p.room.points) => pts.map((v) => v.x + ',' + v.y).join(' ');
  return (
    <svg
      className="saved-plan"
      aria-label={p.name + ' 평면도'}
      viewBox={[
        Math.min(...xs) - 0.4,
        Math.min(...ys) - 0.4,
        Math.max(...xs) - Math.min(...xs) + 0.8,
        Math.max(...ys) - Math.min(...ys) + 0.8,
      ].join(' ')}
    >
      <polygon
        points={points(p.room.points)}
        fill="#f8f5ec"
        stroke="#776c5d"
        strokeWidth=".07"
      />
      <ClearZoneOverlay zones={p.conditions?.clearZones ?? []} />
      <OpeningsOverlay room={p.room} />
      {p.furniture.map((f) => (
        <g key={f.id}>
          <polygon
            points={points(furnitureCorners(f))}
            fill={f.color}
            stroke="#645f55"
            strokeWidth=".035"
          />
          <FurnitureDetail item={f} />
        </g>
      ))}
    </svg>
  );
}
