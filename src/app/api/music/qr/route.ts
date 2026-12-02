/* 网易云扫码登录：生成二维码并轮询结果，不依赖 GitHub PEM。
 * 扫码成功后把网易云 cookie 写进本站 HttpOnly Cookie，只保存这一份。 */
import type { NextRequest } from 'next/server'
import { createQrKey, pollQr } from '@/lib/netease'
import { neteaseSessionCookie } from '@/lib/netease-session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function parseKey(request: NextRequest) {
	return request.nextUrl.searchParams.get('key')?.trim() ?? ''
}

export async function POST() {
	try {
		const qr = await createQrKey()
		return Response.json(qr, { headers: { 'Cache-Control': 'no-store' } })
	} catch (error) {
		return Response.json({ error: error instanceof Error ? error.message : '二维码生成失败' }, { status: 502 })
	}
}

export async function GET(request: NextRequest) {
	const key = parseKey(request)
	if (!key) return Response.json({ error: '缺少扫码 key' }, { status: 400 })

	try {
		const result = await pollQr(key)
		const headers: Record<string, string> = { 'Cache-Control': 'no-store' }
		if (result.session) headers['Set-Cookie'] = neteaseSessionCookie(result.session)

		return Response.json(
			{
				code: result.code,
				message: result.message,
				loggedIn: Boolean(result.session),
				nickname: result.session?.nickname ?? ''
			},
			{ headers }
		)
	} catch (error) {
		return Response.json({ error: error instanceof Error ? error.message : '扫码状态查询失败' }, { status: 502 })
	}
}
