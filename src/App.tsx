import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import CandidatePanel from './CandidatePanel';
import ClearZoneOverlay from './ClearZoneOverlay';
import { useLayoutSearch } from './useLayoutSearch';
import { useProject } from './useProject';
import { FURNITURE_LIMITS, FURNITURE_PRESETS } from './domain/types';
import {
  conditionsOf, createFurniture, defaultProject, emptyProject, furnitureCorners,
  furnitureInsideRoom, MAX_PROJECT_BYTES, parseProject, serializeProject,
  validateLayout, validatePolygon, zoneFootprint,
} from './domain';
import type { Furniture, FurnitureKind, Project, Vec2 } from './domain';
import type { ComparisonCriterion } from './domain/comparison';

const Scene3D = lazy(() => import('./Scene3D'));
const storeKey = 'roombatch-to-project-v1';
const furnitureKinds = Object.keys(FURNITURE_PRESETS) as FurnitureKind[];
const tabs = { room: '공간 만들기', furniture: '가구', search: '배치 후보' };
const roomPresets = [['직사각형', emptyProject], ['ㄱ자 공간', defaultProject]] as const;
const dimensions = [['width', '너비'], ['depth', '깊이'], ['height', '높이']] as const;
const sizeLimit = (field: string) =>
  field === 'height' ? FURNITURE_LIMITS.maxHeight : FURNITURE_LIMITS.maxSize;
type Tab = keyof typeof tabs;
type Drawing = 'room' | 'zone' | null;
type Drag = { item: Furniture; start: Vec2; position: Vec2; pointer: number };

function pointsText(points: Vec2[]) {
  return points.map(({ x, y }) => [x, y].join(',')).join(' ');
}

function boundsOf(points: Vec2[]) {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const x = Math.min(...xs) - 1;
  const y = Math.min(...ys) - 1;
  return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 };
}

function meters(value: number) {
  return Math.round(value * 10) / 10;
}

export default function App() {
  const history = useProject();
  const { project } = history;
  const [tab, setTab] = useState<Tab>('room');
  const [in3D, setIn3D] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [targets, setTargets] = useState<string[]>([]);
  const [criterion, setCriterion] = useState<ComparisonCriterion>('access');
  const [drawing, setDrawing] = useState<Drawing>(null);
  const [draft, setDraft] = useState<Vec2[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [status, setStatus] = useState('가구를 끌어 배치하거나 배치 후보를 찾아보세요.');
  const input = useRef<HTMLInputElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const job = useLayoutSearch(project, criterion);
  const result = job.search?.base === project && job.search.criterion === criterion
    ? job.search.result : null;
  const issues = useMemo(() => validateLayout(project), [project]);
  const problemIds = useMemo(() => new Set(issues.flatMap(issue => issue.ids)), [issues]);
  const selection = project.furniture.find(f => f.id === selected);
  const moveIds = targets.filter(id => project.furniture.some(f => f.id === id));
  const room = project.room.points;
  const bounds = useMemo(
    () => boundsOf([...room, ...project.furniture.flatMap(furnitureCorners)]),
    [room, project.furniture],
  );

  function edit(change: (next: Project) => void, message: string) {
    const next = structuredClone(project);
    change(next);
    history.commit(next);
    setStatus(message);
  }

  function startDrawing(mode: Drawing) {
    setDrawing(mode);
    setDraft([]);
    setDrag(null);
    setIn3D(false);
  }

  function travel(action: () => void) {
    startDrawing(null);
    action();
    setStatus('작업 이력을 적용했습니다.');
  }

  function changeTab(next: Tab) {
    startDrawing(null);
    setTab(next);
  }

  function replaceProject(next: Project, message: string, saved: boolean) {
    history.commit(next);
    history.setDirty(!saved);
    setSelected(null);
    setTargets([]);
    changeTab('room');
    setStatus(message);
  }

  function save(toFile: boolean) {
    try {
      const json = serializeProject(project);
      if (toFile) {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = project.name.replace(/[\\/:*?"<>|]/g, '_') + '.roombatch.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        localStorage.setItem(storeKey, json);
      }
      history.setDirty(false);
      setStatus(toFile ? '파일을 내보냈습니다.' : '이 브라우저에 저장했습니다.');
    } catch (error) {
      setStatus('저장 실패: ' + error);
    }
  }

  async function openProject(file?: File) {
    try {
      if (file && file.size > MAX_PROJECT_BYTES) throw new Error('16MB 이하 파일을 선택하세요.');
      const json = file ? await file.text() : localStorage.getItem(storeKey);
      if (!json) return setStatus('이 브라우저에 저장한 프로젝트가 없습니다.');
      replaceProject(parseProject(json), '프로젝트를 열었습니다.', true);
    } catch (error) {
      setStatus('불러오기 실패: ' + error);
    }
  }

  useEffect(() => {
    if (!history.dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [history.dirty]);

  function addFurniture(kind: FurnitureKind) {
    if (project.furniture.length >= FURNITURE_LIMITS.count) return setStatus('가구는 최대 100개입니다.');
    const item = createFurniture(kind);
    item.x = meters(room.reduce((sum, p) => sum + p.x, 0) / room.length);
    item.y = meters(room.reduce((sum, p) => sum + p.y, 0) / room.length);
    edit(next => next.furniture.push(item), item.name + ' 추가');
    setSelected(item.id);
    setIn3D(false);
  }

  function updateItem(patch: Partial<Furniture>) {
    edit(next => {
      const item = next.furniture.find(f => f.id === selected);
      if (item) Object.assign(item, patch);
    }, '가구를 수정했습니다.');
  }

  function removeItem() {
    if (!selected) return;
    edit(next => {
      next.furniture = next.furniture.filter(f => f.id !== selected);
      if (next.conditions) delete next.conditions.rotations[selected];
    }, '가구를 삭제했습니다.');
    setSelected(null);
  }

  // 화면 좌표를 평면도의 미터 좌표로 변환
  function point(event: PointerEvent): Vec2 | undefined {
    const matrix = svg.current?.getScreenCTM();
    if (matrix) return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }

  function finishRoom() {
    const [error] = validatePolygon(draft);
    if (error) return setStatus(error);
    edit(next => { next.room.points = draft; }, '방 윤곽을 적용했습니다.');
    startDrawing(null);
  }

  function markPoint(event: PointerEvent) {
    if (!drawing) return setSelected(null);
    if (event.button !== 0) return;
    const raw = point(event);
    if (!raw) return;
    const p = { x: meters(raw.x), y: meters(raw.y) };
    if (drawing === 'room' || !draft.length) {
      if (draft.length >= 64) return setStatus('방 모서리는 최대 64개입니다.');
      setDraft([...draft, p]);
      return;
    }
    const first = draft[0];
    const zones = conditionsOf(project).clearZones;
    const zone = {
      id: crypto.randomUUID(), name: '비움 영역 ' + (zones.length + 1),
      x: Math.min(first.x, p.x), y: Math.min(first.y, p.y),
      width: meters(Math.abs(first.x - p.x)), depth: meters(Math.abs(first.y - p.y)),
    };
    if (!zone.width || !zone.depth || !furnitureInsideRoom(zoneFootprint(zone), room)) {
      return setStatus('방 안에서 폭과 깊이가 있는 영역을 지정하세요.');
    }
    edit(next => {
      next.conditions = conditionsOf(next);
      next.conditions.clearZones.push(zone);
    }, '비움 영역을 추가했습니다.');
    startDrawing(null);
  }

  function beginDrag(event: PointerEvent, item: Furniture) {
    if (drawing || event.button !== 0) return;
    event.stopPropagation();
    const start = point(event);
    if (!start) return;
    svg.current?.setPointerCapture(event.pointerId);
    setSelected(item.id);
    if (tab === 'room') setTab('furniture');
    setDrag({ item, start, position: item, pointer: event.pointerId });
  }

  // 드래그 중에는 미리보기만 갱신하고, 놓을 때 한 번만 이력에 기록
  function moveDrag(event: PointerEvent, finish: boolean) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const p = point(event);
    if (!p) return;
    const coord = (value: number) => Math.max(-100, Math.min(100, meters(value)));
    const moved = Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 0.02;
    const position = moved ? {
      x: coord(drag.item.x + p.x - drag.start.x),
      y: coord(drag.item.y + p.y - drag.start.y),
    } : { x: drag.item.x, y: drag.item.y };
    if (!finish) return setDrag({ ...drag, position });
    if (position.x !== drag.item.x || position.y !== drag.item.y) updateItem(position);
    setDrag(null);
  }

  function applyCandidate(candidate: Project) {
    if (!result?.candidates.includes(candidate) || validateLayout(candidate).length) {
      return setStatus('배치가 달라졌습니다. 다시 탐색하세요.');
    }
    history.commit(candidate);
    job.clear();
    setStatus('배치 후보를 적용했습니다.');
  }

  return (
    <div className="app">
      <header>
        <strong className="wordmark">RoomBatch</strong>
        <input aria-label="프로젝트 이름" maxLength={100} value={project.name}
          onChange={e => edit(next => { next.name = e.target.value; }, '프로젝트 이름 변경')} />
        <div className="header-actions">
          <button onClick={() => input.current?.click()}>열기</button>
          <button onClick={() => save(false)}>저장</button>
          <button className="primary" onClick={() => save(true)}>파일 내보내기</button>
        </div>
        <input ref={input} type="file" accept=".json,.roombatch" hidden
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) void openProject(file);
            e.target.value = '';
          }} />
      </header>
      <main>
        <aside className="left-panel">
          <nav className="panel-tabs">
            {(Object.keys(tabs) as Tab[]).map(key => (
              <button key={key} aria-pressed={tab === key} onClick={() => changeTab(key)}>
                {tabs[key]}
              </button>
            ))}
          </nav>
          {tab === 'room' && (
            <section>
              <h2>방 윤곽</h2>
              <div className="actions">
                {roomPresets.map(([label, make]) => (
                  <button key={label} onClick={() => {
                    startDrawing(null);
                    edit(next => { next.room.points = make().room.points; }, label + ' 적용');
                  }}>{label}</button>
                ))}
              </div>
              <button className="wide" onClick={() => startDrawing(drawing ? null : 'room')}>
                {drawing === 'room' ? '그리기 취소' : '직접 그리기'}
              </button>
              {drawing === 'room' && (
                <button className="wide primary" disabled={draft.length < 3} onClick={finishRoom}>
                  윤곽 적용 ({draft.length}점)
                </button>
              )}
              <h3>프로젝트</h3>
              <button className="wide" onClick={() => void openProject()}>브라우저 저장본 열기</button>
              <button className="wide" onClick={() => {
                if (!history.dirty || window.confirm('새 프로젝트를 만들까요?')) {
                  replaceProject(emptyProject(), '새 프로젝트를 만들었습니다.', false);
                }
              }}>새 프로젝트</button>
            </section>
          )}
          {tab === 'furniture' && (
            <section>
              <h2>가구 추가</h2>
              <div className="catalog">
                {furnitureKinds.map(kind => (
                  <button key={kind} onClick={() => addFurniture(kind)}>{FURNITURE_PRESETS[kind].name}</button>
                ))}
              </div>
              <h3>가구 편집</h3>
              <select className="wide" aria-label="편집할 가구" value={selection?.id ?? ''}
                onChange={e => setSelected(e.target.value || null)}>
                <option value="">가구 선택</option>
                {project.furniture.map((f, index) => (
                  <option key={f.id} value={f.id}>{index + 1}. {f.name}</option>
                ))}
              </select>
              {selection && (
                <>
                  <div className="field-grid">
                    {dimensions.map(([field, label]) => (
                      <label key={field} className="field">{label} (m)
                        <input key={selection.id + ':' + selection[field]} type="number" step="any"
                          min={FURNITURE_LIMITS.minSize} max={sizeLimit(field)}
                          defaultValue={selection[field]} onBlur={e => {
                            const value = e.currentTarget.valueAsNumber;
                            if (value >= FURNITURE_LIMITS.minSize && value <= sizeLimit(field)) {
                              if (value !== selection[field]) updateItem({ [field]: value });
                            } else e.currentTarget.value = String(selection[field]);
                          }} />
                      </label>
                    ))}
                  </div>
                  <div className="actions">
                    <button onClick={() => updateItem({ rotation: (selection.rotation + 90) % 360 })}>
                      90° 회전
                    </button>
                    <button className="danger" onClick={removeItem}>가구 삭제</button>
                  </div>
                </>
              )}
            </section>
          )}
          {tab === 'search' && (
            <CandidatePanel
              project={project}
              criterion={criterion}
              onCriterion={setCriterion}
              busy={job.busy}
              error={job.error}
              moveIds={moveIds}
              bounds={bounds}
              onTargets={ids => {
                job.clear();
                setTargets(ids);
              }}
              onConditions={conditions => edit(next => {
                next.conditions = conditions;
              }, '배치 조건 변경')}
              drawing={drawing === 'zone'}
              onDrawZone={() => startDrawing(drawing ? null : 'zone')}
              onSearch={() => {
                startDrawing(null);
                job.run(moveIds);
                setStatus('배치 후보 탐색');
              }}
              onCancel={() => {
                job.clear();
                setStatus('탐색을 중단했습니다.');
              }}
              onApply={applyCandidate}
              result={result}
              expired={!!job.search && !result}
            />
          )}
        </aside>
        <div className="workspace">
          <div className="workspace-toolbar">
            <button aria-pressed={!in3D} onClick={() => setIn3D(false)}>평면도</button>
            <button aria-pressed={in3D} onClick={() => { startDrawing(null); setIn3D(true); }}>3D 보기</button>
            <button title="되돌리기" disabled={!history.canUndo} onClick={() => travel(history.undo)}>
              되돌리기
            </button>
            <button title="다시 실행" disabled={!history.canRedo} onClick={() => travel(history.redo)}>
              다시 실행
            </button>
          </div>
          {in3D ? (
            <Suspense fallback={<p role="status">3D 불러오는 중…</p>}>
              <Scene3D project={project} selected={selected} issues={problemIds} onSelect={setSelected} />
            </Suspense>
          ) : (
            <div className="plan-wrap">
              <svg
                ref={svg}
                aria-label="가구 배치 평면도"
                viewBox={[bounds.x, bounds.y, bounds.w, bounds.h].join(' ')}
                onPointerDown={markPoint} onPointerMove={e => moveDrag(e, false)}
                onPointerUp={e => moveDrag(e, true)} onPointerCancel={() => setDrag(null)}>
                <defs>
                  <pattern id="floor-grid" width=".5" height=".5" patternUnits="userSpaceOnUse">
                    <rect width=".5" height=".5" fill="#faf6ed" />
                    <path d="M .5 0 H 0 V .5" fill="none" stroke="#d8d5ca" strokeWidth=".012" />
                  </pattern>
                </defs>
                <polygon points={pointsText(room)} fill="url(#floor-grid)" stroke="#425961" strokeWidth=".065" />
                <ClearZoneOverlay zones={conditionsOf(project).clearZones} />
                {project.furniture.map(f => {
                  const pos = drag?.item.id === f.id ? drag.position : f;
                  const outline = problemIds.has(f.id) ? '#be4d34' : f.id === selected ? '#08695d' : '#54666a';
                  return (
                    <g key={f.id} transform={'translate(' + pos.x + ' ' + pos.y + ') rotate(' + f.rotation + ')'}
                      onPointerDown={e => beginDrag(e, f)}>
                      <rect x={-f.width / 2} y={-f.depth / 2} width={f.width} height={f.depth}
                        fill={f.color} stroke={outline} strokeWidth={f.id === selected ? '.065' : '.035'} />
                      <path d={'M ' + -f.width/2 + ' ' + f.depth/2 + ' h ' + f.width}
                        stroke={outline} strokeWidth=".075" />
                      <text textAnchor="middle" dominantBaseline="central" fontSize=".16">{f.name}</text>
                    </g>
                  );
                })}
                {draft.length > 0 && (
                  <g pointerEvents="none">
                    <polyline points={pointsText(draft)} fill="none" stroke="#19776b" strokeWidth=".04" />
                    {draft.map((p,i) => <circle key={i} cx={p.x} cy={p.y} r=".06" fill="#19776b" />)}
                  </g>
                )}
              </svg>
              <div className="canvas-hint">
                {drawing === 'room' ? '모서리를 차례로 누른 뒤 윤곽 적용' :
                  drawing === 'zone' ? '비워둘 영역의 대각선 두 점 선택' : '격자 한 칸 0.5m · 가구를 끌어 이동'}
              </div>
            </div>
          )}
          <div className="status-bar" role="status">{status}</div>
          {issues.length > 0 && (
            <details className="issues"><summary>배치 문제 {issues.length}건</summary>
              <ul>{issues.map((issue,i) => <li key={i}>{issue.message}</li>)}</ul>
            </details>
          )}
        </div>
      </main>
    </div>
  );
}
