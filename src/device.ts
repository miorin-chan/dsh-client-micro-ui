/** Devices and operating systems a package can target. Without any declaration it suits them all. */
export type Platform = 'mobile' | 'macos' | 'windows' | 'linux'

export const PLATFORMS: readonly Platform[] = ['mobile', 'macos', 'windows', 'linux']

export const isPlatform = (value: unknown): value is Platform =>
  (PLATFORMS as readonly unknown[]).includes(value)

export type PlatformsOf = (itemId: string) => readonly Platform[] | undefined

/** A preset targets the platforms shared by all of its members. One that reaches further belongs to none. */
export function presetPlatforms(
  members: readonly string[],
  platformsOf: PlatformsOf,
): readonly Platform[] | undefined {
  const [first, ...rest] = members.map(platformsOf)
  const shared = first?.filter(platform => rest.every(platforms => platforms?.includes(platform)))
  return shared?.length ? shared : undefined
}

/** Whether something targeting `platforms` suits a device on `device`. Without platforms it suits every device. */
export const suits = (
  platforms: readonly Platform[] | undefined,
  device: Platform | undefined,
): boolean => !platforms || (device !== undefined && platforms.includes(device))

/** The one section that lists something targeting several platforms: this device's when it is among them. */
export const homePlatform = (
  platforms: readonly Platform[] | undefined,
  device: Platform | undefined,
): Platform | undefined => (suits(platforms, device) ? platforms && device : platforms?.[0])

export interface PhoneHints {
  readonly userAgent?: string
  readonly userAgentData?: { readonly mobile?: boolean }
}

export interface NavigatorLike extends PhoneHints {
  readonly platform?: string
  readonly maxTouchPoints?: number
  readonly userAgentData?: { readonly mobile?: boolean; readonly platform?: string }
}

export const isPhone = (nav?: PhoneHints | null): boolean =>
  Boolean(
    nav && (
      nav.userAgentData?.mobile === true ||
      /iPhone|iPod|Android.+Mobile|Windows Phone/iu.test(nav.userAgent ?? '')
    ),
  )

/** The platform of the device showing this page. Tablets and unknown devices have none. */
export function devicePlatform(nav?: NavigatorLike | null): Platform | undefined {
  if (!nav) return
  if (isPhone(nav)) return 'mobile'
  const ua = nav.userAgent ?? ''
  const os = `${nav.userAgentData?.platform ?? ''} ${nav.platform ?? ''}`.toLowerCase()
  if (/android|ipad/u.test(os) || /Android|iPad/u.test(ua)) return
  // iPadOS asks for desktop pages as a Mac. Only a Mac lacks a touch screen.
  if (/\bmac/u.test(os) || /Macintosh/u.test(ua)) {
    return (nav.maxTouchPoints ?? 0) > 1 ? undefined : 'macos'
  }
  if (/\bwin/u.test(os) || /Windows/u.test(ua)) return 'windows'
  if (/\b(?:linux|x11)/u.test(os) || /Linux|X11/u.test(ua)) return 'linux'
}
