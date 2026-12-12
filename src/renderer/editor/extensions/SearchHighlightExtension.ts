import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'

export interface SearchMatch {
  from: number
  to: number
}

export interface SearchState {
  query: string
  caseSensitive: boolean
  useRegex: boolean
  matches: SearchMatch[]
  activeIndex: number
}

export const searchPluginKey = new PluginKey<SearchState>('mdsrSearchHighlight')

function findMatchesInDoc(
  doc: PMNode,
  query: string,
  caseSensitive: boolean,
  useRegex: boolean
): SearchMatch[] {
  if (!query) return []
  let regex: RegExp
  try {
    const flags = caseSensitive ? 'g' : 'gi'
    if (useRegex) {
      regex = new RegExp(query, flags)
    } else {
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      regex = new RegExp(escaped, flags)
    }
  } catch {
    return []
  }

  const matches: SearchMatch[] = []
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return
    regex.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = regex.exec(node.text)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex += 1
        continue
      }
      matches.push({
        from: pos + m.index,
        to: pos + m.index + m[0].length
      })
    }
  })

  return matches
}

export const SearchHighlightExtension = Extension.create({
  name: 'searchHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchPluginKey,
        state: {
          init: () => ({
            query: '',
            caseSensitive: false,
            useRegex: false,
            matches: [],
            activeIndex: -1
          }),
          apply: (tr, prev) => {
            const meta = tr.getMeta(searchPluginKey) as Partial<SearchState> | undefined
            if (meta) {
              const query = meta.query !== undefined ? meta.query : prev.query
              const caseSensitive =
                meta.caseSensitive !== undefined ? meta.caseSensitive : prev.caseSensitive
              const useRegex = meta.useRegex !== undefined ? meta.useRegex : prev.useRegex
              const matches = findMatchesInDoc(tr.doc, query, caseSensitive, useRegex)
              let activeIndex =
                meta.activeIndex !== undefined ? meta.activeIndex : prev.activeIndex
              if (matches.length === 0) {
                activeIndex = -1
              } else if (activeIndex < 0 || activeIndex >= matches.length) {
                activeIndex = 0
              }
              return { query, caseSensitive, useRegex, matches, activeIndex }
            }

            if (tr.docChanged && prev.query) {
              const matches = findMatchesInDoc(
                tr.doc,
                prev.query,
                prev.caseSensitive,
                prev.useRegex
              )
              const activeIndex =
                matches.length === 0
                  ? -1
                  : Math.min(Math.max(0, prev.activeIndex), matches.length - 1)
              return { ...prev, matches, activeIndex }
            }

            return prev
          }
        },
        props: {
          decorations(state) {
            const searchState = searchPluginKey.getState(state)
            if (!searchState || searchState.matches.length === 0) {
              return DecorationSet.empty
            }
            const decos = searchState.matches.map((match, idx) =>
              Decoration.inline(match.from, match.to, {
                class:
                  idx === searchState.activeIndex
                    ? 'mdsr-search-match mdsr-search-match-active'
                    : 'mdsr-search-match'
              })
            )
            return DecorationSet.create(state.doc, decos)
          }
        }
      })
    ]
  }
})
