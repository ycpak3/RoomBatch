import { useMemo, useState } from 'react';
import { rankCandidates, frontAvailability } from './domain/comparison';
import type { ComparisonCriterion, RankedCandidate } from './domain/comparison';
import LayoutComparison from './LayoutComparison';
import { Check, Layers, Plus, Trash2 } from 'lucide-react';
import { conditionsOf, conditionErrors, furnitureCorners, allowedRotations } from './domain';
import type { Project, LayoutConditions, Vec2 } from './domain';
import type { SearchResult } from './domain/search';
import ClearZoneOverlay from './ClearZoneOverlay';

type Props = {
  project: Project;
  criterion: ComparisonCriterion;
  onCriterion: (value: ComparisonCriterion) => void;
  busy: boolean;
  error: string;
  moveIds: string[];
  onTargets: (ids: string[]) => void;
  onConditions: (conditions: LayoutConditions) => void;
  drawing: boolean;
  onDrawZone: () => void;
  onSearch: () => void;
  onCancel: () => void;
  onApply: (candidate: Project) => void;
  result: SearchResult | null;
  expired: boolean;
  bounds: { x: number; y: number; w: number; h: number };
};

// 이동 가구 선택·배치 조건 편집·후보 결과의 독립 패널
export default function CandidatePanel(props: Props) {
  const { project, moveIds, onTargets, onConditions, onSearch, onApply, result, bounds } = props;
  const criterion = props.criterion;
  const [comparison, setComparison] = useState<{
    result: SearchResult;
    entry: RankedCandidate;
    rank: number;
  } | null>(null);
  const ranked = useMemo(
    () => (result ? rankCandidates(project, result.candidates, criterion) : []),
    [project, result, criterion],
  );
  const conditions = conditionsOf(project);
  const errors = conditionErrors(project);
  const frontStates = frontAvailability(project);
  const blocked = project.furniture
    .filter((_, index) => !frontStates[index])
    .map((item) => item.name);
  const anglesFor = (id: string) => allowedRotations(project, id);
  const pointsString = (points: Vec2[]) => points.map((p) => `${p.x},${p.y}`).join(' ');
  const changeConditions = (change: (next: LayoutConditions) => void) => {
    const next = structuredClone(conditions);
    change(next);
    onConditions(next);
  };

  return (
    <section className="candidate-search">
      <div className="eyebrow">LAYOUT SEARCH</div>
      <h2>배치 후보 찾기</h2>
      <p className="muted">
        옮겨볼 가구를 선택하세요.
        <br />
        나머지 가구는 그대로 유지합니다.
      </p>
      {!!blocked.length && <p className="fine-print">앞 여유 부족: {blocked.join(', ')}</p>}
      <button
        className="wide"
        disabled={!project.furniture.length}
        onClick={() =>
          onTargets(
            moveIds.length === project.furniture.length ? [] : project.furniture.map((f) => f.id),
          )
        }
      >
        {moveIds.length === project.furniture.length ? '전체 선택 해제' : '가구 전체 선택'}
      </button>
      <p className="fine-print">
        이동 대상 {moveIds.length}개 / 전체 {project.furniture.length}개
      </p>
      <div className="search-targets">
        {project.furniture.map((f) => (
          <div className="target-row" key={f.id}>
            <label className={moveIds.includes(f.id) ? 'checked' : ''}>
              <input
                type="checkbox"
                checked={moveIds.includes(f.id)}
                onChange={(e) =>
                  onTargets(
                    e.target.checked ? [...moveIds, f.id] : moveIds.filter((id) => id !== f.id),
                  )
                }
              />
              <i style={{ background: f.color }} />
              <span>{f.name}</span>
            </label>
            {moveIds.includes(f.id) && (
              <label className="rotation-condition">
                허용 회전
                <select
                  aria-label={f.name + ' 허용 회전'}
                  value={JSON.stringify(anglesFor(f.id))}
                  onChange={(e) =>
                    changeConditions((c) => {
                      c.rotations = {
                        ...c.rotations,
                        [f.id]: JSON.parse(e.target.value),
                      };
                    })
                  }
                >
                  <option value="[0,90]">0° / 90°</option>
                  <option value="[0,90,180,270]">90° 단위</option>
                  <option value={JSON.stringify([f.rotation])}>현재 각도만 ({f.rotation}°)</option>
                  {anglesFor(f.id) &&
                    !['[0,90]', '[0,90,180,270]', JSON.stringify([f.rotation])].includes(
                      JSON.stringify(anglesFor(f.id)),
                    ) && (
                      <option value={JSON.stringify(anglesFor(f.id))}>
                        저장된 각도: {anglesFor(f.id).join('° / ')}°
                      </option>
                    )}
                </select>
              </label>
            )}
          </div>
        ))}
      </div>
      <div className="condition-box">
        <h3>
          비워둘 영역 <span className="count">{conditions.clearZones.length}</span>
        </h3>
        <p className="muted">화면에서 대각선 두 점을 클릭해 지정하세요.</p>
        <button
          className={'wide ' + (props.drawing ? 'selected' : '')}
          disabled={conditions.clearZones.length >= 12 && !props.drawing}
          onClick={props.onDrawZone}
        >
          <Plus size={16} />
          {props.drawing ? '영역 지정 취소' : '비움 영역 그리기'}
        </button>
        {conditions.clearZones.map((zone, index) => (
          <details className="zone-card" key={zone.id}>
            <summary>
              {zone.name}
              <span className="zone-size">
                {zone.width.toFixed(1)} × {zone.depth.toFixed(1)} m
              </span>
            </summary>
            <div className="field-grid">
              {(
                [
                  ['x', 'X'],
                  ['y', 'Y'],
                  ['width', '너비'],
                  ['depth', '깊이'],
                ] as const
              ).map(([key, label]) => (
                <label className="field" key={key}>
                  {label} (m)
                  <input
                    type="number"
                    step=".1"
                    aria-label={`${zone.name} ${label}`}
                    value={+zone[key].toFixed(3)}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (
                        Number.isFinite(value) &&
                        Math.abs(value) <= 100 &&
                        (key === 'x' || key === 'y' || value >= 0.1)
                      ) {
                        changeConditions((c) => {
                          c.clearZones[index][key] = value;
                        });
                      }
                    }}
                  />
                </label>
              ))}
            </div>
            <button
              className="text-button danger"
              aria-label={zone.name + ' 삭제'}
              onClick={() =>
                changeConditions((c) => {
                  c.clearZones.splice(index, 1);
                })
              }
            >
              <Trash2 size={14} />
              영역 삭제
            </button>
          </details>
        ))}
        <p className="fine-print">조건은 프로젝트와 함께 저장됩니다.</p>
      </div>
      {errors.map((error, i) => (
        <p key={i} className="search-message" role="alert">
          {error}
        </p>
      ))}
      <label className="comparison-sort">
        탐색 기준
        <select
          value={criterion}
          onChange={(event) => {
            props.onCriterion(event.target.value as ComparisonCriterion);
            setComparison(null);
          }}
        >
          <option value="distance">이동 거리 적게</option>
          <option value="access">가구 앞 여유 확보</option>
        </select>
      </label>
      <p className="fine-print">
        가구 앞 60cm가 방 안에 있고 다른 가구와 겹치지 않는 개수로 비교합니다. 동선·안전성 판정은
        아닙니다.
      </p>
      {props.error && <p role="alert">{props.error}</p>}
      <button
        className="primary wide"
        disabled={!props.busy && (!moveIds.length || !!errors.length)}
        onClick={props.busy ? props.onCancel : onSearch}
      >
        <Layers size={17} />
        {props.busy ? '탐색 중단' : '후보 생성'}
      </button>
      <p className="fine-print">
        0.5m 간격 + 벽·가구·영역 경계 위치
        <br />
        지정한 조건을 만족하는 후보 최대 3개
        <br />
        가구가 많으면 탐색 한도 안에서 후보를 찾지 못할 수 있습니다.
      </p>
      {props.expired && (
        <p className="search-message" role="status">
          배치나 조건이 변경되었습니다. 다시 탐색하세요.
        </p>
      )}
      {result && (
        <div>
          <p className="search-message" role="status">
            {result.message}
          </p>
          {ranked.map((entry, i) => (
            <article className="candidate-card" key={i}>
              <div className="candidate-heading">
                <strong>후보 {i + 1}</strong>
                <span>
                  <Check size={13} />
                  검사 통과
                </span>
              </div>
              <svg
                aria-label={'후보 ' + (i + 1) + ' 미리보기'}
                viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
              >
                <polygon
                  points={pointsString(entry.project.room.points)}
                  fill="#f8f4eb"
                  stroke="#435861"
                  strokeWidth=".08"
                />
                <ClearZoneOverlay zones={conditionsOf(entry.project).clearZones} />
                {entry.project.furniture.map((f) => (
                  <polygon
                    key={f.id}
                    points={pointsString(furnitureCorners(f))}
                    fill={f.color}
                    stroke={moveIds.includes(f.id) ? '#147D75' : '#8b969b'}
                    strokeWidth={moveIds.includes(f.id) ? 0.08 : 0.02}
                  />
                ))}
              </svg>
              <div className="candidate-metrics">
                <span>
                  이동 <strong>{entry.metrics.totalDistance.toFixed(2)} m</strong>
                </span>
                <span>
                  변경 <strong>{entry.metrics.changedCount}개</strong>
                </span>
                <span>
                  앞 여유{' '}
                  <strong>
                    {entry.metrics.usableFronts}/{project.furniture.length}개
                  </strong>
                </span>
              </div>
              <button
                className="wide compare-button"
                onClick={() => setComparison({ result, entry, rank: i + 1 })}
              >
                원본과 비교
              </button>
              <button
                className="wide"
                onClick={() => onApply(entry.project)}
              >
                이 배치 적용
              </button>
            </article>
          ))}
          <p className="fine-print">
            수집한 후보 안에서 비교한 순서이며 전체 최적 배치를 보장하지 않습니다.
          </p>
        </div>
      )}
      <p className="fine-print">후보가 없더라도 실제 배치가 불가능하다는 뜻은 아닙니다.</p>
      {comparison && comparison.result === result && (
        <LayoutComparison
          key={comparison.entry.sourceIndex}
          base={project}
          candidate={comparison.entry}
          rank={comparison.rank}
          onClose={() => setComparison(null)}
          onApply={() => {
            onApply(comparison.entry.project);
            setComparison(null);
          }}
        />
      )}
    </section>
  );
}
