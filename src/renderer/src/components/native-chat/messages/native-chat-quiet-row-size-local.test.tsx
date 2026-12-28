// @vitest-environment happy-dom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { NativeChatReasoningRow } from './reasoning/NativeChatReasoningRow'
import { NativeChatAgentMessageRow } from './rows/NativeChatAgentMessageRow'
import { NativeChatEventRow } from './events/NativeChatEventRow'

describe('native chat quiet rows match ran-steps font size (text-xs)', () => {
  it('renders reasoning rows at text-xs instead of normal AI prose text-sm', () => {
    const { container } = render(
      <NativeChatReasoningRow
        thoughts={[
          {
            id: 'reasoning-1',
            role: 'reasoning',
            blocks: [{ type: 'text', text: 'Checking files' }],
            timestamp: 1000,
            source: 'transcript'
          }
        ]}
      />
    )
    const button = container.querySelector('button')
    expect(button).not.toBeNull()
    expect(container.firstElementChild?.className).toContain('text-xs')
    expect(container.firstElementChild?.className).not.toContain('text-sm')
    expect(button?.innerHTML).toContain('text-xs')
    expect(button?.innerHTML).not.toContain('text-sm')
  })

  it('renders agent message / worker update rows at text-xs', () => {
    const { container } = render(
      <TooltipProvider>
        <NativeChatAgentMessageRow
          icon={<span />}
          kind="Update from worker"
          lead="Update from worker"
          names={() => <span>Mos answers at once</span>}
          spokenNames="Mos answers at once"
          preview="Ready"
          more
          timestamp={1000}
          details={<div>Full message</div>}
          disclosureKey="test-agent-row"
        />
      </TooltipProvider>
    )
    const row = container.querySelector('.group\\/agent-row')
    expect(row).not.toBeNull()
    expect(row?.className).toContain('text-xs')
    expect(row?.className).not.toContain('text-sm')
  })

  it('renders event rows at text-xs', () => {
    const { container } = render(
      <TooltipProvider>
        <NativeChatEventRow icon={<span />} label="Subagent finished" timestamp={1000}>
          <span>Subagent finished</span>
        </NativeChatEventRow>
      </TooltipProvider>
    )
    const row = container.querySelector('.group\\/event-row')
    expect(row).not.toBeNull()
    expect(row?.className).toContain('text-xs')
    expect(row?.className).not.toContain('text-sm')
  })
})
