import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { useDocumentDarkTheme } from '@/hooks/theme/use-document-dark-theme'
import { SettingsRow } from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { writeNativeChatAppearance } from '../../../native-chat/appearance/native-chat-appearance-write'
import { forgetUserThemeBackgroundUrl } from '@/lib/user-theme-background'
import {
  readUserThemeBackgroundChoice,
  withUserThemeBackgroundChoice,
  type UserThemeBackgroundChoice,
  type UserThemeBackgroundMode
} from '../../../../../../shared/theme-background/user-theme-background'
import { ThemeBackgroundSlot } from './ThemeBackgroundSlot'

function saveChoice(mode: UserThemeBackgroundMode, choice: UserThemeBackgroundChoice | null): void {
  void writeNativeChatAppearance((current) =>
    withUserThemeBackgroundChoice(current as Record<string, unknown> | undefined, mode, choice)
  )
}

const MODES: readonly UserThemeBackgroundMode[] = ['light', 'dark']

/**
 * Settings → Appearance → Background image: a picture from disk painted behind terminals and chats
 * in place of the theme's own (Paweł, 2026-11-08: "add option to change background of my theme,
 * via selecting images from disk"), one for the light theme and one for the dark (2026-12-01:
 * "i also need to option to select background image per light / dark theme"). Orca paints the one
 * matching the mode it shows, so System follows macOS. Every picked image stays in the gallery.
 */
export function ThemeBackgroundImageSetting({
  forceVisible
}: {
  forceVisible: boolean
}): React.JSX.Element {
  const surfaceOpacity = useAppStore((s) => s.settings?.terminalBackgroundOpacity ?? 1)
  const reduceEffects = useAppStore((s) => s.settings?.reduceVisualEffects === true)
  const dark = useDocumentDarkTheme()
  const [names, setNames] = useState<string[]>([])
  const refresh = useCallback(async () => {
    setNames(await window.api.settings.listThemeBackgrounds())
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])

  const add = async (): Promise<string | null> => {
    const result = await window.api.settings.pickThemeBackground()
    if (!result) {
      return null
    }
    if ('error' in result) {
      toast.error(
        translate('settings.themeBackground.notImage', 'Choose a PNG, JPEG, WebP or GIF image.')
      )
      return null
    }
    await refresh()
    return result.name
  }
  const remove = async (name: string): Promise<void> => {
    await window.api.settings.removeThemeBackground(name)
    forgetUserThemeBackgroundUrl(name)
    // Why light first: it may still follow the dark choice; clearing dark first would pin it to the
    // removed image.
    await writeNativeChatAppearance((current) => {
      let next = current as Record<string, unknown> | undefined
      for (const mode of MODES) {
        if (readUserThemeBackgroundChoice(next, mode)?.name === name) {
          next = withUserThemeBackgroundChoice(next, mode, null)
        }
      }
      return next
    })
    await refresh()
  }

  const title = translate('settings.themeBackground.title', 'Background image')
  const hidden = surfaceOpacity >= 1 || reduceEffects
  const description = hidden
    ? translate(
        'settings.themeBackground.hidden',
        'Shows behind terminals and chats once Terminal → Background Opacity is below 1 and Reduce Visual Effects is off.'
      )
    : translate(
        'settings.themeBackground.descriptionPerMode',
        'An image from your disk behind terminals and chats, in place of the theme’s own. Each mode has its own; Orca shows the one for the mode it is in.'
      )

  return (
    <SearchableSetting
      title={title}
      description={description}
      keywords={['background', 'image', 'wallpaper', 'picture', 'theme', 'light', 'dark']}
      forceVisible={forceVisible}
    >
      <SettingsRow label={title} description={description} alignTop control={null} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-3 pb-3">
        {MODES.map((mode) => (
          <ThemeBackgroundSlot
            key={mode}
            mode={mode}
            showing={(mode === 'dark') === dark}
            names={names}
            onChoose={(choice) => saveChoice(mode, choice)}
            onAdd={add}
            onRemove={(name) => void remove(name)}
          />
        ))}
      </div>
    </SearchableSetting>
  )
}
