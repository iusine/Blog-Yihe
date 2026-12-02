/* 服务端网易云接口：扫码登录、我喜欢的音乐、播放直链与歌词。
 * 只给站主自己的登录态使用，不再读 NETEASE_COOKIE 环境变量。 */
import type { MetingSong } from './meting'
import type { NeteaseSession } from './netease-session'

const ORIGIN = 'https://music.163.com'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const BASE_COOKIE = 'os=pc; appver=8.9.70'

interface NeteaseTrack {
	id: number
	name?: string
	ar?: { name?: string }[]
	artists?: { name?: string }[]
	al?: { picUrl?: string; name?: string }
	album?: { picUrl?: string; name?: string }
	alia?: string[]
	alias?: string[]
	/** 时长（毫秒），在线歌词兜底时用来匹配 */
	dt?: number
	duration?: number
}

/** 网易云登录态失效，前端据此提示重新扫码 */
export class NeteaseAuthError extends Error {
	constructor(message = '网易云登录已过期，请重新扫码') {
		super(message)
		this.name = 'NeteaseAuthError'
	}
}

function headers(cookie = BASE_COOKIE) {
	return {
		'User-Agent': USER_AGENT,
		Referer: 'https://music.163.com/',
		Accept: 'application/json, text/plain, */*',
		Cookie: cookie
	}
}

async function getJson<T>(path: string, cookie?: string): Promise<T> {
	const response = await fetch(`${ORIGIN}${path}`, { headers: headers(cookie), cache: 'no-store' })
	if (!response.ok) throw new Error(`网易云接口返回 ${response.status}`)
	return (await response.json()) as T
}

function httpsUrl(url?: string | null) {
	if (!url) return ''
	return url.startsWith('http://') ? `https://${url.slice(7)}` : url
}

function toMeting(track: NeteaseTrack): MetingSong {
	const artists = track.ar ?? track.artists ?? []
	const album = track.al?.name ?? track.album?.name
	const alias = (track.alia ?? track.alias ?? []).filter(Boolean).join(' / ')

	return {
		name: track.name ?? '',
		artist: artists
			.map(artist => artist.name)
			.filter(Boolean)
			.join(' / '),
		url: `/api/music?server=netease&type=url&id=${track.id}`,
		pic: httpsUrl(track.al?.picUrl ?? track.album?.picUrl),
		lrc: `/api/music?server=netease&type=lrc&id=${track.id}`,
		...(album ? { album } : {}),
		...(alias ? { alias } : {})
	}
}

/** 把这次响应里的 Set-Cookie 合并进基础 Cookie，保留 MUSIC_U 等登录态 */
function mergeCookies(response: Response) {
	const jar = new Map<string, string>()

	const absorb = (raw: string) => {
		const pair = raw.split(';')[0]
		const index = pair.indexOf('=')
		if (index <= 0) return
		jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim())
	}

	for (const pair of BASE_COOKIE.split(';')) {
		const index = pair.indexOf('=')
		if (index > 0) jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim())
	}

	const withGetSetCookie = response.headers as Headers & { getSetCookie?: () => string[] }
	const setCookies = typeof withGetSetCookie.getSetCookie === 'function' ? withGetSetCookie.getSetCookie() : response.headers.get('set-cookie')
	if (Array.isArray(setCookies)) setCookies.forEach(absorb)
	else if (setCookies) absorb(setCookies)

	return [...jar].map(([key, value]) => `${key}=${value}`).join('; ')
}

/** 生成扫码登录的 unikey；二维码内容是网易云官方登录页 */
export async function createQrKey() {
	const response = await fetch(`${ORIGIN}/api/login/qrcode/unikey?type=1`, {
		method: 'POST',
		headers: headers(),
		cache: 'no-store'
	})
	if (!response.ok) throw new Error(`网易云二维码接口返回 ${response.status}`)

	const data = (await response.json()) as { code?: number; unikey?: string }
	if (data.code !== 200 || !data.unikey) throw new Error('网易云二维码生成失败')

	return {
		key: data.unikey,
		url: `https://music.163.com/login?codekey=${encodeURIComponent(data.unikey)}`
	}
}

export interface QrPollResult {
	code: number
	message: string
	session?: NeteaseSession
}

/** 轮询扫码状态：801 等待扫码 / 802 待确认 / 803 成功 / 800 过期 */
export async function pollQr(key: string): Promise<QrPollResult> {
	const response = await fetch(`${ORIGIN}/api/login/qrcode/client/login?type=1&key=${encodeURIComponent(key)}`, {
		headers: headers(),
		cache: 'no-store'
	})
	if (!response.ok) throw new Error(`网易云扫码接口返回 ${response.status}`)

	const data = (await response.json()) as {
		code?: number
		message?: string
		account?: { id?: number; userName?: string }
		profile?: { userId?: number; nickname?: string; avatarUrl?: string }
	}
	const code = Number(data.code)
	if (code !== 803) return { code, message: String(data.message ?? '') }

	const cookie = mergeCookies(response)
	if (!cookie.includes('MUSIC_U=')) throw new NeteaseAuthError('登录成功但没拿到网易云登录态，请重试')

	// 803 响应里通常自带账号信息；没有就再查一次
	const profile = readProfile(data) ?? (await getAccount(cookie).catch(() => null))
	return {
		code,
		message: '登录成功',
		session: {
			cookie,
			userId: profile?.userId,
			nickname: profile?.nickname,
			avatarUrl: profile?.avatarUrl,
			updatedAt: new Date().toISOString()
		}
	}
}

interface AccountPayload {
	account?: { id?: number; userName?: string }
	profile?: { userId?: number; nickname?: string; avatarUrl?: string }
}

function readProfile(data: AccountPayload) {
	const userId = Number(data.profile?.userId ?? data.account?.id)
	if (!Number.isFinite(userId) || userId <= 0) return null

	return {
		userId,
		nickname: String(data.profile?.nickname ?? data.account?.userName ?? '网易云用户'),
		avatarUrl: httpsUrl(data.profile?.avatarUrl)
	}
}

async function getAccount(cookie: string) {
	const data = await getJson<AccountPayload>('/api/nuser/account/get', cookie)
	const profile = readProfile(data)
	if (!profile) throw new NeteaseAuthError()
	return profile
}

/** 我喜欢的音乐：在用户歌单里找 specialType=5 的那一个 */
export async function getLikedPlaylist(cookie: string): Promise<MetingSong[]> {
	const account = await getAccount(cookie)
	const data = await getJson<{ playlist?: { id?: number; name?: string; specialType?: number }[] }>(
		`/api/user/playlist?uid=${account.userId}&limit=1000&offset=0`,
		cookie
	)

	const playlists = Array.isArray(data.playlist) ? data.playlist : []
	const liked =
		playlists.find(item => Number(item.specialType) === 5) ??
		playlists.find(item => /喜欢的音乐|喜歡的音樂/.test(String(item.name ?? ''))) ??
		playlists[0]

	if (!liked?.id) throw new Error('没有找到“我喜欢的音乐”歌单')
	return getPlaylistTracks(String(liked.id), cookie)
}

async function getPlaylistTracks(id: string, cookie: string): Promise<MetingSong[]> {
	const result = await getJson<{
		playlist?: { tracks?: NeteaseTrack[]; trackIds?: { id: number }[] }
	}>(`/api/v6/playlist/detail?id=${encodeURIComponent(id)}&n=1000&s=0`, cookie)

	const playlist = result.playlist
	let tracks = Array.isArray(playlist?.tracks) ? playlist.tracks : []
	const ids = Array.isArray(playlist?.trackIds) ? playlist.trackIds.map(item => Number(item.id)).filter(Number.isFinite) : []

	// 大歌单 detail 只给一部分 tracks，按 trackIds 顺序补齐缺失的歌曲
	if (ids.length > 0 && (tracks.length === 0 || ids.length > tracks.length)) {
		const map = new Map(tracks.map(track => [track.id, track]))
		const missing = ids.filter(songId => !map.has(songId))

		for (let index = 0; index < missing.length; index += 300) {
			const chunk = missing.slice(index, index + 300)
			const detail = await getJson<{ songs?: NeteaseTrack[] }>(
				`/api/song/detail?ids=${encodeURIComponent(JSON.stringify(chunk))}`,
				cookie
			)
			for (const song of Array.isArray(detail.songs) ? detail.songs : []) {
				if (song?.id) map.set(song.id, song)
			}
		}

		tracks = ids.map(songId => map.get(songId)).filter((track): track is NeteaseTrack => Boolean(track))
	}

	return tracks.map(toMeting)
}

/** VIP 账号优先拿 exhigh（320k），失败再退 standard / 老接口 */
export async function resolveAudioUrl(id: string, cookie: string) {
	for (const level of ['exhigh', 'standard']) {
		const result = await getJson<{ data?: { url?: string | null }[] }>(
			`/api/song/enhance/player/url/v1?ids=%5B${id}%5D&level=${level}&encodeType=flac`,
			cookie
		)
		const url = result.data?.[0]?.url
		if (url) return httpsUrl(url)
	}

	const legacy = await getJson<{ data?: { url?: string | null }[] }>(`/api/song/enhance/player/url?ids=%5B${id}%5D&br=320000`, cookie)
	return httpsUrl(legacy.data?.[0]?.url)
}

function parseTimestampedLines(raw: string) {
	const map = new Map<string, string>()
	for (const line of raw.split(/\r?\n/)) {
		const match = line.match(/^((?:\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\])+)(.*)$/)
		if (!match) continue
		const text = match[2].trim()
		if (!text) continue
		for (const stamp of match[1].matchAll(/\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\]/g)) {
			map.set(stamp[0], text)
		}
	}
	return map
}

/** 把网易云 tlyric 按时间戳合并进原文，客户端用 tab 拆分显示成两行 */
function mergeTranslation(original: string, translation: string) {
	if (!translation.trim()) return original
	const translated = parseTimestampedLines(translation)
	if (translated.size === 0) return original

	return original
		.split(/\r?\n/)
		.map(line => {
			const match = line.match(/^((?:\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\])+)(.*)$/)
			if (!match) return line

			const text = match[2].trim()
			if (!text) return line

			const stamps = [...match[1].matchAll(/\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\]/g)].map(item => item[0])
			const local = stamps.map(stamp => translated.get(stamp)).find(Boolean)
			return local ? `${match[1]}${text}\t${local}` : line
		})
		.join('\n')
}

function hasLyricText(raw: string) {
	return raw.split(/\r?\n/).some(line => {
		const text = line.replace(/\[[^\]]*\]/g, '').trim()
		return Boolean(text) && !/^(作词|作曲|编曲|制作人|混音|母带|录音|出品|发行|词|曲)\s*[:：]/i.test(text)
	})
}

interface OnlineLyricMeta {
	name: string
	artist: string
	album?: string
	duration?: number
}

/** 网易云没有歌词时，去 LRCLIB 找同步歌词 */
async function searchLrclib(meta: OnlineLyricMeta) {
	const headers = { 'User-Agent': 'YiheMusic/1.0 (music page lyric fallback)' }
	const baseParams = new URLSearchParams({
		track_name: meta.name,
		artist_name: meta.artist
	})

	try {
		const exactParams = new URLSearchParams(baseParams)
		if (meta.album) exactParams.set('album_name', meta.album)
		if (meta.duration) exactParams.set('duration', String(Math.round(meta.duration)))

		const exact = await fetch(`https://lrclib.net/api/get?${exactParams.toString()}`, {
			headers,
			signal: AbortSignal.timeout(5000),
			cache: 'no-store'
		})
		if (exact.ok) {
			const data = (await exact.json()) as { syncedLyrics?: string | null }
			if (data.syncedLyrics?.trim()) return data.syncedLyrics
		}
	} catch {}

	try {
		const search = await fetch(`https://lrclib.net/api/search?${baseParams.toString()}`, {
			headers,
			signal: AbortSignal.timeout(5000),
			cache: 'no-store'
		})
		if (search.ok) {
			const data = (await search.json()) as { syncedLyrics?: string | null }[]
			const hit = Array.isArray(data) ? data.find(item => item.syncedLyrics?.trim()) : null
			if (hit?.syncedLyrics) return hit.syncedLyrics
		}
	} catch {}

	return ''
}

const onlineLyricCache = new Map<string, string>()

async function getOnlineLyric(id: string, cookie: string) {
	const cached = onlineLyricCache.get(id)
	if (cached !== undefined) return cached

	const detail = await getJson<{ songs?: NeteaseTrack[] }>(`/api/song/detail?ids=%5B${id}%5D`, cookie)
	const track = detail.songs?.[0]
	if (!track) {
		onlineLyricCache.set(id, '')
		return ''
	}

	const artists = track.ar ?? track.artists ?? []
	const lyric = await searchLrclib({
		name: track.name ?? '',
		artist: artists.map(artist => artist.name).filter(Boolean).join(' / '),
		album: track.al?.name ?? track.album?.name,
		duration: track.dt ? track.dt / 1000 : track.duration
	})

	onlineLyricCache.set(id, lyric)
	return lyric
}

export async function getLyric(id: string, cookie: string) {
	const result = await getJson<{ lrc?: { lyric?: string }; tlyric?: { lyric?: string } }>(
		`/api/song/lyric?id=${id}&lv=1&kv=1&tv=-1`,
		cookie
	)
	const merged = mergeTranslation(result.lrc?.lyric ?? '', result.tlyric?.lyric ?? '')

	if (hasLyricText(merged)) return merged
	return getOnlineLyric(id, cookie)
}
