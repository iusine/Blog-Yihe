/* 只接受本站页面发起的浏览器请求；本地开发保持开放，方便调试。 */
import type { NextRequest } from 'next/server'

export function isWebsiteRequest(request: NextRequest) {
	if (process.env.NODE_ENV !== 'production') return true

	const fetchSite = request.headers.get('sec-fetch-site')
	if (fetchSite === 'cross-site') return false

	const expectedHost = request.nextUrl.host
	const origin = request.headers.get('origin')
	const referer = request.headers.get('referer')

	try {
		if (origin && new URL(origin).host !== expectedHost) return false
		if (referer && new URL(referer).host !== expectedHost) return false
	} catch {
		return false
	}

	// 现代浏览器的同源 fetch/audio 会带 Sec-Fetch-Site；
	// 旧浏览器则用同源 Origin 或 Referer 判断。直接输入 API 地址时三者通常都不满足。
	return fetchSite === 'same-origin' || Boolean(origin || referer)
}
