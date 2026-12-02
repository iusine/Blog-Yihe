/* 音乐页：参考网易云播放页 —— 左侧黑胶唱片 + 右侧歌词，底部播放条，
 * 右侧红色箭头展开歌曲列表。 */
'use client'

import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react'
import {
	ChevronLeft,
	ChevronRight,
	Music2,
	Pause,
	Play,
	Repeat,
	Repeat1,
	RotateCcw,
	Search,
	Shuffle,
	SkipBack,
	SkipForward,
	Volume1,
	Volume2,
	VolumeX,
	X
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConfigStore } from '@/app/(home)/stores/config-store'
import { useMusicStore } from '@/stores/music-store'
import { DEFAULT_MUSIC_CONFIG, formatTime, songCoverUrl, type MetingSong } from '@/lib/meting'
import NeteaseOwner from './netease-owner'

const MODE_META = {
	loop: { icon: Repeat, label: '列表循环' },
	single: { icon: Repeat1, label: '单曲循环' },
	random: { icon: Shuffle, label: '随机播放' }
}

function handleCoverError(event: SyntheticEvent<HTMLImageElement>, song: MetingSong) {
	const image = event.currentTarget
	if (!image.src.includes('/api/music/cover')) {
		image.src = songCoverUrl(song)
		return
	}
	image.style.display = 'none'
}

export default function MusicClient() {
	const { siteContent } = useConfigStore()
	const config = siteContent.music ?? DEFAULT_MUSIC_CONFIG

	const songs = useMusicStore(state => state.songs)
	const status = useMusicStore(state => state.status)
	const error = useMusicStore(state => state.error)
	const index = useMusicStore(state => state.index)
	const isPlaying = useMusicStore(state => state.isPlaying)
	const currentTime = useMusicStore(state => state.currentTime)
	const duration = useMusicStore(state => state.duration)
	const volume = useMusicStore(state => state.volume)
	const muted = useMusicStore(state => state.muted)
	const mode = useMusicStore(state => state.mode)
	const lyrics = useMusicStore(state => state.lyrics)

	const song = songs[index]
	const coverSrc = song ? songCoverUrl(song) : ''
	const activeLyricIndex = useMemo(() => {
		for (let i = lyrics.length - 1; i >= 0; i--) {
			if (currentTime >= lyrics[i].time) return i
		}
		return -1
	}, [lyrics, currentTime])
	const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

	const [listOpen, setListOpen] = useState(false)
	const [search, setSearch] = useState('')
	const lyricBoxRef = useRef<HTMLDivElement>(null)
	const activeLineRef = useRef<HTMLDivElement>(null)

	const filteredSongs = useMemo(() => {
		const keyword = search.trim().toLowerCase()
		return songs
			.map((item, itemIndex) => ({ item, itemIndex }))
			.filter(({ item }) => !keyword || `${item.name} ${item.artist} ${item.album ?? ''} ${item.alias ?? ''}`.toLowerCase().includes(keyword))
	}, [songs, search])

	// 副歌标记：找重复次数最多的连续两句歌词，把每次出现的位置标在进度条上
	const chorusMarkers = useMemo(() => {
		if (lyrics.length < 4) return []

		const lines = lyrics.map(line => ({
			time: line.time,
			key: line.text.replace(/[\s。！？!?、,，.…～~]/g, '')
		}))
		const blocks = new Map<string, { count: number; times: number[]; length: number }>()

		for (let i = 0; i < lines.length - 1; i++) {
			if (lines[i].key === lines[i + 1].key) continue
			const key = `${lines[i].key}|${lines[i + 1].key}`
			if (lines[i].key.length + lines[i + 1].key.length < 6) continue
			const block = blocks.get(key) ?? { count: 0, times: [], length: lines[i].key.length + lines[i + 1].key.length }
			block.count += 1
			block.times.push(lines[i].time)
			blocks.set(key, block)
		}

		const best = [...blocks.values()].sort((a, b) => b.count - a.count || b.length - a.length)[0]
		if (!best || best.count < 2) return []

		// 相邻重复段合并成一个标记，最多保留 6 个，避免进度条上全是点
		const merged: number[] = []
		for (const time of [...best.times].sort((a, b) => a - b)) {
			if (merged.length === 0 || time - merged[merged.length - 1] > 12) merged.push(time)
		}
		return merged.slice(0, 6)
	}, [lyrics])

	useEffect(() => {
		useMusicStore.getState().load(config)
	}, [config])

	useEffect(() => {
		const box = lyricBoxRef.current
		const line = activeLineRef.current
		if (!box || !line) return
		box.scrollTo({ top: Math.max(0, line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2), behavior: 'smooth' })
	}, [activeLyricIndex, lyrics])

	const ModeIcon = MODE_META[mode].icon
	const VolumeIcon = muted || volume === 0 ? VolumeX : volume > 0.5 ? Volume2 : Volume1

	if (status !== 'ready') {
		return (
			<div className='relative flex min-h-[100svh] flex-col items-center justify-center gap-4 bg-[#0b0b09] px-6 pb-24 [--color-white:#fff]'>
				{status === 'loading' || status === 'idle' ? (
					<>
						<Music2 className='h-9 w-9 animate-pulse text-white/60' />
						<p className='text-sm text-white/50'>加载音乐中...</p>
					</>
				) : (
					<div className='w-full max-w-md rounded-2xl border border-white/10 bg-black/40 p-6 text-center backdrop-blur-xl'>
						<p className='text-sm text-white/70'>音乐加载失败：{error}</p>
						<button
							type='button'
							onClick={() => useMusicStore.getState().load(config, true)}
							className='mx-auto mt-4 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition-transform hover:scale-105'>
							<RotateCcw className='h-3.5 w-3.5' />
							重新加载
						</button>
						<div className='mt-6 text-left'>
							<NeteaseOwner config={config} />
						</div>
					</div>
				)}
			</div>
		)
	}

	return (
		<div className='relative min-h-[100svh] pb-32 text-white [--color-white:#fff]'>
			{/* 用当前封面做一层模糊背景，配色跟随歌曲 */}
			<div className='pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#11110d]'>
				{coverSrc && (
					<div
						className='absolute inset-0 scale-150 bg-cover bg-center opacity-60 blur-3xl'
						style={{ backgroundImage: `url("${coverSrc}")` }}
					/>
				)}
				<div className='absolute inset-0 bg-gradient-to-b from-[#0b0b09]/20 via-[#0b0b09]/30 to-[#0b0b09]/60' />
				<div className='absolute inset-0 bg-gradient-to-r from-[#0b0b09]/55 via-transparent to-[#0b0b09]/15' />
			</div>

			<div className='relative z-10 mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 pt-24 pb-10 md:flex-row md:items-center md:gap-10 md:px-8 lg:gap-14 lg:pt-28'>
				{/* 黑胶唱片 */}
				<div className='relative mx-auto w-full max-w-[230px] shrink-0 sm:max-w-[270px] md:w-[32%] md:max-w-[290px] lg:w-[34%] lg:max-w-[320px]'>
					<div className='relative aspect-square'>
						<div className='absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_45%,#3a3a38_0%,#161614_45%,#050505_100%)] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9)]'>
							<div className='absolute inset-[3%] rounded-full border border-white/5' />
							<div className='absolute inset-[9%] rounded-full border border-white/[0.04]' />
							<div className='absolute inset-[15%] rounded-full border border-white/[0.03]' />
							<div className='absolute inset-[21%] rounded-full border border-white/[0.03]' />

							<div
								className='absolute inset-[27%] overflow-hidden rounded-full bg-[#1c1c1a] shadow-inner'
								style={{ animation: isPlaying ? 'vinyl-spin 16s linear infinite' : 'none' }}>
								<Music2 className='absolute inset-0 m-auto h-8 w-8 text-white/30' />
								{coverSrc && (
									<img
										src={coverSrc}
										alt=''
										className='absolute inset-0 h-full w-full object-cover'
										onError={event => {
											if (song) handleCoverError(event, song)
										}}
									/>
								)}
							</div>

						</div>

						{/* 唱臂 */}
						<div
							className='absolute -top-8 -left-4 w-[58%] origin-[18%_22%] drop-shadow-[0_10px_20px_rgba(0,0,0,0.6)] transition-transform duration-700'
							style={{ transform: isPlaying ? 'rotate(2deg)' : 'rotate(-2deg)' }}>
							<svg viewBox='0 0 220 220' fill='none' className='w-full'>
								<circle cx='38' cy='40' r='17' fill='#e7e0cc' opacity='0.9' />
								<circle cx='38' cy='40' r='7' fill='#a9a18c' />
								<path d='M44 48 C 80 60, 120 85, 164 108' stroke='#e7e0cc' strokeWidth='7' strokeLinecap='round' />
								<path d='M28 32 L 38 40' stroke='#cfc7b2' strokeWidth='4' strokeLinecap='round' />
								<rect x='155' y='100' width='30' height='16' rx='5' transform='rotate(24 155 100)' fill='#e7e0cc' />
								<rect x='150' y='112' width='12' height='7' rx='2' transform='rotate(24 150 112)' fill='#8f8877' />
							</svg>
						</div>
					</div>
				</div>

				{/* 歌曲信息 + 歌词 */}
				<div className='min-w-0 flex-1'>
					<div className='mb-6'>
						<h1 style={{ color: '#fff' }} className='truncate text-3xl font-semibold tracking-wide text-white md:text-4xl'>{song?.name ?? '未选择歌曲'}</h1>
						{song?.alias && <p className='mt-1 text-base text-white/50'>{song.alias}</p>}
						<div className='mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-white/40'>
							{song?.album && <span>专辑：{song.album}</span>}
							<span>歌手：{song?.artist}</span>
						</div>
					</div>

					<div ref={lyricBoxRef} className='scrollbar-none relative h-[50vh] min-h-[260px] overflow-y-auto px-2 md:h-[52vh] md:px-3'>
						{lyrics.length > 0 ? (
							<div className='space-y-3 py-[10vh] md:space-y-4 md:py-[14vh]'>
								{lyrics.map((line, lineIndex) => {
									const active = lineIndex === activeLyricIndex
									const passed = lineIndex < activeLyricIndex
									return (
										<div
											key={`${line.time}-${lineIndex}`}
											ref={active ? activeLineRef : undefined}
											onClick={() => {
												const state = useMusicStore.getState()
												state.seek((line.time / (state.duration || 1)) * 100)
											}}
											className='cursor-pointer rounded-lg px-1 py-1 transition-all duration-300 select-none'>
											<div
												className={cn(
													'text-lg leading-relaxed md:text-xl',
													active
														? 'font-semibold text-white'
														: passed
															? 'text-white/22'
															: 'text-white/45 hover:text-white/65'
												)}>
												{line.text}
											</div>
											{line.translation && (
												<div
													className={cn(
														'mt-1 text-xs leading-relaxed md:text-sm',
														active ? 'text-white/65' : passed ? 'text-white/18' : 'text-white/30'
													)}>
													{line.translation}
												</div>
											)}
										</div>
									)
								})}
							</div>
						) : (
							<div className='flex h-full flex-col items-center justify-center gap-2 text-white/35'>
								<Music2 className='h-6 w-6' />
								<span className='text-sm'>暂无歌词</span>
							</div>
						)}
					</div>
				</div>
			</div>

			{/* 右侧按钮：显示 / 收起歌曲列表 */}
			<button
				type='button'
				onClick={() => setListOpen(open => !open)}
				aria-label={listOpen ? '收起歌曲列表' : '显示歌曲列表'}
				title={listOpen ? '收起歌曲列表' : '显示歌曲列表'}
				className='fixed top-1/2 right-0 z-40 flex h-8 w-4 -translate-y-1/2 items-center justify-center rounded-l-md border border-r-0 border-white/20 bg-white/10 text-white/70 shadow-lg backdrop-blur transition-colors hover:bg-white/15 hover:text-white'>
				{listOpen ? <ChevronRight className='h-3 w-3' /> : <ChevronLeft className='h-3 w-3' />}
			</button>

			{/* 歌曲列表抽屉 */}
			<div
				aria-hidden={!listOpen}
				className={cn(
					'fixed inset-y-0 right-0 z-30 w-[min(380px,92vw)] border-l border-white/10 bg-[#17160f]/[0.92] shadow-2xl backdrop-blur-2xl transition-transform duration-300',
					listOpen ? 'translate-x-0' : 'pointer-events-none translate-x-full'
				)}>
				<div className='flex h-full flex-col pt-20 pb-28'>
					<div className='flex items-center justify-between px-5 pb-4'>
						<div>
							<h2 className='text-base font-semibold text-white'>播放列表</h2>
							<p className='mt-1 text-[11px] text-white/40'>
								{search.trim() ? `${filteredSongs.length} / ${songs.length} 首` : `${songs.length} 首`}
							</p>
						</div>
						<button
							type='button'
							onClick={() => {
								setListOpen(false)
								setSearch('')
							}}
							aria-label='关闭歌曲列表'
							className='rounded-full p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white'>
							<X className='h-4 w-4' />
						</button>
					</div>

					<div className='px-4 pb-3'>
						<div className='relative'>
							<Search className='pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-white/35' />
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder='搜索歌曲 / 歌手'
								aria-label='搜索歌曲'
								className='h-9 w-full rounded-lg border border-white/10 bg-white/[0.06] pr-9 pl-9 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25'
							/>
							{search && (
								<button
									type='button'
									onClick={() => setSearch('')}
									aria-label='清空搜索'
									className='absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-white/40 transition-colors hover:bg-white/10 hover:text-white'>
									<X className='h-3.5 w-3.5' />
								</button>
							)}
						</div>
					</div>

					<div className='scrollbar-none flex-1 overflow-y-auto px-2'>
						{filteredSongs.length === 0 && <div className='py-12 text-center text-xs text-white/35'>没有找到相关歌曲</div>}
						{filteredSongs.map(({ item, itemIndex }) => {
							const active = itemIndex === index
							return (
								<button
									type='button'
									key={`${item.name}-${itemIndex}`}
									onClick={() => useMusicStore.getState().playIndex(itemIndex)}
									className={cn(
										'group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
										active ? 'bg-white/10' : 'hover:bg-white/[0.06]'
									)}>
									<div className='flex w-5 shrink-0 items-center justify-center'>
										{active && isPlaying ? (
											<div className='flex h-4 items-end gap-[2px]'>
												<span className='eq-bar h-2 w-[3px] rounded-t-sm bg-white' />
												<span className='eq-bar h-3 w-[3px] rounded-t-sm bg-white' style={{ animationDelay: '150ms' }} />
												<span className='eq-bar h-4 w-[3px] rounded-t-sm bg-white' style={{ animationDelay: '300ms' }} />
											</div>
										) : (
											<span className={cn('text-[10px] tabular-nums', active ? 'text-white' : 'text-white/30')}>
												{String(itemIndex + 1).padStart(2, '0')}
											</span>
										)}
									</div>

									<div className='relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/10'>
										<Music2 className='absolute inset-0 m-auto h-4 w-4 text-white/30' />
										<img
											src={songCoverUrl(item)}
											alt=''
											loading='lazy'
											className='absolute inset-0 h-full w-full object-cover'
											onError={event => handleCoverError(event, item)}
										/>
									</div>

									<div className='min-w-0 flex-1'>
										<div className={cn('truncate text-sm', active ? 'font-semibold text-white' : 'text-white/75')}>{item.name}</div>
										<div className='truncate text-[11px] text-white/35'>{item.artist}</div>
									</div>

									{active && (
										<span className='shrink-0 text-white'>{isPlaying ? <Pause className='h-4 w-4' /> : <Play className='h-4 w-4' />}</span>
									)}
								</button>
							)
						})}
					</div>

					<div className='border-t border-white/10 p-4'>
						<NeteaseOwner config={config} inline />
					</div>
				</div>
			</div>

			{/* 底部播放条 */}
			<div className='fixed inset-x-0 bottom-0 z-[55] border-t border-white/10 bg-[#14130f]/[0.72] backdrop-blur-2xl'>
				<div className='relative h-2 w-full'>
					<div className='absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-white/15' />
					<div className='absolute top-1/2 left-0 h-[2px] -translate-y-1/2 bg-white/80' style={{ width: `${progress}%` }} />
					{duration > 0 &&
						chorusMarkers.map(time => (
							<span
								key={time}
								title='副歌'
								className='absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/70 ring-1 ring-black/30'
								style={{ left: `${(time / duration) * 100}%` }}
							/>
						))}
					<span className='absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow' style={{ left: `${progress}%` }} />
					<input
						type='range'
						min={0}
						max={100}
						step={0.1}
						value={progress}
						onChange={event => useMusicStore.getState().seek(Number(event.target.value))}
						title='播放进度'
						aria-label='播放进度'
						className='absolute inset-0 h-full w-full cursor-pointer opacity-0'
					/>
				</div>

				<div className='mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 md:gap-6'>
					<div className='min-w-0 flex-1'>
						<div className='truncate text-sm font-semibold text-white'>{song?.name}</div>
						<div className='truncate text-[11px] text-white/40'>{song?.artist}</div>
					</div>

					<div className='flex shrink-0 items-center gap-2 md:gap-4'>
						<button
							type='button'
							onClick={() => useMusicStore.getState().cycleMode()}
							title={MODE_META[mode].label}
							aria-label={MODE_META[mode].label}
							className='flex h-8 w-8 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/10 hover:text-white'>
							<ModeIcon className='h-4 w-4' />
						</button>
						<button
							type='button'
							onClick={() => useMusicStore.getState().prev()}
							title='上一首'
							aria-label='上一首'
							className='flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white'>
							<SkipBack className='h-5 w-5' />
						</button>
						<button
							type='button'
							onClick={() => useMusicStore.getState().toggle()}
							title={isPlaying ? '暂停' : '播放'}
							aria-label={isPlaying ? '暂停' : '播放'}
							className='flex h-11 w-11 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform hover:scale-105'>
							{isPlaying ? <Pause className='h-5 w-5' /> : <Play className='ml-0.5 h-5 w-5' />}
						</button>
						<button
							type='button'
							onClick={() => useMusicStore.getState().next()}
							title='下一首'
							aria-label='下一首'
							className='flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white'>
							<SkipForward className='h-5 w-5' />
						</button>
					</div>

					<div className='flex flex-1 items-center justify-end gap-2'>
						<span className='hidden text-[10px] tabular-nums text-white/35 sm:inline'>
							{formatTime(currentTime)} / {formatTime(duration)}
						</span>
						<button
							type='button'
							onClick={() => useMusicStore.getState().toggleMute()}
							title={muted ? '取消静音' : '静音'}
							aria-label={muted ? '取消静音' : '静音'}
							className='flex h-8 w-8 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/10 hover:text-white'>
							<VolumeIcon className='h-4 w-4' />
						</button>
						<input
							type='range'
							min={0}
							max={1}
							step={0.01}
							value={muted ? 0 : volume}
							onChange={event => useMusicStore.getState().setVolume(Number(event.target.value))}
							title='音量'
							aria-label='音量'
							className='hidden h-1 w-20 cursor-pointer accent-white sm:block'
						/>
					</div>
				</div>
			</div>
		</div>
	)
}
