'use client'

import { addHashedImage, commitFiles, fileTreeItem } from '@/lib/github-commit'
import { readTextFileFromRepo } from '@/lib/github-client'
import { sortMePhotos, type MePhoto } from '@/lib/me-types'

const TIMELINE_PATH = 'public/me/timeline.json'

function createId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID()
	}
	return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
}

export type PushMePhotoParams = {
	file: File
	date: string
	title: string
	caption?: string
	mime: string
}

/**
 * 部署环境不可写时的兜底：和「我的足迹」上传走同一套 GitHub 提交流程。
 *
 * 图片按内容哈希存到 public/me/uploads，元信息追加到 public/me/timeline.json，
 * 两者一起提交到当前分支。时间线从仓库里读最新版本，避免用构建时的旧快照
 * 覆盖掉别的照片。
 */
export async function pushMePhoto(params: PushMePhotoParams): Promise<MePhoto> {
	const { file, date, title, caption, mime } = params

	return commitFiles<MePhoto>({
		message: `新增人生轨迹照片: ${date}${title ? ` ${title}` : ''}`,
		successMessage: '照片已提交到 GitHub，部署完成后自动显示',
		notifyLocalSync: true,
		prepare: async ctx => {
			const uploadedHashes = new Set<string>()
			const { publicPath, treeItem } = await addHashedImage(ctx, file, 'me/uploads', uploadedHashes)
			const treeItems = treeItem ? [treeItem] : []

			let existing: MePhoto[] = []
			try {
				const raw = await readTextFileFromRepo(ctx.token, ctx.owner, ctx.repo, TIMELINE_PATH, ctx.branch)
				const parsed = raw ? JSON.parse(raw) : []
				if (Array.isArray(parsed)) existing = parsed as MePhoto[]
			} catch (error) {
				console.error('Failed to read me timeline from repo:', error)
			}

			const photo: MePhoto = {
				id: createId(),
				date,
				title,
				caption,
				src: publicPath,
				mime,
				createdAt: new Date().toISOString()
			}

			const next = sortMePhotos([...existing, photo])
			treeItems.push(fileTreeItem(TIMELINE_PATH, await ctx.blobFromJson(next)))

			return { treeItems, result: photo }
		}
	})
}
