'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowLeft, Shuffle, Upload } from 'lucide-react'
import PicbedImage from '@/components/picbed-image'
import type { Photo } from '../types'
import { useSize } from '@/hooks/use-size'
import { scatterLayout, type ScatterPosition } from '../lib/photos'

type PhotoWallProps = {
	cityName: string
	provinceName: string
	photos: Photo[]
	canUpload: boolean
	onClose: () => void
	onUpload: () => void
	onOpenPhoto: (photo: Photo) => void
}

const clampPercent = (value: number, inset: number) => Math.min(100 - inset, Math.max(inset, value))

export default function PhotoWall({ cityName, provinceName, photos, canUpload, onClose, onUpload, onOpenPhoto }: PhotoWallProps) {
	const containerRef = useRef<HTMLDivElement>(null)
	const dragRef = useRef<{ id: string; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null)
	const zRef = useRef(200)
	const { maxSM } = useSize()
	const [salt, setSalt] = useState(0)
	const [positions, setPositions] = useState<Record<string, ScatterPosition>>({})
	const [canvas, setCanvas] = useState({ width: 0, height: 0 })

	const insetX = maxSM && canvas.width ? Math.min(40, (99 / canvas.width) * 100) : 4
	const insetY = maxSM && canvas.height ? Math.min(38, (88 / canvas.height) * 100) : 8
	const layoutKey = maxSM && canvas.width ? `${Math.round(canvas.width)}x${Math.round(canvas.height)}` : 'desktop'
	const lastLayoutKeyRef = useRef('')

	useEffect(() => {
		const element = containerRef.current
		if (!element) return
		const observer = new ResizeObserver(([entry]) => {
			setCanvas({ width: entry.contentRect.width, height: entry.contentRect.height })
		})
		observer.observe(element)
		return () => observer.disconnect()
	}, [])

	useEffect(() => {
		const layout = scatterLayout(photos, salt, maxSM ? { paddingX: insetX, paddingY: insetY } : undefined)
		const reset = lastLayoutKeyRef.current !== layoutKey
		lastLayoutKeyRef.current = layoutKey
		setPositions(previous => {
			const prior = reset ? {} : previous
			const next: Record<string, ScatterPosition> = {}
			for (const [id, position] of layout) {
				const source = prior[id] ?? position
				next[id] = { ...source, x: clampPercent(source.x, insetX), y: clampPercent(source.y, insetY) }
			}
			return next
		})
	}, [photos, salt, maxSM, insetX, insetY, layoutKey])

	const ordered = useMemo(() => photos, [photos])

	const bringToFront = (id: string) => {
		zRef.current += 1
		const z = zRef.current
		setPositions(previous => (previous[id] ? { ...previous, [id]: { ...previous[id], z } } : previous))
	}

	const handlePointerDown = (event: React.PointerEvent<HTMLElement>, photo: Photo) => {
		event.preventDefault()
		event.stopPropagation()
		const position = positions[photo.id]
		if (!position) return
		bringToFront(photo.id)
		dragRef.current = {
			id: photo.id,
			startX: event.clientX,
			startY: event.clientY,
			originX: position.x,
			originY: position.y,
			moved: false
		}
	}

	const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
		const drag = dragRef.current
		const rect = containerRef.current?.getBoundingClientRect()
		if (!drag || !rect) return

		const dxPx = event.clientX - drag.startX
		const dyPx = event.clientY - drag.startY
		const dx = (dxPx / rect.width) * 100
		const dy = (dyPx / rect.height) * 100
		if (Math.hypot(dxPx, dyPx) > 6) drag.moved = true

		setPositions(previous =>
			previous[drag.id]
				? {
						...previous,
						[drag.id]: {
							...previous[drag.id],
							x: clampPercent(drag.originX + dx, insetX),
							y: clampPercent(drag.originY + dy, insetY)
						}
					}
				: previous
		)
	}

	const handlePointerUp = () => {
		const drag = dragRef.current
		dragRef.current = null
		if (!drag || drag.moved) return
		const photo = ordered.find(item => item.id === drag.id)
		if (photo) onOpenPhoto(photo)
	}

	return (
		<motion.div
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0 }}
			transition={{ duration: 0.25 }}
			className='photo-wall fixed inset-0 z-40 bg-black/50 backdrop-blur-xl'>
			<div className='relative flex h-full w-full flex-col'>
				<header className='relative z-30 flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-8'>
					<div className='flex items-center gap-3'>
						<button
							type='button'
							onClick={onClose}
							className='bg-card flex h-9 w-9 items-center justify-center rounded-xl border transition-colors hover:bg-white/20'
							aria-label='返回地图'>
							<ArrowLeft className='h-4 w-4' />
						</button>
						<div>
							<p className='text-secondary text-[11px] tracking-wide'>
								{provinceName} · 照片墙
							</p>
							<h2 className='text-xl leading-tight font-semibold text-white'>{cityName}</h2>
						</div>
						<span className='text-secondary mt-3 text-xs'>{photos.length} 张</span>
					</div>

					<div className='flex items-center gap-2'>
						<button
							type='button'
							onClick={() => {
								setSalt(value => value + 1)
								setPositions({})
							}}
							className='bg-card flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs transition-colors hover:bg-white/20'
							disabled={photos.length === 0}>
							<Shuffle className='h-3.5 w-3.5' />
							重新散落
						</button>
						{canUpload && <button type='button' onClick={onUpload} className='brand-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs'><Upload className='h-3.5 w-3.5' />上传照片</button>}
					</div>
				</header>

				<div
					ref={containerRef}
					className='relative flex-1 touch-none overflow-hidden'
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerUp}
					onPointerCancel={handlePointerUp}
					onPointerLeave={handlePointerUp}>
					{photos.length === 0 && (
						<div className='flex h-full flex-col items-center justify-center gap-3 text-center'>
							<div className='text-5xl'>🖼️</div>
							<p className='text-lg font-medium text-white'>这座城市还没有照片</p>
							{canUpload && <p className='text-secondary max-w-xs text-xs leading-relaxed'>点右上角「上传照片」添加第一张照片。</p>}
							<button type='button' onClick={onUpload} className='brand-btn mt-2 rounded-xl px-5 py-2 text-sm'>
								上传第一张
							</button>
						</div>
					)}

					{photos.map(photo => {
						const position = positions[photo.id]
						if (!position) return null
						return (
							<button
								key={photo.id}
								type='button'
								onPointerDown={event => handlePointerDown(event, photo)}
								className='polaroid-card absolute cursor-grab select-none active:cursor-grabbing'
								style={{
									left: `${clampPercent(position.x, insetX)}%`,
									top: `${clampPercent(position.y, insetY)}%`,
									zIndex: position.z,
									transform: `translate(-50%, -50%) rotate(${position.rotate}deg) scale(${position.scale})`
								}}>
								<span className='block w-fit rounded-[3px] bg-white p-[8px] pb-0 shadow-[0_18px_36px_-18px_rgba(60,40,30,0.55)] transition-shadow'>
									<PicbedImage
										src={photo.src}
										alt={photo.title}
										loading='lazy'
										decoding='async'
										className='block h-auto w-auto max-h-[190px] max-w-[330px] rounded-[2px] max-sm:max-h-[130px] max-sm:max-w-[180px]'
										draggable={false}
									/>
									<span className='flex h-10 max-w-full items-center justify-between gap-2 px-1 text-[11px] text-neutral-700'>
										<span className='truncate'>{photo.title}</span>
										<span className='shrink-0 text-[10px] text-neutral-500'>{photo.date}</span>
									</span>
								</span>
							</button>
						)
					})}

					{photos.length > 0 && (
						<p className='text-secondary pointer-events-none absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 text-[11px] max-sm:bottom-2 max-sm:whitespace-nowrap max-sm:text-[10px]'>
							拖动照片可以重新摆放 · 点一下查看照片信息
						</p>
					)}
				</div>
			</div>

			<style>{`
				/* 悬停聚焦：悬停的照片保持清晰，其余照片模糊变暗 */
				.photo-wall .polaroid-card {
					transition: filter 0.35s ease, opacity 0.35s ease;
				}
				.photo-wall:has(.polaroid-card:hover) .polaroid-card:not(:hover) {
					filter: blur(4px) saturate(0.65) brightness(0.8);
					opacity: 0.55;
				}
			`}</style>
		</motion.div>
	)
}
