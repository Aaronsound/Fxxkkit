import { build, Platform, Arch } from 'electron-builder'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const target = process.argv[2]
if (!['mac', 'win', 'mac-intel'].includes(target)) throw new Error('Use mac, mac-intel or win')
const windows = target === 'win'
const app = path.resolve('.desktop-stage')
// The Vite build already contains all runtime dependencies, including the worker.
for (const file of ['dist/index.html', 'desktop/main.cjs', 'desktop/preload.cjs']) {
  const destination = path.join(app, file)
  await mkdir(path.dirname(destination), { recursive: true })
  await copyFile(file, destination)
}
const { name, productName, version, main, description, author } = pkg
await writeFile(
  path.join(app, 'package.json'),
  JSON.stringify({ name, productName, version, main, description, author }),
)

// Local preview builds never use the developer's signing identities.
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false'
const targets = windows
  ? Platform.WINDOWS.createTarget('nsis', Arch.x64)
  : Platform.MAC.createTarget('dmg', target === 'mac' ? Arch.arm64 : Arch.x64)
await build({
  targets,
  publish: 'never',
  config: {
    appId: 'com.workkit.desktop',
    productName,
    directories: { app, output: 'release/fxxkkit', buildResources: 'build-assets' },
    files: ['desktop/*.cjs', 'dist/index.html', '!**/node_modules/**', '!node_modules/**/*'],
    electronVersion: pkg.devDependencies.electron,
    npmRebuild: false,
    asar: true,
    electronLanguages: ['en', 'en-US', 'zh-CN', 'zh-TW', 'zh_CN', 'zh_TW'],
    mac: {
      icon: 'build-assets/fxxkkit-mac.png',
      category: 'public.app-category.developer-tools',
      identity: '-',
      hardenedRuntime: false,
      artifactName: '${productName}-${version}-macOS-${arch}.${ext}',
    },
    dmg: {
      title: productName,
      contents: [
        { x: 135, y: 156, type: 'file' },
        { x: 405, y: 156, type: 'link', path: '/Applications' },
      ],
    },
    win: {
      icon: 'build-assets/fxxkkit-windows.png',
      artifactName: '${productName}-${version}-Windows-${arch}-Setup.${ext}',
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      installerLanguages: ['zh_CN', 'en_US'],
      language: '2052',
    },
  },
})
