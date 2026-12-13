import { describe, expect, it } from 'vitest'
import {
  SLASH_COMMANDS,
  detectSlashTrigger,
  filterSlashCommands,
  findExactSlashCommand
} from '../src/renderer/editor/slashCommands'

describe('Slash command pinyin initials system', () => {
  it('returns all commands when query is empty (user typed only /)', () => {
    const all = filterSlashCommands('')
    expect(all.length).toBe(SLASH_COMMANDS.length)
    expect(all.length).toBeGreaterThanOrEqual(15)
  })

  it('filters commands starting with pinyin initial d when user types /d', () => {
    const matched = filterSlashCommands('d')
    const ids = matched.map((m) => m.id)
    expect(ids).toContain('code-block') // dmk
    expect(ids).toContain('task-list') // dblb
    expect(ids).toContain('paragraph') // dlzw
    expect(ids).toContain('current-date') // dqrq
    expect(ids).toContain('current-datetime') // dqsj
    // Should not include unrelated commands like bg (表格)
    expect(ids).not.toContain('table')
  })

  it('matches /dmk directly to 代码块 and finds exact match', () => {
    const matched = filterSlashCommands('dmk')
    expect(matched[0]?.id).toBe('code-block')
    expect(matched[0]?.label).toBe('代码块')

    const exact = findExactSlashCommand('dmk')
    expect(exact?.id).toBe('code-block')
    expect(exact?.command).toBe('codeBlock')
  })

  it('matches common Chinese pinyin initials and Chinese text', () => {
    expect(filterSlashCommands('bg')[0]?.id).toBe('table')
    expect(filterSlashCommands('sxgs')[0]?.id).toBe('math-block')
    expect(filterSlashCommands('lct')[0]?.id).toBe('mermaid')
    expect(filterSlashCommands('yjbt')[0]?.id).toBe('heading-1')
    expect(filterSlashCommands('fgx')[0]?.id).toBe('horizontal-rule')
    expect(filterSlashCommands('代码')[0]?.id).toBe('code-block')
  })

  it('detects valid slash triggers and ignores URLs or paths', () => {
    expect(detectSlashTrigger('/')).toEqual({ slashOffsetInBlock: 0, query: '' })
    expect(detectSlashTrigger('/dmk')).toEqual({ slashOffsetInBlock: 0, query: 'dmk' })
    expect(detectSlashTrigger('今天要写 /d')).toEqual({ slashOffsetInBlock: 5, query: 'd' })
    expect(detectSlashTrigger('你好/dmk')).toEqual({ slashOffsetInBlock: 2, query: 'dmk' })

    // URLs and paths should not trigger slash menu
    expect(detectSlashTrigger('https://github.com/jyzhangbo')).toBeNull()
    expect(detectSlashTrigger('src/main')).toBeNull()
    expect(detectSlashTrigger('/dmk 后面有空格')).toBeNull()
  })
})
