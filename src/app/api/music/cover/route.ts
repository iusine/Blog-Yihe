/* 歌曲封面兜底：歌单里没有 pic 时，用 iTunes 搜索补一张；找不到就返回占位 SVG。 */
import type { NextRequest } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const coverCache = new Map<string, string>()

function placeholder(name: string) {
	const char = (name.trim()[0] ?? '♪').replace(/[<>&"']/g, '')
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2d2a22"/><stop offset="1" stop-color="#12120f"/></linearGradient></defs>
<rect width="600" height="600" fill="url(#g)"/>
<circle cx="300" cy="300" r="150" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>
<text x="300" y="330" text-anchor="middle" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="96" fill="rgba(255,255,255,0.55)">${char}</text>
</svg>`

	return new Response(svg, {
		headers: {
			'Content-Type': 'image/svg+xml; charset=utf-8',
			'Cache-Control': 'public, max-age=86400'
		}
	})
}

async function searchItunes(name: string, artist: string) {
	const term = [artist, name].filter(Boolean).join(' ')
	const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=1`, {
		signal: AbortSignal.timeout(3500),
		cache: 'no-store'
	})
	if (!response.ok) return ''

	const data = (await response.json()) as { results?: { artworkUrl100?: string }[] }
	const artwork = data.results?.[0]?.artworkUrl100
	return artwork ? artwork.replace('100x100bb', '600x600bb') : ''
}

export async function GET(request: NextRequest) {
	const name = request.nextUrl.searchParams.get('name')?.trim() ?? ''
	const artist = request.nextUrl.searchParams.get('artist')?.trim() ?? ''

	if (!name) return placeholder('♪')

	const key = `${artist}|${name}`
	const cached = coverCache.get(key)
	if (cached) {
		return new Response(null, {
			status: 302,
			headers: { Location: cached, 'Cache-Control': 'public, max-age=604800' }
		})
	}

	try {
		const artwork = (await searchItunes(name, artist)) || (artist ? await searchItunes(name, '') : '')
		if (artwork) {
			coverCache.set(key, artwork)
			return new Response(null, {
				status: 302,
				headers: { Location: artwork, 'Cache-Control': 'public, max-age=604800' }
			})
		}
	} catch {}

	return placeholder(name)
}
