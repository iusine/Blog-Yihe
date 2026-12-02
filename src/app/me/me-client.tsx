'use client'

import { useState } from 'react'
import { CloudUpload, Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { RiverTimeline } from '@/components/river-timeline'
import { useAuthStore } from '@/hooks/use-auth'
import { sortMePhotos, type MePhoto } from '@/lib/me-types'
import { parsePicbedUrl } from '@/lib/picbed'
import { UploadDialog } from './upload-dialog'
import { PhotoDialog } from './photo-dialog'
import {
	deleteMePhoto,
	resyncAllMePhotosToPicbed,
	updateMePhoto,
	type MePhotoPatch
} from './services/push-me-photo'

export function MeClient({ initialPhotos }: { initialPhotos: MePhoto[] }) {
	const isAuth = useAuthStore(state => state.isAuth)
	const [photos, setPhotos] = useState(initialPhotos)
	const [uploadOpen, setUploadOpen] = useState(false)
	const [activePhoto, setActivePhoto] = useState<MePhoto | null>(null)
	const [syncing, setSyncing] = useState(false)

	/** 还只有站内副本、没同步到图床的历史照片 */
	const unsynced = photos.filter(photo => !parsePicbedUrl(photo.src))

	function requireAuth(action: () => void) {
		if (isAuth) {
			action()
			return
		}
		toast.info('请先回到首页完成身份认证')
	}

	function handleUploaded(photo: MePhoto) {
		setPhotos(previous => sortMePhotos([...previous, photo]))
	}

	async function handleSave(photo: MePhoto, patch: MePhotoPatch) {
		const updated = await updateMePhoto({ photo, patch })
		setPhotos(previous => sortMePhotos(previous.map(item => (item.id === updated.id ? updated : item))))
		setActivePhoto(updated)
	}

	async function handleDelete(photo: MePhoto) {
		await deleteMePhoto(photo)
		setPhotos(previous => previous.filter(item => item.id !== photo.id))
		setActivePhoto(null)
	}

	async function handleResync() {
		if (!isAuth || syncing || !unsynced.length) return
		setSyncing(true)
		try {
			const updated = await resyncAllMePhotosToPicbed(unsynced)
			const byId = new Map(updated.map(photo => [photo.id, photo]))
			setPhotos(previous => sortMePhotos(previous.map(photo => byId.get(photo.id) ?? photo)))
		} catch (error) {
			const message = error instanceof Error ? error.message : '同步失败'
			toast.error(message)
		} finally {
			setSyncing(false)
		}
	}

	return (
		<main className='relative min-h-[100svh] pb-10'>
			<div className='mx-auto w-full max-w-[1500px] px-5 pt-28 md:px-8 md:pt-24'>
				<header className='flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between'>
					<div>
						<h1 className='font-averia text-linear text-lg font-normal tracking-[0.16em] md:text-2xl'>我的人生轨迹</h1>
					</div>
					<div className='flex flex-wrap items-center justify-end gap-2 max-sm:w-full'>
						{isAuth && unsynced.length > 0 ? (
							<button
								type='button'
								onClick={handleResync}
								disabled={syncing}
								className='flex items-center justify-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm text-secondary transition hover:border-brand/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-60 max-sm:w-full'>
								{syncing ? <Loader2 className='h-4 w-4 animate-spin' /> : <CloudUpload className='h-4 w-4' />}
								{syncing ? '同步中…' : `同步到图床（${unsynced.length}）`}
							</button>
						) : null}
						<button
							type='button'
							onClick={() => requireAuth(() => setUploadOpen(true))}
							className='brand-btn justify-center max-sm:w-full'>
							<Plus className='h-4 w-4' />
							上传照片
						</button>
					</div>
				</header>

				<section className='mt-5 md:mt-7'>
					<RiverTimeline
						photos={photos}
						onUpload={() => requireAuth(() => setUploadOpen(true))}
						onOpenPhoto={setActivePhoto}
					/>

					<div className='mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-secondary'>
						<span>2003.7.3 · 出生</span>
						<span className='text-center'>
							{photos.length > 0 ? `${photos.length} 个瞬间 · 自动向左流动 · 可拖动` : '上传第一张照片，开始时间线'}
						</span>
						<span>现在</span>
					</div>
				</section>
			</div>

			<UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} onUploaded={handleUploaded} />

			{activePhoto ? (
				<PhotoDialog
					key={activePhoto.id}
					photo={activePhoto}
					canEdit={isAuth}
					onClose={() => setActivePhoto(null)}
					onSave={patch => handleSave(activePhoto, patch)}
					onDelete={() => handleDelete(activePhoto)}
				/>
			) : null}
		</main>
	)
}
