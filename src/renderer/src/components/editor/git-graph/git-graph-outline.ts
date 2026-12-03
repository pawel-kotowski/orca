// Local (glass build): the Git Graph's Branches view. Only the commits that shape the history stay:
// branch and tag tips, merges, fork points (a commit two lines grew from), roots and HEAD. Every
// plain commit between them folds into the line it sits on, so the graph shows how branches split
// and came back together, and each kept commit knows which commits it folded.
import type { GitHistoryItem } from '../../../../../shared/git/history/git-history-types'

/**
 * An outlined commit. A landed merge (one row per landed PR, below) keeps its real parents here
 * while `parentIds` holds only its first, so no line is drawn to the branch it took in.
 */
export type GitGraphOutlineItem = GitHistoryItem & { landedParents?: string[] }

/** A commit's real parents, a landed merge's both. */
export function gitGraphRealParents(item: GitHistoryItem): string[] {
  return (item as GitGraphOutlineItem).landedParents ?? item.parentIds
}

export type GitGraphOutline = {
  items: GitGraphOutlineItem[]
  /**
   * Commits folded into the line from a kept commit to its parent, newest first, keyed
   * `child>parent index`: a merge whose two lines fold down to the same commit has two edges.
   */
  foldedByEdge: Map<string, string[]>
}

export function gitGraphEdgeKey(childId: string, parentIndex: number): string {
  return `${childId}>${parentIndex}`
}

export function outlineGitGraphItems(
  items: readonly GitHistoryItem[],
  headRevision?: string,
  /** More commits that shape the history: pull requests squashed onto a pinned branch. */
  alsoKeep?: (item: GitHistoryItem) => boolean,
  /**
   * Merges read as plain commits of their own line (a base branch merged into a PR's branch,
   * git-graph-sync-merges.ts): no row of their own, and no line to what they took in.
   */
  foldMerge?: (item: GitHistoryItem) => boolean,
  /**
   * One row per landed PR (Paweł, 2026-12-03: a PR merged with a merge commit showed twice, its
   * merge and its branch's tip): a merge whose taken-in line is only that PR's commits draws no
   * line to them; they fold into the merge's row, and its count opens them.
   */
  landed = false
): GitGraphOutline {
  const byId = new Map(items.map((item) => [item.id, item]))
  const sides = landed ? gitGraphLandedSides(items, byId, headRevision, foldMerge) : new Map()
  const onSide = new Set([...sides.values()].flat())
  const parentsOf = (item: GitHistoryItem): string[] =>
    item.parentIds.length > 1 && (sides.has(item.id) || foldMerge?.(item))
      ? item.parentIds.slice(0, 1)
      : item.parentIds
  if (onSide.size > 0) {
    items = items.filter((item) => !onSide.has(item.id))
  }
  const children = new Map<string, number>()
  for (const item of items) {
    for (const parent of parentsOf(item)) {
      children.set(parent, (children.get(parent) ?? 0) + 1)
    }
  }
  const kept = (item: GitHistoryItem): boolean =>
    item.id === headRevision ||
    (item.references?.length ?? 0) > 0 ||
    parentsOf(item).length !== 1 ||
    (children.get(item.id) ?? 0) > 1 ||
    sides.has(item.id) ||
    !!alsoKeep?.(item)
  const keptIds = new Set(items.filter(kept).map((item) => item.id))
  // A list whose first rows fold (paged in mid-line) still starts somewhere.
  if (items[0]) {
    keptIds.add(items[0].id)
  }

  const foldedByEdge = new Map<string, string[]>()
  const outlined: GitGraphOutlineItem[] = []
  for (const item of items) {
    if (!keptIds.has(item.id)) {
      continue
    }
    // Every parent stays, even when two lines fold down to the same commit: a short PR merged
    // with a merge commit is still a merge (a bubble), not a plain commit (Paweł, 2026-11-17:
    // three PR merges read "fork on main" once their one-commit branches had folded away).
    const parentIds = parentsOf(item).map((parent, index) => {
      // A folded commit has one parent (a folded merge: its first) and one child, so its line is
      // a plain chain.
      let id = parent
      const folded: string[] = []
      let next = byId.get(id)
      while (next && !keptIds.has(id)) {
        folded.push(id)
        id = next.parentIds[0]!
        next = byId.get(id)
      }
      foldedByEdge.set(gitGraphEdgeKey(item.id, index), folded)
      return id
    })
    const side = sides.get(item.id)
    if (side) {
      foldedByEdge.set(gitGraphEdgeKey(item.id, 1), side)
      outlined.push({ ...item, parentIds, landedParents: item.parentIds })
    } else {
      outlined.push({ ...item, parentIds })
    }
  }
  return { items: outlined, foldedByEdge }
}

/**
 * Landed merges and the commits each took in, newest first: the line from a merge's second parent
 * down to where it meets a commit other lines share. A line that carries a branch name or HEAD,
 * starts another branch, or holds a real merge of its own is a story of its own and stays drawn.
 */
function gitGraphLandedSides(
  items: readonly GitHistoryItem[],
  byId: ReadonlyMap<string, GitHistoryItem>,
  headRevision: string | undefined,
  foldMerge: ((item: GitHistoryItem) => boolean) | undefined
): Map<string, string[]> {
  const children = new Map<string, number>()
  for (const item of items) {
    for (const parent of item.parentIds) {
      children.set(parent, (children.get(parent) ?? 0) + 1)
    }
  }
  const sides = new Map<string, string[]>()
  for (const merge of items) {
    if (merge.parentIds.length !== 2 || foldMerge?.(merge)) {
      continue
    }
    const side: string[] = []
    let id: string | undefined = merge.parentIds[1]
    let ends = false
    while (id) {
      const commit = byId.get(id)
      // Past the loaded history, or down at a commit other lines share: the PR's line ends.
      if (!commit || (children.get(id) ?? 0) > 1) {
        ends = true
        break
      }
      if (
        commit.id === headRevision ||
        (commit.references?.length ?? 0) > 0 ||
        (commit.parentIds.length > 1 && !foldMerge?.(commit))
      ) {
        break
      }
      side.push(id)
      id = commit.parentIds[0]
      if (!id) {
        ends = true
      }
    }
    if (ends && side.length > 0) {
      sides.set(merge.id, side)
    }
  }
  return sides
}
