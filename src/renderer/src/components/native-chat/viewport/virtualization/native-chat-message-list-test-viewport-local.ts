// Local: upstream retired this helper with its fixture suites (#41617); the local list tests still need it.
const TEST_VIEWPORT_HEIGHT_PX = 1_000_000
const TEST_ROW_HEIGHT_PX = 48

// virtual-core reads the viewport's clientHeight (3.19+) and each row's offsetHeight.
const MEASURED_PROPERTIES = ['offsetHeight', 'clientHeight'] as const

/** Give non-windowing component tests a measurable viewport that contains every fixture row. */
export function installNativeChatMessageListTestViewport(): () => void {
  const originals = MEASURED_PROPERTIES.map(
    (name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const
  )
  for (const [name, original] of originals) {
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement): number {
        // The readable wrapper (#68004) is what the virtualizer measures once the scroller
        // extends behind the dock.
        if (
          this.hasAttribute('data-native-chat-scroll') ||
          this.hasAttribute('data-native-chat-viewport')
        ) {
          return TEST_VIEWPORT_HEIGHT_PX
        }
        if (this.dataset.index !== undefined) {
          return TEST_ROW_HEIGHT_PX
        }
        return original?.get?.call(this) ?? 0
      }
    })
  }
  return () => {
    for (const [name, original] of originals) {
      if (original) {
        Object.defineProperty(HTMLElement.prototype, name, original)
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, name)
      }
    }
  }
}
