import { atsDetail } from './ats';
import { flightText, readArray } from './considernext';
import { fetchWithRetry } from './http';
import type { JobBoardScraper, ScrapedJob } from './types';

// Meron's careers page — a next.js page of the fund's own that gathers its
// companies' openings from their hiring systems (greenhouse, comeet, breezy,
// or a careers page on the company's site). The page is the whole board: no
// api behind it, no pages per job, and the links lead to the postings
// themselves. The list behind the rows travels in the page's server payload
// as "jobs":[…], and is read from there: the markup has been redesigned
// twice, and shows less.

const PAGE = 'https://www.meron.vc/jobs';

interface MeronJob {
	// <company>-<hiring system>-<the posting's id there>, so it outlives a
	// change of title, which comeet also writes into the link
	id?: string;
	title?: string;
	company?: string;
	sector?: string;
	location?: string;
	fn?: string;
	url?: string;
	postedAt?: string;
	// 'posted' | 'updated' — comeet only tells when a posting last changed
	dateKind?: string;
}

// the payload writes a missing value as "$undefined", and doubles the dollar
// of a text that really starts with one
function plain(value: unknown): string {
	if (typeof value !== 'string') return '';
	if (value.startsWith('$$')) return value.slice(1).trim();
	return value.startsWith('$') ? '' : value.trim();
}

function postedOn(job: MeronJob): Date | null {
	if (job.dateKind !== 'posted') return null;
	const posted = new Date(plain(job.postedAt));
	return Number.isNaN(posted.getTime()) ? null : posted;
}

export const board: JobBoardScraper = {
	async list() {
		const resp = await fetchWithRetry(PAGE);
		if (!resp.ok) throw new Error(`${PAGE}: the page answered ${resp.status}`);
		const payload = flightText(await resp.text());
		const at = payload.indexOf('"jobs":[{');
		if (at < 0) throw new Error(`${PAGE}: the page carries no job list`);
		const listed = JSON.parse(readArray(payload, at + '"jobs":'.length)) as MeronJob[];
		const byKey = new Map<string, ScrapedJob>();
		for (const job of listed) {
			const key = plain(job.id);
			const title = plain(job.title);
			const company = plain(job.company);
			const url = plain(job.url);
			if (!key || !title || !company || !url) continue;
			byKey.set(key, {
				key,
				company,
				companyUrl: '',
				title,
				url,
				applyUrl: url,
				category: plain(job.fn),
				sector: plain(job.sector),
				location: plain(job.location),
				salary: null,
				postedAt: postedOn(job)
			});
		}
		if (byKey.size === 0) throw new Error(`${PAGE}: no jobs in the page's job list`);
		return [...byKey.values()];
	},

	detail(job) {
		return atsDetail(job.applyUrl);
	}
};
