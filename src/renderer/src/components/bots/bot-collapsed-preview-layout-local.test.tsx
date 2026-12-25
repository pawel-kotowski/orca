// @vitest-environment happy-dom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SidebarSectionHeader } from '@/components/sidebar/SidebarSectionHeader'
import { BotCollapsedPreview } from './sidebar/rows/BotCollapsedPreview'

describe('collapsed Bots bar layout', () => {
  it('right-aligns collapsed bot avatars', () => {
    const { container } = render(
      <BotCollapsedPreview facts={[]} onOpenBot={() => {}} onRenameBot={() => {}} />
    )
    const preview = container.querySelector('[data-bot-preview]')
    expect(preview).not.toBeNull()
    expect(preview?.className).toContain('justify-end')
    expect(preview?.className).not.toContain('justify-center')
  })

  it('drops top margin on the collapsed Bots section header so the bar stays compact', () => {
    const { container: collapsedContainer } = render(
      <TooltipProvider>
        <SidebarSectionHeader
          title="Bots"
          sectionId="bots"
          actions={null}
          fold={{ collapsed: true, label: 'Expand Bots', onToggle: () => {} }}
        />
      </TooltipProvider>
    )
    const collapsedHeader = collapsedContainer.querySelector('[data-sidebar-section-header="bots"]')
    expect(collapsedHeader).not.toBeNull()
    expect(collapsedHeader?.className).not.toContain('mt-2')

    const { container: expandedContainer } = render(
      <TooltipProvider>
        <SidebarSectionHeader
          title="Bots"
          sectionId="bots"
          actions={null}
          fold={{ collapsed: false, label: 'Collapse Bots', onToggle: () => {} }}
        />
      </TooltipProvider>
    )
    const expandedHeader = expandedContainer.querySelector('[data-sidebar-section-header="bots"]')
    expect(expandedHeader).not.toBeNull()
    expect(expandedHeader?.className).toContain('mt-2')
  })
})
