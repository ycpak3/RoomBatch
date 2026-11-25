import type { ClearZone } from './domain';

// 평면 편집 화면과 후보 썸네일에서 공유하는 비움 영역 표시
export default function ClearZoneOverlay({ zones }: { zones: ClearZone[] }) {
  return (
    <g pointerEvents="none">
      {zones.map((zone) => (
        <g key={zone.id}>
          <rect
            x={zone.x}
            y={zone.y}
            width={zone.width}
            height={zone.depth}
            fill="#e8a23a33"
            stroke="#bc781e"
            strokeWidth=".025"
            strokeDasharray=".1 .06"
          />
          <text
            x={zone.x + 0.06}
            y={zone.y + 0.16}
            textAnchor="start"
            fontSize=".13"
            fill="#885516"
            paintOrder="stroke"
            stroke="white"
            strokeWidth=".025"
          >
            {zone.name}
          </text>
        </g>
      ))}
    </g>
  );
}
