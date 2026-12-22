import { atsDetail } from './ats';
import { getroApiBoard } from './getro';
import { fetchWithRetry } from './http';
import type { JobBoardScraper } from './types';

// The fund replaced its getro board with pages of its own in 2026-12. They
// render the same getro network under the same job ids, twenty jobs at a
// time, so the list still comes from getro's api; each job has a page
// (/careers/job/<id>) that carries the description and the function.

const PAGE = 'https://socialleverage.com/careers';

const network = getroApiBoard({
	collectionId: 1371,
	jobsPage: PAGE,
	jobUrl: (job) => `${PAGE}/job/${job.id}`
});

// the html inside the first div carrying the class, by counting divs
function divContent(html: string, className: string): string {
	const open = html.match(new RegExp(`<div class="${className}"[^>]*>`));
	if (!open) return '';
	const from = open.index! + open[0].length;
	let depth = 1;
	for (const tag of html.slice(from).matchAll(/<(\/?)div\b[^>]*>/g)) {
		depth += tag[1] ? -1 : 1;
		if (depth === 0) return html.slice(from, from + tag.index).trim();
	}
	return '';
}

export const board: JobBoardScraper = {
	list: network.list,

	async detail(job) {
		const resp = await fetchWithRetry(job.url);
		if (resp.status === 404) return null;
		if (!resp.ok) throw new Error(`${job.url}: the job page answered ${resp.status}`);
		const html = await resp.text();
		const description = divContent(html, 'jd-description');
		if (!description) return job.applyUrl ? atsDetail(job.applyUrl) : null;
		const category = html.match(
			/jd-meta-label">Function<\/span><span class="jd-meta-value">([^<]*)</
		)?.[1];
		return { description, category: (category ?? '').replace(/&amp;/g, '&').trim() };
	}
};
