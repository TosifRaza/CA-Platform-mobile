import { SubWorkNode } from '../types';

export const COMPOSITE_WORK_SEP = '::';

export const makeSubWorkId = (rootWorkId: string, subId: string): string => {
  const baseRootId = String(rootWorkId).split(COMPOSITE_WORK_SEP)[0];
  return `${baseRootId}${COMPOSITE_WORK_SEP}${subId}`;
};

export const collectAllSubWorkIds = (
  rootWorkId: string,
  nodes?: SubWorkNode[] | null
): string[] => {
  if (!Array.isArray(nodes)) return [];
  const ids: string[] = [];
  const walk = (list: SubWorkNode[]) => {
    for (const node of list) {
      if (!node?.id) continue;
      ids.push(makeSubWorkId(rootWorkId, node.id));
      if (Array.isArray(node.children) && node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return ids;
};

export interface ResolvedWorkSelection {
  id: string;
  label: string;
  shortLabel: string;
  isSubWork: boolean;
  isEntireWork: boolean;
  subCount: number;
}

export const resolveSelectedWorkLabels = (
  works: any[],
  selectedIds: string[]
): ResolvedWorkSelection[] => {
  const byRoot = new Map<string, any>();
  works.forEach((w) => byRoot.set(String(w._id || w.id), w));

  const findPath = (
    nodes: SubWorkNode[] | undefined,
    targetId: string,
    ancestors: string[] = []
  ): string[] | null => {
    if (!Array.isArray(nodes)) return null;
    for (const n of nodes) {
      const nextPath = [...ancestors, n.workName];
      if (String(n.id) === String(targetId)) return nextPath;
      if (n.children?.length) {
        const found = findPath(n.children, targetId, nextPath);
        if (found) return found;
      }
    }
    return null;
  };

  const results: ResolvedWorkSelection[] = [];
  for (const rawId of selectedIds) {
    const str = String(rawId);

    const directMatch = byRoot.get(str);
    if (directMatch) {
      const subCount = collectAllSubWorkIds(str, directMatch.subWorks).length;
      const isAlreadySubWork = str.includes(COMPOSITE_WORK_SEP);
      results.push({
        id: str,
        label: directMatch.workName,
        shortLabel: directMatch.shortWorkName || directMatch.workName,
        isSubWork: isAlreadySubWork,
        isEntireWork: !isAlreadySubWork && subCount > 0,
        subCount,
      });
      continue;
    }

    const sepIdx = str.indexOf(COMPOSITE_WORK_SEP);
    if (sepIdx !== -1) {
      const rootId = str.slice(0, sepIdx);
      const subId = str.slice(sepIdx + COMPOSITE_WORK_SEP.length);
      const root =
        byRoot.get(rootId) ||
        works.find(
          (w) =>
            String(w._id || w.id).split(COMPOSITE_WORK_SEP)[0] === rootId &&
            findPath(w.subWorks, subId)
        );
      if (root) {
        const path = findPath(root.subWorks, subId);
        if (path && path.length > 0) {
          results.push({
            id: str,
            label: `${root.workName} › ${path.join(' › ')}`,
            shortLabel: path[path.length - 1],
            isSubWork: true,
            isEntireWork: false,
            subCount: 0,
          });
        }
      }
    }
  }
  return results;
};

export const workMatchesSearch = (work: any, query: string): boolean => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (
    (work?.workName || '').toLowerCase().includes(q) ||
    (work?.category || '').toLowerCase().includes(q) ||
    (work?.description || '').toLowerCase().includes(q)
  ) {
    return true;
  }
  const matchSub = (nodes?: SubWorkNode[]): boolean => {
    if (!Array.isArray(nodes)) return false;
    return nodes.some(
      (n) => (n.workName || '').toLowerCase().includes(q) || matchSub(n.children)
    );
  };
  return matchSub(work?.subWorks);
};
