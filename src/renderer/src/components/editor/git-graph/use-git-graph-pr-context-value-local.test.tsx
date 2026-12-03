// @vitest-environment happy-dom
// Each landed PR's title once (the Branches toolbar's switch): a merged PR whose merge or squash is
// a row of the view is listed, so its branch's name reads "#N" alone; lines are not touched.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import type { GitHistoryItem } from '../../../../../shared/git/history/git-history-types'
import type { GitGraphPullRequest } from './git-graph-pr-cache'
import type { GitGraphLaneRow } from './git-graph-branch-layout'
import type { GitGraphPullRequests } from './use-git-graph-pull-requests'
import { useGitGraphPrContextValue } from './use-git-graph-pr-context-value'

const item = (id: string, parentIds: string[], subject: string): GitHistoryItem =>
  ({ id, parentIds, subject, references: [] }) as unknown as GitHistoryItem

const pr = (number: number, branchName: string): GitGraphPullRequest =>
  ({ number, state: 'merged', branchName, title: `PR ${number}` }) as GitGraphPullRequest

const prs: GitGraphPullRequests = {
  on: true,
  byNumber: new Map([
    [5535, pr(5535, 'diet-demo')],
    [5600, pr(5600, 'elsewhere')]
  ]),
  byBranch: new Map([
    ['diet-demo', [pr(5535, 'diet-demo')]],
    ['squashed', [pr(1629, 'squashed')]]
  ]),
  pinned: ['main'],
  loading: false,
  error: null,
  list: [],
  settled: true
}

const rows = [
  // A merge with its own message: its PR comes from the branch it took in.
  { historyItem: item('m', ['a', 'b'], 'fix(frontend): automatic replies') },
  // A squash onto main.
  { historyItem: item('s', ['a'], 'fix(ai): a note off the words (#1629)') },
  { historyItem: item('a', [], 'start') }
] as unknown as GitGraphLaneRow[]

function read(landed: boolean): GitGraphPullRequests {
  let value: GitGraphPullRequests | undefined
  function Probe(): null {
    value = useGitGraphPrContextValue(
      prs,
      [],
      {
        rows,
        laneNames: new Map([
          ['m', 'main'],
          ['s', 'main'],
          ['a', 'main']
        ]),
        pinned: ['main'],
        mergedNameOf: (row) => (row.historyItem.id === 'm' ? 'diet-demo' : undefined)
      },
      landed
    )
    return null
  }
  const root = createRoot(document.createElement('div'))
  act(() => root.render(<Probe />))
  return value!
}

it('lists merged PRs that landed in view, only while the switch is on', () => {
  expect([...(read(true).landedOnce ?? [])].sort()).toEqual([1629, 5535])
  expect(read(false).landedOnce).toBeUndefined()
})
