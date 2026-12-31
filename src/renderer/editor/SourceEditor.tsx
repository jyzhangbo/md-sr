import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { EditorState, Compartment, Transaction } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown as cmMarkdown } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { oneDark } from '@codemirror/theme-one-dark'
import { defaultHighlightStyle, syntaxHighlighting, bracketMatching } from '@codemirror/language'
import { BUILTIN_THEMES } from '@shared/constants'
import { useAppStore } from '../stores/appStore'
import type { SourceEditorHandle } from './editorTypes'

interface SourceEditorProps {
  value: string
  onChange: (nextMarkdown: string) => void
}

interface RangeMatch {
  from: number
  to: number
}

function findTextMatches(
  text: string,
  query: string,
  caseSensitive: boolean,
  useRegex: boolean
): RangeMatch[] {
  if (!query) return []
  let regex: RegExp
  try {
    const flags = caseSensitive ? 'g' : 'gi'
    regex = useRegex
      ? new RegExp(query, flags)
      : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags)
  } catch {
    return []
  }

  const results: RangeMatch[] = []
  let m: RegExpExecArray | null
  while ((m = regex.exec(text)) !== null) {
    if (m[0].length === 0) {
      regex.lastIndex += 1
      continue
    }
    results.push({ from: m.index, to: m.index + m[0].length })
  }
  return results
}

const lightThemeExtension = EditorView.theme({
  '&': {
    backgroundColor: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    height: '100%'
  },
  '.cm-gutters': {
    backgroundColor: 'var(--bg-primary)',
    color: 'var(--text-muted)',
    borderRight: '1px solid var(--border-color)'
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--bg-hover)'
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--accent)'
  }
})

export const SourceEditor = forwardRef<SourceEditorHandle, SourceEditorProps>(
  ({ value, onChange }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const themeCompartment = useRef(new Compartment())
    const onChangeRef = useRef(onChange)
    onChangeRef.current = onChange

    const matchesRef = useRef<RangeMatch[]>([])
    const activeIdxRef = useRef<number>(-1)

    const themeId = useAppStore((s) => s.prefs.theme)
    const customThemes = useAppStore((s) => s.customThemes)
    const docLoadToken = useAppStore((s) => s.docLoadToken)
    const lastLoadedTokenRef = useRef<number>(docLoadToken)

    const isDark = (() => {
      const builtin = BUILTIN_THEMES.find((t) => t.id === themeId)
      if (builtin) return builtin.isDark
      const custom = customThemes.find((t) => t.id === themeId)
      return custom?.isDark ?? false
    })()

    const createEditorExtensions = (dark: boolean) => [
      lineNumbers(),
      highlightActiveLine(),
      drawSelection(),
      history(),
      bracketMatching(),
      EditorView.lineWrapping,
      cmMarkdown({ codeLanguages: languages }),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      themeCompartment.current.of(dark ? oneDark : lightThemeExtension),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChangeRef.current(update.state.doc.toString())
        }
      })
    ]

    useEffect(() => {
      if (!containerRef.current) return

      const state = EditorState.create({
        doc: value,
        extensions: createEditorExtensions(isDark)
      })

      const view = new EditorView({
        state,
        parent: containerRef.current
      })
      viewRef.current = view
      view.focus()

      return () => {
        view.destroy()
        viewRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        effects: themeCompartment.current.reconfigure(isDark ? oneDark : lightThemeExtension)
      })
    }, [isDark])

    // 切换标签页或外部重载文档时，重建 EditorState 以彻底清空撤销历史，避免 Ctrl+Z 串文件
    useEffect(() => {
      const view = viewRef.current
      if (!view || lastLoadedTokenRef.current === docLoadToken) return
      lastLoadedTokenRef.current = docLoadToken
      const latestMd = useAppStore.getState().markdown
      view.setState(
        EditorState.create({
          doc: latestMd,
          extensions: createEditorExtensions(isDark)
        })
      )
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docLoadToken])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      const current = view.state.doc.toString()
      if (current !== value) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
          annotations: Transaction.addToHistory.of(false)
        })
      }
    }, [value])

    const selectMatchAt = (index: number) => {
      const view = viewRef.current
      const m = matchesRef.current[index]
      if (!view || !m) return
      view.dispatch({
        selection: { anchor: m.from, head: m.to },
        scrollIntoView: true
      })
    }

    useImperativeHandle(ref, () => ({
      focus: () => viewRef.current?.focus(),
      insertText: (text: string) => {
        const view = viewRef.current
        if (!view) return
        const { from, to } = view.state.selection.main
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length }
        })
        view.focus()
      },
      searchUpdate: (query, caseSensitive, useRegex) => {
        const view = viewRef.current
        if (!view) return { count: 0, active: 0 }
        const text = view.state.doc.toString()
        const matches = findTextMatches(text, query, caseSensitive, useRegex)
        matchesRef.current = matches
        activeIdxRef.current = matches.length > 0 ? 0 : -1
        if (matches.length > 0) selectMatchAt(0)
        return { count: matches.length, active: matches.length > 0 ? 1 : 0 }
      },
      searchStep: (delta) => {
        const matches = matchesRef.current
        if (matches.length === 0) return { count: 0, active: 0 }
        const nextIdx = (activeIdxRef.current + delta + matches.length) % matches.length
        activeIdxRef.current = nextIdx
        selectMatchAt(nextIdx)
        return { count: matches.length, active: nextIdx + 1 }
      },
      replaceCurrent: (replacement) => {
        const view = viewRef.current
        const idx = activeIdxRef.current
        const m = matchesRef.current[idx]
        if (!view || !m) return { count: matchesRef.current.length, active: idx + 1 }
        view.dispatch({
          changes: { from: m.from, to: m.to, insert: replacement },
          selection: { anchor: m.from + replacement.length }
        })
        matchesRef.current.splice(idx, 1)
        const nextLen = matchesRef.current.length
        activeIdxRef.current = nextLen > 0 ? Math.min(idx, nextLen - 1) : -1
        return { count: nextLen, active: nextLen > 0 ? activeIdxRef.current + 1 : 0 }
      },
      replaceAll: (query, replacement, caseSensitive, useRegex) => {
        const view = viewRef.current
        if (!view || !query) return 0
        const text = view.state.doc.toString()
        const matches = findTextMatches(text, query, caseSensitive, useRegex)
        if (matches.length === 0) return 0
        const changes = matches.map((m) => ({ from: m.from, to: m.to, insert: replacement }))
        view.dispatch({ changes })
        matchesRef.current = []
        activeIdxRef.current = -1
        return matches.length
      },
      clearSearch: () => {
        matchesRef.current = []
        activeIdxRef.current = -1
      }
    }))

    return <div className="mdsr-source-editor" ref={containerRef} />
  }
)

SourceEditor.displayName = 'SourceEditor'
