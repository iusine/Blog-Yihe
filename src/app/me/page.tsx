import type { Metadata } from 'next'
import { readMePhotos } from '@/lib/me-store'
import { MeClient } from './me-client'

export const metadata: Metadata = {
	title: '我的人生轨迹',
	description: '2003.7.3 出生，一路走到现在的人生轨迹。',
	robots: { index: false, follow: false }
}

export const dynamic = 'force-dynamic'

export default async function MePage() {
	const photos = await readMePhotos()
	return <MeClient initialPhotos={photos} />
}
