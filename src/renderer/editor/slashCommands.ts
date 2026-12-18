import type { EditorFormatCommand } from './editorTypes'

export type SlashIconName =
  | 'code'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'table'
  | 'sigma'
  | 'sigmaInline'
  | 'diagram'
  | 'todo'
  | 'bullet'
  | 'ordered'
  | 'quote'
  | 'callout'
  | 'toc'
  | 'highlight'
  | 'hr'
  | 'paragraph'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'link'
  | 'calendar'
  | 'clock'

export interface SlashCommandItem {
  id: string
  label: string
  initials: string
  altInitials: string[]
  description: string
  icon: SlashIconName
  kind: 'format' | 'date' | 'datetime'
  command?: EditorFormatCommand
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'code-block',
    label: '代码块',
    initials: 'dmk',
    altInitials: ['dm', 'code', 'codeblock'],
    description: '插入带语法高亮与行号的代码块',
    icon: 'code',
    kind: 'format',
    command: 'codeBlock'
  },
  {
    id: 'table',
    label: '表格',
    initials: 'bg',
    altInitials: ['table'],
    description: '插入 3×3 可视化编辑表格',
    icon: 'table',
    kind: 'format',
    command: 'table'
  },
  {
    id: 'math-block',
    label: '数学公式',
    initials: 'sxgs',
    altInitials: ['gsk', 'gs', 'math', 'latex'],
    description: '插入块级 LaTeX 数学公式 ($$)',
    icon: 'sigma',
    kind: 'format',
    command: 'mathBlock'
  },
  {
    id: 'math-inline',
    label: '行内公式',
    initials: 'hngs',
    altInitials: ['inlinemath'],
    description: '插入行内 LaTeX 公式 ($...$)',
    icon: 'sigmaInline',
    kind: 'format',
    command: 'mathInline'
  },
  {
    id: 'mermaid',
    label: '流程图',
    initials: 'lct',
    altInitials: ['tb', 'mermaid', 'mmd'],
    description: '插入 Mermaid 流程图 / 时序图',
    icon: 'diagram',
    kind: 'format',
    command: 'mermaidBlock'
  },
  {
    id: 'task-list',
    label: '待办列表',
    initials: 'dblb',
    altInitials: ['db', 'rwlb', 'todo', 'task'],
    description: '插入可勾选任务清单 (- [ ])',
    icon: 'todo',
    kind: 'format',
    command: 'taskList'
  },
  {
    id: 'heading-1',
    label: '一级标题',
    initials: 'yjbt',
    altInitials: ['bt1', 'h1', '1'],
    description: '大号主标题 (#)',
    icon: 'h1',
    kind: 'format',
    command: 'heading-1'
  },
  {
    id: 'heading-2',
    label: '二级标题',
    initials: 'ejbt',
    altInitials: ['bt2', 'h2', '2'],
    description: '章节主标题 (##)',
    icon: 'h2',
    kind: 'format',
    command: 'heading-2'
  },
  {
    id: 'heading-3',
    label: '三级标题',
    initials: 'sjbt',
    altInitials: ['bt3', 'h3', '3'],
    description: '小节标题 (###)',
    icon: 'h3',
    kind: 'format',
    command: 'heading-3'
  },
  {
    id: 'heading-4',
    label: '四级标题',
    initials: 'sjbt4',
    altInitials: ['bt4', 'h4', '4'],
    description: '四级子标题 (####)',
    icon: 'h4',
    kind: 'format',
    command: 'heading-4'
  },
  {
    id: 'bullet-list',
    label: '无序列表',
    initials: 'wxlb',
    altInitials: ['lb', 'ul'],
    description: '插入项目符号列表 (-)',
    icon: 'bullet',
    kind: 'format',
    command: 'bulletList'
  },
  {
    id: 'ordered-list',
    label: '有序列表',
    initials: 'yxlb',
    altInitials: ['ol'],
    description: '插入编号列表 (1.)',
    icon: 'ordered',
    kind: 'format',
    command: 'orderedList'
  },
  {
    id: 'blockquote',
    label: '引用块',
    initials: 'yyk',
    altInitials: ['yy', 'quote'],
    description: '插入引用段落 (>)',
    icon: 'quote',
    kind: 'format',
    command: 'blockquote'
  },
  {
    id: 'callout',
    label: '提示框',
    initials: 'tsk',
    altInitials: ['callout', 'alert', 'note'],
    description: '插入语义提示框 (> [!NOTE])',
    icon: 'callout',
    kind: 'format',
    command: 'callout'
  },
  {
    id: 'toc',
    label: '目录 TOC',
    initials: 'ml',
    altInitials: ['toc', 'mulu'],
    description: '插入实时联动文档目录 ([TOC])',
    icon: 'toc',
    kind: 'format',
    command: 'toc'
  },
  {
    id: 'highlight',
    label: '高亮文本',
    initials: 'gl',
    altInitials: ['mark', 'highlight'],
    description: '切换文字高亮标记 (==)',
    icon: 'highlight',
    kind: 'format',
    command: 'highlight'
  },
  {
    id: 'horizontal-rule',
    label: '分割线',
    initials: 'fgx',
    altInitials: ['hr', 'line'],
    description: '插入水平分割线 (---)',
    icon: 'hr',
    kind: 'format',
    command: 'horizontalRule'
  },
  {
    id: 'paragraph',
    label: '段落正文',
    initials: 'dlzw',
    altInitials: ['dl', 'zw', 'p'],
    description: '恢复为普通正文段落',
    icon: 'paragraph',
    kind: 'format',
    command: 'paragraph'
  },
  {
    id: 'link',
    label: '超链接',
    initials: 'clj',
    altInitials: ['lj', 'link'],
    description: '插入网页或文档超链接',
    icon: 'link',
    kind: 'format',
    command: 'link'
  },
  {
    id: 'bold',
    label: '加粗文本',
    initials: 'jcwb',
    altInitials: ['jc', 'bold'],
    description: '切换加粗格式 (**)',
    icon: 'bold',
    kind: 'format',
    command: 'bold'
  },
  {
    id: 'italic',
    label: '斜体文本',
    initials: 'xtwb',
    altInitials: ['xt', 'italic'],
    description: '切换斜体格式 (*)',
    icon: 'italic',
    kind: 'format',
    command: 'italic'
  },
  {
    id: 'strike',
    label: '删除线',
    initials: 'scx',
    altInitials: ['strike'],
    description: '切换删除线格式 (~~)',
    icon: 'strike',
    kind: 'format',
    command: 'strike'
  },
  {
    id: 'current-date',
    label: '当前日期',
    initials: 'dqrq',
    altInitials: ['rq', 'date'],
    description: '插入今天日期 (YYYY-MM-DD)',
    icon: 'calendar',
    kind: 'date'
  },
  {
    id: 'current-datetime',
    label: '当前时间',
    initials: 'dqsj',
    altInitials: ['sj', 'time'],
    description: '插入当前日期与时间',
    icon: 'clock',
    kind: 'datetime'
  }
]

export interface SlashTriggerMatch {
  slashOffsetInBlock: number
  query: string
}

/**
 * Detect whether the text before cursor inside the current textblock ends with
 * a valid `/query` slash command trigger (ignoring URLs like `https://...`).
 */
export function detectSlashTrigger(textBeforeCursor: string): SlashTriggerMatch | null {
  const slashIdx = textBeforeCursor.lastIndexOf('/')
  if (slashIdx === -1) return null

  const query = textBeforeCursor.slice(slashIdx + 1)
  if (query.length > 20 || /\s/.test(query)) return null

  // Do not trigger inside URLs or paths like `http://foo` or `a/b`
  if (slashIdx > 0) {
    const prevChar = textBeforeCursor[slashIdx - 1]
    if (/[a-zA-Z0-9_:/\\.]/.test(prevChar)) {
      return null
    }
  }

  return {
    slashOffsetInBlock: slashIdx,
    query
  }
}

/**
 * Filter and rank slash commands by Chinese pinyin initials prefix,
 * alternate initials prefix, or Chinese label substring.
 */
export function filterSlashCommands(rawQuery: string): SlashCommandItem[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return SLASH_COMMANDS

  const scored: Array<{ item: SlashCommandItem; score: number }> = []

  for (const item of SLASH_COMMANDS) {
    if (item.initials === q) {
      scored.push({ item, score: 100 })
    } else if (item.initials.startsWith(q)) {
      scored.push({ item, score: 85 - (item.initials.length - q.length) })
    } else if (item.altInitials.some((a) => a === q)) {
      scored.push({ item, score: 80 })
    } else if (item.altInitials.some((a) => a.startsWith(q))) {
      scored.push({ item, score: 65 })
    } else if (item.label.toLowerCase().includes(q)) {
      scored.push({ item, score: 50 })
    }
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.map((s) => s.item)
}

/**
 * Return the single command when the user typed an exact pinyin initial (e.g. `dmk`),
 * so pressing Space or Enter can trigger it immediately.
 */
export function findExactSlashCommand(rawQuery: string): SlashCommandItem | null {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return null

  const exactPrimary = SLASH_COMMANDS.filter((item) => item.initials === q)
  if (exactPrimary.length === 1) return exactPrimary[0]

  const exactAlt = SLASH_COMMANDS.filter((item) => item.altInitials.includes(q))
  if (exactAlt.length === 1) return exactAlt[0]

  return null
}

export function formatCurrentDate(includeTime: boolean): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  if (!includeTime) return datePart
  return `${datePart} ${pad(now.getHours())}:${pad(now.getMinutes())}`
}
