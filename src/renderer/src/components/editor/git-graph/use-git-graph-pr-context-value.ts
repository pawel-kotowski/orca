// Local (glass build): what the Git Graph's rows read about pull requests, beyond the repo's PR
// list: branches an open PR has left behind (gitGraphOutdatedBranches), and with the Branches
// toolbar's switch on, the merged PRs whose landing is a row of the view, so each landed PR's title
// shows once (Paweł, 2026-12-03: "i meant redundant text rather, lines can stay"). Kept apart from
// the PR list itself: the list feeds the branch picker's filter, and recomputing it whenever more
// commits load re-ran the filter and redrew the whole view while scrolling.
import { useMemo } from 'react'
import type { GitHistoryItem } from '../../../../../shared/git/history/git-history-types'
import { gitGraphMergedPullRequest } from './git-graph-lane-names'
import type { GitGraphRows } from './use-git-graph-rows'
import {
  gitGraphOutdatedBranches,
  gitGraphPullRequestForMerge,
  type GitGraphPullRequests
} from './use-git-graph-pull-requests'

export function useGitGraphPrContextValue(
  prs: GitGraphPullRequests,
  items: readonly GitHistoryItem[],
  model: Pick<GitGraphRows, 'rows' | 'laneNames' | 'pinned' | 'mergedNameOf'>,
  landed: boolean
): GitGraphPullRequests {
  const outdated = useMemo(
    () => gitGraphOutdatedBranches(items, prs.byBranch, prs.pinned),
    [items, prs.byBranch, prs.pinned]
  )
  const { rows, laneNames, pinned, mergedNameOf } = model
  const landedOnce = useMemo(() => {
    if (!landed || !prs.on) {
      return undefined
    }
    const numbers = new Set<number>()
    for (const row of rows) {
      const item = row.historyItem
      const fromMessage = gitGraphMergedPullRequest(item.subject)
      if (item.parentIds.length > 1) {
        const pr = gitGraphPullRequestForMerge(prs, fromMessage, mergedNameOf(row))
        if (pr) {
          numbers.add(pr.number)
        }
        continue
      }
      // A squash: the PR's number on a commit of a pinned branch, or on a commit no branch names
      // (as the row's summary reads it, git-graph-outline-summary.tsx).
      const lane = laneNames.get(item.id)
      if (
        fromMessage &&
        ((lane && pinned.includes(lane)) || (item.references?.length ?? 0) === 0)
      ) {
        numbers.add(Number(fromMessage.slice(1)))
      }
    }
    return numbers
    // mergedNameOf is rebuilt every render; rows and laneNames carry what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed, laneNames, pinned, prs, rows])
  return useMemo(() => ({ ...prs, outdated, landedOnce }), [landedOnce, outdated, prs])
}
