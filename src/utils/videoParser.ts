export type VideoPlatform = 'youtube' | 'tiktok'

export interface ParsedVideo {
  platform: VideoPlatform
  /** YouTube video id / TikTok video id. */
  id: string
  /** 16:9 for normal YouTube, 9:16 for Shorts and TikTok. */
  ratio: '16:9' | '9:16'
  isShort: boolean
  embedUrl: string
  /** Direct thumbnail (YouTube only; TikTok has none without an API call). */
  thumbnail: string | null
  label: string
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/

/**
 * Turns a pasted YouTube (watch / youtu.be / Shorts / embed) or TikTok video link into an embeddable player.
 * Returns null when the link is not recognised (e.g. TikTok short links like vm.tiktok.com, which hide the video id).
 */
export function parseVideoUrl(raw: string): ParsedVideo | null {
  const input = (raw ?? '').trim()
  if (!input) return null
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www\.|m\.)/, '').toLowerCase()

  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    const parts = url.pathname.split('/').filter(Boolean)
    let id = ''
    let isShort = false
    if (host === 'youtu.be') id = parts[0] ?? ''
    else if (parts[0] === 'shorts') {
      id = parts[1] ?? ''
      isShort = true
    } else if (parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'v') id = parts[1] ?? ''
    else id = url.searchParams.get('v') ?? ''
    if (!YT_ID.test(id)) return null
    return {
      platform: 'youtube',
      id,
      ratio: isShort ? '9:16' : '16:9',
      isShort,
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`,
      thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
      label: isShort ? 'YouTube Shorts' : 'YouTube',
    }
  }

  if (host === 'tiktok.com') {
    const m = url.pathname.match(/\/video\/(\d{8,25})/)
    if (!m) return null
    return {
      platform: 'tiktok',
      id: m[1],
      ratio: '9:16',
      isShort: true,
      embedUrl: `https://www.tiktok.com/embed/v2/${m[1]}`,
      thumbnail: null,
      label: 'TikTok',
    }
  }
  return null
}
