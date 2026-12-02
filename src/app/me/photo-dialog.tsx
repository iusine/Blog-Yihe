'use client'

import { useState } from 'react'
import { Loader2, Pencil, Trash2 } from 'lucide-react'
import { DialogModal } from '@/components/dialog-modal'
import PicbedImage from '@/components/picbed-image'
import { formatMeDate, ME_BIRTH_DATE, todayLocal, type MePhoto } from '@/lib/me-types'
import type { MePhotoPatch } from './services/push-me-photo'

interface PhotoDialogProps {
	photo: MePhoto
	/** 认证后才显示修改 / 删除 */
	canEdit: boolean
	onClose: () => void
	onSave: (patch: MePhotoPatch) => Promise<void>
	onDelete: () => Promise<void>
}

/** 点击时间线照片后的查看弹窗：查看、修改信息、删除 */
export function PhotoDialog({ photo, canEdit, onClose, onSave, onDelete }: PhotoDialogProps) {
	const [editing, setEditing] = useState(false)
	const [confirming, setConfirming] = useState(false)
	const [saving, setSaving] = useState(false)
	const [deleting, setDeleting] = useState(false)
	const [date, setDate] = useState(photo.date)
	const [title, setTitle] = useState(photo.title)
	const [caption, setCaption] = useState(photo.caption ?? '')
	const [error, setError] = useState('')

	const busy = saving || deleting

	async function handleSave() {
		if (!date || date < ME_BIRTH_DATE || date > todayLocal()) {
			setError('时间需要选择 2003.7.3 到今天之间')
			return
		}

		setSaving(true)
		setError('')
		try {
			await onSave({ date, title: title.trim(), caption: caption.trim() || undefined })
			setEditing(false)
		} catch (err) {
			setError(err instanceof Error ? err.message : '保存失败')
		} finally {
			setSaving(false)
		}
	}

	async function handleDelete() {
		setDeleting(true)
		setError('')
		try {
			await onDelete()
		} catch (err) {
			setError(err instanceof Error ? err.message : '删除失败')
			setDeleting(false)
		}
	}

	return (
		<DialogModal open onClose={busy ? () => {} : onClose} className='card w-[min(960px,94vw)] overflow-hidden p-0'>
			<div className='flex max-h-[88vh] flex-col md:flex-row'>
				<div className='flex min-h-[240px] flex-1 items-center justify-center rounded-t-2xl bg-black/20 md:max-h-[88vh] md:rounded-l-2xl md:rounded-tr-none'>
					<PicbedImage
						src={photo.src}
						alt={photo.title || '时间线照片'}
						className='max-h-[45vh] w-full object-contain md:max-h-[88vh]'
						draggable={false}
					/>
				</div>

				<div className='w-full shrink-0 overflow-y-auto p-6 md:w-[340px]'>
					{editing ? (
						<>
							<h2 className='text-lg font-semibold text-primary'>修改照片信息</h2>

							<div className='mt-4 space-y-3'>
								<label className='block' htmlFor='me-edit-date'>
									<span className='mb-1 block text-[11px] text-secondary'>照片时间</span>
									<input
										id='me-edit-date'
										type='date'
										value={date}
										min={ME_BIRTH_DATE}
										max={todayLocal()}
										onChange={event => setDate(event.target.value)}
										className='w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-primary outline-none focus:border-white/30'
									/>
								</label>

								<label className='block' htmlFor='me-edit-title'>
									<span className='mb-1 block text-[11px] text-secondary'>标题</span>
									<input
										id='me-edit-title'
										type='text'
										value={title}
										maxLength={60}
										onChange={event => setTitle(event.target.value)}
										placeholder='给这张照片起个名字'
										className='w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-primary outline-none placeholder:text-white/25 focus:border-white/30'
									/>
								</label>

								<label className='block' htmlFor='me-edit-caption'>
									<span className='mb-1 block text-[11px] text-secondary'>说明</span>
									<textarea
										id='me-edit-caption'
										value={caption}
										rows={4}
										maxLength={200}
										onChange={event => setCaption(event.target.value)}
										placeholder='这张照片背后的故事…'
										className='w-full resize-none rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-primary outline-none placeholder:text-white/25 focus:border-white/30'
									/>
								</label>
							</div>

							{error ? <p className='mt-3 text-xs text-red-400'>{error}</p> : null}

							<div className='mt-5 flex gap-2'>
								<button
									type='button'
									onClick={() => setEditing(false)}
									disabled={saving}
									className='flex-1 rounded-full border border-white/15 px-4 py-2 text-sm text-secondary transition hover:bg-white/5 hover:text-primary disabled:opacity-60'>
									取消
								</button>
								<button
									type='button'
									onClick={handleSave}
									disabled={saving}
									className='brand-btn flex-1 justify-center disabled:cursor-not-allowed disabled:opacity-60'>
									{saving ? <Loader2 className='h-4 w-4 animate-spin' /> : null}
									{saving ? '保存中…' : '保存'}
								</button>
							</div>
						</>
					) : (
						<>
							<h2 className='text-xl leading-snug font-semibold text-primary'>{photo.title || '未命名照片'}</h2>
							<p className='mt-2 text-xs text-secondary'>{formatMeDate(photo.date)}</p>
							{photo.caption ? (
								<p className='mt-4 text-sm leading-relaxed whitespace-pre-wrap text-primary/85'>{photo.caption}</p>
							) : null}

							{error ? <p className='mt-3 text-xs text-red-400'>{error}</p> : null}

							{confirming ? (
								<div className='mt-6 rounded-xl border border-red-400/30 bg-red-500/5 p-3'>
									<p className='text-xs text-primary'>确定删除这张照片吗？删除后无法恢复。</p>
									<div className='mt-3 flex gap-2'>
										<button
											type='button'
											onClick={() => setConfirming(false)}
											disabled={deleting}
											className='flex-1 rounded-full border border-white/15 px-4 py-2 text-sm text-secondary transition hover:bg-white/5 hover:text-primary disabled:opacity-60'>
											取消
										</button>
										<button
											type='button'
											onClick={handleDelete}
											disabled={deleting}
											className='flex flex-1 items-center justify-center gap-1.5 rounded-full bg-red-500 px-4 py-2 text-sm text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60'>
											{deleting ? <Loader2 className='h-4 w-4 animate-spin' /> : null}
											{deleting ? '删除中…' : '确认删除'}
										</button>
									</div>
								</div>
							) : (
								<div className='mt-6 flex flex-col gap-2'>
									{canEdit && (
										<div className='flex gap-2'>
											<button
												type='button'
												onClick={() => setEditing(true)}
												className='flex flex-1 items-center justify-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm text-primary transition hover:bg-white/10'>
												<Pencil className='h-3.5 w-3.5' />
												修改信息
											</button>
											<button
												type='button'
												onClick={() => setConfirming(true)}
												className='flex items-center justify-center gap-1.5 rounded-full border border-red-400/30 px-4 py-2 text-sm text-red-400 transition hover:bg-red-500/10'>
												<Trash2 className='h-3.5 w-3.5' />
												删除
											</button>
										</div>
									)}
									<button type='button' onClick={onClose} className='brand-btn justify-center'>
										关闭
									</button>
								</div>
							)}
						</>
					)}
				</div>
			</div>
		</DialogModal>
	)
}
