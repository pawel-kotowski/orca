// Local (glass build): Bot settings › Project › Main project, the project whose Git Graph the bot's Home
// header opens. Lists Orca's Git projects; None clears it.
import { useEffect, useRef, useState } from 'react'
import { FolderGit2 } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotUpdateParams } from '../../../../../shared/rpc-contract/bots-params'
import { SettingsInsetGroup, SettingsInsetRow } from '../settings-view/BotSettingsRows'
import {
  setBotSettingsPlace,
  useBotSettingsPlace
} from '../../../lib/bots/settings/bot-settings-place'
import { botMainProject, botMainProjectChoices } from './bot-main-project-local'

const NONE = '__none__'

function ProjectDot({ color }: { color: string }): React.JSX.Element {
  return (
    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
  )
}

export function BotMainProjectSettingsGroup({
  bot,
  update
}: {
  bot: Bot
  update: (updates: BotUpdateParams['updates']) => Promise<Bot | null>
}): React.JSX.Element {
  const t = useTranslate()
  const repos = useAppStore((state) => state.repos)
  const choices = botMainProjectChoices(repos)
  const current = botMainProject(bot, repos)
  const title = t('local.bots.mainProject.title', 'Main project')
  // The Home's Git Graph button, with no main project yet, lands here with the picker open.
  const place = useBotSettingsPlace('panel', bot)
  const focus = place?.focus === 'main-project'
  const [open, setOpen] = useState(false)
  const rowRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!focus || !place) {
      return
    }
    setBotSettingsPlace('panel', { ...place, focus: undefined })
    rowRef.current?.scrollIntoView({ block: 'nearest' })
    setOpen(true)
  }, [focus, place])
  return (
    <SettingsInsetGroup
      title={t('local.bots.mainProject.group', 'Git Graph')}
      foot={t(
        'local.bots.mainProject.foot',
        'The Git Graph button at the top of its Home opens this project’s graph.'
      )}
    >
      <div ref={rowRef} data-bot-main-project-row="">
        <SettingsInsetRow
          icon={<FolderGit2 />}
          title={title}
          end={
            <Select
              open={open}
              onOpenChange={setOpen}
              value={current?.id ?? NONE}
              onValueChange={(next) => void update({ mainProject: next === NONE ? null : next })}
            >
              <SelectTrigger size="xs" aria-label={title}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t('local.bots.mainProject.none', 'None')}</SelectItem>
                {choices.length > 0 ? <SelectSeparator /> : null}
                {choices.map((repo) => (
                  <SelectItem key={repo.id} value={repo.id}>
                    <span className="flex items-center gap-2">
                      <ProjectDot color={repo.badgeColor} />
                      <span>{repo.displayName}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
      </div>
    </SettingsInsetGroup>
  )
}
