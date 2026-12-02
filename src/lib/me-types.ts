export const ME_BIRTH_DATE = '2003-07-03'

export interface MePhoto {
	id: string
	/** 照片发生/拍摄日期，YYYY-MM-DD，用于时间线排序 */
	date: string
	title: string
	caption?: string
	/** /api/me/uploads/xxx.jpg */
	src: string
	mime: string
	createdAt: string
}

/** 2003-07-03 -> 2003.7.3 */
export function formatMeDate(date: string) {
	const [year, month, day] = date.split('-').map(Number)
	if (!year || !month || !day) return date
	return `${year}.${month}.${day}`
}

/** 本地时区的今天，避免 UTC 在凌晨差一天 */
export function todayLocal() {
	const now = new Date()
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
