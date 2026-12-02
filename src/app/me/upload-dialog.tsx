'use client'

import { useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import clsx from 'clsx'
import { toast } from 'sonner'
import { DialogModal } from '@/components/dialog-modal'
import { useAuthStore } from '@/hooks/use-auth'
import { compressImageFile } from '@/lib/image-compress'
import { ME_BIRTH_DATE, todayLocal, type MePhoto } from '@/lib/me-types'
import { pushMePhoto } from './services/push-me-photo'

interface UploadDialogProps {
	open: boolean
	onClose: () => void
	onUploaded: (photo: MePhoto) => void
}

export function UploadDialog({ open, onClose, onUploaded }: UploadDialogProps) {
	const inputRef = useRef<HTMLInputElement>(null)
	const dragDepthRef = useRef(0)
	const [file, setFile] = useState<File | null>(null)
	const [preview, setPreview] = useState('')
	const [date, setDate] = useState(todayLocal())
	const [title, setTitle] = useState('')
	const [uploading, setUploading] = useState(false)
	const [dragging, setDragging] = useState(false)
	const [error, setError] = useState('')

	useEffect(() => {
		if (!open) return
		dragDepthRef.current = 0
		setFile(null)
		setPreview('')
		setDate(todayLocal())
		setTitle('')
		setError('')
		setUploading(false)
		setDragging(false)
		if (inputRef.current) inputRef.current.value = ''
	}, [open])

	useEffect(() => {
		if (!file) {
			setPreview('')
			return
		}
		const url = URL.createObjectURL(file)
		setPreview(url)
		return () => URL.revokeObjectURL(url)
	}, [file])

	function acceptFile(next: File | null | undefined) {
		if (!next) return
		const isImage = next.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif)$/i.test(next.name)
		if (!isImage) {
			setError('请拖入图片文件（JPG / PNG / WebP）')
			return
		}
		setError('')
		setFile(next)
	}

	function handleDragEnter(event: ReactDragEvent<HTMLDivElement>) {
		event.preventDefault()
		dragDepthRef.current += 1
		setDragging(true)
	}

	function handleDragOver(event: ReactDragEvent<HTMLDivElement>) {
		event.preventDefault()
		event.dataTransfer.dropEffect = 'copy'
	}

	function handleDragLeave(event: ReactDragEvent<HTMLDivElement>) {
		event.preventDefault()
		dragDepthRef.current -= 1
		if (dragDepthRef.current <= 0) {
			dragDepthRef.current = 0
			setDragging(false)
		}
	}

	function handleDrop(event: ReactDragEvent<HTMLDivElement>) {
		event.preventDefault()
		dragDepthRef.current = 0
		setDragging(false)
		acceptFile(event.dataTransfer.files?.[0])
	}

	async function submit() {
		if (!file) {
			setError('请选择一张图片')
			return
		}
		if (!date) {
			setError('请选择照片发生的时间')
			return
		}

		setUploading(true)
		setError('')

		try {
			const compressed = await compressImageFile(file, 2 * 1024 * 1024)
			const form = new FormData()
			form.append('file', compressed.file)
			form.append('date', date)
			form.append('title', title.trim())

			const response = await fetch('/api/me/photos', { method: 'POST', body: form })
			const data = await response.json().catch(() => ({}))

			// 部署环境只读：和「我的足迹」一样，改走 GitHub 提交（需要先完成身份认证）
			if (!response.ok && (response.status === 503 || data.code === 'READONLY')) {
				if (!useAuthStore.getState().isAuth) {
					throw new Error('当前服务器不可写，请先回到首页完成身份认证，再上传照片')
				}

				toast.info('当前服务器不可写，改为直接提交到 GitHub…')
				const photo = await pushMePhoto({
					file: compressed.file,
					date,
					title: title.trim(),
					mime: compressed.file.type || file.type
				})
				onUploaded(photo)
				onClose()
				return
			}

			if (!response.ok) throw new Error(data.error || '上传失败')

			onUploaded(data.photo as MePhoto)
			toast.success('照片已加入时间线')
			onClose()
		} catch (err) {
			const message = err instanceof Error ? err.message : '上传失败'
			setError(message)
			toast.error(message)
		} finally {
			setUploading(false)
		}
	}

	return (
		<DialogModal open={open} onClose={onClose} className='w-full max-w-md'>
			<div
				className={clsx(
					'rounded-3xl border bg-card p-5 text-primary shadow-2xl backdrop-blur-2xl transition',
					dragging ? 'border-brand/50 ring-2 ring-brand/20' : 'border-white/15'
				)}
				onDragEnter={handleDragEnter}
				onDragOver={handleDragOver}
				onDragLeave={handleDragLeave}
				onDrop={handleDrop}>
				<div className='flex items-start justify-between gap-4'>
					<div>
						<h2 className='font-averia text-linear text-xl'>添加照片</h2>
						<p className='mt-1 text-xs text-secondary'>选好照片发生的时间，时间线会从小到大自动排序。</p>
					</div>
					<button
						type='button'
						onClick={onClose}
						aria-label='关闭'
						className='flex h-8 w-8 items-center justify-center rounded-full text-secondary transition hover:bg-white/10 hover:text-primary'>
						<X className='h-4 w-4' />
					</button>
				</div>

				<button
					type='button'
					onClick={() => inputRef.current?.click()}
					className={clsx(
						'relative mt-5 flex h-40 w-full items-center justify-center overflow-hidden rounded-2xl border border-dashed transition',
						dragging
							? 'border-brand bg-brand/10'
							: 'border-white/15 bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.06]'
					)}>
					{preview ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img src={preview} alt='照片预览' className='h-full w-full object-cover' />
					) : (
						<span className='flex flex-col items-center gap-2 text-secondary'>
							<ImagePlus className='h-6 w-6' />
							<span className='text-sm'>选择照片</span>
							<span className='text-[11px] text-secondary'>JPG / PNG / WebP · 可直接拖入</span>
						</span>
					)}
					{dragging ? (
						<span className='absolute inset-0 z-10 flex items-center justify-center bg-black/45 text-sm text-white backdrop-blur-sm'>松开即可上传</span>
					) : null}
				</button>
				<input
					ref={inputRef}
					type='file'
					accept='image/*'
					className='hidden'
					onChange={event => acceptFile(event.target.files?.[0])}
				/>

				<label className='mt-4 block text-xs text-secondary' htmlFor='me-date'>
					照片时间
				</label>
				<input
					id='me-date'
					type='date'
					value={date}
					min={ME_BIRTH_DATE}
					max={todayLocal()}
					onChange={event => setDate(event.target.value)}
					className='mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-primary outline-none focus:border-white/30'
				/>

				<label className='mt-4 block text-xs text-secondary' htmlFor='me-title'>
					标题（可选）
				</label>
				<input
					id='me-title'
					type='text'
					value={title}
					maxLength={60}
					onChange={event => setTitle(event.target.value)}
					placeholder='比如：第一次去海边'
					className='mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-primary outline-none placeholder:text-white/25 focus:border-white/30'
				/>

				{error ? <p className='mt-3 text-xs text-red-400'>{error}</p> : null}

				<div className='mt-5 flex justify-end gap-2'>
					<button
						type='button'
						onClick={onClose}
						className='rounded-full px-4 py-2 text-sm text-secondary transition hover:bg-white/5 hover:text-primary'>
						取消
					</button>
					<button type='button' onClick={submit} disabled={uploading} className='brand-btn justify-center disabled:cursor-not-allowed disabled:opacity-60'>
						{uploading ? <Loader2 className='h-4 w-4 animate-spin' /> : null}
						{uploading ? '处理中…' : '加入时间线'}
					</button>
				</div>
			</div>
		</DialogModal>
	)
}
