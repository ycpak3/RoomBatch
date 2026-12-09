/** 공통 프로젝트 데이터의 3D 렌더링과 가구 선택 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Project } from './domain';
import { openingFrame } from './domain/openings';
import { conditionsOf } from './domain';

// 원본 모델은 한 번만 읽고, 각 가구의 표시용 자원은 따로 복제해 해제할 수 있게 한다.
const assets = new Map<string, Promise<THREE.Group>>();
function loadAsset(id: string) {
  let promise = assets.get(id);
  if (!promise) {
    promise = new GLTFLoader().loadAsync('/models/' + id + '.glb').then((g) => g.scene);
    assets.set(id, promise);
    promise.catch(() => assets.delete(id));
  }
  return promise;
}

// 복제한 메시를 실제 치수에 맞추고 개별 문서의 그래픽 자원으로 관리한다.
function sizedCopy(
  original: THREE.Group,
  w: number,
  h: number,
  d: number,
  id?: string,
  warning = false,
) {
  const mesh = original.clone(true);
  mesh.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry = node.geometry.clone();
    const copy = (material: THREE.Material) => {
      const m = material.clone();
      if (warning && m instanceof THREE.MeshStandardMaterial)
        m.color.lerp(new THREE.Color('#d45b49'), 0.5);
      return m;
    };
    node.material = Array.isArray(node.material)
      ? node.material.map(copy)
      : copy(node.material);
    if (id) node.userData.furnitureId = id;
    node.castShadow = true;
    node.receiveShadow = true;
  });
  const bounds = new THREE.Box3().setFromObject(mesh),
    size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = new THREE.Vector3(w / size.x, h / size.y, d / size.z);
  mesh.scale.multiply(scale);
  mesh.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z).multiply(scale));
  return mesh;
}

export default function Scene3D({
  project,
  selected,
  issues,
  onSelect,
}: {
  project: Project;
  selected: string | null;
  issues: Set<string>;
  onSelect: (id: string | null) => void;
}) {
  const [error, setError] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const roomSignature = useRef('');
  const state = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    content: THREE.Group;
  } | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;

  // WebGL 화면·카메라·조명·시점 조작 초기화
  useEffect(() => {
    if (!host.current) {
      return;
    }
    const root = host.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef2f3');
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setError(true);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    root.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 300);
    camera.position.set(10, 12, 13);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(3, 0, 2.5);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 3;
    controls.maxDistance = 45;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xa2b0b7, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.position.set(4, 14, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    scene.add(sun);
    const grid = new THREE.GridHelper(40, 40, 0xd1dbdf, 0xe1e7ea);
    grid.position.y = -0.07;
    scene.add(grid);
    const content = new THREE.Group();
    scene.add(content);
    state.current = { scene, renderer, camera, controls, content };
    const resize = new ResizeObserver(() => {
      const w = root.clientWidth;
      const h = root.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    resize.observe(root);

    // 프레임별 화면 출력과 마우스 클릭 객체 판정
    let frame = 0;
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(loop);
    };
    loop();
    let down = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
        return;
      }
      const rect = root.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          (-(e.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      const hit = ray
        .intersectObjects(content.children, true)
        .find((h) => h.object.userData.furnitureId);
      select.current(hit?.object.userData.furnitureId || null);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    // 화면 종료 시 그래픽 자원 해제
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      state.current = null;
      roomSignature.current = '';
    };
  }, []);

  // 데이터 변경에 따른 메시 재구성과 기존 자원 해제
  useEffect(() => {
    const s = state.current;
    if (!s) {
      return;
    }
    while (s.content.children.length) {
      const child = s.content.children[0];
      child.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
      s.content.remove(child);
    }

    // 2D의 X·Y 좌표에서 3D의 X·Z 좌표로 변환
    const pts = project.room.points;
    const shape = new THREE.Shape();
    pts.forEach((p, i) => (i ? shape.lineTo(p.x, -p.y) : shape.moveTo(p.x, -p.y)));
    shape.closePath();
    const floor = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshStandardMaterial({
        color: 0xdad3c5,
        side: THREE.DoubleSide,
        roughness: 0.9,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.content.add(floor);
    const box = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: string | number,
      parent: THREE.Group = s.content,
    ) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.78 }),
      );
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    // 입구와 창문 자리를 빼고 벽 구간을 만든 뒤 그 자리에 구조물 모델을 넣는다.
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length],
        length = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = -Math.atan2(b.y - a.y, b.x - a.x);
      function wallPart(start: number, end: number) {
        if (end - start < 0.001) return;
        const t = (start + end) / (2 * length);
        const wall = box(
          end - start,
          project.room.wallHeight,
          project.room.wallThickness,
          a.x + (b.x - a.x) * t,
          project.room.wallHeight / 2,
          a.y + (b.y - a.y) * t,
          0xe3e7e6,
        );
        wall.rotation.y = angle;
        wall.material.transparent = true;
        wall.material.opacity = 0.32;
        wall.material.depthWrite = false;
      }
      let cursor = 0;
      const openings = (project.room.openings ?? [])
        .filter((o) => o.wall === i)
        .sort((u, v) => u.at - v.at);
      for (const o of openings) {
        wallPart(cursor, length * o.at - o.width / 2);
        cursor = length * o.at + o.width / 2;
        const frame = openingFrame(project.room, o);
        const group = new THREE.Group();
        group.position.set(frame.x, 0, frame.y);
        group.rotation.y = angle;
        s.content.add(group);
        void loadAsset(o.kind === 'door' ? 'doorwayOpen' : 'wallWindowSlide')
          .then((original) => {
            if (group.parent !== s.content || state.current !== s) return;
            group.add(
              sizedCopy(original, o.width, project.room.wallHeight, project.room.wallThickness),
            );
          })
          .catch(() => {
            /* 벽에 낸 개구부와 2D 표시는 리소스가 없어도 유지한다. */
          });
      }
      wallPart(cursor, length);
    });

    // 바닥 위 비움 영역의 반투명 표시
    conditionsOf(project).clearZones.forEach((zone) => {
      const mesh = box(
        zone.width,
        0.015,
        zone.depth,
        zone.x + zone.width / 2,
        0.02,
        zone.y + zone.depth / 2,
        0xe8a23a,
      );
      mesh.material.transparent = true;
      mesh.material.opacity = 0.45;
      mesh.castShadow = false;
    });

    // 가구 종류별 기본 입체 도형 조합
    project.furniture.forEach((f) => {
      const group = new THREE.Group();
      group.position.set(f.x, 0, f.y);
      group.rotation.y = (-f.rotation * Math.PI) / 180;
      s.content.add(group);
      const color = issues.has(f.id) ? '#d58b7e' : f.color;
      if (f.asset) {
        const placeholder = box(f.width, f.height, f.depth, 0, f.height / 2, 0, color, group);
        void loadAsset(f.asset)
          .then((original) => {
            if (group.parent !== s.content || state.current !== s) return;
            const mesh = sizedCopy(
              original,
              f.width,
              f.height,
              f.depth,
              f.id,
              issues.has(f.id),
            );
            group.remove(placeholder);
            placeholder.geometry.dispose();
            placeholder.material.dispose();
            group.add(mesh);
          })
          .catch(() => {
            /* 모델 파일을 읽지 못하면 치수가 같은 기본 상자를 유지한다. */
          });
      } else if (f.kind === 'bed') {
        box(f.width, f.height * 0.3, f.depth, 0, f.height * 0.15, 0, color, group);
        box(
          f.width * 0.94,
          f.height * 0.35,
          f.depth * 0.92,
          0,
          f.height * 0.475,
          0,
          '#f7f3e8',
          group,
        );
        box(
          f.width * 0.82,
          f.height * 0.12,
          f.depth * 0.2,
          0,
          f.height * 0.71,
          -f.depth * 0.3,
          '#e1d1b7',
          group,
        );
        const thick = Math.min(0.1, f.depth * 0.1);
        box(
          f.width,
          f.height,
          thick,
          0,
          f.height / 2,
          -f.depth / 2 + thick / 2,
          '#9e8f7b',
          group,
        );
      } else if (f.kind === 'desk' || f.kind === 'table') {
        box(f.width, 0.08, f.depth, 0, f.height - 0.04, 0, color, group);
        [-1, 1].forEach((x) =>
          [-1, 1].forEach((z) =>
            box(
              0.07,
              f.height,
              0.07,
              x * (f.width / 2 - 0.07),
              f.height / 2,
              z * (f.depth / 2 - 0.07),
              '#455760',
              group,
            ),
          ),
        );
      } else if (f.kind === 'sofa') {
        const arm = Math.min(0.15, f.width * 0.2);
        const back = Math.min(0.15, f.depth * 0.2);
        box(f.width, f.height * 0.45, f.depth, 0, f.height * 0.225, 0, color, group);
        box(f.width, f.height, back, 0, f.height / 2, -f.depth / 2 + back / 2, color, group);
        [-1, 1].forEach((x) =>
          box(
            arm,
            f.height * 0.75,
            f.depth,
            x * (f.width / 2 - arm / 2),
            f.height * 0.375,
            0,
            color,
            group,
          ),
        );
      } else if (f.kind === 'shelf') {
        const thickness = Math.min(0.035, f.width * 0.08, f.height * 0.08, f.depth * 0.08);
        box(
          thickness,
          f.height,
          f.depth,
          -f.width / 2 + thickness / 2,
          f.height / 2,
          0,
          color,
          group,
        );
        box(
          thickness,
          f.height,
          f.depth,
          f.width / 2 - thickness / 2,
          f.height / 2,
          0,
          color,
          group,
        );
        box(
          f.width,
          f.height,
          thickness,
          0,
          f.height / 2,
          -f.depth / 2 + thickness / 2,
          color,
          group,
        );
        for (let i = 0; i <= 4; i++) {
          box(
            f.width,
            thickness,
            f.depth,
            0,
            thickness / 2 + ((f.height - thickness) * i) / 4,
            0,
            color,
            group,
          );
        }
      } else if (f.kind === 'custom') {
        box(f.width, f.height, f.depth, 0, f.height / 2, 0, color, group);
      } else {
        box(f.width, f.height, f.depth, 0, f.height / 2, 0, color, group);
        [-1, 1].forEach((x) =>
          box(
            Math.min(0.02, f.width * 0.1),
            f.height * 0.1,
            Math.min(0.025, f.depth * 0.1),
            x * f.width * 0.07,
            f.height * 0.5,
            f.depth / 2 - Math.min(0.025, f.depth * 0.1) / 2,
            '#354c55',
            group,
          ),
        );
      }
      group.traverse((o) => {
        o.userData.furnitureId = f.id;
      });
      if (selected === f.id) {
        const outline = new THREE.BoxHelper(group, 0x16786f);
        s.content.add(outline);
      }
    });

    // 방 윤곽 변경 시 공간 크기에 맞춘 카메라 조정
    const signature = JSON.stringify(pts);
    if (signature !== roomSignature.current) {
      roomSignature.current = signature;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const w = Math.max(...xs) - Math.min(...xs);
      const d = Math.max(...ys) - Math.min(...ys);
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
      const cz = (Math.max(...ys) + Math.min(...ys)) / 2;
      const span = Math.max(w, d, project.room.wallHeight);
      const distance =
        ((span / (2 * Math.tan(THREE.MathUtils.degToRad(s.camera.fov / 2)))) * 1.35) /
        Math.min(1, s.camera.aspect);
      s.controls.target.set(cx, 0.3, cz);
      s.camera.position.copy(
        new THREE.Vector3(1, 1.2, 1.1)
          .normalize()
          .multiplyScalar(distance)
          .add(s.controls.target),
      );
      s.controls.maxDistance = Math.max(45, distance * 4);
      s.camera.far = Math.max(300, distance * 6);
      s.camera.updateProjectionMatrix();
      s.controls.update();
    }
  }, [project, selected, issues]);
  return (
    <div className="three-host" ref={host} data-testid="scene3d">
      {error && (
        <p role="alert">
          이 브라우저에서 WebGL을 시작할 수 없습니다. 2D 보기에서 계속 편집할 수 있습니다.
        </p>
      )}
      <div className="canvas-hint">드래그 회전 · 휠 확대 · 오른쪽 버튼 이동</div>
      <div className="three-label">
        3D 공간 미리보기 <span>벽은 내부가 보이도록 반투명 표시</span>
      </div>
    </div>
  );
}
