// Local (glass build): branch and tag names in the Detailed and Branches views of the Git Graph,
// always in full (Paweł, 2026-11-17: "sometimes i dont see full branches names"). A local branch
// and its remote twins on the same commit read as one name with the remotes after it, so `main`
// pushed to `origin` is one label, not two. A click follows the branch: every commit off its line
// fades.
import React from 'react'
import { Cloud, Tag } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type {
  GitHistoryGraphColorId,
  GitHistoryItemRef
} from '../../../../../shared/git/history/git-history-types'
import { graphColor } from '@/components/right-sidebar/source-control/sync/git-history-graph-svg'
import { gitGraphBranchName } from './git-graph-lane-names'
import { useGitGraphBranchColour } from './git-graph-branch-colour-context'
import {
  gitGraphBranchPullRequest,
  gitGraphOutdatedKey,
  useGitGraphPullRequestContext,
  type GitGraphPullRequest
} from './use-git-graph-pull-requests'
import { GitGraphPrStateIcon, gitGraphPrStateText, gitGraphPrStateWord } from './git-graph-pr-state'

/** A pull request as a name: its state's icon and colour, then "#12 Title". */
export function GitGraphPullRequestName({ pr }: { pr: GitGraphPullRequest }): React.JSX.Element {
  return (
    <span className={cn('break-words', gitGraphPrStateText(pr.state))}>
      <GitGraphPrStateIcon state={pr.state} className="mr-1 inline align-[-2px]" />
      <span className="font-semibold tabular-nums">#{pr.number}</span> {pr.title}
    </span>
  )
}

export type GitGraphRefGroup = {
  key: string
  kind: 'branch' | 'remote' | 'tag'
  /** The branch name without a remote (`feature/x`), or the tag. */
  name: string
  /** The remote of a remote-only branch (`origin`). */
  remote?: string
  /** Remotes holding this branch at this same commit. */
  syncedRemotes: string[]
  isHead: boolean
  title: string
}

function remoteOf(ref: GitHistoryItemRef): string {
  const slash = ref.name.indexOf('/')
  return slash === -1 ? '' : ref.name.slice(0, slash)
}

export function groupGitGraphRefs(
  refs: readonly GitHistoryItemRef[],
  currentRefId?: string
): GitGraphRefGroup[] {
  const groups: GitGraphRefGroup[] = []
  const localByName = new Map<string, GitGraphRefGroup>()
  for (const ref of refs) {
    if (ref.category === 'branches') {
      const group: GitGraphRefGroup = {
        key: ref.id,
        kind: 'branch',
        name: ref.name,
        syncedRemotes: [],
        isHead: ref.id === currentRefId,
        title: ref.id
      }
      localByName.set(ref.name, group)
      groups.push(group)
    }
  }
  for (const ref of refs) {
    if (ref.category === 'remote branches') {
      const name = gitGraphBranchName(ref)
      if (!name) {
        continue // origin/HEAD only points at another remote branch.
      }
      const local = localByName.get(name)
      if (local) {
        local.syncedRemotes.push(remoteOf(ref))
        local.title += `\n${ref.id}`
        continue
      }
      groups.push({
        key: ref.id,
        kind: 'remote',
        name,
        remote: remoteOf(ref),
        syncedRemotes: [],
        isHead: false,
        title: ref.id
      })
    } else if (ref.category === 'tags') {
      groups.push({
        key: ref.id,
        kind: 'tag',
        name: ref.name,
        syncedRemotes: [],
        isHead: false,
        title: ref.id
      })
    }
  }
  return groups
}

export function GitGraphRefChip({
  group,
  laneColor,
  size = 'md',
  focused,
  onFocusBranch,
  commitId
}: {
  group: GitGraphRefGroup
  laneColor?: GitHistoryGraphColorId
  size?: 'md' | 'lg'
  focused?: boolean
  onFocusBranch?: (name: string) => void
  /** The commit the chip sits on: with names as PRs, the PR whose head it is wins. */
  commitId?: string
}): React.JSX.Element {
  const branchColour = useGitGraphBranchColour()
  const prs = useGitGraphPullRequestContext()
  // The branch's PR colours its name in every view; with names as PRs it is also the name.
  const branchPr =
    group.kind === 'tag' ? undefined : gitGraphBranchPullRequest(prs, group.name, commitId)
  const pr = prs.on ? branchPr : undefined
  // A copy its open PR has left behind (rebased, or pushed from elsewhere): its own name, dimmed.
  const outdated =
    group.kind !== 'tag' &&
    !!commitId &&
    !!prs.outdated?.has(gitGraphOutdatedKey(group.name, commitId))
  const outdatedPr = outdated
    ? prs.byBranch
        .get(group.name)
        ?.find((entry) => entry.state === 'open' || entry.state === 'draft')
    : undefined
  const dotColor = group.kind === 'tag' ? undefined : branchColour(group.name, laneColor)
  const clickable = group.kind !== 'tag' && onFocusBranch
  const content = (
    <>
      {group.kind === 'tag' ? (
        <Tag className="size-3 shrink-0 text-foreground/80" />
      ) : (
        <span
          aria-hidden
          className={cn('shrink-0 rounded-full', size === 'lg' ? 'size-2' : 'size-1.5')}
          style={{ background: dotColor ? graphColor(dotColor) : 'var(--muted-foreground)' }}
        />
      )}
      {pr && prs.landedOnce?.has(pr.number) ? (
        // Its title is on the row where it landed; here the number alone says which PR.
        <span className={cn('font-semibold tabular-nums', gitGraphPrStateText(pr.state))}>
          <GitGraphPrStateIcon state={pr.state} className="mr-1 inline align-[-2px]" />#
          {pr.number}
        </span>
      ) : pr ? (
        <GitGraphPullRequestName pr={pr} />
      ) : (
        // One piece: a flex gap between remote and name read as "origin/ x".
        <span className={cn('break-all', branchPr && gitGraphPrStateText(branchPr.state))}>
          {branchPr && (
            <GitGraphPrStateIcon state={branchPr.state} className="mr-1 inline align-[-2px]" />
          )}
          {group.remote && (
            <span className={branchPr ? 'opacity-75' : 'text-foreground/72'}>{group.remote}/</span>
          )}
          {group.name}
        </span>
      )}
      {outdated && (
        <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
          outdated
        </span>
      )}
      {group.isHead && (
        <span className="rounded-sm bg-foreground/10 px-1 text-[9.5px] font-semibold tracking-wide">
          HEAD
        </span>
      )}
      {!pr && group.syncedRemotes.length > 0 && (
        <span
          className="inline-flex items-center gap-0.5 text-foreground/72"
          title={`Also on ${group.syncedRemotes.join(', ')} at this commit`}
        >
          <Cloud className="size-3" />
          {group.syncedRemotes.join(' ')}
        </span>
      )}
    </>
  )
  // A frame means "click to follow this branch", so only a chip that does it has one (2026-12-03:
  // in Branches, where a click opens the row's commits, framed and plain names did the same).
  const framed = clickable || focused
  const className = cn(
    'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md border text-left',
    framed ? (size === 'lg' ? 'px-2' : 'px-1.5') : 'px-0',
    size === 'lg' ? 'text-[12.5px] leading-[18px]' : 'text-[11.5px] leading-[18px]',
    group.isHead ? 'font-semibold text-foreground' : 'text-foreground',
    outdated && 'opacity-60',
    // No fill: the branch's colour is its dot alone (Paweł, 2026-11-17: "no background for branch
    // badge! only dot"); the outline is the theme's.
    focused ? 'border-ring bg-accent' : framed ? 'border-border' : 'border-transparent',
    clickable && 'cursor-pointer hover:border-ring'
  )
  const title = outdatedPr
    ? `${group.title}\nAn older copy: PR #${outdatedPr.number} has moved on to ${outdatedPr.headSha?.slice(0, 9) ?? 'another commit'} (rebased or pushed since). Delete or reset this branch to tidy it.`
    : branchPr
      ? `${group.title}\n${gitGraphPrStateWord(branchPr.state)}: #${branchPr.number} ${branchPr.title}`
      : group.title
  return clickable ? (
    <button
      type="button"
      title={`${title}\nClick: follow this branch`}
      className={className}
      onClick={(event) => {
        event.stopPropagation()
        onFocusBranch(group.name)
      }}
    >
      {content}
    </button>
  ) : (
    <span title={title} className={className}>
      {content}
    </span>
  )
}
