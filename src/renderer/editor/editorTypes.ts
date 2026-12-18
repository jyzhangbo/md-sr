import type { Editor } from '@tiptap/react'
import type { OutlineItem } from '@shared/types'
import type { DropPosition } from './outlineMove'

export type EditorFormatCommand =
  | 'heading-1'
  | 'heading-2'
  | 'heading-3'
  | 'heading-4'
  | 'heading-5'
  | 'heading-6'
  | 'paragraph'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'highlight'
  | 'code'
  | 'link'
  | 'blockquote'
  | 'callout'
  | 'toc'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'codeBlock'
  | 'mathBlock'
  | 'mathInline'
  | 'mermaidBlock'
  | 'table'
  | 'horizontalRule'
  | 'undo'
  | 'redo'

export interface WysiwygHandle {
  getEditor: () => Editor | null
  getMarkdownNow: () => string
  scrollToPos: (pos: number) => void
  scrollToHeadingAnchor: (anchor: string) => boolean
  moveSection: (source: OutlineItem, target: OutlineItem, position: DropPosition) => boolean
  execCommand: (cmd: EditorFormatCommand) => void
  insertText: (text: string) => void
  searchUpdate: (query: string, caseSensitive: boolean, useRegex: boolean) => { count: number; active: number }
  searchStep: (delta: 1 | -1) => { count: number; active: number }
  replaceCurrent: (replacement: string) => { count: number; active: number }
  replaceAll: (query: string, replacement: string, caseSensitive: boolean, useRegex: boolean) => number
  clearSearch: () => void
}

export interface SourceEditorHandle {
  focus: () => void
  insertText: (text: string) => void
  searchUpdate: (query: string, caseSensitive: boolean, useRegex: boolean) => { count: number; active: number }
  searchStep: (delta: 1 | -1) => { count: number; active: number }
  replaceCurrent: (replacement: string) => { count: number; active: number }
  replaceAll: (query: string, replacement: string, caseSensitive: boolean, useRegex: boolean) => number
  clearSearch: () => void
}
