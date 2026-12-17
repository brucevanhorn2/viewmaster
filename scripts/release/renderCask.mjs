import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export function renderCask(template, { version, sha256 }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`Invalid version "${version}": expected MAJOR.MINOR.PATCH`)
  }
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error(`Invalid sha256 "${sha256}": expected 64 lowercase hex characters`)
  }
  const out = template.replaceAll('{{VERSION}}', version).replaceAll('{{SHA256}}', sha256)
  const left = out.match(/\{\{[^}]*\}\}/)
  if (left) throw new Error(`Unresolved placeholder ${left[0]} in template`)
  return out
}

function main(argv) {
  const [version, sha256] = argv
  if (!version || !sha256) {
    console.error('usage: renderCask.mjs <version> <sha256>')
    process.exit(2)
  }
  const template = readFileSync(new URL('../../packaging/homebrew/second-look.rb', import.meta.url), 'utf8')
  try {
    process.stdout.write(renderCask(template, { version, sha256 }))
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2))
