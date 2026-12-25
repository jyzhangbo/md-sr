import { beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '../src/renderer/stores/appStore'

describe('useAppStore multi-tab save and external change isolation', () => {
  beforeEach(() => {
    // Reset to a fresh pair of tabs before each test
    useAppStore.getState().loadDocument({
      filePath: 'C:\\docs\\a.md',
      name: 'a.md',
      content: 'initial A',
      isUntitled: false
    })
    const tabAId = useAppStore.getState().activeTabId
    useAppStore.getState().updateMarkdownFromEditor('edited A')

    const tabB = useAppStore.getState().openInTab({
      filePath: 'C:\\docs\\b.md',
      name: 'b.md',
      content: 'initial B'
    })
    useAppStore.getState().updateMarkdownFromEditor('edited B')

    // Ensure tabB is active and tabA is inactive & dirty
    expect(useAppStore.getState().activeTabId).toBe(tabB.id)
    expect(useAppStore.getState().tabs.find((t) => t.id === tabAId)?.isDirty).toBe(true)
  })

  it('markSaved on an inactive tab clears only that tab dirty state without mutating the active mirror', () => {
    const stateBefore = useAppStore.getState()
    const tabA = stateBefore.tabs.find((t) => t.filePath === 'C:\\docs\\a.md')!
    const tabB = stateBefore.tabs.find((t) => t.filePath === 'C:\\docs\\b.md')!

    useAppStore.getState().markSaved('C:\\docs\\a.md', 'a.md', tabA.id)

    const stateAfter = useAppStore.getState()
    const updatedA = stateAfter.tabs.find((t) => t.id === tabA.id)!
    const updatedB = stateAfter.tabs.find((t) => t.id === tabB.id)!

    expect(updatedA.isDirty).toBe(false)
    expect(updatedA.lastSavedAt).not.toBeNull()

    // Active tab mirror must remain untouched (still tabB)
    expect(stateAfter.activeTabId).toBe(tabB.id)
    expect(stateAfter.filePath).toBe('C:\\docs\\b.md')
    expect(stateAfter.fileName).toBe('b.md')
    expect(stateAfter.isDirty).toBe(true)
    expect(updatedB.isDirty).toBe(true)
  })

  it('setExternalChanged with targetFilePath marks only matching tab and respects active tab mirror', () => {
    const tabA = useAppStore.getState().tabs.find((t) => t.filePath === 'C:\\docs\\a.md')!
    const tabB = useAppStore.getState().tabs.find((t) => t.filePath === 'C:\\docs\\b.md')!

    // External change on inactive tabA (with normalized slash/case variation)
    useAppStore.getState().setExternalChanged(true, 'c:/docs/a.md')

    let after = useAppStore.getState()
    expect(after.tabs.find((t) => t.id === tabA.id)?.externalChanged).toBe(true)
    expect(after.tabs.find((t) => t.id === tabB.id)?.externalChanged).toBe(false)
    expect(after.externalChanged).toBe(false)

    // Switch to tabA and verify mirror picks up its externalChanged flag
    useAppStore.getState().switchTab(tabA.id)
    expect(useAppStore.getState().externalChanged).toBe(true)

    // Clear and re-trigger external change while tabA is active
    useAppStore.getState().setExternalChanged(false, 'C:\\docs\\a.md')
    expect(useAppStore.getState().externalChanged).toBe(false)
    expect(useAppStore.getState().tabs.find((t) => t.id === tabA.id)?.externalChanged).toBe(false)

    useAppStore.getState().setExternalChanged(true, 'C:\\docs\\a.md')
    after = useAppStore.getState()
    expect(after.externalChanged).toBe(true)
    expect(after.tabs.find((t) => t.id === tabA.id)?.externalChanged).toBe(true)
  })
})
