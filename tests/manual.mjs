/** 외부 테스트 프레임워크 없는 핵심 기하·탐색·저장 회귀 검사 */
import assert from 'node:assert/strict';

// 각 도메인 모듈을 JSON 카탈로그와 묶어 브라우저 없이 검증한다.
import { build } from 'esbuild';
const load = async (name) => {
  const bundle = await build({entryPoints: ['src/domain/' + name + '.ts'], bundle: true, write: false, platform: 'node', format: 'esm'});
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
};
const { emptyProject, defaultProject, createFurniture, FURNITURE_LIMITS } = await load('types');
const { furnitureInsideRoom, furnitureOverlap, validatePolygon } = await load('geometry');
const { validateLayout } = await load('conditions');
const { frontArea, frontAvailability, rankCandidates, evaluateLayout } = await load('comparison');
const { searchLayouts } = await load('search');
const { parseProject, serializeProject } = await load('storage');
const checks = [];
const test = (name, run) => {
  run();
  checks.push(name);
  console.log('PASS ' + name);
};
const desk = { ...createFurniture('desk'), id: 'desk', x: 2, y: 2, width: 1, depth: 1 };
const project = () => ({ ...emptyProject(), furniture: [structuredClone(desk)] });

test('접촉 허용과 실제 겹침 구분', () => {
  assert.equal(furnitureOverlap(desk, { ...desk, x: 3 }), false);
  assert.equal(furnitureOverlap(desk, { ...desk, x: 2.9 }), true);
});
test('회전 가구의 충돌 검사', () => {
  assert.equal(furnitureOverlap(desk, { ...desk, x: 3, rotation: 45 }), true);
});
test('오목한 방의 파인 영역 제외', () => {
  assert.equal(
    furnitureInsideRoom({ ...desk, x: 4.2, y: 3.2 }, defaultProject().room.points),
    false,
  );
});
test('교차하는 방 윤곽 거부', () => {
  assert.ok(
    validatePolygon([
      { x: 0, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
      { x: 4, y: 0 },
    ]).length,
  );
});
test('60cm 전면 영역의 크기와 0도 방향', () => {
  const area = frontArea(desk);
  assert.equal(area.depth, 0.6);
  assert.equal(area.width, desk.width);
  assert.equal(area.x, 2);
  assert.equal(area.y, 2.8);
});
test('90도 회전 시 전면 영역의 좌측 이동', () => {
  const area = frontArea({ ...desk, rotation: 90 });
  assert.ok(Math.abs(area.x - 1.2) < 1e-8);
  assert.equal(area.y, 2);
});
test('벽 밖으로 나가는 전면 영역 제외', () => {
  const p = project();
  p.furniture[0].y = 3.2;
  assert.deepEqual(frontAvailability(p), [false]);
});
test('앞 공간을 막는 가구 감지와 경계 접촉 허용', () => {
  const p = project();
  p.furniture.push({ ...desk, id: 'blocker', y: 3.2 });
  assert.equal(frontAvailability(p)[0], false);
  p.furniture[1].y = 3.6;
  assert.equal(frontAvailability(p)[0], true);
});
test('사용 영역 확보와 이동 최소 기준의 서로 다른 순위', () => {
  const base = project();
  base.furniture[0].y = 3.2;
  const near = structuredClone(base);
  near.furniture[0].x += 0.2;
  const open = structuredClone(base);
  open.furniture[0].y = 2;
  assert.equal(rankCandidates(base, [near, open], 'distance')[0].project, near);
  assert.equal(rankCandidates(base, [near, open], 'access')[0].project, open);
});
test('가구 목록이 다른 후보 비교 차단', () => {
  assert.throws(() => evaluateLayout(project(), emptyProject()));
});
test('후보 탐색의 원본 보존·충돌 검사·보관 상한', () => {
  const p = defaultProject(),
    before = JSON.stringify(p);
  const result = searchLayouts(p, [p.furniture[0].id]);
  assert.ok(result.pool.length > 0 && result.pool.length <= 24);
  assert.ok(result.candidates.length <= 3);
  result.pool.forEach((candidate) => assert.equal(validateLayout(candidate).length, 0));
  assert.equal(JSON.stringify(p), before);
  assert.notEqual(result.reason, 'enough');
});
test('가구 2개 탐색과 고정 가구 보존', () => {
  const p = defaultProject();
  const result = searchLayouts(
    p,
    p.furniture.slice(0, 2).map((f) => f.id),
  );
  assert.ok(result.candidates.length);
  result.candidates.forEach((candidate) =>
    assert.deepEqual(candidate.furniture.slice(2), p.furniture.slice(2)),
  );
});
test('가구 3개와 방 전체를 선택해 배치 후보 생성', () => {
  const base = defaultProject();
  for (const count of [3, base.furniture.length]) {
    const ids = base.furniture.slice(0, count).map((f) => f.id);
    const result = searchLayouts(base, ids);
    assert.ok(result.candidates.length, result.message);
    for (const candidate of result.candidates) {
      assert.deepEqual(validateLayout(candidate), []);
      assert.deepEqual(candidate.furniture.map((f) => f.id), base.furniture.map((f) => f.id));
      assert.deepEqual(candidate.furniture.slice(count), base.furniture.slice(count));
    }
  }
});
test('선택 기준에 따른 탐색 결과 정렬', () => {
  const p = defaultProject();
  for (const criterion of ['access', 'distance']) {
    const result = searchLayouts(p, [p.furniture[0].id], { criterion });
    assert.deepEqual(
      result.candidates,
      rankCandidates(p, result.pool, criterion)
        .slice(0, 3)
        .map((entry) => entry.project),
    );
  }
});
test('탐색 횟수 제한과 잘못된 대상 거부', () => {
  const p = defaultProject();
  assert.equal(searchLayouts(p, [p.furniture[0].id], { maxAttempts: 0 }).reason, 'limit');
  assert.equal(searchLayouts(p, []).status, 'invalid');
  assert.equal(searchLayouts(p, ['missing']).status, 'invalid');
});
test('가구 개수 제한의 저장·탐색 일치', () => {
  const p = project();
  p.furniture = Array.from({ length: FURNITURE_LIMITS.count + 1 }, (_, i) => ({
    ...desk,
    id: String(i),
  }));
  assert.throws(() => serializeProject(p));
  assert.equal(searchLayouts(p, ['0']).status, 'invalid');
});
test('평면도 축척과 문·창문 저장 복원', () => {
  const p = project();
  p.blueprint = {dataUrl:'data:image/png;base64,aGVsbG8=',width:100,height:80,metersPerPixel:0.02,origin:{x:0,y:0},opacity:0.6};
  p.room.openings = [{ kind:'door',wall:0,at:0.5,width:0.9 },{ kind:'window',wall:2,at:0.4,width:1.2 }];
  const restored = parseProject(serializeProject(p));
  assert.deepEqual(restored.blueprint,p.blueprint);
  assert.deepEqual(restored.room.openings,p.room.openings);
  delete p.blueprint;
  assert.equal(parseProject(serializeProject(p)).blueprint,undefined);
});
test('출입문 앞을 침범하는 책상의 위치를 교정한 후보만 제공', () => {
  const p = project();
  p.furniture[0].x=3; p.furniture[0].y=0.55;
  p.room.openings=[{kind:'door',wall:0,at:0.5,width:0.9}];
  assert.ok(validateLayout(p).some(issue=>issue.kind==='clearance'));
  const result = searchLayouts(p,[p.furniture[0].id]);
  assert.ok(result.candidates.length);
  for(const candidate of result.candidates) assert.deepEqual(validateLayout(candidate),[]);
});
test('영역·회전 조건 저장과 복원', () => {
  const p = project();
  p.conditions = {
    clearZones: [{ id: 'zone', name: '여유', x: 0, y: 0, width: 0.5, depth: 0.5 }],
    rotations: { desk: [0, 90] },
  };
  assert.equal(serializeProject(parseProject(serializeProject(p))), serializeProject(p));
});
console.log(`TOTAL ${checks.length} tests passed`);
