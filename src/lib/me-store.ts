import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { MePhoto } from './me-types'

const ME_DIR = path.join(process.cwd(), 'public', 'me')
const TIMELINE_FILE = path.join(ME_DIR, 'timeline.json')

export const ME_UPLOAD_DIR = path.join(ME_DIR, 'uploads')

/** 时间线顺序：出生在前，然后按照片日期从早到晚 */
export function sortMePhotos(photos: MePhoto[]) {
	return [...photos].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
}

export async function readMePhotos(): Promise<MePhoto[]> {
	try {
		const parsed = JSON.parse(await readFile(TIMELINE_FILE, 'utf8'))
		return Array.isArray(parsed) ? (parsed as MePhoto[]) : []
	} catch {
		return []
	}
}

export async function writeMePhotos(photos: MePhoto[]) {
	await mkdir(ME_DIR, { recursive: true })
	await writeFile(TIMELINE_FILE, JSON.stringify(sortMePhotos(photos), null, '\t'), 'utf8')
}
