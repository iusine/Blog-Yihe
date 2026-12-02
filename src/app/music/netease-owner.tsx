/* 网易云入口：进入 /music 即可扫码登录，不依赖 GitHub PEM。
 * 扫码成功把登录态写进本站 HttpOnly Cookie，刷新页面仍然有效。 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import { LogOut, QrCode, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { DialogModal } from '@/components/dialog-modal'
import { useMusicStore } from '@/stores/music-store'
import type { MusicConfig } from '@/lib/meting'

type SessionInfo = {
	loggedIn: boolean
	nickname: string
}

type QrStatus = 'loading' | 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'error'

interface Props {
	config: MusicConfig
	/** 放在歌曲列表抽屉里时去掉外框，只保留一行状态 */
	inline?: boolean
}

export default function NeteaseOwner({ config, inline = false }: Props) {
	const [session, setSession] = useState<SessionInfo>({ loggedIn: false, nickname: '' })
	const [busy, setBusy] = useState(false)
	const [dialogOpen, setDialogOpen] = useState(false)
	const [qrDataUrl, setQrDataUrl] = useState('')
	const [qrKey, setQrKey] = useState('')
	const [status, setStatus] = useState<QrStatus>('loading')
	const [message, setMessage] = useState('')

	const loadSession = useCallback(async () => {
		try {
			const response = await fetch('/api/music/session', { cache: 'no-store' })
			const data = (await response.json().catch(() => ({}))) as { loggedIn?: boolean; nickname?: string }
			setSession({ loggedIn: Boolean(data.loggedIn), nickname: data.nickname ?? '' })
		} catch {
			setSession({ loggedIn: false, nickname: '' })
		}
	}, [])

	useEffect(() => {
		void loadSession()
	}, [loadSession])

	const createQr = useCallback(async () => {
		setStatus('loading')
		setMessage('正在生成二维码...')
		setQrDataUrl('')
		setQrKey('')

		try {
			const response = await fetch('/api/music/qr', { method: 'POST' })
			const data = (await response.json().catch(() => ({}))) as { key?: string; url?: string; error?: string }
			if (!response.ok || !data.key || !data.url) throw new Error(data.error || '二维码生成失败')

			// 二维码库按需加载，避免进入音乐页时额外下载
			const { default: QRCode } = await import('qrcode')
			const dataUrl = await QRCode.toDataURL(data.url, {
				width: 240,
				margin: 1,
				color: { dark: '#0b1220', light: '#ffffff' }
			})

			setQrDataUrl(dataUrl)
			setQrKey(data.key)
			setStatus('waiting')
			setMessage('请用网易云音乐 App 扫码')
		} catch (error) {
			setStatus('error')
			setMessage(error instanceof Error ? error.message : '二维码生成失败')
		}
	}, [])

	useEffect(() => {
		if (!dialogOpen || !qrKey) return

		let cancelled = false
		let timer: ReturnType<typeof setTimeout> | undefined

		const tick = async () => {
			if (cancelled) return
			try {
				const response = await fetch(`/api/music/qr?key=${encodeURIComponent(qrKey)}`, { cache: 'no-store' })
				const data = (await response.json().catch(() => ({}))) as { code?: number; message?: string; loggedIn?: boolean; nickname?: string; error?: string }
				if (cancelled) return

				if (!response.ok) {
					setStatus('error')
					setMessage(data.error || '扫码状态查询失败')
					return
				}

				if (data.code === 803) {
					setStatus('confirmed')
					setMessage('登录成功，正在切换歌单...')
					setSession({ loggedIn: true, nickname: data.nickname ?? '' })
					useMusicStore.getState().load(config, true)
					toast.success('已登录网易云，开始播放“我喜欢的音乐”')
					setTimeout(() => {
						if (!cancelled) setDialogOpen(false)
					}, 800)
					return
				}

				if (data.code === 800) {
					setStatus('expired')
					setMessage('二维码已过期，请刷新后重新扫码')
					return
				}

				if (data.code === 802) {
					setStatus('scanned')
					setMessage('已扫码，请在手机上确认登录')
				} else {
					setStatus('waiting')
					setMessage(data.message || '等待扫码')
				}
				timer = setTimeout(tick, 2000)
			} catch {
				timer = setTimeout(tick, 3000)
			}
		}

		timer = setTimeout(tick, 1200)
		return () => {
			cancelled = true
			if (timer) clearTimeout(timer)
		}
	}, [dialogOpen, qrKey, config])

	const logout = async () => {
		setBusy(true)
		try {
			await fetch('/api/music/logout', { method: 'POST' })
			setSession({ loggedIn: false, nickname: '' })
			useMusicStore.getState().load(config, true)
			toast.success('已退出网易云，恢复默认单曲')
		} catch {
			toast.error('退出失败，请稍后再试')
		} finally {
			setBusy(false)
		}
	}

	const openLogin = () => {
		setDialogOpen(true)
		void createQr()
	}

	return (
		<>
			<div
				className={
					inline
						? 'flex flex-wrap items-center gap-2 text-xs'
						: 'mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs backdrop-blur-xl md:mb-4'
				}>
				<span className={inline ? 'min-w-0 truncate text-white/40' : 'min-w-0 truncate text-white/50'}>
					音乐源：{session.loggedIn ? `网易云 · ${session.nickname || '已登录'}` : '本地默认单曲'}
				</span>

				<div className='ml-auto flex shrink-0 items-center gap-2'>
					{session.loggedIn ? (
						<>
							<button type='button' onClick={openLogin} className='flex items-center gap-1 text-white/50 transition-colors hover:text-white'>
								<RefreshCw className='h-3.5 w-3.5' />
								重新扫码
							</button>
							<button
								type='button'
								onClick={logout}
								disabled={busy}
								className='flex items-center gap-1 text-white/50 transition-colors hover:text-white disabled:opacity-50'>
								<LogOut className='h-3.5 w-3.5' />
								退出
							</button>
						</>
					) : (
						<button type='button' onClick={openLogin} className='flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white transition-colors hover:bg-white/20'>
							<QrCode className='h-3.5 w-3.5' />
							扫码登录网易云
						</button>
					)}
				</div>
			</div>

			<DialogModal open={dialogOpen} onClose={() => setDialogOpen(false)} className='card w-[min(360px,94vw)] p-6 text-center'>
				<h2 className='text-lg font-bold'>网易云扫码登录</h2>
				<p className='text-secondary mt-1 text-xs'>登录后播放你「我喜欢的音乐」，登录态只保存在当前浏览器</p>

				<div className='mx-auto mt-5 flex h-[240px] w-[240px] items-center justify-center overflow-hidden rounded-2xl bg-white p-2'>
					{qrDataUrl ? (
						<img src={qrDataUrl} alt='网易云登录二维码' className='h-full w-full' />
					) : (
						<div className='text-secondary flex flex-col items-center gap-2 text-xs'>
							<QrCode className='h-8 w-8 animate-pulse' />
							{status === 'loading' ? '正在生成二维码...' : '二维码不可用'}
						</div>
					)}
				</div>

				<p className='text-secondary mt-4 min-h-5 text-xs'>{message}</p>

				{(status === 'expired' || status === 'error') && (
					<button type='button' onClick={createQr} className='mx-auto mt-3 flex items-center gap-1 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition-transform hover:scale-105'>
						<RefreshCw className='h-3.5 w-3.5' />
						刷新二维码
					</button>
				)}

				<button type='button' onClick={() => setDialogOpen(false)} className='text-secondary hover:text-primary mt-4 w-full text-xs transition-colors'>
					关闭
				</button>
			</DialogModal>
		</>
	)
}
