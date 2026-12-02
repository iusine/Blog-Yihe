import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse, type NextRequest } from 'next/server'
import { ME_UPLOAD_DIR } from '@/lib/me-store'

export const runtime = 'nodejs'

const MIME_BY_EXT: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	gif: 'image/gif',
	avif: 'image/avif'
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ name: string }> }) {
	const { name } = await params
	const safe = path.basename(name)
	if (safe !== name || !/^[\w.-]+$/.test(safe)) {
		return new NextResponse('Not found', { status: 404 })
	}

	try {
		const buffer = await readFile(path.join(ME_UPLOAD_DIR, safe))
		const ext = safe.split('.').pop()?.toLowerCase() ?? ''
		return new NextResponse(new Uint8Array(buffer), {
			headers: {
				'Content-Type': MIME_BY_EXT[ext] ?? 'application/octet-stream',
				'Cache-Control': 'public, max-age=31536000, immutable'
			}
		})
	} catch {
		return new NextResponse('Not found', { status: 404 })
	}
}
