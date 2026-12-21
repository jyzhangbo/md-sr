const fs = require('fs')
const path = require('path')
const ResEdit = require('resedit')

/**
 * electron-builder afterPack 钩子：
 * 在不依赖 winCodeSign（避免 Windows 非管理员权限解压符号链接失败）的前提下，
 * 使用 resedit 将 build/icon.ico 直接写入打包后的 MD-SR.exe 图标资源。
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  const productFilename = context.packager.appInfo.productFilename
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`)
  const icoPath = path.resolve(context.packager.projectDir, 'build', 'icon.ico')

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
    console.warn(`[afterPack] skip icon embed: exe=${exePath}, ico=${icoPath}`)
    return
  }

  const exeData = fs.readFileSync(exePath)
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true })
  const res = ResEdit.NtExecutableResource.from(exe)

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath))
  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
  const iconGroupId = existingGroups.length > 0 ? existingGroups[0].id : 1
  const iconLang = existingGroups.length > 0 ? existingGroups[0].lang : 1033

  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconGroupId,
    iconLang,
    iconFile.icons.map((item) => item.data)
  )

  res.outputResource(exe)
  const outBuf = Buffer.from(exe.generate())
  fs.writeFileSync(exePath, outBuf)
  console.log(`[afterPack] embedded custom icon into ${exePath} (groupId=${iconGroupId}, lang=${iconLang})`)
}
