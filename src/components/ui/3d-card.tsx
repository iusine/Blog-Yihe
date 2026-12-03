'use client'

import React, { createContext, useContext, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { motion, useMotionValue, useSpring } from 'motion/react'

/** 3D 卡片悬停上下文：向所有 CardItem 广播悬停状态 */
const CardHoverContext = createContext(false)

export interface CardContainerProps extends React.HTMLAttributes<HTMLDivElement> {
	children: ReactNode
	/** 最大倾斜角度（度），鼠标越靠边倾斜越大 */
	maxTilt?: number
	/** 悬停时整卡向观察者抬升的距离（px） */
	liftZ?: number
	/** 返回 false 时暂停倾斜与抬升（例如正在拖动时间线时），避免转动打架 */
	tiltEnabled?: () => boolean
}

export function CardContainer({ children, className, style, maxTilt = 12, liftZ = 24, tiltEnabled, ...rest }: CardContainerProps) {
	const ref = useRef<HTMLDivElement>(null)
	const [entered, setEntered] = useState(false)
	const rotateX = useMotionValue(0)
	const rotateY = useMotionValue(0)
	const lift = useMotionValue(0)
	const springRotateX = useSpring(rotateX, { stiffness: 170, damping: 18 })
	const springRotateY = useSpring(rotateY, { stiffness: 170, damping: 18 })
	const springLift = useSpring(lift, { stiffness: 170, damping: 18 })

	const allowed = () => (tiltEnabled ? tiltEnabled() : true)

	const handleMouseMove = (event: ReactMouseEvent<HTMLDivElement>) => {
		if (!allowed() || !ref.current) return
		const rect = ref.current.getBoundingClientRect()
		const px = (event.clientX - rect.left) / rect.width - 0.5
		const py = (event.clientY - rect.top) / rect.height - 0.5
		rotateY.set(px * maxTilt * 2)
		rotateX.set(-py * maxTilt * 2)
	}

	const handleMouseEnter = () => {
		if (!allowed()) return
		setEntered(true)
		lift.set(liftZ)
	}

	const handleMouseLeave = () => {
		setEntered(false)
		rotateX.set(0)
		rotateY.set(0)
		lift.set(0)
	}

	return (
		<CardHoverContext.Provider value={entered}>
			<div
				ref={ref}
				className={className}
				style={{ perspective: 900, ...style }}
				onMouseMove={handleMouseMove}
				onMouseEnter={handleMouseEnter}
				onMouseLeave={handleMouseLeave}
				{...rest}>
				<motion.div
					className='h-full w-full'
					style={{ rotateX: springRotateX, rotateY: springRotateY, translateZ: springLift, transformStyle: 'preserve-3d' }}>
					{children}
				</motion.div>
			</div>
		</CardHoverContext.Provider>
	)
}

export interface CardBodyProps extends React.HTMLAttributes<HTMLDivElement> {
	children: ReactNode
}

export function CardBody({ children, className, style, ...rest }: CardBodyProps) {
	return (
		<div className={className} style={{ transformStyle: 'preserve-3d', ...style }} {...rest}>
			{children}
		</div>
	)
}

export interface CardItemProps extends React.HTMLAttributes<HTMLDivElement> {
	children: ReactNode
	/** 悬停时该层向观察者浮出的距离（px），数值越大浮得越靠前 */
	translateZ?: number
}

export function CardItem({ children, className, style, translateZ = 0 }: CardItemProps) {
	const entered = useContext(CardHoverContext)
	return (
		<motion.div
			className={className}
			style={{ transformStyle: 'preserve-3d', ...style }}
			initial={false}
			animate={{ z: entered ? translateZ : 0 }}
			transition={{ type: 'spring', stiffness: 220, damping: 22 }}>
			{children}
		</motion.div>
	)
}
