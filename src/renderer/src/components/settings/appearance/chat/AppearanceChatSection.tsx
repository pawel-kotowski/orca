import { SettingsSwitchRow } from '../../form-controls/SettingsFormControls'
import {
  nativeChatFinishedTurnsOpen,
  nativeChatShowsBareWorkingLine,
  nativeChatSoleCallAsLine,
  nativeChatActivityFollowsConversation,
  nativeChatActivityHoverChat,
  nativeChatWorkspaceHoverDetails,
  nativeChatColors,
  nativeChatLightText,
  nativeChatLinkPlainClick,
  nativeChatCompactComposer,
  nativeChatShowsComposerWorkspaceLine,
  nativeChatCtrlEnterSendsNow,
  nativeChatToolStepsOpen,
  DEFAULT_NATIVE_CHAT_CODE_FONT_SIZE,
  DEFAULT_NATIVE_CHAT_FONT_SIZE,
  NATIVE_CHAT_COLOR_KEYS,
  DEFAULT_NATIVE_CHAT_LINE_HEIGHT,
  MAX_NATIVE_CHAT_CODE_FONT_SIZE,
  MAX_NATIVE_CHAT_FONT_SIZE,
  MAX_NATIVE_CHAT_LINE_HEIGHT,
  MIN_NATIVE_CHAT_CODE_FONT_SIZE,
  MIN_NATIVE_CHAT_FONT_SIZE,
  MIN_NATIVE_CHAT_LINE_HEIGHT,
  normalizeNativeChatAppearanceSettings,
  type NativeChatColorKey,
  resetNativeChatAppearanceSettings,
  resolveNativeChatAppearanceSettings,
  type NativeChatAppearanceSettings
} from '../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import { useAppStore } from '../../../../store/index'
import { formatPrimaryShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { isMacPlatform } from '@/components/terminal-pane/links/terminal-link-open-hints'
import { useTranslate } from '@/i18n/use-translate'
import { AppearanceChatContrastControls } from './AppearanceChatContrastControls'
import { AppearanceChatImageOverlaySetting } from './AppearanceChatImageOverlaySetting'
import { ChatFontFamilySetting } from './ChatFontFamilySetting'
import { Button } from '../../../ui/button'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import {
  ColorField,
  NumberField,
  SettingsRow,
  SettingsSegmentedControl
} from '../../form-controls/SettingsFormControls'
import {
  chatTerminalControlledHint,
  chatTerminalControlledTooltip,
  getChatAppearanceEntriesByKey,
  getChatWidthOptions
} from './chat-appearance-search'
import { writeNativeChatAppearance } from '../../../native-chat/appearance/native-chat-appearance-write'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'

// Why: approximate the themes' chat colors so a picker opens near the current color.
const CHAT_COLOR_PICKER_START: Record<NativeChatColorKey, string> = {
  textColorLight: '#363636',
  textColorDark: '#c8c8c8',
  userBubbleColorLight: '#f5f5f5',
  userBubbleColorDark: '#262626'
}

export type AppearanceChatSectionProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  forceVisiblePrimary?: boolean
  fontSuggestions?: string[]
  onRequestFontSuggestions?: () => void
}

export function AppearanceChatSection({
  settings,
  updateSettings,
  fontSuggestions,
  onRequestFontSuggestions,
  forceVisiblePrimary = false
}: AppearanceChatSectionProps): React.JSX.Element {
  const t = useTranslate()
  const appearance = resolveNativeChatAppearanceSettings(settings.nativeChatAppearance)
  const matching = appearance.matchTerminalInterface
  const keybindings = useAppStore((state) => state.keybindings)
  const increase = formatPrimaryShortcutLabel('zoom.in', keybindings)
  const decrease = formatPrimaryShortcutLabel('zoom.out', keybindings)
  const entries = getChatAppearanceEntriesByKey({ increase, decrease }, t)
  const update = (updates: NativeChatAppearanceSettings): void => {
    void writeNativeChatAppearance(
      (current) => normalizeNativeChatAppearanceSettings({ ...current, ...updates }),
      updateSettings
    )
  }
  return (
    <>
      <AppearanceChatContrastControls
        appearance={appearance}
        onChange={update}
        forceVisiblePrimary={forceVisiblePrimary}
      />
      <AppearanceChatImageOverlaySetting
        value={appearance.imageOverlayOpacity}
        onChange={update}
        forceVisible={forceVisiblePrimary}
      />
      <SettingsSwitchRow
        label={t('settings.chat.appearance.chatColors', 'Colour from the terminal theme')}
        description={t(
          'settings.chat.appearance.chatColorsDescription',
          "Step icons by kind, links, code, headings, list markers and your messages take colours from the terminal theme's palette. Off keeps the chat in its text colours."
        )}
        checked={nativeChatColors(settings)}
        onChange={() => update({ chatColors: !nativeChatColors(settings) })}
      />
      <SettingsSwitchRow
        label={t('settings.chat.appearance.lightText', 'Light text')}
        description={t(
          'settings.chat.appearance.lightTextDescription',
          'Set the chat at a light weight, with bold at medium. Suits wide, airy fonts.'
        )}
        checked={nativeChatLightText(settings)}
        onChange={() => update({ lightText: !nativeChatLightText(settings) })}
      />
      <SettingsRow
        label={t('settings.chat.appearance.linkPlainClick', 'Link click opens')}
        description={t(
          'settings.chat.appearance.linkPlainClickDescription',
          "Where a plain click on a web link opens: Orca's browser, or Chrome in the profile of the project's default Claude account. {{shortcut}}-click opens the other.",
          { shortcut: isMacPlatform() ? 'Cmd' : 'Ctrl' }
        )}
        control={
          <SettingsSegmentedControl
            size="sm"
            ariaLabel={t('settings.chat.appearance.linkPlainClick', 'Link click opens')}
            value={nativeChatLinkPlainClick(settings)}
            onChange={(linkPlainClick) => update({ linkPlainClick })}
            options={[
              {
                value: 'orca',
                label: t('settings.chat.appearance.linkPlainClickOrca', 'Orca browser')
              },
              {
                value: 'chrome',
                label: t('settings.chat.appearance.linkPlainClickChrome', 'Chrome profile')
              }
            ]}
          />
        }
      />
      <SettingsSwitchRow
        label={t('settings.chat.appearance.toolStepsOpen', 'Show every tool step')}
        description={t(
          'settings.chat.appearance.toolStepsOpenDescription',
          'Runs of commands and tools list each step, headed by what the agent said it does. Off folds each run into one line.'
        )}
        checked={nativeChatToolStepsOpen(settings)}
        onChange={() => update({ toolStepsOpen: !nativeChatToolStepsOpen(settings) })}
      />
      <SettingsSwitchRow
        label={t('settings.chat.appearance.finishedTurnsOpen', 'Keep everything the agent said')}
        description={t(
          'settings.chat.appearance.finishedTurnsOpenDescription',
          'A finished turn stays open with every message the agent wrote while working, as the terminal shows it. Off folds the turn behind its answer.'
        )}
        checked={nativeChatFinishedTurnsOpen(settings)}
        onChange={() => update({ finishedTurnsOpen: !nativeChatFinishedTurnsOpen(settings) })}
      />
      <SettingsSwitchRow
        label={t('settings.chat.appearance.bareWorkingLine', 'Show Working… under the last step')}
        description={t(
          'settings.chat.appearance.bareWorkingLineDescription',
          'The turn bar already counts the time; this adds a line saying the agent is working when nothing more specific is known.'
        )}
        checked={nativeChatShowsBareWorkingLine(settings)}
        onChange={() => update({ bareWorkingLine: !nativeChatShowsBareWorkingLine(settings) })}
      />
      <SettingsSwitchRow
        label={t(
          'settings.chat.appearance.soleCallAsLine',
          'Show a single command as its own step'
        )}
        description={t(
          'settings.chat.appearance.soleCallAsLineDescription',
          'A run of one command opens straight to its code and output, without a run header above it.'
        )}
        checked={nativeChatSoleCallAsLine(settings)}
        onChange={() => update({ soleCallAsLine: !nativeChatSoleCallAsLine(settings) })}
      />
      <SettingsSwitchRow
        label={t('settings.chat.appearance.compactComposer', 'Compact message box')}
        description={t(
          'settings.chat.appearance.compactComposerDescription',
          'One line with only Attach, the model and option pickers, and Stop while the agent works. Enter sends.'
        )}
        checked={nativeChatCompactComposer(settings)}
        onChange={() => update({ compactComposer: !nativeChatCompactComposer(settings) })}
      />
      <SettingsSwitchRow
        label={t(
          'settings.chat.appearance.composerWorkspaceLine',
          "Show Orca's workspace line under the message box"
        )}
        description={t(
          'settings.chat.appearance.composerWorkspaceLineDescription',
          'The machine, folder, worktree and branch under the box. Off leaves only the limits and place line.'
        )}
        checked={nativeChatShowsComposerWorkspaceLine(settings)}
        onChange={() =>
          update({ composerWorkspaceLine: !nativeChatShowsComposerWorkspaceLine(settings) })
        }
      />
      <SettingsSwitchRow
        label={t(
          'settings.chat.appearance.ctrlEnterSendsNow',
          'Ctrl+Enter sends now while the agent works'
        )}
        description={t(
          'settings.chat.appearance.ctrlEnterSendsNowDescription',
          'While the agent works, Ctrl+Enter sends the message right away and Enter holds it until the turn ends; with Queue follow-ups off it is the other way round. In Claude chats that run in their terminal and in structured chats.'
        )}
        checked={nativeChatCtrlEnterSendsNow(settings)}
        onChange={() => update({ ctrlEnterSendsNow: !nativeChatCtrlEnterSendsNow(settings) })}
      />
      <SettingsSwitchRow
        label={t(
          'settings.chat.appearance.activityFollowsConversation',
          'Activity view follows the conversation'
        )}
        description={t(
          'settings.chat.appearance.activityFollowsConversationDescription',
          'Each card shows the first and latest prompt, the latest steps and the answer.'
        )}
        checked={nativeChatActivityFollowsConversation(settings)}
        onChange={() =>
          update({ activityFollowsConversation: !nativeChatActivityFollowsConversation(settings) })
        }
      />
      <SettingsSwitchRow
        label={t(
          'settings.chat.appearance.activityHoverDetails',
          'Show details when hovering an activity card'
        )}
        description={t(
          'settings.chat.appearance.activityHoverDetailsDescription',
          "Hovering a card opens Orca's details card for it. When off, a click anywhere on a card opens its workspace."
        )}
        checked={nativeChatActivityHoverChat(settings)}
        onChange={() => update({ activityHoverChat: !nativeChatActivityHoverChat(settings) })}
      />
      <SettingsSwitchRow
        label={t(
          'settings.chat.appearance.workspaceHoverDetails',
          'Show details when hovering a workspace card'
        )}
        description={t(
          'settings.chat.appearance.workspaceHoverDetailsDescription',
          'In the Projects view, hovering a workspace card opens its details: branch, issue, review and notes.'
        )}
        checked={nativeChatWorkspaceHoverDetails(settings)}
        onChange={() =>
          update({ workspaceHoverDetails: !nativeChatWorkspaceHoverDetails(settings) })
        }
      />
      <ChatFontFamilySetting
        settings={settings}
        onChange={(fontFamily) => update({ fontFamily })}
        fontSuggestions={fontSuggestions}
        onRequestFontSuggestions={onRequestFontSuggestions}
        forceVisible={forceVisiblePrimary}
      />
      <SearchableSetting
        id={entries.textSize.targetSectionId}
        {...entries.textSize}
        forceVisible={forceVisiblePrimary}
      >
        <NumberField
          label={entries.textSize.title}
          description={matching ? chatTerminalControlledHint(t) : entries.textSize.description}
          value={appearance.fontSize}
          defaultValue={matching ? undefined : DEFAULT_NATIVE_CHAT_FONT_SIZE}
          disabled={matching}
          disabledReason={chatTerminalControlledTooltip(t)}
          min={MIN_NATIVE_CHAT_FONT_SIZE}
          max={MAX_NATIVE_CHAT_FONT_SIZE}
          integer
          suffix={t('settings.appearance.chat.pixels', 'px')}
          onChange={(fontSize) => update({ fontSize })}
        />
      </SearchableSetting>
      <SearchableSetting
        id={entries.codeTextSize.targetSectionId}
        {...entries.codeTextSize}
        forceVisible={forceVisiblePrimary}
      >
        <NumberField
          label={entries.codeTextSize.title}
          description={matching ? chatTerminalControlledHint(t) : entries.codeTextSize.description}
          value={appearance.codeFontSize}
          defaultValue={matching ? undefined : DEFAULT_NATIVE_CHAT_CODE_FONT_SIZE}
          disabled={matching}
          disabledReason={chatTerminalControlledTooltip(t)}
          min={MIN_NATIVE_CHAT_CODE_FONT_SIZE}
          max={MAX_NATIVE_CHAT_CODE_FONT_SIZE}
          integer
          suffix={t('settings.appearance.chat.pixels', 'px')}
          onChange={(codeFontSize) => update({ codeFontSize })}
        />
      </SearchableSetting>
      <SearchableSetting
        id={entries.lineHeight.targetSectionId}
        {...entries.lineHeight}
        forceVisible={forceVisiblePrimary}
      >
        <NumberField
          label={entries.lineHeight.title}
          description={entries.lineHeight.description}
          value={appearance.lineHeight}
          defaultValue={DEFAULT_NATIVE_CHAT_LINE_HEIGHT}
          min={MIN_NATIVE_CHAT_LINE_HEIGHT}
          max={MAX_NATIVE_CHAT_LINE_HEIGHT}
          step={0.1}
          placeholder={`${MIN_NATIVE_CHAT_LINE_HEIGHT}-${MAX_NATIVE_CHAT_LINE_HEIGHT}`}
          onChange={(lineHeight) => update({ lineHeight })}
        />
      </SearchableSetting>
      <SearchableSetting
        id={entries.width.targetSectionId}
        {...entries.width}
        forceVisible={forceVisiblePrimary}
      >
        <SettingsRow
          label={entries.width.title}
          description={entries.width.description}
          control={
            <SettingsSegmentedControl
              value={appearance.width}
              onChange={(width) => update({ width })}
              options={getChatWidthOptions(t)}
              ariaLabel={entries.width.title}
            />
          }
        />
      </SearchableSetting>
      {NATIVE_CHAT_COLOR_KEYS.map((key) => (
        <SearchableSetting
          key={key}
          id={entries[key].targetSectionId}
          {...entries[key]}
          forceVisible={forceVisiblePrimary}
        >
          <ColorField
            label={entries[key].title}
            description={entries[key].description}
            value={settings.nativeChatAppearance?.[key] ?? ''}
            fallback={CHAT_COLOR_PICKER_START[key]}
            onChange={(color) => update({ [key]: color })}
          />
        </SearchableSetting>
      ))}
      <SearchableSetting
        id={entries.reset.targetSectionId}
        {...entries.reset}
        forceVisible={forceVisiblePrimary}
      >
        <SettingsRow
          label={entries.reset.title}
          description={entries.reset.description}
          control={
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void writeNativeChatAppearance(resetNativeChatAppearanceSettings, updateSettings)
              }
            >
              {t('settings.appearance.chat.reset', 'Reset')}
            </Button>
          }
        />
      </SearchableSetting>
    </>
  )
}
