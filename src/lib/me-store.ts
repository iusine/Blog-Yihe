import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { MePhoto } from './me-types'

const ME_DIR = path.join(process.cwd(), 'public', 'me')
const TIMELINE_FILE = path.join(ME_DIR, 'timeline.json')

/** 兼容旧版本通过 API 上传的图片（新上传的图片存在 public/me/uploads，由静态服务直接返回） */
export const ME_UPLOAD_DIR = path.join(ME_DIR, 'uploads')

export async function readMePhotos(): Promise<MePhoto[]> {
	try {
		const parsed = JSON.parse(await readFile(TIMELINE_FILE, 'utf8'))
		return Array.isArray(parsed) ? (parsed as MePhoto[]) : []
	} catch {
		return []
	}
}
