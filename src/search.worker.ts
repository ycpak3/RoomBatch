import { searchLayouts, type SearchOptions } from './domain/search';
import type { Project } from './domain/types';

/** 화면 스레드와 분리한 후보 탐색 */
self.onmessage = (
  event: MessageEvent<{ project: Project; ids: string[]; options: SearchOptions }>,
) => {
  try {
    const { project, ids, options } = event.data;
    self.postMessage({ result: searchLayouts(project, ids, options) });
  } catch {
    self.postMessage({ error: '탐색을 완료하지 못했습니다. 조건을 확인한 뒤 다시 시도하세요.' });
  }
};
