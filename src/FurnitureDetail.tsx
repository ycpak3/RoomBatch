/** 도면 기호는 실제 가구 외곽 안에 그린다. 등받이·베개·책등으로 가구가 향한 방향을 읽을 수 있다. */
import type { Furniture } from './domain/types';

export default function FurnitureDetail({
  item: f,
  label = true,
}: {
  item: Furniture;
  label?: boolean;
}) {
  const w = f.width,
    d = f.depth;
  const ink = '#485660',
    paper = '#fffaf0';
  const seam = { fill: 'none', stroke: ink, strokeWidth: 0.013, opacity: 0.62 };
  const angle = ((f.rotation % 360) + 360) % 360;
  return (
    <g
      pointerEvents="none"
      transform={'translate(' + f.x + ' ' + f.y + ') rotate(' + f.rotation + ')'}
    >
      {f.kind === 'bed' && (
        <>
          <rect
            x={-w * 0.39}
            y={-d * 0.43}
            width={w * 0.78}
            height={d * 0.19}
            rx={Math.min(w, d) * 0.06}
            fill={paper}
            fillOpacity=".83"
          />
          <path
            d={
              'M ' +
              -w * 0.48 +
              ' ' +
              -d * 0.19 +
              ' H ' +
              w * 0.48 +
              ' M ' +
              -w * 0.48 +
              ' ' +
              -d * 0.14 +
              ' H ' +
              w * 0.48
            }
            {...seam}
          />
        </>
      )}
      {f.kind === 'desk' && (
        <g {...seam}>
          <rect
            x={-w * 0.3}
            y={-d * 0.38}
            width={w * 0.58}
            height={d * 0.2}
            rx=".025"
            fill={paper}
          />
          <path d={'M ' + -w * 0.14 + ' ' + -d * 0.15 + ' H ' + w * 0.14} />
        </g>
      )}
      {f.kind === 'shelf' && (
        <g {...seam}>
          <path d={'M ' + -w * 0.47 + ' ' + -d * 0.12 + ' H ' + w * 0.47} />
          {Array.from({ length: 9 }, (_, i) => (
            <path
              key={i}
              d={'M ' + w * (-0.42 + i * 0.1) + ' ' + -d * 0.43 + ' v ' + d * 0.31}
            />
          ))}
        </g>
      )}
      {f.kind === 'wardrobe' && (
        <g {...seam}>
          <path d={'M 0 ' + -d * 0.47 + ' V ' + d * 0.47} />
          {[-1, 1].map((k) => (
            <path key={k} d={'M ' + k * w * 0.065 + ' ' + d * 0.25 + ' v ' + d * 0.12} />
          ))}
        </g>
      )}
      {f.kind === 'table' && f.asset !== 'tableCoffee' && (
        <g {...seam} fill={paper}>
          {[-1, 1].map((k) => (
            <circle
              key={k}
              cx={k * w * 0.28}
              cy={k * d * 0.22}
              r={Math.min(d * 0.13, w * 0.08)}
            />
          ))}
        </g>
      )}
      {f.kind === 'sofa' && (
        <rect
          x={-w * 0.43}
          y={-d * 0.31}
          width={w * 0.86}
          height={d * 0.65}
          rx={Math.min(w, d) * 0.1}
          {...seam}
        />
      )}
      {label && (
        <text
          transform={angle > 90 && angle <= 270 ? 'rotate(180)' : undefined}
          fontSize={Math.min(0.14, (w * 1.58) / Math.max(2, f.name.length))}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#243f4b"
          paintOrder="stroke"
          stroke={f.color}
          strokeWidth=".025"
        >
          {f.name}
        </text>
      )}
    </g>
  );
}
