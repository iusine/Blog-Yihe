/* 退出网易云：只清掉当前浏览器里的站主登录态，恢复默认本地歌单。 */
import type { NextRequest } from 'next/server'
import { clearNeteaseSessionCookie } from '@/lib/netease-session'
import { isWebsiteRequest } from '@/lib/request-guard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
	if (!isWebsiteRequest(request)) {
		return Response.json({ error: '请通过本站页面使用音乐服务' }, { status: 403 })
	}

	return Response.json(
		{ ok: true },
		{ headers: { 'Set-Cookie': clearNeteaseSessionCookie(), 'Cache-Control': 'no-store' } }
	)
}
