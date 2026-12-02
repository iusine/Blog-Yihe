'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { RiverTimeline } from '@/components/river-timeline'
import type { MePhoto } from '@/lib/me-types'
import { UploadDialog } from './upload-dialog'

export function MeClient({ initialPhotos }: { initialPhotos: MePhoto[] }) {
	const [photos, setPhotos] = useState(initialPhotos)
	const [uploadOpen, setUploadOpen] = useState(false)

	function handleUploaded(photo: MePhoto) {
		setPhotos(previous =>
			[...previous, photo].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
		)
	}

	return (
		<main className='relative min-h-[100svh] pb-10'>
			<div className='mx-auto w-full max-w-[1500px] px-5 pt-28 md:px-8 md:pt-24'>
				<header className='flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between'>
					<div>
						<h1 className='font-averia text-linear text-lg font-normal tracking-[0.16em] md:text-2xl'>我的人生轨迹</h1>
					</div>
					<button type='button' onClick={() => setUploadOpen(true)} className='brand-btn justify-center max-sm:w-full'>
						<Plus className='h-4 w-4' />
						上传照片
					</button>
				</header>

				<section className='mt-5 md:mt-7'>
					<RiverTimeline photos={photos} onUpload={() => setUploadOpen(true)} />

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
		</main>
	)
}
