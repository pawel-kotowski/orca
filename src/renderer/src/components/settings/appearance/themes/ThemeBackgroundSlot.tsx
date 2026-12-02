import { useEffect, useState } from 'react'
import { ImageOff, ImagePlus, Moon, Sun, X } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { translate } from '@/i18n/i18n'
import { Button } from '../../../ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../../../ui/popover'
import { Slider } from '../../../ui/slider'
import { SettingsSegmentedControl } from '../../form-controls/SettingsFormControls'
import { useUserThemeBackgroundChoice, userThemeBackgroundUrl } from '@/lib/user-theme-background'
import type {
  UserThemeBackgroundChoice,
  UserThemeBackgroundMode,
  UserThemeBackgroundPosition,
  UserThemeBackgroundSize,
  UserThemeBackgroundTarget
} from '../../../../../../shared/theme-background/user-theme-background'

const DEFAULT_STRENGTH = 0.6

function useImageUrl(name: string | null): string | null {
  const [loaded, setLoaded] = useState<{ name: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!name) {
      return
    }
    let live = true
    void userThemeBackgroundUrl(name).then((url) => live && setLoaded({ name, url }))
    return () => {
      live = false
    }
  }, [name])
  return name && loaded?.name === name ? loaded.url : null
}

/** The chosen image as the window paints it: its fit, anchor and strength over the mode's base. */
function Preview({
  mode,
  choice
}: {
  mode: UserThemeBackgroundMode
  choice: UserThemeBackgroundChoice | null
}): React.JSX.Element {
  const url = useImageUrl(choice?.name ?? null)
  return (
    <div
      className={cn(
        'relative aspect-[16/9] w-full overflow-hidden rounded-md',
        mode === 'dark' ? 'bg-neutral-900 text-neutral-400' : 'bg-neutral-100 text-neutral-500'
      )}
    >
      {choice && url ? (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `url(${JSON.stringify(url)})`,
            backgroundSize: choice.size === 'tile' ? 'auto' : choice.size,
            backgroundRepeat: choice.size === 'tile' ? 'repeat' : 'no-repeat',
            backgroundPosition: choice.position,
            opacity: choice.opacity
          }}
        />
      ) : choice ? null : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs">
          <ImageOff className="size-4" />
          {translate('settings.themeBackground.none', 'Theme’s own')}
        </div>
      )}
    </div>
  )
}

function GalleryImage({
  name,
  selected,
  onSelect,
  onRemove
}: {
  name: string
  selected: boolean
  onSelect: () => void
  onRemove: () => void
}): React.JSX.Element {
  const url = useImageUrl(name)
  return (
    <div className="group/thumb relative">
      <button
        type="button"
        aria-pressed={selected}
        aria-label={translate('settings.themeBackground.use', 'Use this image')}
        onClick={onSelect}
        className={cn(
          'block h-14 w-24 cursor-pointer overflow-hidden rounded-md border bg-muted bg-cover bg-center outline-none focus-visible:ring-2 focus-visible:ring-ring',
          selected ? 'border-primary ring-2 ring-primary/60' : 'border-border hover:border-ring'
        )}
        style={url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined}
      />
      <button
        type="button"
        aria-label={translate('settings.themeBackground.remove', 'Remove this image')}
        onClick={onRemove}
        className="absolute -right-1.5 -top-1.5 hidden size-5 cursor-pointer items-center justify-center rounded-full border border-border bg-popover text-muted-foreground shadow-sm hover:text-foreground group-hover/thumb:flex focus-visible:flex"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

function ControlRow({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

/** One mode's background: what it shows, a gallery to pick from (or add to), and how it sits. */
export function ThemeBackgroundSlot({
  mode,
  target,
  showing,
  names,
  onChoose,
  onAdd,
  onRemove
}: {
  mode: UserThemeBackgroundMode
  target?: UserThemeBackgroundTarget
  /** Orca is in this mode now, so this is the image on screen. */
  showing: boolean
  names: string[]
  onChoose: (choice: UserThemeBackgroundChoice | null) => void
  onAdd: () => Promise<string | null>
  onRemove: (name: string) => void
}): React.JSX.Element {
  const choice = useUserThemeBackgroundChoice(mode, target)
  const [open, setOpen] = useState(false)
  const label =
    mode === 'dark'
      ? translate('settings.themeBackground.dark', 'Dark theme')
      : translate('settings.themeBackground.light', 'Light theme')
  const select = (name: string): void => {
    onChoose({
      name,
      opacity: choice?.opacity ?? DEFAULT_STRENGTH,
      size: choice?.size ?? 'cover',
      position: choice?.position ?? 'center'
    })
    setOpen(false)
  }
  const update = (patch: Partial<UserThemeBackgroundChoice>): void => {
    if (choice) {
      onChoose({ ...choice, ...patch })
    }
  }
  const add = async (): Promise<void> => {
    // Why close first: the macOS file dialog takes focus, and an open popover would sit over it.
    setOpen(false)
    const name = await onAdd()
    if (name) {
      select(name)
    }
  }
  const ModeIcon = mode === 'dark' ? Moon : Sun

  return (
    <section
      aria-label={label}
      data-theme-background-slot={mode}
      className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border p-3"
    >
      <div className="flex items-center gap-1.5 text-sm font-medium">
        <ModeIcon className="size-3.5 text-muted-foreground" />
        {label}
        {showing ? (
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {translate('settings.themeBackground.showing', 'Showing now')}
          </span>
        ) : null}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={translate('settings.themeBackground.choose', 'Choose image…')}
            className="block w-full cursor-pointer rounded-md border border-border outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Preview mode={mode} choice={choice} />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto max-w-[22rem] p-3">
          <div className="flex flex-wrap gap-2.5">
            {names.map((name) => (
              <GalleryImage
                key={name}
                name={name}
                selected={choice?.name === name}
                onSelect={() => select(name)}
                onRemove={() => onRemove(name)}
              />
            ))}
            <button
              type="button"
              onClick={() => void add()}
              className="flex h-14 w-24 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border border-dashed border-border text-xs text-muted-foreground outline-none hover:border-ring hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ImagePlus className="size-4" />
              {translate('settings.themeBackground.fromDisk', 'From disk…')}
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="xs"
          onClick={() => (names.length ? setOpen(true) : void add())}
        >
          <ImagePlus />
          {translate('settings.themeBackground.choose', 'Choose image…')}
        </Button>
        <Button variant="ghost" size="xs" disabled={!choice} onClick={() => onChoose(null)}>
          <X />
          {translate('settings.themeBackground.clear', 'Clear')}
        </Button>
      </div>
      {choice ? (
        <div className="flex flex-col gap-2 pt-0.5">
          <ControlRow label={translate('settings.themeBackground.strength', 'Strength')}>
            <div className="flex w-40 items-center gap-2">
              <Slider
                value={[choice.opacity]}
                min={0.05}
                max={1}
                step={0.05}
                thumbLabels={[translate('settings.themeBackground.strength', 'Strength')]}
                onValueChange={([value]) => update({ opacity: value ?? DEFAULT_STRENGTH })}
              />
              <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">
                {Math.round(choice.opacity * 100)}%
              </span>
            </div>
          </ControlRow>
          <ControlRow label={translate('settings.themeBackground.fit', 'Fit')}>
            <SettingsSegmentedControl<UserThemeBackgroundSize>
              size="sm"
              value={choice.size}
              onChange={(size) => update({ size })}
              options={[
                { value: 'cover', label: translate('settings.themeBackground.cover', 'Fill') },
                { value: 'contain', label: translate('settings.themeBackground.contain', 'Fit') },
                { value: 'tile', label: translate('settings.themeBackground.tile', 'Tile') }
              ]}
            />
          </ControlRow>
          <ControlRow label={translate('settings.themeBackground.position', 'Anchor')}>
            <SettingsSegmentedControl<UserThemeBackgroundPosition>
              size="sm"
              wrap
              value={choice.position}
              onChange={(position) => update({ position })}
              options={(['center', 'top', 'bottom', 'left', 'right'] as const).map((value) => ({
                value,
                label: translate(
                  `settings.themeBackground.at.${value}`,
                  value[0]!.toUpperCase() + value.slice(1)
                )
              }))}
            />
          </ControlRow>
        </div>
      ) : null}
    </section>
  )
}
