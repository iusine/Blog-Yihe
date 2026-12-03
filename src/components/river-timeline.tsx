'use client'

import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type PointerEvent as ReactPointerEvent,
	type SyntheticEvent,
	type WheelEvent as ReactWheelEvent
} from 'react'
import { ImagePlus } from 'lucide-react'
import PicbedImage from '@/components/picbed-image'
import { CardContainer, CardBody, CardItem } from '@/components/ui/3d-card'
import { formatMeDate, ME_BIRTH_DATE, type MePhoto } from '@/lib/me-types'

interface RiverTimelineProps {
	photos: MePhoto[]
	onUpload: () => void
	onOpenPhoto: (photo: MePhoto) => void
}

const FRAME_PAD = 8
const CAPTION_H = 28
const BIRTH_X = 40
/** 图片未加载到尺寸时的占位比例 */
const DEFAULT_ASPECT = 1.2
/** 相框随图片比例变化，但限制在这个区间内，避免极端比例撑爆布局 */
const MIN_ASPECT = 0.6
const MAX_ASPECT = 1.6

function clampAspect(value: number) {
	if (!Number.isFinite(value) || value <= 0) return DEFAULT_ASPECT
	return Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, value))
}

function imageHeightForPhoto(aspect: number, imageW: number, maxImageH: number) {
	const raw = Math.round(imageW / aspect)
	return Math.min(Math.max(64, raw), maxImageH)
}

/** 从事件目标向上找带 data-photo-id 的最近元素，用于 pointerup 判定点中了哪张照片 */
function photoIdFromTarget(target: EventTarget | null): string | null {
	let node = target as HTMLElement | null
	while (node) {
		if (node.dataset?.photoId) return node.dataset.photoId
		node = node.parentElement
	}
	return null
}

type RiverGroup = {
	year: string
	items: MePhoto[]
	side: 'top' | 'bottom'
	left: number
	width: number
	center: number
	centerRiverY: number
	shelfY: number
	cardCenters: number[]
}

type RiverLayout = {
	height: number
	cardW: number
	frameH: number
	imageW: number
	maxImageH: number
	contentWidth: number
	groups: RiverGroup[]
	pathD: string
	riverY: (x: number) => number
	birthY: number
	endX: number
	endY: number
	emptyCard: { left: number; top: number; shelfY: number; centerX: number } | null
}

export function RiverTimeline({ photos, onUpload, onOpenPhoto }: RiverTimelineProps) {
	const viewportRef = useRef<HTMLDivElement>(null)
	const trackRef = useRef<HTMLDivElement>(null)
	const offsetRef = useRef(0)
	const maxOffsetRef = useRef(0)
	const draggingRef = useRef(false)
	/** 拖动超过几个像素就当作拖拽，不再触发照片点击 */
	const movedRef = useRef(false)
	const hoverRef = useRef(false)
	const pointerRef = useRef({ x: 0, offset: 0 })
	/** pointerdown 时命中的照片 id；setPointerCapture 会把 click 劫持到容器，所以改用 pointerup 判定点击 */
	const downPhotoIdRef = useRef<string | null>(null)
	const [size, setSize] = useState({ width: 0, height: 0 })
	/** 每张照片加载到的真实宽高比（宽/高），用来让相框跟随图片比例 */
	const [ratios, setRatios] = useState<Record<string, number>>({})

	const handleImageLoad = (photo: MePhoto, event: SyntheticEvent<HTMLImageElement>) => {
		const { naturalWidth, naturalHeight } = event.currentTarget
		if (!naturalWidth || !naturalHeight) return
		const aspect = naturalWidth / naturalHeight
		setRatios(prev => (prev[photo.id] === aspect ? prev : { ...prev, [photo.id]: aspect }))
	}

	useEffect(() => {
		const element = viewportRef.current
		if (!element) return

		const measure = () => {
			const target = viewportRef.current
			if (!target) return
			setSize({ width: target.clientWidth, height: target.clientHeight })
		}

		measure()
		const frame = requestAnimationFrame(measure)
		const observer = new ResizeObserver(measure)
		observer.observe(element)
		window.addEventListener('resize', measure)

		return () => {
			cancelAnimationFrame(frame)
			observer.disconnect()
			window.removeEventListener('resize', measure)
		}
	}, [])

	const layout = useMemo<RiverLayout | null>(() => {
		const { width, height } = size
		if (!width || !height) return null

		const compact = width < 640
		const cardW = compact ? 150 : width < 1024 ? 184 : 216
		const imageW = cardW - FRAME_PAD * 2
		const amplitude = compact ? 18 : 22
		const stem = compact ? 18 : 22
		const midY = height * 0.5
		// 每岸相框可用高度 = 半高 - 河流振幅 - 支架高度 - 卡片与支架间距(12)，再留 ~20px 给 hover 抬升与阴影，
		// 否则竖版照片的相框会超出可视区域，上下边缘被裁掉
		const availableFrameH = Math.max(120, Math.floor(height / 2 - amplitude - stem - 32))
		const maxImageH = Math.max(64, availableFrameH - CAPTION_H - FRAME_PAD * 2)
		const frameH = imageHeightForPhoto(DEFAULT_ASPECT, imageW, maxImageH) + CAPTION_H + FRAME_PAD * 2
		const cardGap = compact ? 10 : 14
		const groupGap = compact ? 44 : 64
		const startX = Math.max(cardW + 30, compact ? 176 : 210)

		const riverY = (x: number) => midY + Math.sin((x / 620) * Math.PI * 2 + 0.7) * amplitude

		const byYear = new Map<string, MePhoto[]>()
		for (const photo of photos) {
			const year = photo.date.slice(0, 4)
			const list = byYear.get(year) ?? []
			list.push(photo)
			byYear.set(year, list)
		}

		const yearEntries = [...byYear.entries()].sort((a, b) => a[0].localeCompare(b[0]))
		const groups: RiverGroup[] = []
		let cursor = startX

		yearEntries.forEach(([year, items], index) => {
			const side: 'top' | 'bottom' = index % 2 === 0 ? 'top' : 'bottom'
			const groupWidth = items.length * cardW + (items.length - 1) * cardGap
			const cardCenters = items.map((_, itemIndex) => cursor + itemIndex * (cardW + cardGap) + cardW / 2)
			const riverValues = cardCenters.map(riverY)
			const shelfY = side === 'top' ? Math.min(...riverValues) - stem : Math.max(...riverValues) + stem
			const center = cursor + groupWidth / 2

			groups.push({
				year,
				items,
				side,
				left: cursor,
				width: groupWidth,
				center,
				centerRiverY: riverY(center),
				shelfY,
				cardCenters
			})

			cursor += groupWidth + groupGap
		})

		const emptyCard = yearEntries.length
			? null
			: (() => {
					const centerX = startX + cardW / 2
					const shelfY = riverY(centerX) - stem
					return { left: startX, top: shelfY - 12 - frameH, shelfY, centerX }
				})()

		const contentWidth = Math.max(width, cursor - groupGap + 96)
		const pathPoints: string[] = []
		for (let x = 0; x <= contentWidth; x += 14) {
			pathPoints.push(`${x === 0 ? 'M' : 'L'}${x},${riverY(x).toFixed(2)}`)
		}

		const endX = contentWidth - 40

		return {
			height,
			cardW,
			frameH,
			imageW,
			maxImageH,
			contentWidth,
			groups,
			pathD: pathPoints.join(' '),
			riverY,
			birthY: riverY(BIRTH_X),
			endX,
			endY: riverY(endX),
			emptyCard
		}
	}, [photos, size, ratios])

	const maxOffset = layout ? Math.max(0, layout.contentWidth - size.width) : 0

	const applyTransform = useCallback(() => {
		if (trackRef.current) {
			trackRef.current.style.transform = `translate3d(${-offsetRef.current}px, 0, 0)`
		}
	}, [])

	useEffect(() => {
		maxOffsetRef.current = maxOffset
		offsetRef.current = Math.min(offsetRef.current, maxOffset)
		applyTransform()
	}, [maxOffset, applyTransform])

	useEffect(() => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

		let frame = 0
		let last = performance.now()
		const readyAt = performance.now() + 2500

		const tick = (now: number) => {
			const delta = Math.min(now - last, 50)
			last = now

			if (!draggingRef.current && !hoverRef.current && now > readyAt && offsetRef.current < maxOffsetRef.current) {
				offsetRef.current = Math.min(maxOffsetRef.current, offsetRef.current + (12 * delta) / 1000)
				applyTransform()
			}

			frame = requestAnimationFrame(tick)
		}

		frame = requestAnimationFrame(tick)
		return () => cancelAnimationFrame(frame)
	}, [applyTransform])

	const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (event.pointerType === 'mouse' && event.button !== 0) return
		draggingRef.current = true
		movedRef.current = false
		downPhotoIdRef.current = photoIdFromTarget(event.target)
		pointerRef.current = { x: event.clientX, offset: offsetRef.current }
		event.currentTarget.setPointerCapture(event.pointerId)
	}

	const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (!draggingRef.current) return
		const delta = event.clientX - pointerRef.current.x
		if (Math.abs(delta) > 4) movedRef.current = true
		offsetRef.current = Math.min(Math.max(pointerRef.current.offset - delta, 0), maxOffsetRef.current)
		applyTransform()
	}

	const endDrag = () => {
		draggingRef.current = false
		downPhotoIdRef.current = null
	}

	const handlePointerUp = () => {
		// setPointerCapture 会把 click 劫持到容器，所以用 pointerup 判定：
		// 没拖动过 + pointerdown 命中了照片，就当作点击打开
		if (!movedRef.current && downPhotoIdRef.current) {
			const photo = photos.find(item => item.id === downPhotoIdRef.current)
			if (photo) onOpenPhoto(photo)
		}
		endDrag()
	}

	const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
		if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
		offsetRef.current = Math.min(Math.max(offsetRef.current + event.deltaX, 0), maxOffsetRef.current)
		applyTransform()
	}

	if (!layout) {
		return (
			<div
				ref={viewportRef}
				className='river-timeline relative h-[clamp(520px,70vh,780px)] w-full'
				aria-hidden
			/>
		)
	}

	return (
		<div
			ref={viewportRef}
			role='region'
			aria-label='河流式时间线，同一年份的照片在同一岸，可拖动查看'
			className='river-timeline relative h-[clamp(520px,70vh,780px)] w-full cursor-grab touch-pan-y overflow-hidden select-none active:cursor-grabbing'
			onPointerDown={handlePointerDown}
			onPointerMove={handlePointerMove}
			onPointerUp={handlePointerUp}
			onPointerCancel={endDrag}
			onLostPointerCapture={endDrag}
			onPointerEnter={() => {
				hoverRef.current = true
			}}
			onPointerLeave={() => {
				hoverRef.current = false
			}}
			onWheel={handleWheel}>
			<div ref={trackRef} className='absolute top-0 left-0 will-change-transform' style={{ width: layout.contentWidth, height: layout.height }}>
				<svg
					width={layout.contentWidth}
					height={layout.height}
					viewBox={`0 0 ${layout.contentWidth} ${layout.height}`}
					className='absolute inset-0 overflow-visible'
					aria-hidden>
					<defs>
						<linearGradient id='river-line' x1='0%' y1='0%' x2='100%' y2='0%'>
							<stop offset='0%' stopColor='var(--river-1)' stopOpacity='0.35' />
							<stop offset='45%' stopColor='var(--river-2)' stopOpacity='0.8' />
							<stop offset='100%' stopColor='var(--river-3)' stopOpacity='0.5' />
						</linearGradient>
					</defs>

					<path d={layout.pathD} fill='none' stroke='var(--river-glow)' strokeWidth='22' strokeLinecap='round' />
					<path d={layout.pathD} fill='none' stroke='url(#river-line)' strokeWidth='1.5' strokeLinecap='round' />
					<path
						className='river-drift'
						d={layout.pathD}
						fill='none'
						stroke='var(--river-2)'
						strokeOpacity='0.35'
						strokeWidth='3'
						strokeLinecap='round'
						strokeDasharray='2 20'
					/>

					{layout.groups.map(group => (
						<g key={group.year}>
							<line
								x1={group.left}
								y1={group.shelfY}
								x2={group.left + group.width}
								y2={group.shelfY}
								stroke='var(--river-stem)'
								strokeWidth='1'
							/>
							{group.cardCenters.map((x, index) => (
								<g key={`${group.year}-${index}`}>
									<line
										x1={x}
										y1={group.shelfY}
										x2={x}
										y2={layout.riverY(x)}
										stroke='var(--river-stem)'
										strokeWidth='1'
										strokeDasharray='2 4'
									/>
									<circle cx={x} cy={group.shelfY} r='2' fill='var(--river-dot)' opacity='0.55' />
									<circle cx={x} cy={layout.riverY(x)} r='2.4' fill='var(--river-dot)' opacity='0.85' />
								</g>
							))}
						</g>
					))}

					{layout.emptyCard && (
						<g>
							<line
								x1={layout.emptyCard.left}
								y1={layout.emptyCard.shelfY}
								x2={layout.emptyCard.left + layout.cardW}
								y2={layout.emptyCard.shelfY}
								stroke='var(--river-stem)'
								strokeWidth='1'
							/>
							<line
								x1={layout.emptyCard.centerX}
								y1={layout.emptyCard.shelfY}
								x2={layout.emptyCard.centerX}
								y2={layout.riverY(layout.emptyCard.centerX)}
								stroke='var(--river-stem)'
								strokeWidth='1'
								strokeDasharray='2 4'
							/>
							<circle cx={layout.emptyCard.centerX} cy={layout.riverY(layout.emptyCard.centerX)} r='2.4' fill='var(--river-dot)' opacity='0.85' />
						</g>
					)}
				</svg>

				<div className='absolute z-10' style={{ left: 16, top: layout.birthY - 132, width: 108 }}>
					<div className='rounded-2xl border border-white/15 bg-card px-3 py-2 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] backdrop-blur-xl'>
						<p className='text-[9px] tracking-[0.2em] text-secondary uppercase'>Birth</p>
						<p className='font-averia mt-0.5 text-base text-primary'>{formatMeDate(ME_BIRTH_DATE)}</p>
					</div>
				</div>
				<div
					className='absolute w-px border-l border-dashed'
					style={{ left: BIRTH_X, top: layout.birthY - 80, height: 68, borderColor: 'var(--river-stem)' }}
				/>
				<span
					className='absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full'
					style={{ left: BIRTH_X, top: layout.birthY, background: 'var(--river-dot)', boxShadow: '0 0 18px var(--river-dot)' }}
				/>

				{layout.groups.map(group => (
					<div key={group.year}>
						<div
							className='absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15 bg-card px-3 py-1 text-[10px] tracking-[0.12em] text-secondary backdrop-blur-xl'
							style={{ left: group.center, top: group.centerRiverY }}>
							{group.year}
						</div>

						{group.items.map((photo, index) => {
							const left = group.left + index * (layout.cardW + (size.width < 640 ? 10 : 14))
							const aspect = clampAspect(ratios[photo.id])
							const itemImageH = imageHeightForPhoto(aspect, layout.imageW, layout.maxImageH)
							const itemFrameH = itemImageH + CAPTION_H + FRAME_PAD * 2
							const itemTop = group.side === 'top' ? group.shelfY - 12 - itemFrameH : group.shelfY + 12
							return (
								<CardContainer
									key={photo.id}
									className='absolute'
									style={{ left, top: itemTop, width: layout.cardW }}
									tiltEnabled={() => !draggingRef.current}
									maxTilt={13}
									liftZ={26}>
									<CardBody className='w-full'>
										<button
											type='button'
											data-photo-id={photo.id}
											title={photo.title}
											onClick={() => onOpenPhoto(photo)}
											aria-label={`查看照片 ${photo.title || formatMeDate(photo.date)}`}
											className='block w-full cursor-pointer text-left'
											style={{ transformStyle: 'preserve-3d' }}>
											{/* 相框本体：保持 preserve-3d，把 backdrop-blur 拆到独立背景层，避免压平 3D 子元素 */}
											<div
												className='group/card relative rounded-2xl border border-white/20 p-[8px] transition duration-300 hover:border-brand/40 hover:shadow-[0_36px_80px_-28px_var(--me-card-glow)]'
												style={{ transformStyle: 'preserve-3d' }}>
												<div
													className='pointer-events-none absolute inset-0 rounded-2xl backdrop-blur-xl'
													style={{
														background: 'var(--me-frame-bg)',
														boxShadow: '0 24px 60px -30px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.18)',
														transform: 'translateZ(0)'
													}}
												/>
												<CardItem
													translateZ={42}
													className='relative overflow-hidden rounded-xl'
													style={{ height: itemImageH, background: 'var(--me-photo-bg)' }}>
													<PicbedImage
														src={photo.src}
														alt={photo.title || '时间线照片'}
														className='h-full w-full object-contain transition duration-500 group-hover/card:scale-[1.03]'
														draggable={false}
														onLoad={event => handleImageLoad(photo, event)}
													/>
													<div className='pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 to-transparent opacity-60' />
												</CardItem>
												<CardItem translateZ={64} className='relative flex h-7 items-center justify-center px-1.5'>
													<span className='font-mono text-[9px] tracking-[0.08em] text-secondary transition-colors duration-300 group-hover/card:text-[color:var(--river-dot)]'>
														{formatMeDate(photo.date)}
													</span>
												</CardItem>
											</div>
										</button>
									</CardBody>
								</CardContainer>
							)
						})}
					</div>
				))}

				{layout.emptyCard && (
					<button
						type='button'
						onPointerDown={event => event.stopPropagation()}
						onClick={onUpload}
						className='absolute flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-card text-secondary backdrop-blur-xl transition hover:border-brand/50 hover:text-primary'
						style={{ left: layout.emptyCard.left, top: layout.emptyCard.top, width: layout.cardW, height: layout.frameH }}>
						<ImagePlus className='h-6 w-6' />
						<span className='text-sm'>上传第一张照片</span>
						<span className='text-[10px] text-secondary'>同一年份会自动连在一起</span>
					</button>
				)}

				<span
					className='absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full'
					style={{ left: layout.endX, top: layout.endY, background: 'var(--river-dot)', boxShadow: '0 0 14px var(--river-dot)' }}
				/>
				<span
					className='absolute -translate-x-1/2 text-[10px] tracking-[0.2em] text-secondary'
					style={{ left: layout.endX, top: layout.endY + 14 }}>
					现在
				</span>
			</div>

			<style>{`
				.river-timeline {
					--river-1: #7dd3fc;
					--river-2: #a5f3fc;
					--river-3: #c084fc;
					--river-glow: rgba(125, 211, 252, 0.08);
					--river-stem: rgba(255, 255, 255, 0.3);
					--river-dot: #7dd3fc;
					--me-frame-bg: rgba(255, 255, 255, 0.08);
					--me-photo-bg: rgba(0, 0, 0, 0.26);
					--me-card-glow: rgba(125, 211, 252, 0.35);
				}
				html[data-theme='light'] .river-timeline {
					--river-1: #0ea5e9;
					--river-2: #0891b2;
					--river-3: #7c3aed;
					--river-glow: rgba(14, 165, 233, 0.1);
					--river-stem: rgba(15, 23, 42, 0.38);
					--river-dot: #0ea5e9;
					--me-frame-bg: rgba(255, 255, 255, 0.42);
					--me-photo-bg: rgba(15, 23, 42, 0.06);
					--me-card-glow: rgba(14, 165, 233, 0.3);
				}
				@keyframes river-drift {
					to { stroke-dashoffset: -198; }
				}
				.river-drift {
					animation: river-drift 9s linear infinite;
				}
				@media (prefers-reduced-motion: reduce) {
					.river-drift { animation: none; }
				}
			`}</style>
		</div>
	)
}
