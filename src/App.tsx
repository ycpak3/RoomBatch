/** RoomBatch 편집 화면과 공통 문서 상태 관리 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair,
  Box,
  Check,
  Download,
  FolderOpen,
  Grid2X2,
  HelpCircle,
  Layers,
  MousePointer2,
  Plus,
  Redo2,
  RotateCw,
  Save,
  ScanLine,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  emptyProject,
  serializeProject,
  parseProject,
  validatePolygon,
  polygonArea,
  furnitureCorners,
} from './domain';
import type { Project, Vec2, Furniture } from './domain';
import OpeningsPanel, { OpeningsOverlay } from './OpeningsPanel';
import { openingError } from './domain/openings';

import { saveSpace } from './domain/library';
import { furnish } from './domain/furnish';
import { catalog, makeItem } from './domain/catalog';

import {
  conditionsOf,
  conditionErrors,
  validateLayout,
  zoneFootprint,
  furnitureInsideRoom,
} from './domain';
import CandidatePanel from './CandidatePanel';
import ClearZoneOverlay from './ClearZoneOverlay';
import FurnitureDetail from './FurnitureDetail';
import { useLayoutSearch } from './useLayoutSearch';
import type { ComparisonCriterion } from './domain/comparison';


// 3D 탭을 처음 열 때만 Three.js와 모델 로더를 내려받는다.
const Scene3D = lazy(() => import('./Scene3D'));

type Tool = 'select' | 'draw' | 'clear';
const clone = <T,>(p: T): T => structuredClone(p);
const rect = [
  { x: 0, y: 0 },
  { x: 6, y: 0 },
  { x: 6, y: 5 },
  { x: 0, y: 5 },
];
const lshape = [
  { x: 0, y: 0 },
  { x: 6, y: 0 },
  { x: 6, y: 3 },
  { x: 4, y: 3 },
  { x: 4, y: 5 },
  { x: 0, y: 5 },
];

/** 프로젝트 상태·편집 도구·화면 연결의 중심 컴포넌트 */
type EditorProps = {
  initial: { project: Project; prompt: string; note: string; saved: boolean };
  onNavigate: (view: 'home' | 'library', current: Project, saved: boolean) => void;
};
export default function App({ initial, onNavigate }: EditorProps) {
  const [catalogQuery, setCatalogQuery] = useState('');
  // 문서 데이터와 화면 조작 상태의 분리
  const [project, setProject] = useState<Project>(() => ({
    ...initial.project,
    prompt: initial.prompt,
  }));
  const lastPrompt = project.prompt ?? '';
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [tool, setTool] = useState<Tool>('select');
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState(initial.note);
  const [dirty, setDirty] = useState(!initial.saved);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [draft, setDraft] = useState<Vec2[]>([]);
  const [showHelp, setShowHelp] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [snap, setSnap] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Vec2>({ x: 0, y: 0 });
  const [activeTab, setActiveTab] = useState<'room' | 'furniture' | 'candidates'>('room');
  const [zoneEnd, setZoneEnd] = useState<Vec2 | null>(null);
  const [lockedView, setLockedView] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const [criterion, setCriterion] = useState<ComparisonCriterion>('access');
  const {
    search,
    busy,
    error: searchError,
    run,
    clear: clearSearch,
  } = useLayoutSearch(project, criterion);
  const svg = useRef<SVGSVGElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const drag = useRef<{
    type: 'furniture' | 'vertex' | 'pan';
    id?: string;
    index?: number;
    start: Vec2;
    original: Project;
    pan: Vec2;
  } | null>(null);
  const current = useRef(project);
  current.current = project;

  // 선택 객체와 배치 검사 결과의 파생 상태
  const selection = project.furniture.find((f) => f.id === selected);
  const issues = useMemo(() => validateLayout(project), [project]);
  const issueIds = useMemo(() => new Set(issues.flatMap((i) => i.ids)), [issues]);

  // 방·평면도 크기에 따른 화면 범위 계산
  const bounds = useMemo(() => {
    let p = project.room.points;
    if (project.blueprint) {
      const b = project.blueprint;
      p = [
        ...p,
        b.origin,
        { x: b.origin.x + b.width * b.metersPerPixel, y: b.origin.y + b.height * b.metersPerPixel },
      ];
    }
    const xs = p.map((v) => v.x);
    const ys = p.map((v) => v.y);
    const minX = Math.min(...xs) - 0.8;
    const minY = Math.min(...ys) - 0.8;
    const w = Math.max(...xs) - minX + 0.8;
    const h = Math.max(...ys) - minY + 0.8;
    return { x: minX, y: minY, w: Math.max(w, 2), h: Math.max(h, 2) };
  }, [project.room.points, project.blueprint]);
  const view = lockedView || {
    x: bounds.x + bounds.w / 2 - bounds.w / (2 * zoom) + pan.x,
    y: bounds.y + bounds.h / 2 - bounds.h / (2 * zoom) + pan.y,
    w: bounds.w / zoom,
    h: bounds.h / zoom,
  };

  // 이전 문서 스냅샷을 보관하는 공통 변경 처리
  const commit = (next: Project, message?: string) => {
    past.current.push(clone(current.current));
    if (past.current.length > 60) {
      past.current.shift();
    }
    future.current = [];
    setProject(next);
    setDirty(true);
    setHistoryVersion((v) => v + 1);
    if (message) {
      setStatus(message);
    }
  };

  // 원본 복사 후 변경 및 실행 취소 기록
  const mutate = (fn: (p: Project) => void, message?: string) => {
    const next = clone(current.current);
    fn(next);
    commit(next, message);
  };

  // 도구 전환·취소 시 임시 입력 초기화
  const resetInteraction = () => {
    setZoneEnd(null);
    setTool('select');
    setDraft([]);
    drag.current = null;
    setLockedView(null);
  };

  // 두 개의 스택을 이용한 실행 취소
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) {
      return;
    }
    future.current.push(clone(current.current));
    setProject(prev);
    setDirty(true);
    setHistoryVersion((v) => v + 1);
    resetInteraction();
    setStatus('이전 작업으로 되돌렸습니다.');
  };

  // 취소한 문서 상태의 다시 실행
  const redo = () => {
    const next = future.current.pop();
    if (!next) {
      return;
    }
    past.current.push(clone(current.current));
    setProject(next);
    setDirty(true);
    setHistoryVersion((v) => v + 1);
    resetInteraction();
    setStatus('다시 적용했습니다.');
  };

  // 선택 가구의 단일 속성 편집
  const updateFurniture = (field: keyof Furniture, value: unknown) =>
    mutate((p) => {
      const f = p.furniture.find((x) => x.id === selected);
      if (f) {
        Object.assign(f, { [field]: value });
      }
    });

  // 가구 삭제와 해당 회전 조건의 동시 정리
  const remove = () => {
    if (!selected) {
      return;
    }
    mutate((p) => {
      p.furniture = p.furniture.filter((f) => f.id !== selected);
      if (p.conditions) {
        delete p.conditions.rotations[selected];
      }
    }, '가구를 삭제했습니다.');
    setSelected(null);
  };

  // 브라우저 저장소의 프로젝트·조건 저장
  const localSave = () => {
    try {
      saveSpace(project, lastPrompt);
      setDirty(false);
      setStatus('이 브라우저의 보관소에 저장했습니다.');
    } catch (e) {
      setStatus(`저장하지 못했습니다. 파일로 내보내기를 사용하세요. ${String(e)}`);
    }
  };

  // 공간과 배치 조건의 JSON 파일 내보내기
  const download = () => {
    try {
      const url = URL.createObjectURL(
        new Blob([serializeProject(project)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = project.name.replace(/[\\/:*?"<>|]/g, '_') + '.roombatch.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('프로젝트 파일을 내보냈습니다.');
    } catch (e) {
      setStatus(String(e));
    }
  };

  // 편집 중 문서를 떠날 때 저장 여부를 확인한다.
  function leave(view: 'home' | 'library') {
    if (view === 'library' || !dirty || window.confirm('저장하지 않은 공간입니다. 새 공간을 열까요?'))
      onNavigate(view, project, !dirty);
  }

  // 키보드 단축키와 편집 중 입력 보호
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        localSave();
        return;
      }
      if (e.target instanceof Element && e.target.matches('input,textarea,select')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        localSave();
      } else if (e.key === 'Delete') {
        remove();
      } else if (e.key === 'Escape') {
        if (drag.current) {
          setProject(drag.current.original);
        }
        resetInteraction();
        setStatus('작업을 취소했습니다.');
      } else if (e.key === 'Enter' && tool === 'draw') {
        finishOutline();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // 저장하지 않은 문서의 페이지 이탈 안내
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // 화면 픽셀에서 공간 좌표로의 역변환과 10cm 맞춤
  function point(e: { clientX: number; clientY: number }, snapPoint = false): Vec2 {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) {
      return { x: 0, y: 0 };
    }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return snapPoint && snap
      ? { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }
      : { x: p.x, y: p.y };
  }

  // 다각형 유효성 검사 후 방 윤곽 확정
  function finishOutline() {
    const errors = validatePolygon(draft);
    if (errors.length) {
      setStatus(errors[0]);
      return;
    }
    mutate((p) => {
      p.room.points = draft;
      delete p.room.openings;
    }, '방 윤곽을 적용했습니다. 3D 보기에서 공간을 확인하세요.');
    setDraft([]);
    setTool('select');
    setSelected(null);
  }

  // 기본 치수를 이용한 가구 생성과 선택
  function add(asset: string) {
    if (project.furniture.length >= 100) {
      setStatus('가구는 100개까지 추가할 수 있습니다.');
      return;
    }
    const f = makeItem(asset);
    try {
      const [placed] = furnish(project, [f]);
      mutate((p) => {
        p.furniture.push(placed);
      }, f.name + '을 사용할 자리가 있는 위치에 추가했습니다.');
    } catch {
      // 자동으로 빈 자리를 찾지 못해도 직접 위치와 치수를 조절할 수 있게 둔다.
      const points = project.room.points;
      f.x = points.reduce((sum, point) => sum + point.x, 0) / points.length;
      f.y = points.reduce((sum, point) => sum + point.y, 0) / points.length;
      mutate((p) => { p.furniture.push(f); }, '가구를 임시 위치에 추가했습니다. 드래그하거나 치수를 조정하세요.');
    }
    setSelected(f.id);
    setTool('select');
    setMode('2d');
    setActiveTab('furniture');
  }

  // 외부 프로젝트 검증 후 교체
  async function loadProject(file: File) {
    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error('10MB 이하 프로젝트 파일을 선택하세요.');
      }
      const p = parseProject(await file.text());
      commit(p, '프로젝트를 불러왔습니다.');

      setSelected(null);
      setDirty(false);
      resetInteraction();
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } catch (e) {
      setStatus('파일을 열지 못했습니다. ' + String(e));
    }
  }

  // 드래그 시작 시 원본 문서와 시작 위치 보관
  function beginDrag(
    e: React.PointerEvent,
    type: 'furniture' | 'vertex',
    id?: string,
    index?: number,
  ) {
    if (tool !== 'select') {
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    svg.current?.setPointerCapture(e.pointerId);
    drag.current = { type, id, index, start: point(e), original: clone(project), pan };
    if (type === 'furniture') {
      setSelected(id!);
      setActiveTab('furniture');
    } else {
      setLockedView({ ...view });
      setSelected(null);
      setActiveTab('room');
    }
  }

  // 가구·모서리 이동과 비움 영역 미리보기 갱신
  function pointerMove(e: React.PointerEvent) {
    if (tool === 'clear') {
      setZoneEnd(point(e, true));
    }
    const d = drag.current;
    if (!d) {
      return;
    }
    const p = point(e);
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (d.type === 'pan') {
      setPan((prev) => ({ x: prev.x - dx, y: prev.y - dy }));
      return;
    }
    const next = clone(d.original);
    if (d.type === 'furniture') {
      const f = next.furniture.find((f) => f.id === d.id)!;
      f.x += dx;
      f.y += dy;
      if (snap) {
        f.x = Math.round(f.x * 10) / 10;
        f.y = Math.round(f.y * 10) / 10;
      }
    } else {
      const v = next.room.points[d.index!];
      v.x += dx;
      v.y += dy;
      if (snap) {
        v.x = Math.round(v.x * 10) / 10;
        v.y = Math.round(v.y * 10) / 10;
      }
      if (validatePolygon(next.room.points).length || openingError(next.room)) {
        return;
      }
    }
    setProject(next);
  }

  // 한 번의 드래그를 하나의 실행 취소 단위로 기록
  function pointerUp() {
    const d = drag.current;
    if (!d) {
      return;
    }
    if (d.type !== 'pan' && JSON.stringify(current.current) !== JSON.stringify(d.original)) {
      past.current.push(d.original);
      if (past.current.length > 60) {
        past.current.shift();
      }
      future.current = [];
      setDirty(true);
      setHistoryVersion((v) => v + 1);
      setStatus(d.type === 'vertex' ? '방 윤곽을 수정했습니다.' : '가구 위치를 변경했습니다.');
    }
    drag.current = null;
    setLockedView(null);
  }

  // 선택 도구별 클릭 처리와 비움 영역 생성
  function canvasDown(e: React.PointerEvent<SVGSVGElement>) {
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      svg.current?.setPointerCapture(e.pointerId);
      drag.current = { type: 'pan', start: point(e), original: clone(project), pan };
      return;
    }
    if (e.button !== 0) {
      return;
    }
    const p = point(e, tool === 'draw' || tool === 'clear');
    if (tool === 'clear') {
      if (!draft.length) {
        setDraft([p]);
        setZoneEnd(p);
        return;
      }
      const start = draft[0];
      const zone = {
        id: crypto.randomUUID(),
        name: '비움 영역 ' + (conditionsOf(project).clearZones.length + 1),
        x: Math.min(start.x, p.x),
        y: Math.min(start.y, p.y),
        width: Math.abs(p.x - start.x),
        depth: Math.abs(p.y - start.y),
      };
      if (
        zone.width < 0.1 ||
        zone.depth < 0.1 ||
        !furnitureInsideRoom(zoneFootprint(zone), project.room.points)
      ) {
        setStatus('방 안에서 가로·세로 10cm 이상의 영역을 지정하세요.');
        return;
      }
      mutate((next) => {
        next.conditions = clone(conditionsOf(next));
        next.conditions.clearZones.push(zone);
      }, '비움 영역을 지정했습니다. 영역 안의 가구를 이동 대상으로 선택하세요.');
      resetInteraction();
      return;
    } else if (tool === 'draw') {
      if (draft.length >= 3 && Math.hypot(p.x - draft[0].x, p.y - draft[0].y) < 0.16) {
        finishOutline();
        return;
      }
      setDraft([...draft, p]);
    } else {
      setSelected(null);
      setActiveTab('room');
    }
  }
  const pointsString = (pts: Vec2[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');

  // 삭제된 가구 제외와 이전 탐색 결과의 유효성 판단
  const validMoveIds = moveIds.filter((id) => project.furniture.some((f) => f.id === id));
  const validSearch = search?.base === project && search.criterion === criterion ? search : null;

  // 현재 문서와 선택 가구를 기준으로 후보 탐색 실행
  const runSearch = () => {
    resetInteraction();
    setMode('2d');
    run(validMoveIds);
    setStatus('조건에 맞는 후보를 탐색하고 있습니다.');
  };
  useEffect(() => {
    if (searchError) setStatus(searchError);
    else if (validSearch) setStatus(validSearch.result.message);
  }, [searchError, validSearch]);

  // 오래된 후보 차단과 조건 재검사 후 단일 작업 적용
  const applyCandidate = (candidate: Project) => {
    if (!search || search.base !== current.current || search.criterion !== criterion) {
      clearSearch();
      setStatus('배치가 변경되었습니다. 다시 탐색하세요.');
      return;
    }
    if (conditionErrors(candidate).length || validateLayout(candidate).length) {
      setStatus('후보의 배치 문제를 확인해 주세요.');
      return;
    }
    commit(
      clone(candidate),
      '배치 후보를 적용했습니다. 되돌리기 한 번으로 이전 배치를 복원할 수 있습니다.',
    );
    clearSearch();
    setSelected(null);
  };

  // 상단 문서 작업 · 좌측 편집 패널 · 중앙 화면 · 우측 검사 패널
  return (
    <div className="app">
      <header>
        <button
          className="brand editor-brand"
          aria-label="RoomBatch 홈"
          onClick={() => leave('home')}
        >
          <div className="brand-mark">
            <Layers size={24} />
          </div>
          <div>
            <strong>RoomBatch</strong>
            <span>공간 편집기</span>
          </div>
        </button>
        <div className="project-title">
          <input
            aria-label="프로젝트 이름"
            value={project.name}
            onChange={(e) =>
              mutate((p) => {
                p.name = e.target.value.slice(0, 80);
              })
            }
          />
          {dirty && <span className="dirty-dot" title="저장하지 않은 변경" />}
        </div>
        <div className="header-actions">
          <button onClick={() => leave('library')}>
            <Layers size={16} />
            보관소
          </button>
          <button onClick={() => setShowHelp(true)} title="사용 안내">
            <HelpCircle size={18} />
          </button>
          <button data-testid="importProject" onClick={() => projectInput.current?.click()}>
            <FolderOpen size={17} />
            열기
          </button>
          <button data-testid="save" onClick={localSave}>
            <Save size={17} />
            저장
          </button>
          <button className="primary" data-testid="exportProject" onClick={download}>
            <Download size={17} />
            파일 내보내기
          </button>
        </div>
      </header>
      <input
        ref={projectInput}
        type="file"
        accept=".json,.roombatch"
        data-testid="projectFile"
        hidden
        onChange={(e) => {
          if (e.target.files?.[0]) {
            loadProject(e.target.files[0]);
          }
          e.target.value = '';
        }}
      />
      <main>
        <aside className="left-panel">
          <div className="panel-tabs">
            <button
              className={activeTab === 'room' ? 'active' : ''}
              onClick={() => setActiveTab('room')}
            >
              <ScanLine size={16} />
              공간 만들기
            </button>
            <button
              className={activeTab === 'furniture' ? 'active' : ''}
              onClick={() => setActiveTab('furniture')}
            >
              <Armchair size={17} />
              가구
            </button>
            <button
              data-testid="candidateTab"
              className={activeTab === 'candidates' ? 'active' : ''}
              onClick={() => {
                setActiveTab('candidates');
                setMode('2d');
                resetInteraction();
              }}
            >
              <Layers size={16} />
              배치 후보
            </button>
          </div>
          {activeTab === 'room' ? (
            <>
              <section>
                <div className="step-label">
                  <h2>방 윤곽 그리기</h2>
                </div>
                <p className="muted">
                  모서리를 차례로 클릭합니다. 시작점 클릭 또는 Enter로 마칩니다.
                </p>
                <button
                  className={'wide ' + (tool === 'draw' ? 'selected' : '')}
                  data-testid="draw"
                  onClick={() => {
                    setMode('2d');
                    setTool('draw');
                    setDraft([]);
                    setSelected(null);
                    setStatus(
                      '방의 모서리를 순서대로 클릭하세요. 마지막에는 윤곽 완성을 누르세요.',
                    );
                  }}
                >
                  <Plus size={18} />새 윤곽 그리기
                </button>
                {tool === 'draw' && (
                  <div className="draw-actions">
                    <button
                      className="primary"
                      data-testid="finish"
                      disabled={draft.length < 3}
                      onClick={finishOutline}
                    >
                      윤곽 완성 ({draft.length})
                    </button>
                    <button
                      onClick={() => {
                        resetInteraction();
                        setStatus('윤곽 그리기를 취소했습니다.');
                      }}
                    >
                      취소
                    </button>
                  </div>
                )}
                <div className="preset-row">
                  <button
                    onClick={() =>
                      mutate((p) => {
                        p.room.points = clone(rect);
                        delete p.room.openings;
                      }, '직사각형 공간을 적용했습니다.')
                    }
                  >
                    직사각형
                  </button>
                  <button
                    data-testid="lshape"
                    onClick={() =>
                      mutate((p) => {
                        p.room.points = clone(lshape);
                        delete p.room.openings;
                      }, 'ㄱ자 공간을 적용했습니다.')
                    }
                  >
                    ㄱ자 공간
                  </button>
                </div>
              </section>
              <OpeningsPanel
                room={project.room}
                onChange={(openings) =>
                  mutate((p) => {
                    p.room.openings = openings;
                  }, '문·창문 위치를 변경했습니다.')
                }
              />
              <section className="quiet-section">
                <h3>저장한 작업</h3>
                <button className="wide" onClick={() => leave('library')}>
                  <FolderOpen size={17} />
                  보관소 열기
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    if (
                      dirty &&
                      !window.confirm('저장하지 않은 변경이 있습니다. 새 공간을 만들까요?')
                    ) {
                      return;
                    }
                    commit(emptyProject(), '새 공간을 만들었습니다.');

                    setSelected(null);
                    resetInteraction();
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  새 프로젝트
                </button>
              </section>
            </>
          ) : activeTab === 'furniture' ? (
            <>
              <section>
                <h2>가구 추가</h2>
                <p className="muted">기본 가구를 놓고 실제 치수에 맞게 수정하세요.</p>
                <input
                  type="search"
                  aria-label="가구 찾기"
                  placeholder="가구 이름 검색"
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                />
                <div className="catalog model-catalog">
                  {catalog
                    .filter((f) => f.name.includes(catalogQuery.trim()))
                    .map((f) => (
                      <button
                        key={f.id}
                        onClick={() => add(f.id)}
                        title={f.name + ' 추가'}
                        data-testid={'add-' + f.id}
                      >
                        <img src={'/thumbs/' + f.id + '.png'} alt="" loading="lazy" />
                        <span>{f.name}</span>
                      </button>
                    ))}
                </div>
                {!catalog.some((f) => f.name.includes(catalogQuery.trim())) && (
                  <p>일치하는 가구가 없습니다.</p>
                )}
              </section>
              <section>
                <h3>
                  배치한 가구 <span className="count">{project.furniture.length}</span>
                </h3>
                <div className="object-list">
                  {project.furniture.map((f) => (
                    <button
                      key={f.id}
                      className={selected === f.id ? 'active' : ''}
                      onClick={() => {
                        setSelected(f.id);
                        setTool('select');
                      }}
                    >
                      <i style={{ background: f.color }} />
                      <span>{f.name}</span>
                      {issueIds.has(f.id) && <span className="issue-dot" />}
                    </button>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <CandidatePanel
              project={project}
              criterion={criterion} onCriterion={setCriterion} busy={busy} error={searchError} onCancel={clearSearch}
              moveIds={validMoveIds}
              bounds={bounds}
              onTargets={(ids) => {
                setMoveIds(ids);
                clearSearch();
              }}
              onConditions={(conditions) =>
                mutate((p) => {
                  p.conditions = conditions;
                }, '배치 조건을 변경했습니다.')
              }
              drawing={tool === 'clear'}
              onDrawZone={() => {
                const wasDrawing = tool === 'clear';
                resetInteraction();
                if (!wasDrawing) {
                  setTool('clear');
                  setSelected(null);
                  setMode('2d');
                  setStatus('비워둘 직사각형의 대각선 두 점을 클릭하세요.');
                }
              }}
              onSearch={runSearch}
              onApply={applyCandidate}
              result={validSearch?.result ?? null}
              expired={!!search && !validSearch}
            />
          )}
        </aside>
        <div className="workspace">
          <div className="workspace-toolbar">
            <div className="segmented">
              <button
                data-testid="view2d"
                className={mode === '2d' ? 'active' : ''}
                onClick={() => setMode('2d')}
              >
                <Grid2X2 size={16} />
                평면도
              </button>
              <button
                data-testid="view3d"
                className={mode === '3d' ? 'active' : ''}
                onClick={() => {
                  setMode('3d');
                  resetInteraction();
                }}
              >
                <Box size={17} />
                3D 보기
              </button>
            </div>
            <div className="tool-group">
              <button
                className={tool === 'select' ? 'active' : ''}
                title="선택 도구"
                onClick={() => {
                  resetInteraction();
                }}
              >
                <MousePointer2 size={17} />
              </button>
              <button
                title="되돌리기"
                data-testid="undo"
                disabled={!past.current.length}
                onClick={undo}
              >
                <Undo2 size={17} />
              </button>
              <button
                title="다시 실행"
                data-testid="redo"
                disabled={!future.current.length}
                onClick={redo}
              >
                <Redo2 size={17} />
              </button>
            </div>
            <div className="view-tools">
              <label>
                <input
                  type="checkbox"
                  checked={snap}
                  onChange={(e) => setSnap(e.target.checked)}
                />
                10cm 맞춤
              </label>
              <button
                title="화면에 맞추기"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
              >
                전체 보기
              </button>
            </div>
          </div>
          {mode === '2d' ? (
            <div className={'plan-wrap ' + (tool !== 'select' ? 'drawing' : '')}>
              <svg
                data-testid="planCanvas"
                ref={svg}
                viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
                onPointerDown={canvasDown}
                onPointerMove={pointerMove}
                onPointerUp={pointerUp}
                onPointerCancel={() => {
                  if (drag.current) {
                    setProject(drag.current.original);
                  }
                  drag.current = null;
                  setLockedView(null);
                }}
                onContextMenu={(e) => e.preventDefault()}
                onWheel={(e) =>
                  setZoom((z) => Math.max(0.4, Math.min(4, z * (e.deltaY < 0 ? 1.1 : 0.9))))
                }
              >
                <defs>
                  <pattern id="smallGrid" width=".1" height=".1" patternUnits="userSpaceOnUse">
                    <path
                      d="M .1 0 L 0 0 0 .1"
                      fill="none"
                      stroke="#dce4e5"
                      strokeWidth=".005"
                    />
                  </pattern>
                  <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse">
                    <rect width="1" height="1" fill="url(#smallGrid)" />
                    <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#c4d0d4" strokeWidth=".012" />
                  </pattern>
                </defs>
                {showGrid && (
                  <rect
                    x={view.x}
                    y={view.y}
                    width={view.w}
                    height={view.h}
                    fill="url(#grid)"
                  />
                )}
                {project.blueprint && (
                  <image
                    data-testid="blueprintImage"
                    pointerEvents="none"
                    href={project.blueprint.dataUrl}
                    x={project.blueprint.origin.x}
                    y={project.blueprint.origin.y}
                    width={project.blueprint.width * project.blueprint.metersPerPixel}
                    height={project.blueprint.height * project.blueprint.metersPerPixel}
                    opacity={project.blueprint.opacity}
                  />
                )}
                <polygon
                  points={pointsString(project.room.points)}
                  fill={project.blueprint ? "#e9f2ed55" : "#f8f4eb"}
                  stroke="#435861"
                  strokeWidth={project.room.wallThickness}
                  strokeLinejoin="miter"
                  pointerEvents="none"
                />
                <OpeningsOverlay room={project.room} />
                <ClearZoneOverlay zones={conditionsOf(project).clearZones} />
                {tool === 'clear' && draft[0] && zoneEnd && (
                  <rect
                    pointerEvents="none"
                    x={Math.min(draft[0].x, zoneEnd.x)}
                    y={Math.min(draft[0].y, zoneEnd.y)}
                    width={Math.abs(zoneEnd.x - draft[0].x)}
                    height={Math.abs(zoneEnd.y - draft[0].y)}
                    fill="#e8a23a33"
                    stroke="#bc781e"
                    strokeWidth=".025"
                    strokeDasharray=".1 .06"
                  />
                )}
                {project.room.points.map((p, i) => {
                  const next = project.room.points[(i + 1) % project.room.points.length];
                  const d = Math.hypot(next.x - p.x, next.y - p.y);
                  return (
                    <g key={i} pointerEvents="none">
                      <text
                        x={(p.x + next.x) / 2}
                        y={(p.y + next.y) / 2 - 0.15}
                        textAnchor="middle"
                        fontSize=".16"
                        fill="#526975"
                        paintOrder="stroke"
                        stroke="#ffffff"
                        strokeWidth=".04"
                      >
                        {d.toFixed(2)} m
                      </text>
                    </g>
                  );
                })}
                {project.furniture.map((f) => (
                  <g
                    key={f.id}
                    data-testid={'furniture-' + f.id}
                    onPointerDown={(e) => beginDrag(e, 'furniture', f.id)}
                    style={{ cursor: tool === 'select' ? 'move' : 'crosshair' }}
                  >
                    <polygon
                      points={pointsString(furnitureCorners(f))}
                      fill={issueIds.has(f.id) ? '#f4c3b9' : f.color}
                      fillOpacity=".8"
                      stroke={
                        selected === f.id
                          ? '#167a6f'
                          : issueIds.has(f.id)
                            ? '#c75842'
                            : '#566873'
                      }
                      strokeWidth={selected === f.id ? 0.045 : 0.02}
                    />
                    <FurnitureDetail item={f} />
                  </g>
                ))}
                {!selected &&
                  tool === 'select' &&
                  project.room.points.map((p, i) => (
                    <circle
                      key={i}
                      data-testid={'vertex-' + i}
                      cx={p.x}
                      cy={p.y}
                      r=".075"
                      fill="white"
                      stroke="#187b70"
                      strokeWidth=".025"
                      style={{ cursor: 'move' }}
                      onPointerDown={(e) => beginDrag(e, 'vertex', undefined, i)}
                    />
                  ))}
                {tool === 'draw' && draft.length > 0 && (
                  <g pointerEvents="none">
                    <polyline
                      points={pointsString(draft)}
                      stroke="#167a6f"
                      strokeWidth=".04"
                      fill="#45a59222"
                    />
                    {draft.map((p, i) => (
                      <g key={i}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r=".07"
                          fill={i === 0 ? '#15786f' : 'white'}
                          stroke="#15786f"
                          strokeWidth=".025"
                        />
                        <text x={p.x + 0.1} y={p.y - 0.1} fontSize=".14" fill="#1b655d">
                          {i + 1}
                        </text>
                      </g>
                    ))}
                  </g>
                )}
              </svg>
              <div className="canvas-hint">
                {tool === 'clear'
                  ? '비움 영역의 대각선 두 점 클릭 · Esc 취소'
                  : tool === 'draw'
                    ? '모서리 클릭 · Enter 완성 · Esc 취소'
                    : '드래그 배치 · 모서리 점으로 방 수정 · 휠 확대'}
              </div>
              <div className="canvas-bottom">
                <button
                  onClick={() => setShowGrid(!showGrid)}
                  className={showGrid ? 'active' : ''}
                >
                  <Grid2X2 size={15} />
                  격자
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <span>단위 m</span>
              </div>
            </div>
          ) : (
            <Suspense fallback={<p role="status">3D 화면 준비 중…</p>}>
              <Scene3D
                project={project}
                selected={selected}
                issues={issueIds}
                onSelect={(id) => {
                  setSelected(id);
                  if (id) {
                    setActiveTab('furniture');
                  }
                }}
              />
            </Suspense>
          )}
          <div className={'status-bar ' + (issues.length ? 'has-issues' : '')}>
            <span className="status-dot" />
            {status}
            <span className="save-state">
              {dirty ? '변경 사항 있음' : '저장 상태'}
              <span hidden>{historyVersion}</span>
            </span>
          </div>
        </div>
        <aside className="right-panel">
          {selection ? (
            <>
              <section>
                <div className="section-heading">
                  <h2>선택한 가구</h2>
                  <button title="선택 해제" onClick={() => setSelected(null)}>
                    <X size={17} />
                  </button>
                </div>
                <label className="field">
                  이름
                  <input
                    value={selection.name}
                    onChange={(e) => updateFurniture('name', e.target.value.slice(0, 40))}
                  />
                </label>
                <div className="field-grid">
                  {(
                    [
                      ['width', '너비'],
                      ['depth', '깊이'],
                      ['height', '높이'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="field">
                      {label}
                      <div className="unit-input">
                        <input
                          type="number"
                          min=".1"
                          max="10"
                          step=".05"
                          value={selection[field]}
                          onChange={(e) => {
                            const v = +e.target.value;
                            if (v >= 0.1 && v <= 10) {
                              updateFurniture(field, v);
                            }
                          }}
                        />
                        <span>m</span>
                      </div>
                    </label>
                  ))}
                </div>
                <label className="field">
                  회전
                  <div className="rotation-row">
                    <input
                      data-testid="rotation"
                      type="number"
                      step="15"
                      value={selection.rotation}
                      onChange={(e) => {
                        const v = +e.target.value;
                        if (Number.isFinite(v)) {
                          updateFurniture('rotation', ((v % 360) + 360) % 360);
                        }
                      }}
                    />
                    <button
                      onClick={() =>
                        updateFurniture('rotation', (selection.rotation + 90) % 360)
                      }
                    >
                      <RotateCw size={16} />
                      90°
                    </button>
                  </div>
                </label>
                <details>
                  <summary>정확한 위치</summary>
                  <div className="field-grid">
                    {(['x', 'y'] as const).map((field) => (
                      <label className="field" key={field}>
                        {field.toUpperCase()}
                        <input
                          type="number"
                          step=".1"
                          value={+selection[field].toFixed(3)}
                          onChange={(e) => {
                            const v = +e.target.value;
                            if (Number.isFinite(v) && Math.abs(v) <= 100) {
                              updateFurniture(field, v);
                            }
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </details>
                <button className="danger wide" onClick={remove}>
                  <Trash2 size={16} />
                  가구 삭제
                </button>
              </section>
            </>
          ) : (
            <section>
              <h2>공간 정보</h2>
              <div className="area-number">
                {polygonArea(project.room.points).toFixed(2)}
                <span>m²</span>
              </div>
              <div className="room-stats">
                <span>모서리</span>
                <strong>{project.room.points.length}개</strong>
                <span>배치한 가구</span>
                <strong>{project.furniture.length}개</strong>
              </div>
              <label className="field">
                벽 높이
                <div className="unit-input">
                  <input
                    type="number"
                    min="1"
                    max="6"
                    step=".1"
                    value={project.room.wallHeight}
                    onChange={(e) => {
                      const v = +e.target.value;
                      if (v >= 1 && v <= 6) {
                        mutate((p) => {
                          p.room.wallHeight = v;
                        });
                      }
                    }}
                  />
                  <span>m</span>
                </div>
              </label>
              <p className="muted">가구를 선택하면 크기와 위치를 수정할 수 있습니다.</p>
            </section>
          )}
          <section className="validation">
            <div className="section-heading">
              <h2>배치 확인</h2>
              <span className={'badge ' + (issues.length ? 'warn' : 'good')}>
                {issues.length ? `${issues.length}건` : '문제 없음'}
              </span>
            </div>
            {issues.length ? (
              <>
                <p className="muted">항목을 눌러 해당 가구를 확인하세요.</p>
                {issues.map((issue, i) => (
                  <button
                    className="issue-card"
                    key={i}
                    onClick={() => {
                      setSelected(issue.ids[0]);
                      setActiveTab('furniture');
                    }}
                  >
                    <span className="issue-icon">!</span>
                    <div>
                      <strong>
                        {issue.kind === 'boundary'
                          ? '방 경계 이탈'
                          : issue.kind === 'clearance'
                            ? '비움 영역 침범'
                            : '가구 겹침'}
                      </strong>
                      <p>{issue.message}</p>
                    </div>
                  </button>
                ))}
              </>
            ) : (
              <div className="valid-state">
                <Check size={23} />
                <p>
                  겹침·경계 이탈·
                  <br />
                  비움 영역 침범이 없습니다.
                </p>
              </div>
            )}
            <p className="fine-print">가구의 바닥 외곽을 기준으로 검사합니다.</p>
          </section>
        </aside>
      </main>
      {showHelp && (
        <div className="modal-backdrop">
          <div className="modal">
            <button className="modal-close" onClick={() => setShowHelp(false)}>
              <X />
            </button>
            <div className="eyebrow">ROOMBATCH</div>
            <h1>공간 만들기와 배치 비교</h1>
            <p>방을 만들고 가구를 놓은 뒤, 조건에 맞는 배치 후보를 비교하세요.</p>
            <ol>
              <li>
                <strong>공간</strong> 기본 형태 선택 또는 모서리 클릭으로 방 구성
              </li>
              <li>
                <strong>가구</strong> 추가 후 드래그·회전·치수 편집
              </li>
              <li>
                <strong>배치 후보</strong> 이동 가구와 조건 선택 후 후보 생성·비교
              </li>
              <li>
                <strong>저장</strong> 브라우저 저장 또는 프로젝트 파일 내보내기
              </li>
            </ol>
            <p className="muted">
              Ctrl+Z / Ctrl+Y 되돌리기 · Ctrl+S 저장 · Delete 삭제
              <br />
              윤곽의 선이 교차하면 적용되지 않습니다.
              <br />
              현재 한 개 층의 방 하나를 편집합니다.
            </p>
            <button className="primary" onClick={() => setShowHelp(false)}>
              시작하기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
