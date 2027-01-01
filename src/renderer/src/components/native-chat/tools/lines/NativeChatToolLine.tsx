import { useMemo } from 'react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  isToolCallBlock,
  isToolResultBlock,
  type NativeChatBlock,
  type NativeChatToolResultBlock
} from '../../../../../../shared/native-chat/native-chat-types'
import {
  NativeChatCommandMetadata,
  NativeChatSearchResults,
  NativeChatToolName
} from './NativeChatToolAnnotations'
import { NativeChatToolIcon } from './NativeChatToolIcon'
import { NativeChatToolFileTarget } from './NativeChatToolFileTarget'
import { NativeChatDiffView } from '../diffs/NativeChatDiffView'
// Local: tool steps show a shell command's heredoc bodies and code arguments in their grammar.
import { NativeChatToolArguments, NativeChatToolCommandCode } from '../../NativeChatToolCode'
import type { NativeChatToolArgument } from '../../../../../../shared/native-chat/tools/native-chat-tool-code-parts'
import { truncateToolDetail } from '../../../../../../shared/native-chat/tools/native-chat-tool-summary'
import { useNativeChatCommandFind } from '../../viewport/find/use-native-chat-command-find'
import { nativeChatToolRowVerb } from './native-chat-tool-line-label'
import { NATIVE_CHAT_TOOL_ACTIVITY_COPY } from '../../../../../../shared/native-chat/tools/native-chat-tool-activity'
import { nativeChatToolLineView } from '../../../../../../shared/native-chat/tools/native-chat-tool-line-view'
import type { NativeChatWebSearchResult } from '../../../../../../shared/native-chat/tools/native-chat-tool-identity'
import {
  diffForToolCallRow,
  diffFromText
} from '../../../../../../shared/native-chat/tools/native-chat-diff'
import { NativeChatExpandable } from '../../messages/disclosure/NativeChatExpandable'
import { useNativeChatDisclosure } from '../../messages/disclosure/native-chat-disclosure-store'
import { NativeChatTimelineRightSlot } from '../../messages/events/native-chat-timeline-row'
import { NativeChatToolOutput } from './NativeChatToolOutput'

// Why: steps read quieter than the agent's own words (smaller, faint) so the two never blur.
const TARGET_CLASS =
  'min-w-0 truncate text-chat-foreground-faint transition-colors group-hover/tool-line:text-chat-foreground'

/** Mount detail separately so collapsed rows do no diff work. */
function ToolLineDetail({
  block,
  hasDiffRow,
  body,
  isCommand,
  fullCommand,
  commandLanguage,
  toolArguments,
  results
}: {
  block: NativeChatBlock
  hasDiffRow: boolean
  body: NativeChatToolResultBlock | undefined
  isCommand: boolean
  fullCommand: string | null
  commandLanguage: string | null
  toolArguments: readonly NativeChatToolArgument[]
  results: NativeChatWebSearchResult[]
}): React.JSX.Element {
  const diff = isToolCallBlock(block)
    ? diffForToolCallRow(block, hasDiffRow)
    : isToolResultBlock(block)
      ? diffFromText(block.output)
      : null
  return (
    <div className="ml-5 space-y-1.5 py-1">
      {results.length > 0 ? <NativeChatSearchResults results={results} /> : null}
      {diff ? <NativeChatDiffView lines={diff} /> : null}
      {!diff && fullCommand ? (
        <NativeChatToolCommandCode command={fullCommand} language={commandLanguage} />
      ) : null}
      {!diff && toolArguments.length > 0 ? (
        <NativeChatToolArguments toolArguments={toolArguments} />
      ) : null}
      {body ? <NativeChatToolOutput body={body} command={isCommand} /> : null}
    </div>
  )
}

/** A tool sentence with its output behind its own remembered disclosure. */
export function NativeChatToolLine({
  block,
  result,
  hasDiffRow,
  disclosureKey,
  defaultOpen = false
}: {
  block: NativeChatBlock
  /** Pair output with its call instead of adding a separate Result row. */
  result?: NativeChatToolResultBlock
  /** The run also draws this call's change as a Diff row. */
  hasDiffRow: boolean
  /** Identity this line's open state is remembered under while it is unmounted. */
  disclosureKey?: string
  defaultOpen?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const { open: expanded, setOpen: setExpanded } = useNativeChatDisclosure(
    disclosureKey,
    defaultOpen
  )

  const view = useMemo(
    () =>
      isToolCallBlock(block) || isToolResultBlock(block)
        ? nativeChatToolLineView(block, result, hasDiffRow)
        : null,
    [block, result, hasDiffRow]
  )
  const command = view?.label?.fullCommand ?? null
  const words = view?.label?.target ?? null
  const found = useNativeChatCommandFind(
    words,
    expanded && view?.label?.commandDetail ? words : command
  )
  const isCall = isToolCallBlock(block)
  if (!view) {
    return null
  }
  const name = isCall
    ? block.name
    : t('components.native-chat.tool.result', NATIVE_CHAT_TOOL_ACTIVITY_COPY.result)
  const {
    label: sharedLabel,
    body,
    resultPreview,
    failed,
    results,
    hasDetail,
    toolArguments
  } = view
  const label = sharedLabel && {
    ...sharedLabel,
    verb: sharedLabel.verb === null ? null : nativeChatToolRowVerb(sharedLabel.verb, t)
  }
  // A call opens to its output; its arguments are the row's own words, bar a shortened command.
  const fullCommand = label?.commandDetail ?? null
  const commandAlone =
    label?.command === true && (label.verb !== null || label.described) && label.target.length > 0

  return (
    <div>
      <button
        type="button"
        onClick={() => hasDetail && setExpanded(!expanded)}
        className={cn(
          'group/tool-line group/timeline-row flex min-h-6.5 w-full items-center gap-1.5 rounded-md text-left font-sans text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          hasDetail ? 'cursor-pointer' : 'cursor-default'
        )}
        aria-expanded={hasDetail ? expanded : undefined}
        // Hover text, which screen readers read after the row's words.
        title={command === null ? undefined : truncateToolDetail(command)}
      >
        {isCall ? (
          <NativeChatToolIcon
            mcpIdentity={block.mcpIdentity}
            rowWord={name}
            input={block.input}
            className={
              failed
                ? 'text-destructive opacity-70 forced-colors:opacity-100'
                : 'text-chat-foreground-faint'
            }
          />
        ) : (
          /* Translated result labels identify no tool category; reserve an empty slot for alignment. */
          <span aria-hidden className="size-3.5 shrink-0" />
        )}
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          {label?.verb && label.verb !== name ? <span className="sr-only">{name} </span> : null}
          {commandAlone ? (
            // The run's header already says these ran; the row is the command itself, or what it was for.
            label?.described ? null : (
              <span className="sr-only">{label?.verb} </span>
            )
          ) : (
            <span
              className={cn(
                'text-chat-foreground-faint transition-colors group-hover/tool-line:text-chat-foreground',
                label?.verb ? 'shrink-0' : 'min-w-0 truncate'
              )}
            >
              {label?.verb ??
                (isCall ? (
                  <NativeChatToolName name={name} mcpIdentity={block.mcpIdentity} />
                ) : (
                  name
                ))}
            </span>
          )}
          {label?.filePath ? (
            <NativeChatToolFileTarget
              path={label.filePath}
              label={label.target}
              className={TARGET_CLASS}
            />
          ) : (label?.target ?? resultPreview) ? (
            <span
              dir={command === null ? undefined : 'auto'}
              className={cn(
                TARGET_CLASS,
                (found !== null || (expanded && command !== null && fullCommand === null)) &&
                  'whitespace-normal break-words'
              )}
              title={command === null ? (label?.title ?? resultPreview) : undefined}
            >
              {found ?? label?.target ?? resultPreview}
            </span>
          ) : null}
          {label?.description && label.fullCommand ? (
            // Why: the step reads as its description; the command it ran trails it, faint.
            <span
              className="min-w-0 flex-1 truncate font-mono text-chat-code text-chat-foreground-faint"
              title={label.fullCommand}
            >
              {label.fullCommand.split('\n', 1)[0]}
            </span>
          ) : null}
          {isCall ? <NativeChatCommandMetadata block={block} /> : null}
        </span>
        {hasDetail ? (
          <NativeChatTimelineRightSlot kind="chevron" open={expanded} className="ms-0 size-3.5" />
        ) : null}
      </button>
      {hasDetail ? (
        <NativeChatExpandable open={expanded}>
          <ToolLineDetail
            block={block}
            hasDiffRow={hasDiffRow}
            body={body}
            isCommand={label?.command === true}
            fullCommand={fullCommand}
            commandLanguage={label?.commandLanguage ?? null}
            toolArguments={toolArguments}
            results={results}
          />
        </NativeChatExpandable>
      ) : null}
    </div>
  )
}
