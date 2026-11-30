import { describe, expect, it } from 'vitest'
import { launchAgentFromCommand } from './command-launch-agent'

describe('launchAgentFromCommand for Antigravity', () => {
  it.each([
    ['agy', 'antigravity'],
    ['agy --model gemini-4-neon-high --conversation abc', 'antigravity'],
    ['agy-as personal --effort high', 'antigravity'],
    ['~/.local/bin/agy', 'antigravity'],
    ['~/.agents/bin/agy-as work', 'antigravity'],
    [
      '"/Users/pawel/Library/Application Support/orca/agent-runtimes/agy/1.5.20/agy" --conversation c-1',
      'antigravity'
    ],
    [
      "'/Users/pawel/Library/Application Support/orca/agent-runtimes/agy/1.5.20/agy' --model gemini-4-neon-high",
      'antigravity'
    ],
    [
      '/Users/pawel/Library/Application\\ Support/orca/agent-runtimes/agy/1.5.20/agy --effort low',
      'antigravity'
    ],
    ['FOO=1 BAR=2 exec agy --conversation c-2', 'antigravity'],
    ['env AGY_FOO=bar agy-as personal', 'antigravity']
  ])('%s -> %s', (command, expected) => {
    expect(launchAgentFromCommand(command)).toBe(expected)
  })

  it.each(['echo agy', 'agy-helper --run', 'npm run agy', 'ls /path/to/agy'])(
    'leaves %s a terminal',
    (command) => {
      expect(launchAgentFromCommand(command)).toBeUndefined()
    }
  )
})
