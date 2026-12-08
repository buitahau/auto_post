// Prints a value for ADMIN_PASSWORD_HASH. The password is read from a hidden
// prompt (or piped stdin), never from the command line or shell history.
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { text } from 'node:stream/consumers'
import { hashPassword } from '../src/server/auth/password.ts'

function promptHidden(question: string): Promise<string> {
  process.stderr.write(question)
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() })
  const reader = createInterface({
    input: process.stdin,
    output: muted,
    terminal: true,
  })
  return new Promise((resolve) => {
    reader.question('', (answer) => {
      reader.close()
      process.stderr.write('\n')
      resolve(answer)
    })
    reader.on('SIGINT', () => process.exit(130))
  })
}

const password = process.stdin.isTTY
  ? await promptHidden('Password: ')
  : (await text(process.stdin)).replace(/\r?\n$/, '')

if (!password) {
  console.error('The password must not be empty.')
  process.exit(1)
}
console.log(await hashPassword(password))
