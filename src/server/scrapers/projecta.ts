import { flightText, readArray } from './considernext';
import { fetchWithRetry } from './http';
import type { JobBoardScraper, ScrapedJob } from './types';

// Project A's careers page — a next.js site over the fund's greenhouse
// account, listing its own openings and the roles it recruits for its
// companies. Since 2026-12 the rows are plain server-rendered links, and the
// list behind them travels in the page's server payload as json, one array
// per source ("greenhouse":[{"id","title","companyName","departments",
// "location"},…]); each job has a page of the site's own
// (/careers/<greenhouse id>) whose payload carries the description as html.

const PAGE = 'https://www.project-a.vc/careers';
const NOT_A_JOB = /\bopen application\b|\bunsolicited application\b/i;

interface ListedJob {
	id?: number | string;
	title?: string | null;
	companyName?: string | null;
	departments?: (string | null)[] | null;
	location?: string | null;
}

export const board: JobBoardScraper = {
	async list() {
		const resp = await fetchWithRetry(PAGE);
		if (!resp.ok) throw new Error(`${PAGE}: the page answered ${resp.status}`);
		const flight = flightText(await resp.text());
		const byKey = new Map<string, ScrapedJob>();
		for (const m of flight.matchAll(/"\w+":(?=\[\{"id":\d+,"title":)/g)) {
			let listed: ListedJob[];
			try {
				listed = JSON.parse(readArray(flight, m.index + m[0].length));
			} catch {
				continue;
			}
			for (const j of listed) {
				const id = String(j.id ?? '');
				const title = (j.title ?? '').trim();
				if (!/^\d+$/.test(id) || !title || NOT_A_JOB.test(title) || byKey.has(id)) continue;
				const url = `${PAGE}/${id}`;
				byKey.set(id, {
					key: id,
					company: (j.companyName ?? '').trim() || 'Project A',
					companyUrl: '',
					title,
					url,
					applyUrl: url,
					category: (j.departments ?? []).map((d) => (d ?? '').trim()).filter(Boolean).join(', '),
					sector: '',
					location: (j.location ?? '').trim(),
					salary: null,
					postedAt: null
				});
			}
		}
		if (byKey.size === 0) throw new Error(`${PAGE}: no job rows in the page's data`);
		return [...byKey.values()];
	},

	async detail(job) {
		const resp = await fetchWithRetry(job.url);
		if (resp.status === 404) return null;
		if (!resp.ok) throw new Error(`${job.url}: the job's page answered ${resp.status}`);
		const flight = flightText(await resp.text());
		// the description is the payload's longest text row of html — a row
		// "<id>:T<byte length in hex>," followed by that many bytes of text
		let description = '';
		for (const m of flight.matchAll(/(?:^|\n)[0-9a-f]+:T([0-9a-f]+),/g)) {
			const bytes = Buffer.from(flight.slice(m.index + m[0].length), 'utf8');
			const text = bytes.subarray(0, parseInt(m[1], 16)).toString('utf8');
			if (text.length > description.length && /<(?:p|h2|ul)\b/.test(text)) description = text;
		}
		return description ? { description } : null;
	}
};
