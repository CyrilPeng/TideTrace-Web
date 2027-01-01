import { readFileSync } from 'node:fs'
import { readWithdrawalState } from '../src/lib/protocol.ts'

const [lastPath, incomingPath] = process.argv.slice(2)
if (!lastPath || !incomingPath) throw new Error('需要上一期 site-state.json 与待验证总包')
const last = JSON.parse(readFileSync(lastPath, 'utf8'))
const incoming = JSON.parse(readFileSync(incomingPath, 'utf8'))
const next = readWithdrawalState(incoming, 'https://api.tidetrace.example', last)
if (last.demo !== (incoming.home?.demo === true)) throw new Error('两份材料的演示身份不一致')
const previous = { sequence: last.sequence, editionSha256: last.editionSha256, entries: next.entries }
console.log(JSON.stringify(previous, null, 2))
