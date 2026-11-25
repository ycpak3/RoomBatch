// 공통 프로젝트 데이터의 3D 렌더링과 가구 선택
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Project } from './domain';
import { conditionsOf } from './domain';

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
  const host = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);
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
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setUnavailable(true);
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
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const wall = box(
        length,
        project.room.wallHeight,
        project.room.wallThickness,
        (a.x + b.x) / 2,
        project.room.wallHeight / 2,
        (a.y + b.y) / 2,
        0xe3e7e6,
      );
      wall.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      wall.material.dispose();
      wall.material = new THREE.MeshStandardMaterial({
        color: 0xe3e7e6,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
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

    // 실제 치수 상자와 전면 방향 표시
    project.furniture.forEach((f) => {
      const group = new THREE.Group();
      group.position.set(f.x, 0, f.y);
      group.rotation.y = (-f.rotation * Math.PI) / 180;
      s.content.add(group);
      const color = issues.has(f.id) ? '#d58b7e' : f.color;
      box(f.width, f.height, f.depth, 0, f.height / 2, 0, color, group);
      box(f.width * 0.6, 0.02, 0.02, 0, f.height, f.depth / 2 - 0.01, '#164f4a', group);
      group.traverse((o) => {
        o.userData.furnitureId = f.id;
      });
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
        new THREE.Vector3(1, 1.2, 1.1).normalize().multiplyScalar(distance).add(s.controls.target),
      );
      s.controls.maxDistance = Math.max(45, distance * 4);
      s.camera.far = Math.max(300, distance * 6);
      s.camera.updateProjectionMatrix();
      s.controls.update();
    }
  }, [project, issues]);

  // 객체 선택 시 전체 메시 재생성 없이 테두리만 갱신
  useEffect(() => {
    const s = state.current;
    const object = s?.content.children.find((item) => item.userData.furnitureId === selected);
    if (!s || !object) return;
    const outline = new THREE.BoxHelper(object, 0x16786f);
    s.scene.add(outline);
    return () => {
      s.scene.remove(outline);
      outline.geometry.dispose();
      outline.material.dispose();
    };
  }, [project, selected, issues]);
  return (
    <div className="three-host" ref={host}>
      {unavailable && <p role="status">3D 보기를 열 수 없습니다. 평면도에서 편집을 계속할 수 있습니다.</p>}
      <div className="canvas-hint">드래그 회전 · 휠 확대 · 오른쪽 버튼 이동</div>
      <div className="three-label">
        3D 공간 미리보기 <span>벽은 내부가 보이도록 반투명 표시</span>
      </div>
    </div>
  );
}
