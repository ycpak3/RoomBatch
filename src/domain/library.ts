/** 보관소는 공간 ID별로 따로 저장한다. 손상된 항목 때문에 다른 공간까지 열리지 않는 일을 방지한다. */
import { parseProject, serializeProject } from './storage';
import type { Project } from './types';
const PREFIX = 'roombatch-last.space.';
const LEGACY = 'roombatch-local-ai-project-v1';
export type SavedSpace = { project: Project; prompt: string; updated: number };

export function saveSpace(project: Project, prompt: string) {
  const checked = JSON.parse(serializeProject(project));
  localStorage.setItem(
    PREFIX + project.id,
    JSON.stringify({ project: checked, prompt, updated: Date.now() }),
  );
}
export function savedSpaces(): { spaces: SavedSpace[]; skipped: number } {
  const records = new Map<string, SavedSpace>();
  let skipped = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || (!key.startsWith(PREFIX) && key !== LEGACY)) continue;
    try {
      const raw = localStorage.getItem(key)!;
      const data =
        key === LEGACY ? { project: JSON.parse(raw), prompt: '', updated: 0 } : JSON.parse(raw);
      const project = parseProject(JSON.stringify(data.project));
      if (!records.has(project.id) || key !== LEGACY)
        records.set(project.id, {
          project,
          prompt: project.prompt ?? (typeof data.prompt === 'string' ? data.prompt : ''),
          updated: Number(data.updated) || 0,
        });
    } catch {
      skipped++;
    }
  }
  return { spaces: [...records.values()].sort((a, b) => b.updated - a.updated), skipped };
}
