import type { AppPreferences, ThemeInfo } from './types'

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'github',
  autoSave: true,
  autoSaveDelayMs: 1500,
  historyEnabled: true,
  historyRetentionDays: 30,
  historyMaxSnapshots: 30,
  historyStoragePath: '',
  imageSaveMode: 'assets',
  imageCustomFolder: './assets',
  fontSize: 16,
  /** 0 表示自适应铺满编辑区，正数表示固定最大像素宽度 */
  editorMaxWidth: 0,
  showLineNumbersInCode: true,
  hardwareAcceleration: false,
  focusMode: false,
  typewriterMode: false,
  sidebarVisible: true,
  sidebarTab: 'outline',
  sidebarWidth: 260,
  recentFiles: [],
  recentFolders: [],
  workspaceFolders: [],
  lastWorkspaceFolder: null,
  lastOpenFile: null,
  lastOpenTabs: []
}

export const BUILTIN_THEMES: ThemeInfo[] = [
  { id: 'github', name: 'GitHub（清爽默认）', isBuiltin: true, isDark: false },
  { id: 'night', name: 'Night（深邃暗黑）', isBuiltin: true, isDark: true },
  { id: 'newsprint', name: 'Newsprint（优雅衬线）', isBuiltin: true, isDark: false },
  { id: 'vue', name: 'Vue（清新翠绿）', isBuiltin: true, isDark: false },
  { id: 'pixyll', name: 'Pixyll（极简艺术）', isBuiltin: true, isDark: false }
]

export const WELCOME_MARKDOWN = `# 欢迎使用 MD-SR

**MD-SR** 是一款面向 Windows 的极简类 Typora Markdown 桌面写作与展示工具。

## 核心特性体验

- **所见即所得**：输入 \`# 标题\`、\`**加粗**\`、\`- 列表\`、\`- [ ] 待办\` 即可实时渲染
- **一键源码模式**：按下 \`Ctrl+/\` 随时切换至 CodeMirror 6 纯净 Markdown 源码视图
- **大纲拖拽重排**：在左侧大纲面板拖动任意标题，即可将整节内容平滑移动（支持 \`Ctrl+Z\` 撤销）
- **专注与打字机模式**：按 \`F8\` 开启专注模式，按 \`F9\` 开启打字机居中模式
- **本地图片自动管理**：直接 \`Ctrl+V\` 粘贴截图或拖入图片，自动保存至同级 \`./assets/\` 目录

## 任务清单示例

- [x] 一体化无边框窗口与 5 套精致内置主题
- [x] 支持导出保留主题、公式与图表的 PDF
- [ ] 在这里开始写下你的第一篇文档

## 表格示例

| 快捷键 | 功能说明 | 适用模式 |
| :--- | :---: | ---: |
| \`Ctrl+/\` | 切换源码 / 所见即所得 | 全局 |
| \`Ctrl+Shift+L\` | 显示 / 隐藏侧边栏 | 全局 |
| \`Ctrl+F / H\` | 文内查找与替换 | 全局 |
| \`F8 / F9\` | 专注模式 / 打字机模式 | 编辑态 |

## 代码块增强

\`\`\`typescript
function greet(name: string): string {
  return \`Hello, \${name}! Welcome to MD-SR.\`
}

console.log(greet('Markdown Writer'))
\`\`\`

## 数学公式（KaTeX）

行内公式示例：质能方程 $E = mc^2$ 与欧拉恒等式 $e^{i\\pi} + 1 = 0$。点击公式即可原地编辑。

$$
\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}
$$

## Mermaid 图表

\`\`\`mermaid
flowchart LR
    A["写作 Markdown"] --> B{"所见即所得"}
    B -->|Ctrl+/| C["CodeMirror 源码"]
    B -->|导出| D["精致 PDF 展示"]
    C -->|Ctrl+/| B
\`\`\`

> 提示：点击右上角菜单或按下 \`Ctrl+O\` 打开本地 \`.md\` 文件，或打开整个文件夹作为工作区。
`
