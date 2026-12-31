import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import { BUILTIN_THEMES } from '@shared/constants'
import { useAppStore } from '../stores/appStore'
import { parseExcalidrawMarkdown, serializeExcalidrawMarkdown } from './excalidrawFormat'

export interface ExcalidrawHandle {
  getMarkdownNow: () => string
}

interface ExcalidrawEditorProps {
  markdown: string
  docLoadToken: number
  onRequestMarkdownSync: (nextMarkdown: string) => void
  onSwitchToSource: () => void
}

/** 计算轻量场景内容签名，避免缩放/平移/移动光标时误触发文档脏状态 */
function computeSceneSignature(
  elements: readonly Record<string, unknown>[],
  appState: Record<string, unknown>,
  files: Record<string, unknown>
): string {
  const activeParts: string[] = []
  for (const el of elements) {
    if (el.isDeleted) continue
    activeParts.push(`${String(el.id ?? '')}:${String(el.version ?? 0)}:${String(el.versionNonce ?? 0)}`)
  }
  const bg = String(appState.viewBackgroundColor ?? '')
  const grid = String(appState.gridSize ?? '')
  const fileKeys = Object.keys(files ?? {}).sort().join(',')
  return `${activeParts.join('|')}#${bg}#${grid}#${fileKeys}`
}

export const ExcalidrawEditor = forwardRef<ExcalidrawHandle, ExcalidrawEditorProps>(
  ({ markdown, docLoadToken, onRequestMarkdownSync, onSwitchToSource }, ref) => {
    const themeId = useAppStore((s) => s.prefs.theme)
    const customThemes = useAppStore((s) => s.customThemes)
    const printLightOverride = useAppStore((s) => s.printLightOverride)

    const isDarkTheme = (() => {
      if (printLightOverride) return false
      const builtin = BUILTIN_THEMES.find((t) => t.id === themeId)
      if (builtin) return builtin.isDark
      const custom = customThemes.find((t) => t.id === themeId)
      return custom?.isDark ?? false
    })()

    // 仅在切换文档或外部重载（docLoadToken 变化）时重新解析原始场景
    const parsedScene = useMemo(() => parseExcalidrawMarkdown(markdown), [docLoadToken]) // eslint-disable-line react-hooks/exhaustive-deps

    const baseMarkdownRef = useRef<string>(markdown)
    const latestSceneRef = useRef<{
      elements: readonly Record<string, unknown>[]
      appState: Record<string, unknown>
      files: Record<string, unknown>
      dirty: boolean
    } | null>(null)
    const lastSigRef = useRef<string>('')
    const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
      baseMarkdownRef.current = markdown
      latestSceneRef.current = null
      if (parsedScene) {
        lastSigRef.current = computeSceneSignature(
          parsedScene.elements,
          parsedScene.appState,
          parsedScene.files
        )
      } else {
        lastSigRef.current = ''
      }
      return () => {
        if (syncTimerRef.current) {
          clearTimeout(syncTimerRef.current)
          syncTimerRef.current = null
        }
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docLoadToken])

    useImperativeHandle(
      ref,
      () => ({
        getMarkdownNow: () => {
          if (syncTimerRef.current) {
            clearTimeout(syncTimerRef.current)
            syncTimerRef.current = null
          }
          const latest = latestSceneRef.current
          if (latest && latest.dirty) {
            const serialized = serializeExcalidrawMarkdown(
              baseMarkdownRef.current,
              latest.elements,
              latest.appState,
              latest.files
            )
            baseMarkdownRef.current = serialized
            latest.dirty = false
            return serialized
          }
          return useAppStore.getState().markdown
        }
      }),
      []
    )

    if (!parsedScene) {
      return (
        <div className="mdsr-excalidraw-error">
          <p>无法解析当前 Excalidraw 绘图数据（可能缺少 compressed-json / json 数据块或内容已损坏）。</p>
          <button type="button" className="mdsr-primary-btn" onClick={onSwitchToSource}>
            切换到源码模式查看
          </button>
        </div>
      )
    }

    return (
      <div className="mdsr-excalidraw-host">
        <Excalidraw
          key={docLoadToken}
          langCode="zh-CN"
          theme={isDarkTheme ? 'dark' : 'light'}
          initialData={{
            elements: parsedScene.elements as never,
            appState: parsedScene.appState as never,
            files: parsedScene.files as never,
            scrollToContent: true
          }}
          onChange={(elements, appState, files) => {
            const elList = elements as unknown as readonly Record<string, unknown>[]
            const stObj = appState as unknown as Record<string, unknown>
            const fileMap = (files ?? {}) as unknown as Record<string, unknown>
            const sig = computeSceneSignature(elList, stObj, fileMap)
            if (sig === lastSigRef.current) return
            lastSigRef.current = sig
            latestSceneRef.current = {
              elements: elList,
              appState: stObj,
              files: fileMap,
              dirty: true
            }
            if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
            syncTimerRef.current = setTimeout(() => {
              syncTimerRef.current = null
              const cur = latestSceneRef.current
              if (!cur || !cur.dirty) return
              const serialized = serializeExcalidrawMarkdown(
                baseMarkdownRef.current,
                cur.elements,
                cur.appState,
                cur.files
              )
              baseMarkdownRef.current = serialized
              cur.dirty = false
              onRequestMarkdownSync(serialized)
            }, 400)
          }}
        />
      </div>
    )
  }
)

ExcalidrawEditor.displayName = 'ExcalidrawEditor'
