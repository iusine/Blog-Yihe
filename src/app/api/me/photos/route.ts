import { randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse, type NextRequest } from 'next/server'
import { isWebsiteRequest } from '@/lib/request-guard'
import { ME_UPLOAD_DIR, readMePhotos, sortMePhotos, writeMePhotos } from '@/lib/me-store'
import { ME_BIRTH_DATE, todayLocal, type MePhoto } from '@/lib/me-types'

export const runtime = 'nodejs'

const MAX_BYTES = 12 * 1024 * 1024
const EXT_BY_MIME: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/gif': 'gif',
	'image/avif': 'avif'
}

/** 只读环境（如 Serverless 部署）统一返回这个信号，前端据此改走 GitHub 提交 */
function readonlyResponse() {
	return NextResponse.json(
		{ error: '当前运行环境不可写，正在改用 GitHub 提交方式保存', code: 'READONLY' },
		{ status: 503 }
	)
}

export async function GET() {
	return NextResponse.json({ photos: sortMePhotos(await readMePhotos()) })
}

export async function POST(request: NextRequest) {
	if (!isWebsiteRequest(request)) {
		return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
	}

	const form = await request.formData().catch(() => null)
	if (!form) return NextResponse.json({ error: '请求格式不正确' }, { status: 400 })

	const file = form.get('file')
	const date = String(form.get('date') ?? '')
	const title = String(form.get('title') ?? '').trim().slice(0, 60)
	const caption = String(form.get('caption') ?? '').trim().slice(0, 200)

	if (!(file instanceof File) || !file.type.startsWith('image/')) {
		return NextResponse.json({ error: '请选择图片文件' }, { status: 400 })
	}
	const ext = EXT_BY_MIME[file.type]
	if (!ext) {
		return NextResponse.json({ error: '仅支持 JPG / PNG / WebP / GIF / AVIF' }, { status: 400 })
	}
	if (file.size > MAX_BYTES) {
		return NextResponse.json({ error: '图片不能超过 12MB' }, { status: 400 })
	}
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < ME_BIRTH_DATE || date > todayLocal()) {
		return NextResponse.json({ error: '时间需要选择 2003.7.3 到今天之间' }, { status: 400 })
	}

	const id = randomUUID()
	const fileName = `${Date.now()}-${id.slice(0, 8)}.${ext}`
	const target = path.join(ME_UPLOAD_DIR, fileName)

	try {
		await mkdir(ME_UPLOAD_DIR, { recursive: true })
		await writeFile(target, Buffer.from(await file.arrayBuffer()))
	} catch {
		return readonlyResponse()
	}

	const photo: MePhoto = {
		id,
		date,
		title,
		caption,
		src: `/api/me/uploads/${fileName}`,
		mime: file.type,
		createdAt: new Date().toISOString()
	}

	const photos = sortMePhotos([...(await readMePhotos()), photo])
	try {
		await writeMePhotos(photos)
	} catch {
		// 元信息没写成功就把刚存的图片删掉，避免留下孤儿文件
		await rm(target, { force: true }).catch(() => null)
		return readonlyResponse()
	}

	return NextResponse.json({ photo, photos })
}
