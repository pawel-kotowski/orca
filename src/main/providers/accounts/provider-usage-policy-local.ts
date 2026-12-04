import { isTuiAgentEnabled } from '../../../shared/agent-launch/catalog/tui-agent-selection'
import type {
  GatedUsageProvider,
  ProviderUsagePolicy,
  ProviderUsagePolicyContext
} from '../../rate-limits/service/service-types'
import { resolveProviderUsagePolicy } from './provider-usage-policy'

type UsagePolicyArgs = Parameters<typeof resolveProviderUsagePolicy>

/**
 * Local build: Antigravity quota is polled whenever the Antigravity agent is enabled, even with its
 * status-bar meter hidden. Chat footers and Orca's idle compaction read that quota, and upstream
 * (#54524) turned hiding the meter into an opt-out of polling. Before upstream gated it, the local
 * build forced the same through `setAntigravityUsageEnabledResolver(() => true)`.
 */
export function resolveLocalProviderUsagePolicy(
  provider: GatedUsageProvider,
  settings: UsagePolicyArgs[1],
  ui: UsagePolicyArgs[2],
  context: ProviderUsagePolicyContext
): ProviderUsagePolicy {
  if (provider === 'antigravity' && isTuiAgentEnabled('antigravity', settings.disabledTuiAgents)) {
    return 'enabled'
  }
  return resolveProviderUsagePolicy(provider, settings, ui, context)
}
