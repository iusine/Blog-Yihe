/* 服务端网易云代理：使用站主扫码登录后保存在浏览器里的登录态。
 * 未登录时 playlist 返回本地静态歌单，登录后返回「我喜欢的音乐」。 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { NextRequest } from 'next/server'
import { getLikedPlaylist, getLyric, NeteaseAuthError, resolveAudioUrl } from '@/lib/netease'
import { readNeteaseSession } from '@/lib/netease-session'
import { isWebsiteRequest } from '@/lib/request-guard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const LOCAL_PLAYLIST = 'public/music/playlist.json'

async function readLocalPlaylist() {
	try {
		const raw = await readFile(path.join(process.cwd(), LOCAL_PLAYLIST), 'utf8')
		const data = JSON.parse(raw)
		return Array.isArray(data) ? data : []
	} catch {
		return []
	}
}

export async function GET(request: NextRequest) {
	if (!isWebsiteRequest(request)) {
		return Response.json({ error: '请通过本站页面使用音乐服务' }, { status: 403 })
	}

	const { searchParams } = request.nextUrl
	const type = searchParams.get('type') ?? 'playlist'
	const id = searchParams.get('id') ?? ''
	const session = readNeteaseSession(request)

	try {
		if (type === 'playlist') {
			const data = session ? await getLikedPlaylist(session.cookie) : await readLocalPlaylist()
			return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
		}

		if (!/^\d+$/.test(id)) return Response.json({ error: '歌曲 id 不合法' }, { status: 400 })
		if (!session) return Response.json({ error: '还没有登录网易云，请先扫码登录' }, { status: 401 })

		if (type === 'url') {
			const url = await resolveAudioUrl(id, session.cookie)
			if (!url) return Response.json({ error: '这首歌没有可用音源（可能已下架或需要更高会员）' }, { status: 404 })
			return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } })
		}

		if (type === 'lrc') {
			const lyric = await getLyric(id, session.cookie)
			return new Response(lyric, {
				headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
			})
		}

		return Response.json({ error: `不支持的类型：${type}` }, { status: 400 })
	} catch (error) {
		if (error instanceof NeteaseAuthError) {
			return Response.json({ error: error.message }, { status: 401 })
		}
		return Response.json({ error: error instanceof Error ? error.message : '网易云接口请求失败' }, { status: 502 })
	}
}
