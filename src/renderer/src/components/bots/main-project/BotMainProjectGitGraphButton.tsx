// Local (glass build): the bot Home header's Git Graph button. Always shown: with a main project it opens
// that project's Git Graph; without one it opens the bot's settings at the Main project picker.
import { useState } from 'react'
import { GitGraph } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotRef } from '@/lib/bot-hosts'
import { openBotMainProjectGitGraph, useBotMainProject } from './bot-main-project-local'

export function BotMainProjectGitGraphButton({
  bot
}: {
  bot: BotRef & Pick<Bot, 'mainProject'>
}): React.JSX.Element {
  const t = useTranslate()
  const project = useBotMainProject(bot)
  // Closed on click: the click moves to another workspace and hides this panel without a pointer
  // leave, which would leave the tooltip floating over the next view.
  const [tip, setTip] = useState(false)
  const label = project
    ? t('local.bots.mainProject.openGraph', 'Git Graph of {{project}}', {
        project: project.displayName
      })
    : t('local.bots.mainProject.setForGraph', 'Git Graph: set a main project')
  return (
    <Tooltip open={tip} onOpenChange={setTip}>
      <TooltipTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          aria-label={label}
          data-bot-panel-git-graph=""
          onClick={() => {
            setTip(false)
            void openBotMainProjectGitGraph(bot)
          }}
        >
          <GitGraph className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
