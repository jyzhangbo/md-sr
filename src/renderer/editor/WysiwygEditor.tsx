import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { EditorState } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Link from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import Placeholder from '@tiptap/extension-placeholder'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Columns3,
  Rows3,
  Trash2
} from 'lucide-react'
import { useAppStore } from '../stores/appStore'
import { docToMarkdown, markdownToDoc } from './markdown/converter'
import { extractOutlineSections, moveOutlineSection } from './outlineMove'
import { EnhancedCodeBlock } from './extensions/CodeBlockExtension'
import { MathBlock, MathInline } from './extensions/MathExtensions'
import { MermaidBlock } from './extensions/MermaidExtension'
import { LocalAwareImage } from './extensions/ImageExtension'
import { HighlightMark } from './extensions/HighlightMark'
import { InlineStyleMark } from './extensions/InlineStyleMark'
import { CalloutBlock } from './extensions/CalloutExtension'
import { FrontmatterBlock } from './extensions/FrontmatterExtension'
import { FootnoteDef, FootnoteRef } from './extensions/FootnoteExtensions'
import { TocBlock } from './extensions/TocExtension'
import { TextBubbleMenu } from './TextBubbleMenu'
import {
  AlignedTableCell,
  AlignedTableHeader,
  lockTableColumnWidthsBeforeResize
} from './extensions/TableCellAlign'
import { FocusTypewriterExtension } from './extensions/FocusTypewriterExtension'
import { SearchHighlightExtension, searchPluginKey } from './extensions/SearchHighlightExtension'
import type { EditorFormatCommand, WysiwygHandle } from './editorTypes'
import {
  detectSlashTrigger,
  filterSlashCommands,
  findExactSlashCommand,
  formatCurrentDate,
  type SlashCommandItem
} from './slashCommands'
import { SlashCommandMenu } from './SlashCommandMenu'

interface WysiwygEditorProps {
  scrollContainerRef: React.RefObject<HTMLDivElement | null>
  onRequestMarkdownSync: (md: string) => void
  onOpenLocalLink?: (relativeHref: string, anchor?: string) => void
}

function normalizeAnchorSlug(raw: string): string {
  let decoded = raw.replace(/^#/, '').trim()
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // keep raw
  }
  return decoded
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export const WysiwygEditor = forwardRef<WysiwygHandle, WysiwygEditorProps>(
  ({ scrollContainerRef, onRequestMarkdownSync, onOpenLocalLink }, ref) => {
    const docLoadToken = useAppStore((s) => s.docLoadToken)
    const focusMode = useAppStore((s) => s.prefs.focusMode)
    const typewriterMode = useAppStore((s) => s.prefs.typewriterMode)
    const setOutline = useAppStore((s) => s.setOutline)
    const setActiveHeadingIndex = useAppStore((s) => s.setActiveHeadingIndex)
    const showToast = useAppStore((s) => s.showToast)

    const [inTable, setInTable] = useState(false)
    const [linkPrompt, setLinkPrompt] = useState<{ open: boolean; url: string }>({
      open: false,
      url: ''
    })
    const [slashMenu, setSlashMenu] = useState<{
      open: boolean
      query: string
      from: number
      to: number
      items: SlashCommandItem[]
      selectedIndex: number
      position: { left: number; top: number; flipUp: boolean }
    }>({
      open: false,
      query: '',
      from: 0,
      to: 0,
      items: [],
      selectedIndex: 0,
      position: { left: 0, top: 0, flipUp: false }
    })
    const slashMenuRef = useRef(slashMenu)
    slashMenuRef.current = slashMenu
    const dismissedSlashFromRef = useRef<number | null>(null)
    const execSlashRef = useRef<(item: SlashCommandItem, from: number, to: number) => void>(
      () => {}
    )
    const scrollToHeadingAnchorRef = useRef<(anchor: string) => boolean>(() => false)
    const isProgrammaticLoad = useRef(false)
    const lastLoadedTokenRef = useRef<number>(docLoadToken)
    const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const hostRef = useRef<HTMLDivElement>(null)

    const handleSaveAndInsertImageFiles = useCallback(
      async (files: File[], editorInstance: ReturnType<typeof useEditor>) => {
        if (!editorInstance || files.length === 0) return
        const { filePath, prefs } = useAppStore.getState()

        for (const file of files) {
          if (!file.type.startsWith('image/')) continue
          try {
            let savedRel = ''
            let localPath = ''
            try {
              localPath = window.mdsr.getPathForFile(file)
            } catch {
              localPath = ''
            }

            if (localPath) {
              const res = await window.mdsr.copyImageFile(
                filePath,
                localPath,
                prefs.imageSaveMode,
                prefs.imageCustomFolder
              )
              savedRel = res.relativePath
            } else {
              const base64 = await fileToBase64(file)
              const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'
              const name = file.name || `image.${ext}`
              const res = await window.mdsr.saveImageBuffer(
                filePath,
                name,
                base64,
                prefs.imageSaveMode,
                prefs.imageCustomFolder
              )
              savedRel = res.relativePath
            }

            if (savedRel) {
              editorInstance
                .chain()
                .focus()
                .setImage({ src: savedRel, alt: file.name.replace(/\.[^.]+$/, '') || 'image' })
                .run()
              showToast(`图片已保存至 ${savedRel}`)
            }
          } catch (err) {
            showToast(`图片保存失败：${err instanceof Error ? err.message : String(err)}`)
          }
        }
      },
      [showToast]
    )

    const editor = useEditor({
      extensions: [
        StarterKit.configure({
          codeBlock: false,
          heading: { levels: [1, 2, 3, 4, 5, 6] }
        }),
        EnhancedCodeBlock,
        MathInline,
        MathBlock,
        MermaidBlock,
        CalloutBlock,
        FrontmatterBlock,
        FootnoteRef,
        FootnoteDef,
        TocBlock,
        LocalAwareImage.configure({
          allowBase64: true
        }),
        HighlightMark,
        InlineStyleMark,
        Table.configure({
          resizable: true,
          cellMinWidth: 60,
          HTMLAttributes: { class: 'mdsr-table' }
        }),
        TableRow,
        AlignedTableCell,
        AlignedTableHeader,
        TaskList,
        TaskItem.configure({
          nested: true
        }),
        Link.configure({
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: { class: 'mdsr-link' }
        }),
        Underline,
        Placeholder.configure({
          placeholder: '开始写作，输入 / 呼出快捷命令（如 /dmk 代码块），或输入 # 标题、$$ 公式...'
        }),
        FocusTypewriterExtension.configure({
          isFocusMode: () => useAppStore.getState().prefs.focusMode,
          isTypewriterMode: () => useAppStore.getState().prefs.typewriterMode,
          getScrollContainer: () => scrollContainerRef.current
        }),
        SearchHighlightExtension
      ],
      content: markdownToDoc(useAppStore.getState().markdown),
      editorProps: {
        attributes: {
          class: 'mdsr-prosemirror',
          spellcheck: 'false'
        },
        handleKeyDown: (_view, event) => {
          const menu = slashMenuRef.current
          if (!menu.open) return false

          if (event.key === 'ArrowDown') {
            if (menu.items.length === 0) return false
            event.preventDefault()
            setSlashMenu((prev) => ({
              ...prev,
              selectedIndex: (prev.selectedIndex + 1) % prev.items.length
            }))
            return true
          }

          if (event.key === 'ArrowUp') {
            if (menu.items.length === 0) return false
            event.preventDefault()
            setSlashMenu((prev) => ({
              ...prev,
              selectedIndex: (prev.selectedIndex - 1 + prev.items.length) % prev.items.length
            }))
            return true
          }

          if (event.key === 'Enter' || event.key === 'Tab') {
            const target = menu.items[menu.selectedIndex]
            if (!target) return false
            event.preventDefault()
            execSlashRef.current(target, menu.from, menu.to)
            return true
          }

          if (event.key === ' ') {
            const exact = findExactSlashCommand(menu.query)
            if (exact) {
              event.preventDefault()
              execSlashRef.current(exact, menu.from, menu.to)
              return true
            }
            setSlashMenu((prev) => ({ ...prev, open: false }))
            return false
          }

          if (event.key === 'Escape') {
            event.preventDefault()
            dismissedSlashFromRef.current = menu.from
            setSlashMenu((prev) => ({ ...prev, open: false }))
            return true
          }

          return false
        },
        handleClick: (_view, _pos, event) => {
          const target = event.target as HTMLElement | null
          const linkEl = target?.closest('a')
          if (linkEl && (event.ctrlKey || event.metaKey)) {
            const href = linkEl.getAttribute('href')?.trim()
            if (href) {
              event.preventDefault()
              if (href.startsWith('#')) {
                scrollToHeadingAnchorRef.current(href)
              } else if (/^(https?:|mailto:|tel:)/i.test(href)) {
                void window.mdsr.openExternalUrl(href)
              } else {
                const hashIdx = href.indexOf('#')
                const filePart = hashIdx >= 0 ? href.slice(0, hashIdx) : href
                const anchorPart = hashIdx >= 0 ? href.slice(hashIdx + 1) : undefined
                onOpenLocalLink?.(filePart, anchorPart)
              }
              return true
            }
          }
          return false
        },
        handlePaste: (_view, event) => {
          const items = Array.from(event.clipboardData?.items ?? [])
          const imageFiles: File[] = []
          for (const item of items) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
              const f = item.getAsFile()
              if (f) imageFiles.push(f)
            }
          }
          if (imageFiles.length > 0) {
            event.preventDefault()
            void handleSaveAndInsertImageFiles(imageFiles, editor)
            return true
          }
          return false
        },
        handleDrop: (_view, event) => {
          const files = Array.from(event.dataTransfer?.files ?? [])
          const imageFiles = files.filter((f) => f.type.startsWith('image/'))
          if (imageFiles.length > 0) {
            event.preventDefault()
            void handleSaveAndInsertImageFiles(imageFiles, editor)
            return true
          }
          return false
        }
      },
      onUpdate: ({ editor: ed }) => {
        const sections = extractOutlineSections(ed.state.doc)
        setOutline(sections)
        setInTable(ed.isActive('table'))

        if (isProgrammaticLoad.current) return

        // Update slash command trigger state
        const { selection } = ed.state
        if (selection.empty && !ed.isActive('codeBlock')) {
          const { $from } = selection
          const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\0', '\0')
          const match = detectSlashTrigger(textBefore)
          if (match) {
            const from = $from.start() + match.slashOffsetInBlock
            const to = $from.pos
            if (dismissedSlashFromRef.current !== from) {
              dismissedSlashFromRef.current = null
              const items = filterSlashCommands(match.query)
              try {
                const coords = ed.view.coordsAtPos(to)
                const menuW = 290
                const menuH = 310
                const left = Math.min(Math.max(12, coords.left), window.innerWidth - menuW - 12)
                const flipUp = coords.bottom + menuH > window.innerHeight - 36
                const top = flipUp ? coords.top - 6 : coords.bottom + 6
                setSlashMenu({
                  open: true,
                  query: match.query,
                  from,
                  to,
                  items,
                  selectedIndex: 0,
                  position: { left, top, flipUp }
                })
              } catch {
                setSlashMenu((prev) => (prev.open ? { ...prev, open: false } : prev))
              }
            }
          } else {
            dismissedSlashFromRef.current = null
            setSlashMenu((prev) => (prev.open ? { ...prev, open: false } : prev))
          }
        } else {
          setSlashMenu((prev) => (prev.open ? { ...prev, open: false } : prev))
        }

        if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
        syncTimerRef.current = setTimeout(() => {
          const md = docToMarkdown(ed.getJSON())
          onRequestMarkdownSync(md)
        }, 120)
      },
      onSelectionUpdate: ({ editor: ed }) => {
        setInTable(ed.isActive('table'))
        const pos = ed.state.selection.from
        const sections = useAppStore.getState().outline
        let activeIdx = -1
        for (let i = 0; i < sections.length; i++) {
          if (pos >= sections[i].pos) {
            activeIdx = i
          } else {
            break
          }
        }
        setActiveHeadingIndex(activeIdx)

        // Close slash menu if caret moved outside the active slash token
        const curMenu = slashMenuRef.current
        if (curMenu.open) {
          const { selection } = ed.state
          if (!selection.empty || selection.from < curMenu.from || selection.from > curMenu.to) {
            setSlashMenu((prev) => ({ ...prev, open: false }))
          }
        }
      }
    })

    // Sync external document loads (new file, open file, switch tab, reload from disk, switch back from source mode)
    // 使用全新 EditorState 替换文档，彻底隔离并清空撤销/重做历史栈，防止 Ctrl+Z 撤回成其他文件的内容
    useEffect(() => {
      if (!editor) return
      if (lastLoadedTokenRef.current === docLoadToken) {
        setOutline(extractOutlineSections(editor.state.doc))
        return
      }
      lastLoadedTokenRef.current = docLoadToken

      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current)
        syncTimerRef.current = null
      }

      isProgrammaticLoad.current = true
      const md = useAppStore.getState().markdown
      try {
        const nextDoc = editor.schema.nodeFromJSON(markdownToDoc(md))
        const nextState = EditorState.create({
          doc: nextDoc,
          plugins: editor.state.plugins
        })
        editor.view.updateState(nextState)
      } catch {
        editor.commands.setContent(markdownToDoc(md), false)
        const resetState = EditorState.create({
          doc: editor.state.doc,
          plugins: editor.state.plugins
        })
        editor.view.updateState(resetState)
      }
      setInTable(false)
      setSlashMenu((prev) => (prev.open ? { ...prev, open: false } : prev))
      setOutline(extractOutlineSections(editor.state.doc))
      requestAnimationFrame(() => {
        isProgrammaticLoad.current = false
      })
    }, [docLoadToken, editor, setOutline])

    // Refresh Focus/Typewriter decorations when toggled
    useEffect(() => {
      if (!editor) return
      editor.view.dispatch(editor.state.tr.setMeta('mdsrFocusRefresh', Date.now()))
    }, [focusMode, typewriterMode, editor])

    useEffect(() => {
      return () => {
        if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
      }
    }, [])

    // 处理表格原生交互：
    // 1. 防止 ProseMirror 拦截 .tableWrapper 横向滚动条的鼠标拖动
    // 2. 开始拖拽列宽前固化各列当前宽度，使表格总宽可自由超过页面宽度
    useEffect(() => {
      const host = hostRef.current
      if (!host) return
      const handleTableMouseDownCapture = (event: MouseEvent) => {
        const target = event.target as HTMLElement | null
        if (!target) return

        if (target.classList.contains('tableWrapper') && target.scrollWidth > target.clientWidth) {
          const rect = target.getBoundingClientRect()
          // clientHeight 不包含横向滚动条高度，落在此区域即点击在滚动条上
          if (event.clientY >= rect.top + target.clientHeight) {
            event.stopPropagation()
            return
          }
        }

        if (editor && event.button === 0) {
          lockTableColumnWidthsBeforeResize(editor, target, 60)
        }
      }
      host.addEventListener('mousedown', handleTableMouseDownCapture, true)
      return () => {
        host.removeEventListener('mousedown', handleTableMouseDownCapture, true)
      }
    }, [editor])

    const scrollToDocPos = useCallback(
      (pos: number) => {
        if (!editor) return
        const clamped = Math.min(Math.max(1, pos + 1), editor.state.doc.content.size)
        editor.chain().focus().setTextSelection(clamped).run()
        requestAnimationFrame(() => {
          try {
            const coords = editor.view.coordsAtPos(clamped)
            const container = scrollContainerRef.current
            if (container) {
              const rect = container.getBoundingClientRect()
              const targetTop = container.scrollTop + (coords.top - rect.top) - 72
              container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' })
            }
          } catch {
            // ignore
          }
        })
      },
      [editor, scrollContainerRef]
    )

    const scrollToHeadingAnchor = useCallback(
      (anchor: string): boolean => {
        if (!editor) return false
        const sections = extractOutlineSections(editor.state.doc)
        const rawTarget = anchor.replace(/^#/, '').trim().toLowerCase()
        const slugTarget = normalizeAnchorSlug(anchor)
        const matched =
          sections.find((s) => s.text.trim().toLowerCase() === rawTarget) ||
          sections.find((s) => normalizeAnchorSlug(s.text) === slugTarget) ||
          sections.find((s) => normalizeAnchorSlug(s.text).includes(slugTarget))
        if (!matched) {
          showToast(`未找到对应标题：#${anchor.replace(/^#/, '')}`)
          return false
        }
        scrollToDocPos(matched.pos)
        return true
      },
      [editor, scrollToDocPos, showToast]
    )
    scrollToHeadingAnchorRef.current = scrollToHeadingAnchor

    const runFormatCommand = useCallback(
      (cmd: EditorFormatCommand) => {
        if (!editor) return
        const chain = editor.chain().focus()
        switch (cmd) {
          case 'heading-1':
            chain.toggleHeading({ level: 1 }).run()
            break
          case 'heading-2':
            chain.toggleHeading({ level: 2 }).run()
            break
          case 'heading-3':
            chain.toggleHeading({ level: 3 }).run()
            break
          case 'heading-4':
            chain.toggleHeading({ level: 4 }).run()
            break
          case 'heading-5':
            chain.toggleHeading({ level: 5 }).run()
            break
          case 'heading-6':
            chain.toggleHeading({ level: 6 }).run()
            break
          case 'paragraph':
            chain.setParagraph().run()
            break
          case 'bold':
            chain.toggleBold().run()
            break
          case 'italic':
            chain.toggleItalic().run()
            break
          case 'underline':
            chain.toggleUnderline().run()
            break
          case 'strike':
            chain.toggleStrike().run()
            break
          case 'highlight':
            chain.toggleHighlight().run()
            break
          case 'code':
            chain.toggleCode().run()
            break
          case 'link': {
            const prevUrl = String(editor.getAttributes('link').href || 'https://')
            setLinkPrompt({ open: true, url: prevUrl })
            break
          }
          case 'blockquote':
            chain.toggleBlockquote().run()
            break
          case 'callout':
            chain
              .insertContent({
                type: 'calloutBlock',
                attrs: { calloutType: 'note', title: '' },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: '在此输入提示内容...' }] }]
              })
              .run()
            break
          case 'toc':
            chain.insertContent({ type: 'tocBlock' }).run()
            break
          case 'bulletList':
            chain.toggleBulletList().run()
            break
          case 'orderedList':
            chain.toggleOrderedList().run()
            break
          case 'taskList':
            chain.toggleTaskList().run()
            break
          case 'codeBlock':
            chain.toggleCodeBlock().run()
            break
          case 'mathBlock':
            chain.insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run()
            break
          case 'mathInline':
            chain.insertContent({ type: 'mathInline', attrs: { latex: '' } }).run()
            break
          case 'mermaidBlock':
            chain
              .insertContent({
                type: 'mermaidBlock',
                attrs: { code: 'flowchart LR\n  A[开始] --> B[结束]' }
              })
              .run()
            break
          case 'table':
            chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            break
          case 'horizontalRule':
            chain.setHorizontalRule().run()
            break
          case 'undo':
            chain.undo().run()
            break
          case 'redo':
            chain.redo().run()
            break
        }
      },
      [editor]
    )

    execSlashRef.current = (item, from, to) => {
      if (!editor) return
      setSlashMenu((prev) => ({ ...prev, open: false }))
      dismissedSlashFromRef.current = null

      const clampedFrom = Math.max(0, Math.min(from, editor.state.doc.content.size))
      const clampedTo = Math.max(clampedFrom, Math.min(to, editor.state.doc.content.size))
      editor.chain().focus().deleteRange({ from: clampedFrom, to: clampedTo }).run()

      if (item.kind === 'date') {
        editor.chain().focus().insertContent(formatCurrentDate(false)).run()
      } else if (item.kind === 'datetime') {
        editor.chain().focus().insertContent(formatCurrentDate(true)).run()
      } else if (item.command) {
        runFormatCommand(item.command)
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        getEditor: () => editor,
        getMarkdownNow: () => {
          if (!editor) return useAppStore.getState().markdown
          if (syncTimerRef.current) {
            clearTimeout(syncTimerRef.current)
            syncTimerRef.current = null
          }
          return docToMarkdown(editor.getJSON())
        },
        scrollToPos: scrollToDocPos,
        scrollToHeadingAnchor,
        moveSection: (source, target, position) => {
          if (!editor) return false
          const tr = editor.state.tr
          const moved = moveOutlineSection(tr, source, target, position)
          if (!moved) return false
          editor.view.dispatch(tr.scrollIntoView())
          const nextSections = extractOutlineSections(editor.state.doc)
          setOutline(nextSections)
          const md = docToMarkdown(editor.getJSON())
          onRequestMarkdownSync(md)
          return true
        },
        execCommand: runFormatCommand,
        insertText: (text: string) => {
          if (!editor) return
          editor.chain().focus().insertContent(text).run()
        },
        searchUpdate: (query, caseSensitive, useRegex) => {
          if (!editor) return { count: 0, active: 0 }
          const tr = editor.state.tr.setMeta(searchPluginKey, {
            query,
            caseSensitive,
            useRegex,
            activeIndex: 0
          })
          editor.view.dispatch(tr)
          const st = searchPluginKey.getState(editor.state)
          if (st && st.matches.length > 0 && st.activeIndex >= 0) {
            const m = st.matches[st.activeIndex]
            scrollToDocPos(m.from - 1)
          }
          return {
            count: st?.matches.length ?? 0,
            active: st && st.matches.length > 0 ? st.activeIndex + 1 : 0
          }
        },
        searchStep: (delta) => {
          if (!editor) return { count: 0, active: 0 }
          const st = searchPluginKey.getState(editor.state)
          if (!st || st.matches.length === 0) return { count: 0, active: 0 }
          const nextIdx = (st.activeIndex + delta + st.matches.length) % st.matches.length
          editor.view.dispatch(editor.state.tr.setMeta(searchPluginKey, { activeIndex: nextIdx }))
          const match = st.matches[nextIdx]
          if (match) scrollToDocPos(match.from - 1)
          return { count: st.matches.length, active: nextIdx + 1 }
        },
        replaceCurrent: (replacement) => {
          if (!editor) return { count: 0, active: 0 }
          const st = searchPluginKey.getState(editor.state)
          if (!st || st.matches.length === 0 || st.activeIndex < 0) {
            return { count: 0, active: 0 }
          }
          const match = st.matches[st.activeIndex]
          const tr = editor.state.tr.insertText(replacement, match.from, match.to)
          editor.view.dispatch(tr)
          const updated = searchPluginKey.getState(editor.state)
          return {
            count: updated?.matches.length ?? 0,
            active: updated && updated.matches.length > 0 ? updated.activeIndex + 1 : 0
          }
        },
        replaceAll: (query, replacement, caseSensitive, useRegex) => {
          if (!editor || !query) return 0
          const tr1 = editor.state.tr.setMeta(searchPluginKey, {
            query,
            caseSensitive,
            useRegex,
            activeIndex: 0
          })
          editor.view.dispatch(tr1)
          const st = searchPluginKey.getState(editor.state)
          if (!st || st.matches.length === 0) return 0
          const count = st.matches.length
          const tr = editor.state.tr
          for (let i = st.matches.length - 1; i >= 0; i--) {
            const m = st.matches[i]
            tr.insertText(replacement, m.from, m.to)
          }
          editor.view.dispatch(tr)
          return count
        },
        clearSearch: () => {
          if (!editor) return
          editor.view.dispatch(
            editor.state.tr.setMeta(searchPluginKey, {
              query: '',
              matches: [],
              activeIndex: -1
            })
          )
        }
      }),
      [editor, onRequestMarkdownSync, runFormatCommand, scrollToDocPos, setOutline]
    )

    const setColumnAlign = (align: 'left' | 'center' | 'right') => {
      if (!editor) return
      editor.chain().focus().setCellAttribute('textAlign', align).run()
    }

    const applyLink = () => {
      if (!editor) return
      const url = linkPrompt.url.trim()
      if (!url) {
        editor.chain().focus().unsetLink().run()
      } else {
        editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
      }
      setLinkPrompt({ open: false, url: '' })
    }

    return (
      <div
        ref={hostRef}
        className={`mdsr-wysiwyg-host ${focusMode ? 'is-focus-mode' : ''} ${
          typewriterMode ? 'is-typewriter-mode' : ''
        }`}
      >
        {inTable && editor && (
          <div className="mdsr-table-toolbar no-print" contentEditable={false}>
            <button
              type="button"
              onClick={() => editor.chain().focus().addRowBefore().run()}
              title="上方插入行"
            >
              <Rows3 size={13} /> +上行
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().addRowAfter().run()}
              title="下方插入行"
            >
              <Rows3 size={13} /> +下行
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().addColumnBefore().run()}
              title="左侧插入列"
            >
              <Columns3 size={13} /> +左列
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().addColumnAfter().run()}
              title="右侧插入列"
            >
              <Columns3 size={13} /> +右列
            </button>
            <span className="mdsr-toolbar-sep" />
            <button type="button" onClick={() => setColumnAlign('left')} title="左对齐">
              <AlignLeft size={13} />
            </button>
            <button type="button" onClick={() => setColumnAlign('center')} title="居中对齐">
              <AlignCenter size={13} />
            </button>
            <button type="button" onClick={() => setColumnAlign('right')} title="右对齐">
              <AlignRight size={13} />
            </button>
            <span className="mdsr-toolbar-sep" />
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteRow().run()}
              title="删除当前行"
            >
              删行
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteColumn().run()}
              title="删除当前列"
            >
              删列
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => editor.chain().focus().deleteTable().run()}
              title="删除整个表格"
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}

        {linkPrompt.open && (
          <div className="mdsr-link-dialog no-print">
            <span>插入 / 编辑链接：</span>
            <input
              autoFocus
              value={linkPrompt.url}
              placeholder="https://example.com"
              onChange={(e) => setLinkPrompt({ ...linkPrompt, url: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyLink()
                if (e.key === 'Escape') setLinkPrompt({ open: false, url: '' })
              }}
            />
            <button type="button" className="primary" onClick={applyLink}>
              确定
            </button>
            <button
              type="button"
              onClick={() => setLinkPrompt({ open: false, url: '' })}
            >
              取消
            </button>
          </div>
        )}

        <EditorContent editor={editor} />

        <TextBubbleMenu editor={editor} onExecCommand={runFormatCommand} />

        <SlashCommandMenu
          open={slashMenu.open}
          query={slashMenu.query}
          items={slashMenu.items}
          selectedIndex={slashMenu.selectedIndex}
          position={slashMenu.position}
          onHoverIndex={(idx) =>
            setSlashMenu((prev) => ({ ...prev, selectedIndex: idx }))
          }
          onSelect={(item) => execSlashRef.current(item, slashMenu.from, slashMenu.to)}
        />
      </div>
    )
  }
)

WysiwygEditor.displayName = 'WysiwygEditor'
