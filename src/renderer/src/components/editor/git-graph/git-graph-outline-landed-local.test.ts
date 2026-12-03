// One row per landed PR (git-graph-outline.ts, `landed`): a PR merged with a merge commit is its
// merge's row alone, its commits folded behind it, while a line that is a story of its own stays.
import { describe, expect, it } from 'vitest'
import type { GitHistoryItem } from '../../../../../shared/git/history/git-history-types'
import { gitGraphEdgeKey, gitGraphRealParents, outlineGitGraphItems } from './git-graph-outline'

const commit = (
  id: string,
  parentIds: string[],
  subject = id,
  refs: string[] = []
): GitHistoryItem =>
  ({
    id,
    parentIds,
    subject,
    message: subject,
    author: 'A',
    displayId: id,
    references: refs.map((name) => ({ id: `refs/heads/${name}`, name, category: 'branches' }))
  }) as GitHistoryItem

// main: m3 merges PR #7 (p2 <- p1, started at m1); m2 is a plain commit on main.
const history = (prRef: string[] = []): GitHistoryItem[] => [
  commit('m3', ['m2', 'p2'], 'Merge pull request #7 from o/feature', ['main']),
  commit('p2', ['p1'], 'p2', prRef),
  commit('m2', ['m1']),
  commit('p1', ['m1']),
  commit('m1', ['m0']),
  commit('m0', [])
]

describe('one row per landed PR', () => {
  it('keeps the merge with its PR commits folded behind it, and no fork point', () => {
    const { items, foldedByEdge } = outlineGitGraphItems(
      history(),
      undefined,
      undefined,
      undefined,
      true
    )
    expect(items.map((item) => item.id)).toEqual(['m3', 'm0'])
    const merge = items[0]!
    expect(merge.parentIds).toEqual(['m0'])
    expect(gitGraphRealParents(merge)).toEqual(['m2', 'p2'])
    expect(foldedByEdge.get(gitGraphEdgeKey('m3', 1))).toEqual(['p2', 'p1'])
    expect(foldedByEdge.get(gitGraphEdgeKey('m3', 0))).toEqual(['m2', 'm1'])
  })

  it('draws the line to the PR when off', () => {
    const { items, foldedByEdge } = outlineGitGraphItems(history())
    expect(items.map((item) => item.id)).toEqual(['m3', 'm1', 'm0'])
    expect(items[0]!.parentIds).toEqual(['m1', 'm1'])
    expect(foldedByEdge.get(gitGraphEdgeKey('m3', 1))).toEqual(['p2', 'p1'])
  })

  it('leaves a line that still carries a branch drawn', () => {
    const { items } = outlineGitGraphItems(
      history(['feature']),
      undefined,
      undefined,
      undefined,
      true
    )
    expect(items.map((item) => item.id)).toContain('p2')
    expect(gitGraphRealParents(items[0]!)).toEqual(items[0]!.parentIds)
  })

  it('takes only the PR own commits when another branch starts inside its line', () => {
    const items = [commit('x1', ['p1'], 'x1', ['other']), ...history()]
    const { foldedByEdge } = outlineGitGraphItems(items, undefined, undefined, undefined, true)
    expect(foldedByEdge.get(gitGraphEdgeKey('m3', 1))).toEqual(['p2'])
    expect(foldedByEdge.get(gitGraphEdgeKey('x1', 0))).toEqual(['p1'])
  })
})
