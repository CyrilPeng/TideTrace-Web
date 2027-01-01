import { lstatSync, realpathSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve, sep, win32 } from 'node:path'

function childParts(root: string, path: string) {
  const child = relative(root, path)
  const parts = child.split(sep)
  if (!child || isAbsolute(child) || parts.includes('..')) throw new Error('制品路径越界')
  return parts
}

function checkedStat(path: string) {
  const stat = lstatSync(path)
  if (stat.isSymbolicLink()) throw new Error('制品路径不能包含符号链接：' + basename(path))
  return stat
}

export function regularFile(path: string) {
  if (!checkedStat(path).isFile()) throw new Error('发布输入必须是普通文件：' + basename(path))
  return path
}

export function publicationDirectory(path: string, parent?: string) {
  const directory = resolve(path)
  if (!checkedStat(directory).isDirectory()) throw new Error('制品根目录无效')
  const real = realpathSync.native(directory)
  if (parent) childParts(parent, real)
  return real
}

export function publicationFile(directory: string, name: string) {
  if (win32.isAbsolute(name) || name.includes(':') || name.split(/[\\/]/).includes('..')) throw new Error('制品路径越界')
  const root = publicationDirectory(directory)
  const path = resolve(root, name)
  const parts = childParts(root, path)
  let parent = root
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part)
    if (!checkedStat(parent).isDirectory()) throw new Error('制品目录无效')
  }
  const real = realpathSync.native(regularFile(path))
  childParts(root, real)
  return real
}
