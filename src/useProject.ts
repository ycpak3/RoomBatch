import { useRef, useState } from 'react';
import { defaultProject, type Project } from './domain/types';

// 문서 상태와 최대 60단계 실행 취소·다시 실행 관리
export function useProject() {
  const [project, update] = useState(defaultProject);
  const [dirty, setDirty] = useState(false);
  const current = useRef(project);
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);

  const setProject = (next: Project) => {
    current.current = next;
    update(next);
  };
  const commit = (next: Project) => {
    past.current.push(current.current);
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    setProject(next);
    setDirty(true);
  };
  const travel = (from: Project[], to: Project[]) => {
    const next = from.pop();
    if (!next) return;
    to.push(current.current);
    setProject(next);
    setDirty(true);
  };
  return {
    project,
    dirty,
    setDirty,
    commit,
    undo: () => travel(past.current, future.current),
    redo: () => travel(future.current, past.current),
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
