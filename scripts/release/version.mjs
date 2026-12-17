import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export function isPrerelease(tag) {
  return tag.includes('-')
}

export function checkTagVersion(tag, pkgVersion) {
  if (tag !== `v${pkgVersion}`) {
    throw new Error(`Tag ${tag} does not match package.json version ${pkgVersion} (expected v${pkgVersion})`)
  }
}

function main(argv) {
  const [cmd, tag] = argv
  if (!tag) {
    console.error('usage: version.mjs check|prerelease <tag>')
    process.exit(2)
  }
  if (cmd === 'prerelease') {
    console.log(String(isPrerelease(tag)))
  } else if (cmd === 'check') {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
    try {
      checkTagVersion(tag, pkg.version)
    } catch (err) {
      console.error(err.message)
      process.exit(1)
    }
  } else {
    console.error(`unknown command: ${cmd}`)
    process.exit(2)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2))
