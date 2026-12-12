import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const focusPluginKey = new PluginKey('mdsrFocusMode')

export interface FocusTypewriterOptions {
  isFocusMode: () => boolean
  isTypewriterMode: () => boolean
  getScrollContainer: () => HTMLElement | null
}

export const FocusTypewriterExtension = Extension.create<FocusTypewriterOptions>({
  name: 'focusTypewriter',

  addOptions() {
    return {
      isFocusMode: () => false,
      isTypewriterMode: () => false,
      getScrollContainer: () => null
    }
  },

  addProseMirrorPlugins() {
    const options = this.options

    return [
      new Plugin({
        key: focusPluginKey,
        props: {
          decorations(state) {
            if (!options.isFocusMode()) return DecorationSet.empty
            const { $from } = state.selection
            if ($from.depth < 1) return DecorationSet.empty
            const topStart = $from.before(1)
            const topEnd = $from.after(1)
            return DecorationSet.create(state.doc, [
              Decoration.node(topStart, topEnd, {
                class: 'mdsr-focus-active'
              })
            ])
          }
        },
        view() {
          return {
            update(view, prevState) {
              if (!options.isTypewriterMode()) return
              const selectionChanged =
                !prevState ||
                !prevState.selection.eq(view.state.selection) ||
                !prevState.doc.eq(view.state.doc)
              if (!selectionChanged || !view.hasFocus()) return

              const container = options.getScrollContainer()
              if (!container) return

              requestAnimationFrame(() => {
                try {
                  const coords = view.coordsAtPos(view.state.selection.from)
                  const containerRect = container.getBoundingClientRect()
                  const relativeTop = coords.top - containerRect.top
                  const targetOffset = containerRect.height * 0.44
                  const delta = relativeTop - targetOffset
                  if (Math.abs(delta) > 12) {
                    container.scrollBy({
                      top: delta,
                      behavior: 'smooth'
                    })
                  }
                } catch {
                  // Ignore coords lookup errors during transient transactions
                }
              })
            }
          }
        }
      })
    ]
  }
})
