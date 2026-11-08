/**
 * The repo tree of the session on screen, for the code map. Files that agents
 * created (not in the baseline tree) are added from the log, so a new file
 * appears on the map the moment it is written.
 */
import { computed, ref, watch } from 'vue';
import { api, type TreeNode } from '../api';
import { useLog } from '../stores/log';

function clone(node: TreeNode): TreeNode {
  return { ...node, children: node.children?.map(clone) };
}

function insert(root: TreeNode, path: string, lines: number) {
  const parts = path.split('/');
  let node = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const name = parts[i]!;
    let next = node.children?.find((c) => c.name === name && c.children);
    if (!next) {
      next = { name, path: parts.slice(0, i + 1).join('/'), children: [] };
      (node.children ??= []).push(next);
    }
    node = next;
  }
  const leaf = parts.at(-1)!;
  if (!node.children?.some((c) => c.name === leaf)) {
    (node.children ??= []).push({ name: leaf, path, lines: Math.max(lines, 4) });
  }
}

export function useSessionTree() {
  const log = useLog();
  const base = ref<TreeNode | null>(null);

  watch(
    () => log.sessionId,
    async (id) => {
      base.value = null;
      if (id) base.value = await api.tree(id).catch(() => null);
    },
    { immediate: true },
  );

  return computed(() => {
    if (!base.value) return null;
    const tree = clone(base.value);
    for (const e of log.sessionEvents) {
      if (e.type === 'file.written') insert(tree, e.payload.path, e.payload.linesAdded);
    }
    return tree;
  });
}
