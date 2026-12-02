/* 服务端网易云登录态：整个站点只保留站主自己的一份，存在浏览器 HttpOnly Cookie 里。
 * 不在 public 目录或仓库里落任何 cookie，刷新页面/重启服务都还在。 */

export interface NeteaseSession {
	/** 网易云接口需要的 Cookie 串（MUSIC_U / __csrf 等） */
	cookie: string
	userId?: number
	nickname?: string
	avatarUrl?: string
	updatedAt: string
}

export const NETEASE_SESSION_COOKIE = 'netease_session'

const MAX_AGE = 60 * 60 * 24 * 30

function secureFlag() {
	return process.env.NODE_ENV === 'production' ? '; Secure' : ''
}

function encodeSession(session: NeteaseSession) {
	return Buffer.from(JSON.stringify(session), 'utf8').toString('base64url')
}

function decodeSession(value: string): NeteaseSession | null {
	try {
		const data = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<NeteaseSession>
		if (!data || typeof data.cookie !== 'string' || !data.cookie.trim()) return null
		return {
			cookie: data.cookie,
			userId: typeof data.userId === 'number' ? data.userId : undefined,
			nickname: typeof data.nickname === 'string' ? data.nickname : undefined,
			avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
			updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString()
		}
	} catch {
		return null
	}
}

/** 从请求的 Cookie 头里取出网易云登录态 */
export function readNeteaseSession(request: Request): NeteaseSession | null {
	const header = request.headers.get('cookie')
	if (!header) return null

	for (const part of header.split(';')) {
		const index = part.indexOf('=')
		if (index <= 0) continue
		if (part.slice(0, index).trim() !== NETEASE_SESSION_COOKIE) continue
		return decodeSession(part.slice(index + 1).trim())
	}

	return null
}

/** 扫码成功时写回浏览器，HttpOnly，前端脚本读不到 */
export function neteaseSessionCookie(session: NeteaseSession) {
	return `${NETEASE_SESSION_COOKIE}=${encodeSession(session)}; Path=/api/music; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secureFlag()}`
}

export function clearNeteaseSessionCookie() {
	return `${NETEASE_SESSION_COOKIE}=; Path=/api/music; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag()}`
}
