# MD-SR

一款面向 Windows 的极简类 Typora Markdown 桌面写作与展示客户端，基于 Electron + React + TypeScript + TipTap (ProseMirror) + CodeMirror 6 构建。

## 核心特性

- **Typora 式纯所见即所得（WYSIWYG）**：实时渲染标题、列表、任务清单、可视化表格、引用、分割线与行内样式
- **一键源码模式（`Ctrl+/`）**：基于 CodeMirror 6，与 Remark AST 双向无损转换
- **扩展渲染能力**：
  - 增强代码块（Highlight.js 语法高亮、语言切换、行号、一键复制）
  - LaTeX 数学公式（KaTeX 行内 `$...$` 与块级 `$$...$$`，点击原地编辑、实时预览）
  - Mermaid 图表（流程图/时序图/类图等，点击编辑源码与实时 SVG 预览，随主题自适应明暗）
- **极简 Typora 布局与大纲拖拽重排**：
  - 一体化无边框标题栏（Unibody），收起式菜单栏
  - 左侧可折叠侧边栏（文件树 / 大纲切换）
  - 大纲支持拖拽标题直接重排整节内容（支持 `Ctrl+Z` 撤销）
- **专注模式（`F8`）与打字机模式（`F9`）**
- **本地图片自动落盘**：粘贴截图或拖入图片自动保存至 `./assets/` 或 `./${filename}.assets/`，插入相对路径
- **5 套内置主题 + 自定义 CSS 目录**：GitHub / Night / Newsprint / Vue / Pixyll
- **PDF 保真导出（`Ctrl+Shift+E`）**：保留当前主题样式、KaTeX 公式与 Mermaid 图表
- **智能自动保存与外部变更监听**：防抖自动保存 + `Ctrl+S` 即时保存 + 磁盘外部修改提示重新加载
- **Windows 原生集成**：支持 NSIS 安装包构建与 `.md` 文件默认关联

## 本地运行与构建

```bash
# 安装依赖
npm install

# 启动开发环境
npm run dev

# 类型检查与单元测试
npm run typecheck
npm test

# 构建生产包
npm run build

# 打包 Windows NSIS 安装程序（含 .md 文件关联）
npm run dist:win
```
