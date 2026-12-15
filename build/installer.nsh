; NSIS 自定义安装/卸载宏：在开始菜单创建与清理卸载快捷方式

!macro setUninstallShortcutPath
  !ifdef MENU_FILENAME
    StrCpy $R0 "$SMPROGRAMS\${MENU_FILENAME}"
  !else
    StrCpy $R0 "$SMPROGRAMS\${PRODUCT_NAME}"
  !endif
!macroend

!macro customInstall
  !insertmacro setUninstallShortcutPath
  CreateDirectory "$R0"
  CreateShortCut "$R0\Uninstall ${PRODUCT_NAME}.lnk" "$INSTDIR\${UNINSTALL_FILENAME}" "" "$INSTDIR\${UNINSTALL_FILENAME}" 0 "" "" "Uninstall ${PRODUCT_NAME}"
!macroend

!macro customUnInstall
  !insertmacro setUninstallShortcutPath
  Delete "$R0\Uninstall ${PRODUCT_NAME}.lnk"
  RMDir "$R0"
!macroend
