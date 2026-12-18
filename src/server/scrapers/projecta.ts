import { flightText } from './considernext';
import { fetchWithRetry } from './http';
import type { JobBoardScraper, ScrapedJob } from './types';

// Project A's careers page — a next.js site listing the fund's own openings
// and, since 2026-12, a portfolio-wide board of some fifty companies. The
// list behind the page's rows travels in its server payload as one json
// object, {"list":{"greenhouse":[…],"board":[…],"places":[…],"companies":[…],
// "labels":{…}}}: the fund's own greenhouse openings name their company and
// place outright, while a board job points into the company and place tables
// and names its function by a slug the labels spell out. Every job has a
// page of the site's own (/careers/<greenhouse id or uuid>) carrying the
// description and the "Apply on <company>'s site" link.

const PAGE = 'https://www.project-a.vc/careers';
const NOT_A_JOB = /\bopen application\b|\bunsolicited application\b/i;

interface GreenhouseJob {
	id?: number | string;
	title?: string | null;
	companyName?: string | null;
	departments?: (string | null)[] | null;
	location?: string | null;
}

interface BoardJob {
	id?: string;
	title?: string | null;
	company?: number;
	function?: string | null;
	placeKeys?: string[] | null;
	places?: [string | null, string | null][] | null;
	workplace?: string | null;
	remoteRegion?: string | null;
}

interface JobList {
	greenhouse?: GreenhouseJob[];
	board?: BoardJob[];
	places?: { key?: string; label?: string }[];
	companies?: { name?: string }[];
	labels?: { function?: Record<string, string> };
}

// the json object or array starting at `from`, by bracket depth outside strings
function readValue(text: string, from: number): string {
	let depth = 0;
	let inString = false;
	let escaped = false;
	for (let i = from; i < text.length; i++) {
		const ch = text[i];
		if (inString) {
			if (escaped) escaped = false;
			else if (ch === '\\') escaped = true;
			else if (ch === '"') inString = false;
		} else if (ch === '"') inString = true;
		else if (ch === '{' || ch === '[') depth++;
		else if ((ch === '}' || ch === ']') && --depth === 0) return text.slice(from, i + 1);
	}
	throw new Error(`${PAGE}: unterminated value in the server payload`);
}

function job(id: string, title: string, fields: Partial<ScrapedJob>): ScrapedJob {
	const url = `${PAGE}/${id}`;
	return {
		key: id,
		company: 'Project A',
		companyUrl: '',
		title,
		url,
		applyUrl: url,
		category: '',
		sector: '',
		location: '',
		salary: null,
		postedAt: null,
		...fields
	};
}

export const board: JobBoardScraper = {
	async list() {
		const resp = await fetchWithRetry(PAGE);
		if (!resp.ok) throw new Error(`${PAGE}: the page answered ${resp.status}`);
		const flight = flightText(await resp.text());
		const at = flight.indexOf('"list":{');
		if (at < 0) throw new Error(`${PAGE}: no job list in the page's data`);
		const list = JSON.parse(readValue(flight, at + '"list":'.length)) as JobList;

		const byKey = new Map<string, ScrapedJob>();
		const add = (j: ScrapedJob) => {
			if (j.title && !NOT_A_JOB.test(j.title) && !byKey.has(j.key)) byKey.set(j.key, j);
		};

		for (const j of list.greenhouse ?? []) {
			const id = String(j.id ?? '');
			if (!/^\d+$/.test(id)) continue;
			add(
				job(id, (j.title ?? '').trim(), {
					company: (j.companyName ?? '').trim() || 'Project A',
					category: (j.departments ?? []).map((d) => (d ?? '').trim()).filter(Boolean).join(', '),
					location: (j.location ?? '').trim()
				})
			);
		}

		const placeLabel = new Map((list.places ?? []).map((p) => [p.key ?? '', p.label ?? '']));
		const functionLabel = list.labels?.function ?? {};
		for (const j of list.board ?? []) {
			const id = (j.id ?? '').trim();
			if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
			const places = (j.placeKeys ?? []).map((k) => placeLabel.get(k) ?? '').filter(Boolean);
			if (!places.length) {
				for (const [city, country] of j.places ?? []) {
					const label = [city, country].filter(Boolean).join(', ');
					if (label) places.push(label);
				}
			}
			// a remote job often names no place, only the region it hires in
			if (j.workplace === 'remote' && !places.some((p) => /remote/i.test(p))) {
				places.push(j.remoteRegion ? `Remote (${j.remoteRegion})` : 'Remote');
			}
			add(
				job(id, (j.title ?? '').trim(), {
					company: (list.companies?.[j.company ?? -1]?.name ?? '').trim() || 'Project A',
					category: functionLabel[j.function ?? ''] ?? '',
					location: places.join('; ')
				})
			);
		}

		if (byKey.size === 0) throw new Error(`${PAGE}: no job rows in the page's data`);
		return [...byKey.values()];
	},

	async detail(job) {
		const resp = await fetchWithRetry(job.url);
		if (resp.status === 404) return null;
		if (!resp.ok) throw new Error(`${job.url}: the job's page answered ${resp.status}`);
		const html = await resp.text();

		// a board job's page renders its description as plain html in one
		// block, closed by the apply button's own div
		const block = html.search(/<div class="[^"]*\bpy_paddingBlock textStyle_body\.medium\b/);
		if (block >= 0) {
			const open = html.indexOf('>', block) + 1;
			let depth = 1;
			const tags = /<(\/?)div\b[^>]*>/g;
			tags.lastIndex = open;
			for (let m = tags.exec(html); m; m = tags.exec(html)) {
				if (m[1] ? --depth === 0 : (depth++, false)) {
					const body = html.slice(open, m.index);
					const description = body.replace(/<div class="mt_2\.5em">[\s\S]*$/, '').trim();
					if (description) return { description };
					break;
				}
			}
		}

		// the fund's own openings carry the description as the payload's
		// longest text row of html — a row "<id>:T<byte length in hex>,"
		// followed by that many bytes of text
		const flight = flightText(html);
		let description = '';
		for (const m of flight.matchAll(/(?:^|\n)[0-9a-f]+:T([0-9a-f]+),/g)) {
			const bytes = Buffer.from(flight.slice(m.index + m[0].length), 'utf8');
			const text = bytes.subarray(0, parseInt(m[1], 16)).toString('utf8');
			if (text.length > description.length && /<(?:p|h2|ul)\b/.test(text)) description = text;
		}
		return description ? { description } : null;
	}
};
