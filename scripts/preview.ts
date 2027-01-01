import { preview } from './server.ts'

const server = await preview(Number(process.env.PORT ?? 4321))
console.log('潮迹静态预览 ' + server.origin)
