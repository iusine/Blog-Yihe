'use client'

import { toast } from 'sonner'
import { addHashedImage, commitFiles, fileTreeItem, type CommitContext } from '@/lib/github-commit'
import {
	createCommit,
	createTree,
	getRef,
	listRepoFilesRecursive,
	readTextFileFromRepo,
	updateRef,
	type TreeItem
} from '@/lib/github-client'
import { buildPicbedUrl, parsePicbedUrl, PICBED, PICBED_CATEGORIES } from '@/lib/picbed'
import { createPicbedBatch } from '@/lib/picbed-upload'
import { sortMePhotos, type MePhoto } from '@/lib/me-types'

const TIMELINE_PATH = 'public/me/timeline.json'

function createId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID()
	}
	return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
}

/** 从仓库读取最新时间线，避免用构建时的旧快照覆盖别的照片 */
async function readTimeline(ctx: CommitContext): Promise<MePhoto[]> {
	try {
		const raw = await readTextFileFromRepo(ctx.token, ctx.owner, ctx.repo, TIMELINE_PATH, ctx.branch)
		const parsed = raw ? JSON.parse(raw) : []
		return Array.isArray(parsed) ? (parsed as MePhoto[]) : []
	} catch (error) {
		console.error('Failed to read me timeline from repo:', error)
		return []
	}
}

function deletedTreeItem(path: string): TreeItem {
	return { path, mode: '100644', type: 'blob', sha: null }
}

/** 图片的去重哈希（文件名去掉扩展名）；老版本 API 上传的图片返回 null，不做文件删除 */
function imageHashOf(src: string): string | null {
	if (src.startsWith('/me/uploads/')) return src.slice('/me/uploads/'.length).replace(/\.[^.]+$/, '')
	const picbed = parsePicbedUrl(src)
	if (picbed?.category) {
		const name = picbed.repoPath.split('/').pop() ?? ''
		return name.replace(/\.[^.]+$/, '') || null
	}
	return null
}

/** 删除图床仓库里的原图（单独一次提交） */
async function deletePicbedFile(token: string, repoPath: string): Promise<void> {
	const { OWNER: owner, REPO: repo, BRANCH: branch } = PICBED
	const { sha: head } = await getRef(token, owner, repo, `heads/${branch}`)
	const tree = await createTree(token, owner, repo, [deletedTreeItem(repoPath)], head)
	const commit = await createCommit(token, owner, repo, `图床删除: ${repoPath}`, tree.sha, [head])
	await updateRef(token, owner, repo, `heads/${branch}`, commit.sha)
}

export type PushMePhotoParams = {
	file: File
	date: string
	title: string
	caption?: string
	mime: string
}

/**
 * 上传照片，和「我的足迹」完全同一套流程：
 * - 站内副本压到 1MB 以内，存到 public/me/uploads；
 * - 同时上传一份图床副本（超过 5MB 才压到 5MB 以内）；
 * - 元信息追加到 public/me/timeline.json，一起提交到 GitHub。
 */
export async function pushMePhoto(params: PushMePhotoParams): Promise<MePhoto> {
	const { file, date, title, caption, mime } = params

	return commitFiles<MePhoto>({
		message: `新增人生轨迹照片: ${date}${title ? ` ${title}` : ''}`,
		successMessage: '照片已上传！',
		notifyLocalSync: true,
		prepare: async ctx => {
			const batch = createPicbedBatch()
			const { publicPath, treeItem, picbed } = await addHashedImage(ctx, file, 'me/uploads', new Set(), {
				picbedCategory: PICBED_CATEGORIES.other
			})
			if (picbed) batch.add(picbed.repoPath, picbed.file)

			const picbedOk = await batch.flush(ctx.token)
			const src = picbedOk && picbed ? buildPicbedUrl(picbed.repoPath) : publicPath

			const photo: MePhoto = {
				id: createId(),
				date,
				title,
				caption,
				src,
				mime,
				createdAt: new Date().toISOString()
			}

			const next = sortMePhotos([...(await readTimeline(ctx)), photo])
			const treeItems: TreeItem[] = treeItem ? [treeItem] : []
			treeItems.push(fileTreeItem(TIMELINE_PATH, await ctx.blobFromJson(next)))

			return { treeItems, result: photo }
		}
	})
}

export type MePhotoPatch = {
	date: string
	title: string
	caption?: string
}

/** 修改照片的时间 / 标题 / 说明，只重写时间线，不动图片文件 */
export async function updateMePhoto(params: { photo: MePhoto; patch: MePhotoPatch }): Promise<MePhoto> {
	const { photo, patch } = params
	const updated: MePhoto = {
		...photo,
		date: patch.date,
		title: patch.title,
		caption: patch.caption?.trim() || undefined
	}

	return commitFiles<MePhoto>({
		message: `修改人生轨迹照片: ${photo.date} → ${updated.date}`,
		successMessage: '照片信息已更新！',
		notifyLocalSync: true,
		prepare: async ctx => {
			const existing = await readTimeline(ctx)
			const found = existing.some(item => item.id === photo.id)
			const next = sortMePhotos(
				found ? existing.map(item => (item.id === photo.id ? updated : item)) : [...existing, updated]
			)
			return { treeItems: [fileTreeItem(TIMELINE_PATH, await ctx.blobFromJson(next))], result: updated }
		}
	})
}

/** 删除照片：时间线移除，同时删掉站内副本和图床副本 */
export async function deleteMePhoto(photo: MePhoto): Promise<void> {
	await commitFiles<void>({
		message: `删除人生轨迹照片: ${photo.date}${photo.title ? ` ${photo.title}` : ''}`,
		successMessage: '照片已删除',
		notifyLocalSync: true,
		prepare: async ctx => {
			const existing = await readTimeline(ctx)
			const next = existing.filter(item => item.id !== photo.id)
			const treeItems: TreeItem[] = [fileTreeItem(TIMELINE_PATH, await ctx.blobFromJson(next))]

			// 同一张图可能被多条记录共用（按内容哈希去重），还有人用就不删文件
			const hash = imageHashOf(photo.src)
			const shared = hash !== null && next.some(item => imageHashOf(item.src) === hash)

			if (hash && !shared) {
				const files = await listRepoFilesRecursive(ctx.token, ctx.owner, ctx.repo, 'public/me/uploads', ctx.branch).catch(
					() => []
				)
				const localFile = files.find(file => file.split('/').pop()?.startsWith(`${hash}.`))
				if (localFile) treeItems.push(deletedTreeItem(localFile))

				// 图床副本在另一个仓库，单独提交；失败只提示，不影响时间线删除
				const picbed = parsePicbedUrl(photo.src)
				if (picbed?.category) {
					await deletePicbedFile(ctx.token, picbed.repoPath).catch(error => {
						console.error('Failed to delete picbed image:', error)
						toast.warning('照片已从时间线删除，但图床里的原图没能删除')
					})
				}
			}

			return { treeItems }
		}
	})
}
