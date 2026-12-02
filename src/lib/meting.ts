/* Meting 网易云接口：MetingJS 背后的那套 API（server/type/id）。
 * 只负责拼地址、拉歌单和解析歌词，播放由全局 music-store 里的 audio 负责。 */

export interface MetingSong {
	name: string
	artist: string
	url: string
	pic: string
	lrc: string
	/** 专辑名，播放页信息用 */
	album?: string
	/** 歌曲别名（例如中文名「生命」） */
	alias?: string
}

export interface LyricLine {
	time: number
	text: string
	/** 原文对应的翻译，播放页会显示在原文下一行 */
	translation?: string
}

export interface MusicConfig {
	/** Meting API 地址，例如 https://api.injahow.cn/meting/ */
	api: string
	server: string
	type: string
	id: string
}

/** 默认本地静态歌单：未登录网易云时直接读 public/music/playlist.json */
export const LOCAL_PLAYLIST_API = '/music/playlist.json'

/** 封面兜底：没有 pic 时走同源接口（iTunes 搜索 / 占位 SVG） */
export function songCoverUrl(song: Pick<MetingSong, 'name' | 'artist' | 'pic'>) {
	return song.pic || `/api/music/cover?name=${encodeURIComponent(song.name)}&artist=${encodeURIComponent(song.artist)}`
}

/** 站主扫码登录后，歌单改走同源动态接口（返回「我喜欢的音乐」） */
export const OWNER_PLAYLIST_API = '/api/music'

export const DEFAULT_MUSIC_CONFIG: MusicConfig = {
	api: LOCAL_PLAYLIST_API,
	server: 'netease',
	type: 'playlist',
	id: 'default'
}

function buildUrl(api: string, params: Record<string, string>) {
	// api 可以是同源相对地址（如 /api/music），这里补一个 base 让 URL 正常解析
	const base = typeof window === 'undefined' ? 'http://localhost' : window.location.origin
	const url = new URL(api, base)
	for (const [key, value] of Object.entries(params)) {
		url.searchParams.set(key, value)
	}
	return url.toString()
}

export function metingPlaylistUrl(config: MusicConfig) {
	return buildUrl(config.api, { server: config.server, type: config.type, id: config.id })
}

/** 只对默认静态歌单生效：登录网易云后切到「我喜欢的音乐」 */
export async function resolveMusicConfig(config: MusicConfig): Promise<MusicConfig> {
	if (config.api !== LOCAL_PLAYLIST_API) return config

	try {
		const response = await fetch('/api/music/session', { cache: 'no-store' })
		if (!response.ok) return config

		const data = (await response.json()) as { loggedIn?: boolean }
		if (!data.loggedIn) return config
		return { ...config, api: OWNER_PLAYLIST_API, server: 'netease', type: 'playlist' }
	} catch {
		return config
	}
}

/** 拉取歌单；Meting 返回的每首歌自带 url / pic / lrc 三个接口地址 */
export async function fetchMetingPlaylist(config: MusicConfig, signal?: AbortSignal): Promise<MetingSong[]> {
	const response = await fetch(metingPlaylistUrl(config), { signal, cache: 'no-store' })
	if (!response.ok) {
		let message = `音乐接口返回 ${response.status}`
		try {
			const payload = (await response.json()) as { error?: string }
			if (payload?.error) message = payload.error
		} catch {}
		throw new Error(message)
	}

	const data: unknown = await response.json()
	if (!Array.isArray(data)) throw new Error('音乐接口返回格式异常')

	return data
		.filter((item): item is MetingSong => Boolean(item && typeof item === 'object' && (item as MetingSong).url && (item as MetingSong).name))
		.map(item => ({
			name: String(item.name ?? ''),
			artist: String(item.artist ?? ''),
			url: String(item.url ?? ''),
			pic: String(item.pic ?? ''),
			lrc: String(item.lrc ?? ''),
				...(item.album ? { album: String(item.album) } : {}),
				...(item.alias ? { alias: String(item.alias) } : {})
		}))
}

const LYRIC_META_RE =
	/^(作词|作曲|编曲|制作人|混音|母带|录音|吉他|贝斯|鼓|键盘|和声|监制|出品|发行|词|曲|Lyrics|Composer|Arranger|Producer|Mixing|Mastering)\s*[:：]/i

/** 给缺少句末标点的中日文歌词补一个「。」；含英文的行保持原样 */
function addJapanesePunctuation(text: string) {
	const value = text.trim()
	if (!value) return value
	if (/[。！？!?、,，.…～~」』）)]$/.test(value)) return value
	if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(value) && !/[A-Za-z]/.test(value)) return `${value}。`
	return value
}

/** 一行里用 tab 分隔原文和翻译；网易云双语歌词、本地双语 LRC 都走这里 */
function splitBilingual(text: string) {
	const parts = text
		.split('\t')
		.map(part => part.trim())
		.filter(Boolean)
	if (parts.length === 0) return { text: '', translation: '' }
	return {
		text: parts[0],
		translation: parts.slice(1).join(' / ')
	}
}

/** 解析 LRC：一行里可能挂多个时间标签；同一时间的第二行视为翻译 */
export function parseLrc(raw: string): LyricLine[] {
	const lines: LyricLine[] = []

	for (const rawLine of raw.split(/\r?\n/)) {
		const stripped = rawLine.replace(/\[[^\]]*\]/g, '').trim()
		if (!stripped || LYRIC_META_RE.test(stripped)) continue

		const { text, translation } = splitBilingual(stripped)
		if (!text) continue

		const stamps = rawLine.matchAll(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)
		for (const stamp of stamps) {
			const minute = Number(stamp[1])
			const second = Number(stamp[2])
			const fraction = Number((stamp[3] ?? '0').padEnd(3, '0'))
			const time = minute * 60 + second + fraction / 1000
			const original = addJapanesePunctuation(text)
			const previous = lines[lines.length - 1]

			// 同一时间戳的第二行（没有 tab 的双语 LRC）合并成翻译
			if (previous && Math.abs(previous.time - time) < 0.02) {
				if (!previous.translation && !translation) previous.translation = text
				else if (translation) previous.translation = previous.translation ? `${previous.translation} / ${translation}` : translation
				continue
			}

			lines.push({ time, text: original, ...(translation ? { translation } : {}) })
		}
	}

	return lines.sort((a, b) => a.time - b.time)
}

export function formatTime(seconds: number) {
	if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
	const minute = Math.floor(seconds / 60)
	const second = Math.floor(seconds % 60)
	return `${minute}:${second.toString().padStart(2, '0')}`
}
