/* 查询当前浏览器里的网易云登录态，不返回 cookie 本身。 */
import type { NextRequest } from 'next/server'
import { readNeteaseSession } from '@/lib/netease-session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
	const session = readNeteaseSession(request)
	return Response.json(
		{
			loggedIn: Boolean(session),
			nickname: session?.nickname ?? '',
			avatarUrl: session?.avatarUrl ?? '',
			userId: session?.userId ?? null
		},
		{ headers: { 'Cache-Control': 'no-store' } }
	)
}
