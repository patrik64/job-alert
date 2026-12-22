import { getroApiBoard } from './getro';

// jobs.delphiventures.io went away in 2026-12 and the fund's site has no jobs
// page, but the network still takes in new jobs and answers on the api; each
// job links straight to its posting
export const board = getroApiBoard({
	collectionId: 1440,
	jobsPage: 'https://delphiventures.io/portfolio/',
	jobUrl: (job) => job.url ?? ''
});
