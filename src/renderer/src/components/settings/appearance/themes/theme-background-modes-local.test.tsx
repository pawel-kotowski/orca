// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ dark: true, store: null as unknown }))

// Why one store for both paths: the settings card reads `@/store`, the appearance write reads the
// store by its relative path; both must see the same state.
async function storeModule(): Promise<{ useAppStore: unknown }> {
  const { create } = await import('zustand')
  mocks.store ??= create<{
    settings: Record<string, unknown>
    updateSettings: (updates: Record<string, unknown>) => Promise<void>
  }>((set) => ({
    settings: {},
    updateSettings: async (updates) => set((s) => ({ settings: { ...s.settings, ...updates } }))
  }))
  return { useAppStore: mocks.store }
}
vi.mock('@/store', storeModule)
vi.mock('../../../../store/index', storeModule)
vi.mock('@/hooks/theme/use-document-dark-theme', () => ({
  useDocumentDarkTheme: () => mocks.dark
}))

import { useAppStore } from '@/store'
import { TooltipProvider } from '../../../ui/tooltip'
import { ThemeBackgroundImageSetting } from './ThemeBackgroundImageSetting'

const RIVER = '859f6e0c6880a9d1.jpg'
const SNOW = '23ac5a073a9db16f.jpg'
const river = { name: RIVER, opacity: 0.6, size: 'cover', position: 'center' }

function appearance(): Record<string, unknown> {
  const state = useAppStore.getState() as unknown as { settings: Record<string, unknown> }
  return (state.settings.nativeChatAppearance ?? {}) as Record<string, unknown>
}

async function renderSetting(): Promise<void> {
  render(
    <TooltipProvider>
      <ThemeBackgroundImageSetting forceVisible />
    </TooltipProvider>
  )
  await act(async () => {})
}

function slot(mode: 'light' | 'dark'): HTMLElement {
  return document.querySelector(`[data-theme-background-slot="${mode}"]`) as HTMLElement
}

beforeEach(() => {
  mocks.dark = true
  ;(useAppStore as unknown as { setState: (s: unknown) => void }).setState({
    settings: { terminalBackgroundOpacity: 0.9, nativeChatAppearance: { themeBackground: river } }
  })
  Object.assign(window, {
    api: {
      settings: {
        listThemeBackgrounds: vi.fn(async () => [RIVER, SNOW]),
        readThemeBackground: vi.fn(async () => null),
        pickThemeBackground: vi.fn(async () => ({ name: SNOW })),
        removeThemeBackground: vi.fn(async () => {})
      }
    }
  })
})
afterEach(cleanup)

describe('Settings → Background image, per light and dark theme', () => {
  it('shows a light and a dark card, marking the mode on screen', async () => {
    await renderSetting()
    expect(within(slot('light')).getByText('Light theme')).toBeTruthy()
    expect(within(slot('dark')).getByText('Dark theme')).toBeTruthy()
    expect(within(slot('dark')).queryByText('Showing now')).toBeTruthy()
    expect(within(slot('light')).queryByText('Showing now')).toBeNull()
  })

  it('keeps today’s image in both modes, then clears only the light one', async () => {
    await renderSetting()
    // Both cards offer Clear: the old single choice shows in both modes.
    const lightClear = within(slot('light')).getByRole('button', { name: /Clear/ })
    expect((lightClear as HTMLButtonElement).disabled).toBe(false)
    await act(async () => {
      fireEvent.click(lightClear)
    })
    await act(async () => {})
    expect(appearance().themeBackground).toEqual(river)
    expect(appearance().themeBackgroundLight).toBeNull()
    expect(
      (within(slot('light')).getByRole('button', { name: /Clear/ }) as HTMLButtonElement).disabled
    ).toBe(true)
    expect(within(slot('light')).getByText('Theme’s own')).toBeTruthy()
  })

  it('adds an image from disk for the light theme only', async () => {
    await renderSetting()
    await act(async () => {
      fireEvent.click(within(slot('light')).getAllByRole('button', { name: /Choose image…/ })[1]!)
    })
    // The gallery opens; pick From disk….
    await act(async () => {
      fireEvent.click(await screen.findByText('From disk…'))
    })
    await act(async () => {})
    expect(appearance().themeBackground).toEqual(river)
    expect((appearance().themeBackgroundLight as { name: string }).name).toBe(SNOW)
  })

  it('removing an image clears it from both modes', async () => {
    await renderSetting()
    const card = slot('dark')
    await act(async () => {
      fireEvent.click(within(card).getAllByRole('button', { name: /Choose image…/ })[0]!)
    })
    const removes = await screen.findAllByRole('button', { name: 'Remove this image' })
    await act(async () => {
      fireEvent.click(removes[0]!)
    })
    await act(async () => {})
    expect(appearance().themeBackground).toBeUndefined()
    expect(appearance().themeBackgroundLight).toBeNull()
  })
})
