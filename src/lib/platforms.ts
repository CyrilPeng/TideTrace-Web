export const platforms = {
  android: { name: 'Android', guide: '在设备上核对 Android 版本和处理器架构。直装时先检查 APK 签名，更新沿用同一签名与渠道。' },
  ios: { name: 'iOS / iPadOS', guide: '请在 iPhone 或 iPad 上查看所在地区的正式渠道与系统要求。受邀测试资格仅供参与者使用。' },
  windows: { name: 'Windows', guide: '在「设置 → 系统 → 系统信息」查看系统类型，选择对应架构。启动前核对发布者和文件摘要。' },
  macos: { name: 'macOS', guide: '从「关于本机」识别 Apple 芯片或 Intel 处理器。请按系统提示核验开发者签名和公证状态。' },
  linux: { name: 'Linux', guide: '请核对发行版、处理器架构和运行库要求。更新时沿用原有包格式或软件源。' },
  harmony: { name: 'HarmonyOS', guide: '鸿蒙适配处于实验阶段，当前仅供适配验证与试读。' },
}
export type Platform = keyof typeof platforms
export const platformKeys = Object.keys(platforms) as Platform[]

export function detectPlatform(agent: string, touchPoints: number): Platform | undefined {
  if (/HarmonyOS|OpenHarmony/i.test(agent)) return 'harmony'
  if (/iPad|iPhone|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return 'ios'
  if (/Android/.test(agent)) return 'android'
  if (/Windows NT/.test(agent)) return 'windows'
  if (/Macintosh|Mac OS X/.test(agent)) return 'macos'
  if (/Linux/.test(agent) && !/CrOS/.test(agent)) return 'linux'
}
