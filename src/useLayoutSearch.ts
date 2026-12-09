import { useEffect, useRef, useState } from 'react';
import type { Project } from './domain/types';
import type { SearchResult } from './domain/search';
import type { ComparisonCriterion } from './domain/comparison';

/** 워커 수명·취소·문서 버전별 탐색 결과 관리 */
export function useLayoutSearch(project: Project, criterion: ComparisonCriterion) {
  const worker = useRef<Worker | null>(null);
  const [search, setSearch] = useState<{
    base: Project;
    criterion: ComparisonCriterion;
    result: SearchResult;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = () => {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
  };
  useEffect(() => {
    cancel();
    return () => worker.current?.terminate();
  }, [project, criterion]);

  const run = (ids: string[]) => {
    cancel();
    setError('');
    setSearch(null);
    setBusy(true);
    try {
      const job = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
      worker.current = job;
      job.onmessage = (event) => {
        if (worker.current !== job) return;
        if (event.data.result) setSearch({ base: project, criterion, result: event.data.result });
        else setError(event.data.error);
        cancel();
      };
      job.onerror = () => {
        if (worker.current !== job) return;
        setError('탐색 작업을 실행하지 못했습니다.');
        cancel();
      };
      job.postMessage({ project, ids, options: { criterion } });
    } catch {
      setError('이 브라우저에서 탐색 작업을 실행하지 못했습니다.');
      cancel();
    }
  };
  return {
    search,
    busy,
    error,
    run,
    clear: () => {
      cancel();
      setError('');
      setSearch(null);
    },
  };
}
