"use client"

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import MyLink from '@/components/MyLink';
import type { CreditSummary } from '@/lib/creditSummary';

const summaryCache = new Map<string, CreditSummary>();
const inflightCache = new Map<string, Promise<CreditSummary | null>>();

const GIGTEXT_LABELS: Record<string, [string, string]> = {
	review: ['review', 'reviews'],
	selfreview: ["Pat's review", "Pat's reviews"],
	announcement: ['announcement', 'announcements'],
	notes: ['note', 'notes'],
};

const GIGMEDIA_LABELS: Record<string, [string, string]> = {
	pix: ['photo', 'photos'],
	poster: ['poster', 'posters'],
	ticket: ['ticket', 'tickets'],
	setlist: ['setlist', 'setlists'],
	cassette: ['cassette', 'cassettes'],
};

const formatTypeBreakdown = (
	types: Record<string, number>,
	labels: Record<string, [string, string]>
): string => {
	return Object.entries(types)
		.filter(([, count]) => count > 0)
		.sort((a, b) => b[1] - a[1])
		.slice(0, 3)
		.map(([type, count]) => {
			const pair = labels[type];
			const label = pair ? (count === 1 ? pair[0] : pair[1]) : type;
			return `${count} ${label}`;
		})
		.join(', ');
};

export const fetchCreditSummary = async (person: string): Promise<CreditSummary | null> => {
	const trimmed = person.trim();
	if (!trimmed) return null;
	const key = trimmed.toLowerCase();

	const cached = summaryCache.get(key);
	if (cached) return cached;

	const inflight = inflightCache.get(key);
	if (inflight) return inflight;

	const request = fetch(`/api/credit_summary/${encodeURIComponent(trimmed)}`)
		.then((res) => {
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return res.json() as Promise<CreditSummary>;
		})
		.then((data) => {
			summaryCache.set(key, data);
			return data;
		})
		.catch(() => null)
		.finally(() => {
			inflightCache.delete(key);
		});

	inflightCache.set(key, request);
	return request;
};

type PopoverPosition = {
	left: number;
	top?: number;
	bottom?: number;
	placement: 'top' | 'bottom';
};

const POPOVER_WIDTH = 288;
const VIEWPORT_MARGIN = 8;
const TRIGGER_OFFSET = 6;
const OPEN_DELAY_MS = 80;
const CLOSE_DELAY_MS = 150;

const CreditPopover = ({
	person,
	children,
}: {
	person: string;
	children: React.ReactNode;
}) => {
	const wrapperRef = useRef<HTMLSpanElement | null>(null);
	const popoverRef = useRef<HTMLDivElement | null>(null);
	const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const cacheKey = person.trim().toLowerCase();
	const [isOpen, setIsOpen] = useState(false);
	const [summary, setSummary] = useState<CreditSummary | null>(() => summaryCache.get(cacheKey) ?? null);
	const [isLoading, setIsLoading] = useState(false);
	const [hasError, setHasError] = useState(false);
	const [position, setPosition] = useState<PopoverPosition | null>(null);

	const clearTimers = useCallback(() => {
		if (openTimerRef.current) {
			clearTimeout(openTimerRef.current);
			openTimerRef.current = null;
		}
		if (closeTimerRef.current) {
			clearTimeout(closeTimerRef.current);
			closeTimerRef.current = null;
		}
	}, []);

	const updatePosition = useCallback(() => {
		const el = wrapperRef.current;
		if (!el) return;
		const rect = el.getBoundingClientRect();
		if (rect.bottom < 0 || rect.top > window.innerHeight) {
			setIsOpen(false);
			return;
		}
		const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN);
		const left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, maxLeft));
		const spaceAbove = rect.top;
		const spaceBelow = window.innerHeight - rect.bottom;
		const placeAbove = spaceAbove >= 190 || spaceAbove > spaceBelow;

		if (placeAbove) {
			setPosition({
				placement: 'top',
				left,
				bottom: window.innerHeight - rect.top + TRIGGER_OFFSET,
			});
		} else {
			setPosition({
				placement: 'bottom',
				left,
				top: rect.bottom + TRIGGER_OFFSET,
			});
		}
	}, []);

	const loadSummary = useCallback(() => {
		const cached = summaryCache.get(cacheKey);
		if (cached) {
			setSummary(cached);
			setIsLoading(false);
			setHasError(false);
			return;
		}
		setIsLoading(true);
		setHasError(false);
		void fetchCreditSummary(person).then((data) => {
			if (data) {
				setSummary(data);
				setHasError(false);
			} else {
				setHasError(true);
			}
			setIsLoading(false);
		});
	}, [cacheKey, person]);

	const openPopover = useCallback(() => {
		clearTimers();
		updatePosition();
		setIsOpen(true);
		loadSummary();
	}, [clearTimers, loadSummary, updatePosition]);

	const scheduleClose = useCallback(() => {
		if (openTimerRef.current) {
			clearTimeout(openTimerRef.current);
			openTimerRef.current = null;
		}
		if (closeTimerRef.current) {
			clearTimeout(closeTimerRef.current);
		}
		closeTimerRef.current = setTimeout(() => {
			setIsOpen(false);
		}, CLOSE_DELAY_MS);
	}, []);

	const handleMouseEnter = () => {
		if (closeTimerRef.current) {
			clearTimeout(closeTimerRef.current);
			closeTimerRef.current = null;
		}
		if (isOpen) return;
		if (openTimerRef.current) clearTimeout(openTimerRef.current);
		openTimerRef.current = setTimeout(() => {
			openPopover();
		}, OPEN_DELAY_MS);
	};

	const handleMouseLeave = () => {
		scheduleClose();
	};

	const handleFocus = () => {
		openPopover();
	};

	const handleBlur = (e: React.FocusEvent<HTMLElement>) => {
		const nextTarget = e.relatedTarget as Node | null;
		if (
			nextTarget &&
			(wrapperRef.current?.contains(nextTarget) || popoverRef.current?.contains(nextTarget))
		) {
			return;
		}
		scheduleClose();
	};

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				clearTimers();
				setIsOpen(false);
			}
		};
		const onViewportChange = () => updatePosition();
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });
		window.addEventListener('resize', onViewportChange, { passive: true });
		return () => {
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('scroll', onViewportChange, true);
			window.removeEventListener('resize', onViewportChange);
		};
	}, [clearTimers, isOpen, updatePosition]);

	useEffect(() => () => clearTimers(), [clearTimers]);

	const contributionsHref = `/contributions/${encodeURIComponent(person.trim())}`;
	const gigtextDetails = summary?.gigtextTypes ? formatTypeBreakdown(summary.gigtextTypes, GIGTEXT_LABELS) : '';
	const gigmediaDetails = summary?.gigmediaTypes ? formatTypeBreakdown(summary.gigmediaTypes, GIGMEDIA_LABELS) : '';

	const popoverNode =
		typeof document !== 'undefined' && isOpen && position
			? createPortal(
					<div
						ref={popoverRef}
						role="dialog"
						aria-label={`Contributions by ${person}`}
						data-credit-popover={person}
						onMouseEnter={() => {
							if (closeTimerRef.current) {
								clearTimeout(closeTimerRef.current);
								closeTimerRef.current = null;
							}
						}}
						onMouseLeave={scheduleClose}
						onBlur={handleBlur}
						style={{
							left: `${position.left}px`,
							top: position.top !== undefined ? `${position.top}px` : undefined,
							bottom: position.bottom !== undefined ? `${position.bottom}px` : undefined,
						}}
						className="fixed z-50 w-72 max-w-[calc(100vw-16px)] overflow-hidden rounded border border-slate-400 bg-white text-left text-xs font-normal leading-snug text-slate-800 shadow-lg"
					>
						<div
							className="border-b border-slate-300 px-3 py-1.5 text-sm font-bold text-slate-900"
							style={{ backgroundColor: '#AFF1C3' }}
						>
							{person}
						</div>
						<div className="space-y-1.5 px-3 py-2">
							{isLoading && <div className="text-slate-500">Loading contributions...</div>}
							{!isLoading && hasError && (
								<div className="text-slate-500">Could not load contribution summary.</div>
							)}
							{!isLoading && !hasError && summary && (
								<>
									{summary.total === 0 ? (
										<div className="text-slate-600">No other archived contributions found.</div>
									) : (
										<ul className="space-y-1">
											<li>
												<b>{summary.gigmedia}</b> gig{' '}
												{summary.gigmedia === 1 ? 'image/media item' : 'images/media items'}
												{gigmediaDetails && (
													<span className="text-slate-500"> ({gigmediaDetails})</span>
												)}
											</li>
											<li>
												<b>{summary.gigtext}</b> gig{' '}
												{summary.gigtext === 1 ? 'text/review' : 'texts/reviews'}
												{gigtextDetails && (
													<span className="text-slate-500"> ({gigtextDetails})</span>
												)}
											</li>
											{summary.other > 0 && (
												<li>
													<b>{summary.other}</b> other archive{' '}
													{summary.other === 1 ? 'contribution' : 'contributions'}
												</li>
											)}
										</ul>
									)}
									{summary.latestDate && (
										<div className="text-[11px] text-slate-500">
											Latest contribution: {summary.latestDate}
										</div>
									)}
								</>
							)}
						</div>
						<div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5">
							<MyLink
								href={contributionsHref}
								onClick={() => setIsOpen(false)}
								className="font-semibold hover:underline"
							>
								View complete results{summary && summary.total > 0 ? ` (${summary.total})` : ''} →
							</MyLink>
						</div>
					</div>,
					document.body
				)
			: null;

	return (
		<span
			ref={wrapperRef}
			className="inline"
			onMouseEnter={handleMouseEnter}
			onMouseLeave={handleMouseLeave}
			onFocus={handleFocus}
			onBlur={handleBlur}
		>
			{children}
			{popoverNode}
		</span>
	);
};

export default CreditPopover;
