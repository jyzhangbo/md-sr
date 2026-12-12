import { app, shell } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { ThemeInfo } from '@shared/types'

let themesWatcher: FSWatcher | null = null

const THEME_README = `MD-SR 自定义 CSS 主题指南
============================

将任意 .css 文件放入此目录，MD-SR 会自动识别并展示在「主题」菜单中。
您可以在自定义 CSS 中覆盖以下核心变量来自定义配色与排版：

:root {
  --bg-primary: #ffffff;
  --bg-sidebar: #f7f8fa;
  --bg-titlebar: #ffffff;
  --bg-code: #f6f8fa;
  --text-primary: #24292f;
  --text-secondary: #57606a;
  --text-muted: #8c959f;
  --accent: #0969da;
  --border-color: #e5e7eb;
  --font-body: "Microsoft YaHei UI", "Segoe UI", sans-serif;
  --font-heading: "Microsoft YaHei UI", "Segoe UI", sans-serif;
  --font-mono: "Cascadia Code", "JetBrains Mono", Consolas, monospace;
}

如果自定义主题是暗色主题，可在 CSS 文件第一行添加注释：/* dark */
`

export function getThemesDir(): string {
  return path.join(app.getPath('userData'), 'themes')
}

export async function ensureThemesDir(): Promise<string> {
  const dir = getThemesDir()
  await fs.mkdir(dir, { recursive: true })
  const readmePath = path.join(dir, 'README.txt')
  try {
    await fs.access(readmePath)
  } catch {
    await fs.writeFile(readmePath, THEME_README, 'utf-8')
  }
  return dir
}

export async function listCustomThemes(): Promise<ThemeInfo[]> {
  const dir = await ensureThemesDir()
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const themes: ThemeInfo[] = []

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.css')) continue
    const filePath = path.join(dir, entry.name)
    try {
      const css = await fs.readFile(filePath, 'utf-8')
      const baseName = path.basename(entry.name, '.css')
      const isDark =
        /dark|night|dracula|monokai|nord/i.test(baseName) ||
        /\/\*\s*dark\s*\*\//i.test(css.slice(0, 200))
      themes.push({
        id: `custom:${baseName}`,
        name: `${baseName}（自定义）`,
        isBuiltin: false,
        isDark,
        css,
        filePath
      })
    } catch {
      // Skip unreadable CSS file
    }
  }

  return themes.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

export async function openThemesFolder(): Promise<void> {
  const dir = await ensureThemesDir()
  await shell.openPath(dir)
}

export async function watchThemesDir(onChange: () => void): Promise<void> {
  if (themesWatcher) return
  const dir = await ensureThemesDir()
  themesWatcher = chokidar.watch(dir, {
    ignoreInitial: true,
    depth: 0
  })
  themesWatcher.on('all', () => onChange())
}

export async function closeThemesWatcher(): Promise<void> {
  if (themesWatcher) {
    await themesWatcher.close()
    themesWatcher = null
  }
}
