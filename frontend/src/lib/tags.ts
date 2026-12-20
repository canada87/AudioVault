import type { TagWithCount } from '../api/tags';

// Tags are two levels deep: a root tag with children is a "folder" (and still a tag),
// a root tag without children is a loose tag.
export interface TagFolder {
  tag: TagWithCount;
  children: TagWithCount[];
}

export interface TagTree {
  folders: TagFolder[];
  loose: TagWithCount[];
  byId: Map<number, TagWithCount>;
}

const byName = (a: TagWithCount, b: TagWithCount): number => a.name.localeCompare(b.name);

export function buildTagTree(tags: TagWithCount[]): TagTree {
  const byId = new Map(tags.map((t) => [t.id, t]));
  const kids = new Map<number, TagWithCount[]>();
  const roots: TagWithCount[] = [];
  for (const t of tags) {
    if (t.parent_id != null && byId.has(t.parent_id)) {
      kids.set(t.parent_id, [...(kids.get(t.parent_id) ?? []), t]);
    } else {
      roots.push(t); // root, or orphan whose parent is gone
    }
  }
  const folders: TagFolder[] = [];
  const loose: TagWithCount[] = [];
  for (const r of roots.sort(byName)) {
    const children = kids.get(r.id);
    if (children?.length) folders.push({ tag: r, children: children.sort(byName) });
    else loose.push(r);
  }
  return { folders, loose, byId };
}

// A tag filter token is a tag id ("12") or a whole folder ("f:12" = the folder tag and its children).
export const folderToken = (id: number): string => `f:${id}`;
export const isFolderToken = (token: string): boolean => token.startsWith('f:');
export const tokenTagId = (token: string): number => Number(isFolderToken(token) ? token.slice(2) : token);

/** Tag ids to send to /api/records for the given tokens (folders expanded, duplicates removed). */
export function expandTokens(tokens: string[], tree: TagTree): number[] {
  const ids = new Set<number>();
  for (const token of tokens) {
    const id = tokenTagId(token);
    ids.add(id);
    if (isFolderToken(token)) {
      tree.folders.find((f) => f.tag.id === id)?.children.forEach((c) => ids.add(c.id));
    }
  }
  return [...ids];
}

/** "All" (AND) only works on single tags: the API cannot AND whole folders. */
export const canUseAllMode = (tokens: string[]): boolean => !tokens.some(isFolderToken);
