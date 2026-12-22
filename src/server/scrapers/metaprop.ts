import { postingKey } from '../../shared/posting';
import { atsDetail } from './ats';
import { readArray } from './considernext';
import { fetchWithRetry } from './http';
import type { JobBoardScraper, ScrapedJob } from './types';

// MetaProp replaced its getro board in 2026-11 with a page of its own that
// lists every portfolio job at once. The rows travel in the page's server
// payload as two json arrays, "jobs" and "companies"; a job names its company
// by slug, and the company carries the industries. The ids there are only the
// job's place in the list, so the posting's link identifies a job instead.
// The page dates nothing and has no job pages: a job links to the board, and
// its description comes from the posting's applicant tracking system.

const PAGE = 'https://www.metaprop.com/jobs';

interface PageJob {
	company?: string;
	title?: string | null;
	url?: string | null;
	function?: string | null;
	location?: string | null;
	locations?: (string | null)[] | null;
	remote?: boolean | null;
}

interface PageCompany {
	slug?: string;
	name?: string | null;
	industries?: (string | null)[] | null;
}

// the payload arrives as escaped string pushes, as next.js does it, but
// under another name than the one flightText looks for
function payload(html: string): string {
	let text = '';
	for (const m of html.matchAll(/\.rsc\.push\(("(?:[^"\\]|\\.)*")\)/g)) text += JSON.parse(m[1]);
	return text;
}

function arrayOf<T>(text: string, name: string): T[] {
	const at = text.indexOf(`"${name}":[{`);
	if (at < 0) throw new Error(`${PAGE}: no ${name} in the page's data`);
	return JSON.parse(readArray(text, at + name.length + 3)) as T[];
}

const clean = (values: (string | null)[] | null | undefined) =>
	[...new Set((values ?? []).map((v) => (v ?? '').trim()).filter(Boolean))];

export const board: JobBoardScraper = {
	async list() {
		const resp = await fetchWithRetry(PAGE);
		if (!resp.ok) throw new Error(`${PAGE}: the page answered ${resp.status}`);
		const text = payload(await resp.text());
		const companies = new Map(arrayOf<PageCompany>(text, 'companies').map((c) => [c.slug, c]));
		const byKey = new Map<string, ScrapedJob>();
		for (const j of arrayOf<PageJob>(text, 'jobs')) {
			const applyUrl = (j.url ?? '').trim();
			const title = (j.title ?? '').trim();
			if (!title || !/^https?:\/\//i.test(applyUrl)) continue;
			const key = postingKey(applyUrl, '').replace(/^https?:\/\//i, '');
			if (byKey.has(key)) continue;
			const company = companies.get(j.company);
			const places = clean(j.locations?.length ? j.locations : [j.location ?? '']).join('; ');
			byKey.set(key, {
				key,
				company: company?.name?.trim() || (j.company ?? ''),
				companyUrl: '',
				title,
				url: PAGE,
				applyUrl,
				category: (j.function ?? '').trim(),
				sector: clean(company?.industries).join(', '),
				location: [places, j.remote && !/remote/i.test(places) ? 'remote' : '']
					.filter(Boolean)
					.join(' · '),
				salary: null,
				postedAt: null
			});
		}
		if (byKey.size === 0) throw new Error(`${PAGE}: the board lists no jobs`);
		return [...byKey.values()];
	},

	detail(job) {
		return atsDetail(job.applyUrl);
	}
};
