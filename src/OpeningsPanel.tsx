/** 벽을 선택해 문과 창문을 배치한다. 도면이 달라져도 벽 길이에 비례한 위치를 유지한다. */
import { useState } from 'react';
import type { Room, Opening } from './domain/types';
import { openingError, openingFrame, doorSpaces } from './domain/openings';
import { furnitureCorners } from './domain/geometry';

export function OpeningsOverlay({ room }: { room: Room }) {
  return (
    <g pointerEvents="none">
      {doorSpaces(room).map((d) => (
        <polygon
          key={d.id}
          points={furnitureCorners(d)
            .map((p) => p.x + ',' + p.y)
            .join(' ')}
          fill="#88b89a44"
          stroke="#41865c"
          strokeDasharray=".08 .06"
          strokeWidth=".018"
        />
      ))}
      {(room.openings ?? []).map((o) => {
        const f = openingFrame(room, o);
        return (
          <g key={o.kind} transform={`translate(${f.x} ${f.y}) rotate(${f.rotation})`}>
            <line
              x1={-o.width / 2}
              x2={o.width / 2}
              stroke={o.kind === 'door' ? '#51845e' : '#3192b4'}
              strokeWidth=".12"
            />
            <text y="-.13" textAnchor="middle" fontSize=".15" fill="#304961">
              {o.kind === 'door' ? '문' : '창문'}
            </text>
          </g>
        );
      })}
    </g>
  );
}
export default function OpeningsPanel({
  room,
  onChange,
}: {
  room: Room;
  onChange: (v: Opening[]) => void;
}) {
  const [error, setError] = useState('');
  const all = room.openings ?? [];
  function change(kind: Opening['kind'], replacement?: Opening) {
    const next = all.filter((o) => o.kind !== kind);
    if (replacement) next.push(replacement);
    const problem = openingError({ ...room, openings: next });
    setError(problem);
    if (!problem) onChange(next);
  }
  return (
    <section>
      <h2>문과 창문</h2>
      {(['door', 'window'] as const).map((kind) => {
        const label = kind === 'door' ? '출입문' : '창문';
        const current = all.find((o) => o.kind === kind);
        if (!current)
          return (
            <button
              key={kind}
              onClick={() => {
                const w = kind === 'door' ? 0.9 : 1.2;
                const options = room.points.flatMap((_, wall) =>
                  [0.5, 0.25, 0.75].map((at) => ({ kind, wall, at, width: w })),
                );
                const next = options.find(
                  (o) => !openingError({ ...room, openings: [...all, o] }),
                );
                if (next) change(kind, next);
                else setError('문·창문을 놓을 수 있는 벽이 없습니다.');
              }}
            >
              {label} 추가
            </button>
          );
        return (
          <div className="opening-control" key={kind}>
            <b>{label}</b>
            <select
              aria-label={label + ' 벽'}
              value={current.wall}
              onChange={(e) =>
                change(kind, { ...current, wall: Number(e.target.value), at: 0.5 })
              }
            >
              {room.points.map((p, i) => (
                <option key={i} value={i}>
                  {i + 1}번 벽 ({p.x.toFixed(1)}, {p.y.toFixed(1)})부터
                </option>
              ))}
            </select>
            <label>
              벽을 따라 이동{' '}
              <input
                aria-label={label + ' 위치'}
                type="range"
                min="0"
                max="1"
                step=".01"
                value={current.at}
                onChange={(e) => change(kind, { ...current, at: Number(e.target.value) })}
              />
            </label>
            <button onClick={() => change(kind)}>제거</button>
          </div>
        );
      })}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
    </section>
  );
}
