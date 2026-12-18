import { Mark, markInputRule, mergeAttributes } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    highlight: {
      toggleHighlight: () => ReturnType
    }
  }
}

const HIGHLIGHT_INPUT_RE = /(?:^|\s)(==([^=\s][^=]*?)==)$/

export const HighlightMark = Mark.create({
  name: 'highlight',

  parseHTML() {
    return [{ tag: 'mark' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes(HTMLAttributes, { class: 'mdsr-highlight' }), 0]
  },

  addCommands() {
    return {
      toggleHighlight:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name)
    }
  },

  addInputRules() {
    return [
      markInputRule({
        find: HIGHLIGHT_INPUT_RE,
        type: this.type
      })
    ]
  }
})
