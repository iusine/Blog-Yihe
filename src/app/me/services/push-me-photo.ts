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

/** 站内副本的仓库路径（public/me/uploads/xxx）；图床地址或历史路径返回 null */
function localRepoPathOf(src: string): string | null {
	if (src.startsWith('/me/uploads/')) return `public${src}`
	return null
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

/**
 * 把还只有站内副本的老照片（比如旧版本上传的）重新走一遍新流程：
 * 重新生成 ≤1MB 的站内副本 + 上传图床副本，并把时间线里的 src 换成图床地址。
 * 一次提交处理多张，适合一键补齐历史数据。
 */
export async function resyncAllMePhotosToPicbed(photos: MePhoto[]): Promise<MePhoto[]> {
	const targets = photos.filter(photo => !parsePicbedUrl(photo.src))
	if (!targets.length) throw new Error('没有需要同步到图床的照片')

	const entries = await Promise.all(
		targets.map(async photo => {
			const response = await fetch(photo.src)
			if (!response.ok) throw new Error(`读取照片失败：${photo.title || photo.date}`)
			const blob = await response.blob()
			const name = photo.src.split('/').pop() || 'photo.jpg'
			const file = new File([blob], name, { type: photo.mime || blob.type || 'image/jpeg' })
			return { photo, file }
		})
	)

	return commitFiles<MePhoto[]>({
		message: `人生轨迹照片同步到图床（${targets.length} 张）`,
		successMessage: '已同步到图床！',
		notifyLocalSync: true,
		prepare: async ctx => {
			const uploadedHashes = new Set<string>()
			const batch = createPicbedBatch()
			const treeItems: TreeItem[] = []

			const staged = await Promise.all(
				entries.map(async ({ photo, file }) => {
					const { publicPath, treeItem, picbed } = await addHashedImage(ctx, file, 'me/uploads', uploadedHashes, {
						picbedCategory: PICBED_CATEGORIES.other
					})
					if (treeItem) treeItems.push(treeItem)
					if (picbed) batch.add(picbed.repoPath, picbed.file)
					return { photo, publicPath, picbed }
				})
			)

			const picbedOk = await batch.flush(ctx.token)
			if (!picbedOk) throw new Error('图床上传失败，请稍后重试')

			const updates = staged.map(({ photo, picbed }) => {
				if (!picbed) throw new Error(`图床上传失败：${photo.title || photo.date}`)
				return { ...photo, src: buildPicbedUrl(picbed.repoPath) } as MePhoto
			})

			const existing = await readTimeline(ctx)
			const byId = new Map(updates.map(item => [item.id, item]))
			const next = sortMePhotos(existing.map(item => byId.get(item.id) ?? item))

			// 删掉旧名字的站内副本（压缩后哈希变了，文件名也会变）
			for (const { photo, publicPath } of staged) {
				const oldPath = localRepoPathOf(photo.src)
				if (oldPath && oldPath !== `public${publicPath}`) treeItems.push(deletedTreeItem(oldPath))
			}

			treeItems.push(fileTreeItem(TIMELINE_PATH, await ctx.blobFromJson(next)))

			return { treeItems, result: updates }
		}
	})
}
