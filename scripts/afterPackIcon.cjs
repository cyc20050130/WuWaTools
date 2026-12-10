const fs = require('fs')
const path = require('path')

/**
 * electron-builder afterPack hook:
 * Embeds build/icon.ico directly into the packaged Windows executable via rcedit
 * so signAndEditExecutable: false (which avoids winCodeSign symlink failures) still
 * produces an .exe with the authentic 爱弥斯 (Aemeath) icon.
 */
exports.default = async function afterPackIcon(context) {
  if (context.electronPlatformName !== 'win32') return

  const productFilename = context.packager.appInfo.productFilename
  const productName = context.packager.appInfo.productName
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`)
  const iconPath = path.join(context.packager.projectDir, 'build', 'icon.ico')

  if (!fs.existsSync(exePath)) {
    throw new Error(`[afterPackIcon] Executable not found: ${exePath}`)
  }
  if (!fs.existsSync(iconPath)) {
    throw new Error(`[afterPackIcon] Icon file not found: ${iconPath}`)
  }

  const rceditMod = await import('rcedit')
  const rceditFn =
    typeof rceditMod === 'function'
      ? rceditMod
      : typeof rceditMod.rcedit === 'function'
        ? rceditMod.rcedit
        : rceditMod.default

  await rceditFn(exePath, {
    icon: iconPath,
    'version-string': {
      ProductName: productName,
      FileDescription: productName,
      OriginalFilename: `${productFilename}.exe`
    }
  })

  console.log(`[afterPackIcon] Embedded icon (${iconPath}) into ${exePath}`)
}
