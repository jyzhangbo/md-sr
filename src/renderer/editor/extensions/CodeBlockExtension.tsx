import React, { useMemo, useState } from 'react'
import CodeBlock from '@tiptap/extension-code-block'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'
import hljs from 'highlight.js/lib/core'
import typescript from 'highlight.js/lib/languages/typescript'
import javascript from 'highlight.js/lib/languages/javascript'
import python from 'highlight.js/lib/languages/python'
import bash from 'highlight.js/lib/languages/bash'
import powershell from 'highlight.js/lib/languages/powershell'
import json from 'highlight.js/lib/languages/json'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import sql from 'highlight.js/lib/languages/sql'
import go from 'highlight.js/lib/languages/go'
import rust from 'highlight.js/lib/languages/rust'
import java from 'highlight.js/lib/languages/java'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import yaml from 'highlight.js/lib/languages/yaml'
import markdown from 'highlight.js/lib/languages/markdown'
import diff from 'highlight.js/lib/languages/diff'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import plaintext from 'highlight.js/lib/languages/plaintext'
import ini from 'highlight.js/lib/languages/ini'
import properties from 'highlight.js/lib/languages/properties'
import { Check, Copy } from 'lucide-react'
import { useAppStore } from '../../stores/appStore'

// 仅注册常用语言，避免全量引入 190+ 种语法规则占用大量首屏内存
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('python', python)
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('powershell', powershell)
hljs.registerLanguage('json', json)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('css', css)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('go', go)
hljs.registerLanguage('rust', rust)
hljs.registerLanguage('java', java)
hljs.registerLanguage('c', c)
hljs.registerLanguage('cpp', cpp)
hljs.registerLanguage('csharp', csharp)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('markdown', markdown)
hljs.registerLanguage('diff', diff)
hljs.registerLanguage('dockerfile', dockerfile)
hljs.registerLanguage('plaintext', plaintext)
hljs.registerLanguage('ini', ini)
hljs.registerLanguage('properties', properties)
hljs.registerAliases(['ts', 'tsx'], { languageName: 'typescript' })
hljs.registerAliases(['js', 'jsx'], { languageName: 'javascript' })
hljs.registerAliases(['py'], { languageName: 'python' })
hljs.registerAliases(['sh', 'shell', 'zsh'], { languageName: 'bash' })
hljs.registerAliases(['ps1', 'pwsh'], { languageName: 'powershell' })
hljs.registerAliases(['html', 'htm', 'svg'], { languageName: 'xml' })
hljs.registerAliases(['yml'], { languageName: 'yaml' })
hljs.registerAliases(['md'], { languageName: 'markdown' })
hljs.registerAliases(['cs'], { languageName: 'csharp' })
hljs.registerAliases(['text', 'txt'], { languageName: 'plaintext' })

const POPULAR_LANGUAGES = [
  '',
  'typescript',
  'javascript',
  'python',
  'bash',
  'powershell',
  'json',
  'html',
  'css',
  'sql',
  'go',
  'rust',
  'java',
  'c',
  'cpp',
  'csharp',
  'yaml',
  'xml',
  'markdown',
  'diff',
  'dockerfile',
  'plaintext'
]

interface HljsToken {
  from: number
  to: number
  className: string
}

function parseHljsHtmlToTokens(html: string): HljsToken[] {
  const tokens: HljsToken[] = []
  const stack: string[] = []
  let offset = 0
  let i = 0

  while (i < html.length) {
    if (html[i] === '<') {
      const closeBracket = html.indexOf('>', i)
      if (closeBracket === -1) break
      const tag = html.slice(i + 1, closeBracket)
      if (tag.startsWith('/')) {
        stack.pop()
      } else {
        const match = tag.match(/class="([^"]+)"/)
        stack.push(match ? match[1] : '')
      }
      i = closeBracket + 1
    } else if (html[i] === '&') {
      const semi = html.indexOf(';', i)
      if (semi !== -1 && semi - i <= 10) {
        const active = stack.filter(Boolean).join(' ')
        if (active) {
          tokens.push({ from: offset, to: offset + 1, className: active })
        }
        offset += 1
        i = semi + 1
      } else {
        const active = stack.filter(Boolean).join(' ')
        if (active) {
          tokens.push({ from: offset, to: offset + 1, className: active })
        }
        offset += 1
        i += 1
      }
    } else {
      let nextSpecial = html.length
      const nextLt = html.indexOf('<', i)
      const nextAmp = html.indexOf('&', i)
      if (nextLt !== -1 && nextLt < nextSpecial) nextSpecial = nextLt
      if (nextAmp !== -1 && nextAmp < nextSpecial) nextSpecial = nextAmp
      const len = nextSpecial - i
      const active = stack.filter(Boolean).join(' ')
      if (active && len > 0) {
        tokens.push({ from: offset, to: offset + len, className: active })
      }
      offset += len
      i = nextSpecial
    }
  }

  return tokens
}

function buildHighlightDecorations(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = []

  doc.descendants((node, pos) => {
    if (node.type.name !== 'codeBlock') return
    const text = node.textContent
    if (!text) return

    const lang = String(node.attrs.language || '').trim().toLowerCase()
    try {
      const highlighted =
        lang && hljs.getLanguage(lang)
          ? hljs.highlight(text, { language: lang, ignoreIllegals: true })
          : lang === 'plaintext' || lang === 'text'
            ? null
            : hljs.highlightAuto(text)

      if (!highlighted) return
      const tokens = parseHljsHtmlToTokens(highlighted.value)
      const basePos = pos + 1
      for (const token of tokens) {
        decorations.push(
          Decoration.inline(basePos + token.from, basePos + token.to, {
            class: token.className
          })
        )
      }
    } catch {
      // Ignore highlighting failure for exotic inputs
    }
  })

  return DecorationSet.create(doc, decorations)
}

const highlightPluginKey = new PluginKey('mdsrCodeHighlight')

const CodeBlockNodeView: React.FC<NodeViewProps> = ({ node, updateAttributes, editor, getPos }) => {
  const showLineNumbers = useAppStore((s) => s.prefs.showLineNumbersInCode)
  const [copied, setCopied] = useState(false)
  const language = String(node.attrs.language || '')

  const lineCount = useMemo(() => {
    const text = node.textContent || ''
    return Math.max(1, text.split('\n').length)
  }, [node.textContent])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.textContent || '')
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // ignore
    }
  }

  const handleLanguageChange = (nextLang: string) => {
    if (nextLang === 'mermaid') {
      const pos = typeof getPos === 'function' ? getPos() : null
      if (pos !== null && pos !== undefined) {
        editor
          .chain()
          .focus()
          .command(({ tr, state }) => {
            const mermaidType = state.schema.nodes.mermaidBlock
            if (!mermaidType) return false
            const mermaidNode = mermaidType.create({ code: node.textContent })
            tr.replaceWith(pos, pos + node.nodeSize, mermaidNode)
            return true
          })
          .run()
        return
      }
    }
    updateAttributes({ language: nextLang })
  }

  return (
    <NodeViewWrapper className="mdsr-codeblock-wrapper">
      <div className="mdsr-codeblock-toolbar" contentEditable={false}>
        <select
          className="mdsr-codeblock-lang"
          value={POPULAR_LANGUAGES.includes(language) ? language : ''}
          onChange={(e) => handleLanguageChange(e.target.value)}
          title="选择代码语言"
        >
          <option value="">自动 / 纯文本</option>
          {POPULAR_LANGUAGES.filter(Boolean).map((lang) => (
            <option key={lang} value={lang}>
              {lang}
            </option>
          ))}
          <option value="mermaid">mermaid (转为图表)</option>
          {language && !POPULAR_LANGUAGES.includes(language) && (
            <option value={language}>{language}</option>
          )}
        </select>

        <button
          type="button"
          className="mdsr-codeblock-copy"
          onClick={handleCopy}
          title="复制代码"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? '已复制' : '复制'}</span>
        </button>
      </div>

      <div className={`mdsr-codeblock-body ${showLineNumbers ? 'has-line-numbers' : ''}`}>
        {showLineNumbers && (
          <div className="mdsr-codeblock-gutter" contentEditable={false} aria-hidden="true">
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i} className="mdsr-codeblock-line-num">
                {i + 1}
              </div>
            ))}
          </div>
        )}
        <pre className="mdsr-codeblock-pre">
          <NodeViewContent as="code" className="hljs" />
        </pre>
      </div>
    </NodeViewWrapper>
  )
}

export const EnhancedCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView)
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: () => {
        if (!this.editor.isActive('codeBlock')) return false
        return this.editor.commands.insertContent('  ')
      }
    }
  },

  addProseMirrorPlugins() {
    const parentPlugins = this.parent?.() ?? []
    const hljsPlugin = new Plugin({
      key: highlightPluginKey,
      state: {
        init: (_, { doc }) => buildHighlightDecorations(doc),
        apply: (tr, old) => {
          if (tr.docChanged) {
            return buildHighlightDecorations(tr.doc)
          }
          return old
        }
      },
      props: {
        decorations(state) {
          return highlightPluginKey.getState(state)
        }
      }
    })
    return [...parentPlugins, hljsPlugin]
  }
})
