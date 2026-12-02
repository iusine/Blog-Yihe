import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { sortMePhotos, type MePhoto } from './me-types'

const ME_DIR = path.join(process.cwd(), 'public', 'me')
const TIMELINE_FILE = path.join(ME_DIR, 'timeline.json')

export const ME_UPLOAD_DIR = path.join(ME_DIR, 'uploads')

export { sortMePhotos }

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
