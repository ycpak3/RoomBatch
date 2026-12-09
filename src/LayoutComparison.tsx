import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { Project } from './domain';
import { conditionsOf, furnitureCorners } from './domain';
import type { RankedCandidate } from './domain/comparison';
import ClearZoneOverlay from './ClearZoneOverlay';
import { OpeningsOverlay } from './OpeningsPanel';
import { frontArea, frontAvailability } from './domain/comparison';

type Props = {
  base: Project;
  candidate: RankedCandidate;
  rank: number;
  onClose: () => void;
  onApply: () => void;
};

/** 원본·후보 평면도, 위치 변경과 수치 차이를 함께 표시하는 비교 대화상자 */
export default function LayoutComparison({ base, candidate, rank, onClose, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  const points = base.room.points;
  const frontStates = [frontAvailability(base), frontAvailability(candidate.project)];
  const minX = Math.min(...points.map((point) => point.x)) - 0.8;
  const minY = Math.min(...points.map((point) => point.y)) - 0.8;
  const width = Math.max(...points.map((point) => point.x)) - minX + 0.8;
  const height = Math.max(...points.map((point) => point.y)) - minY + 0.8;
  const changed = new Set(
    candidate.metrics.changes.filter((item) => item.changed).map((item) => item.id),
  );
  const pointString = (items: { x: number; y: number }[]) =>
    items.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <dialog
      ref={dialog}
      className="comparison-dialog"
      aria-labelledby="comparison-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="comparison-header">
        <div>
          <span className="eyebrow">LAYOUT COMPARISON</span>
          <h2 id="comparison-title">원본과 후보 {rank} 비교</h2>
        </div>
        <button aria-label="비교 닫기" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="comparison-metrics">
        <span>
          총 이동 거리 <strong>{candidate.metrics.totalDistance.toFixed(2)} m</strong>
        </span>
        <span>
          변경 가구 <strong>{candidate.metrics.changedCount}개</strong>
        </span>
        <span>
          앞 여유 확보{' '}
          <strong>
            {frontStates[0].filter(Boolean).length} → {candidate.metrics.usableFronts}개
          </strong>
        </span>
      </div>
      <div className="comparison-plans">
        {[base, candidate.project].map((project, index) => (
          <figure key={index}>
            <figcaption>{index === 0 ? '원본 배치' : '후보 배치'}</figcaption>
            <svg
              viewBox={`${minX} ${minY} ${width} ${height}`}
              aria-label={index === 0 ? '원본 평면도' : '후보 평면도'}
            >
              <defs>
                <marker
                  id={'move-arrow-' + index}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#176e64" />
                </marker>
              </defs>
              <polygon
                points={pointString(points)}
                fill="#faf7ef"
                stroke="#526975"
                strokeWidth=".06"
              />
              {project.furniture.map((item, i) => (
                <polygon
                  key={'front-' + item.id}
                  points={pointString(furnitureCorners(frontArea(item)))}
                  fill={frontStates[index][i] ? '#4b9e73' : '#e29b52'}
                  fillOpacity=".2"
                  strokeWidth=".015"
                  stroke="#758878"
                />
              ))}
              <OpeningsOverlay room={project.room} />
              <ClearZoneOverlay zones={conditionsOf(project).clearZones} />
              {index === 1 &&
                candidate.metrics.changes
                  .filter((item) => item.changed)
                  .map((item) => (
                    <polygon
                      key={'before-' + item.id}
                      points={pointString(furnitureCorners(item.before))}
                      fill="none"
                      stroke="#81909a"
                      strokeWidth=".025"
                      strokeDasharray=".08 .05"
                    />
                  ))}
              {project.furniture.map((item) => (
                <g key={item.id}>
                  <polygon
                    points={pointString(furnitureCorners(item))}
                    fill={item.color}
                    fillOpacity=".72"
                    stroke={changed.has(item.id) ? '#176e64' : '#81909a'}
                    strokeWidth={changed.has(item.id) ? 0.045 : 0.018}
                  />
                  <text
                    x={item.x}
                    y={item.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize=".14"
                    fill="#243f4b"
                  >
                    {item.name}
                  </text>
                </g>
              ))}
              {index === 1 &&
                candidate.metrics.changes
                  .filter((item) => item.distance > 0.01)
                  .map((item) => (
                    <line
                      key={'move-' + item.id}
                      x1={item.before.x}
                      y1={item.before.y}
                      x2={item.after.x}
                      y2={item.after.y}
                      stroke="#176e64"
                      strokeWidth=".025"
                      markerEnd="url(#move-arrow-1)"
                    />
                  ))}
            </svg>
          </figure>
        ))}
      </div>
      <p className="comparison-caption">
        반투명 영역: 가구 앞 60cm · 초록: 여유 확보 · 주황: 벽/가구에 막힘 · 점선: 이전 위치
      </p>
      <div className="comparison-table-wrap">
        <table className="comparison-table">
          <caption>가구별 변경 내용</caption>
          <thead>
            <tr>
              <th>가구</th>
              <th>원본 위치 (m)</th>
              <th>후보 위치 (m)</th>
              <th>이동 거리</th>
              <th>방향 변경</th>
            </tr>
          </thead>
          <tbody>
            {candidate.metrics.changes.map((item) => (
              <tr key={item.id} className={item.changed ? 'changed-row' : ''}>
                <th>
                  {item.name}
                  {!item.changed && <small>유지</small>}
                </th>
                <td>
                  {item.before.x.toFixed(2)}, {item.before.y.toFixed(2)}
                </td>
                <td>
                  {item.after.x.toFixed(2)}, {item.after.y.toFixed(2)}
                </td>
                <td>{item.distance.toFixed(2)} m</td>
                <td>
                  {item.before.rotation}° → {item.after.rotation}°
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fine-print">
        이동 거리는 가구 중심 사이의 직선 거리입니다. 실제 운반 경로나 최적 배치를 의미하지
        않습니다.
      </p>
      <div className="comparison-actions">
        <button onClick={onClose}>돌아가기</button>
        <button className="primary" data-testid="applyComparedCandidate" onClick={onApply}>
          이 배치 적용
        </button>
      </div>
    </dialog>
  );
}
