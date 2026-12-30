export type CreditSummary = {
	person: string;
	gigtext: number;
	gigmedia: number;
	other: number;
	total: number;
	gigtextTypes: Record<string, number>;
	gigmediaTypes: Record<string, number>;
	latestDate?: string;
};

export type CreditSummaryDatasets = {
	gigtexts?: Array<{ type?: string; credit?: string | null; credit_date?: string | null }>;
	gigmedias?: Array<{ type?: string; credit?: string | null; credit_date?: string | null }>;
	gigsongs?: Array<{ mediaurl?: string | null; mediacredit?: string | null; added?: string | null }>;
	presses?: Array<{
		body?: string | null;
		images?: string | null;
		thumb?: string | null;
		audio?: string | null;
		credit?: string | null;
		publication?: string | null;
		dtadded?: string | null;
		dtpublished?: string | null;
	}>;
	medias?: Array<{ credit?: string | null }>;
	lyrics?: Array<{ tablature_credit?: string | null }>;
	jbclist?: Record<string, Array<{ from?: string | null; date?: string | null }>>;
};

const EXCLUDED_GIGTEXT_TYPES = new Set(['bootlegger', 'recording', 'soundman']);

export const stripHtmlTags = (str?: string | null): string => {
	if (typeof str !== 'string') return '';
	return str
		.replace(/<BR>/gi, ' ')
		.replace(/<\/?p([^>]*)>/gi, ' ')
		.replace(/<[^>]+>/g, '')
		.trim();
};

const normalizeDate = (dt?: string | null): string | undefined => {
	if (typeof dt !== 'string') return undefined;
	const datePart = dt.trim().substring(0, 10);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart) || datePart === '0000-00-00') {
		return undefined;
	}
	return datePart;
};

const getOrCreateEntry = (index: Map<string, CreditSummary>, rawName: string): CreditSummary | null => {
	const cleanName = stripHtmlTags(rawName);
	if (!cleanName || cleanName === '-UNKNOWN-') return null;
	const key = cleanName.toLowerCase();
	let entry = index.get(key);
	if (!entry) {
		entry = {
			person: cleanName,
			gigtext: 0,
			gigmedia: 0,
			other: 0,
			total: 0,
			gigtextTypes: {},
			gigmediaTypes: {},
		};
		index.set(key, entry);
	}
	return entry;
};

const recordDate = (entry: CreditSummary, dt?: string | null) => {
	const normalized = normalizeDate(dt);
	if (normalized && (!entry.latestDate || normalized > entry.latestDate)) {
		entry.latestDate = normalized;
	}
};

export const buildCreditSummaryIndex = (datasets: CreditSummaryDatasets): Map<string, CreditSummary> => {
	const index = new Map<string, CreditSummary>();

	for (const row of datasets.gigtexts ?? []) {
		if (row.type && EXCLUDED_GIGTEXT_TYPES.has(row.type)) continue;
		const entry = getOrCreateEntry(index, row.credit ?? '');
		if (!entry) continue;
		entry.gigtext += 1;
		entry.total += 1;
		const t = row.type || 'other';
		entry.gigtextTypes[t] = (entry.gigtextTypes[t] ?? 0) + 1;
		recordDate(entry, row.credit_date);
	}

	for (const row of datasets.gigmedias ?? []) {
		const entry = getOrCreateEntry(index, row.credit ?? '');
		if (!entry) continue;
		entry.gigmedia += 1;
		entry.total += 1;
		const t = row.type || 'other';
		entry.gigmediaTypes[t] = (entry.gigmediaTypes[t] ?? 0) + 1;
		recordDate(entry, row.credit_date);
	}

	for (const row of datasets.gigsongs ?? []) {
		if (!row.mediaurl?.length) continue;
		const entry = getOrCreateEntry(index, row.mediacredit ?? '');
		if (!entry) continue;
		entry.other += 1;
		entry.total += 1;
		recordDate(entry, row.added);
	}

	for (const row of datasets.presses ?? []) {
		if (!row.body?.length && !row.images?.length && !row.thumb?.length && !row.audio?.length) continue;
		const creditEntry = getOrCreateEntry(index, row.credit ?? '');
		if (creditEntry) {
			creditEntry.other += 1;
			creditEntry.total += 1;
			recordDate(creditEntry, row.dtadded || row.dtpublished);
		}
		const pubClean = stripHtmlTags(row.publication ?? '');
		if (pubClean && pubClean.toLowerCase() !== stripHtmlTags(row.credit ?? '').toLowerCase()) {
			const pubEntry = getOrCreateEntry(index, pubClean);
			if (pubEntry) {
				pubEntry.other += 1;
				pubEntry.total += 1;
				recordDate(pubEntry, row.dtadded || row.dtpublished);
			}
		}
	}

	for (const row of datasets.medias ?? []) {
		if (!row.credit?.length) continue;
		const items = row.credit.split(/\$\$|--NEXT--/).filter((item) => item.length > 0);
		for (const item of items) {
			const parts = item.split(';;');
			const creditName = parts[0]?.replace(/\[remove\]/g, '@') ?? '';
			const creditDate = parts[2];
			const entry = getOrCreateEntry(index, creditName);
			if (!entry) continue;
			entry.other += 1;
			entry.total += 1;
			recordDate(entry, creditDate);
		}
	}

	for (const row of datasets.lyrics ?? []) {
		if (!row.tablature_credit?.length) continue;
		const [creditName, , creditDate] = row.tablature_credit.split(';;');
		const entry = getOrCreateEntry(index, creditName ?? '');
		if (!entry) continue;
		entry.other += 1;
		entry.total += 1;
		recordDate(entry, creditDate);
	}

	if (datasets.jbclist) {
		for (const yearRows of Object.values(datasets.jbclist)) {
			for (const row of yearRows ?? []) {
				const entry = getOrCreateEntry(index, row.from ?? '');
				if (!entry) continue;
				entry.other += 1;
				entry.total += 1;
				recordDate(entry, row.date);
			}
		}
	}

	return index;
};

export const lookupCreditSummary = (
	index: Map<string, CreditSummary>,
	person?: string | null
): CreditSummary => {
	const cleanPerson = stripHtmlTags(person ?? '');
	if (!cleanPerson) {
		return {
			person: '',
			gigtext: 0,
			gigmedia: 0,
			other: 0,
			total: 0,
			gigtextTypes: {},
			gigmediaTypes: {},
		};
	}
	const existing = index.get(cleanPerson.toLowerCase());
	if (existing) {
		return {
			...existing,
			person: cleanPerson,
		};
	}
	return {
		person: cleanPerson,
		gigtext: 0,
		gigmedia: 0,
		other: 0,
		total: 0,
		gigtextTypes: {},
		gigmediaTypes: {},
	};
};
