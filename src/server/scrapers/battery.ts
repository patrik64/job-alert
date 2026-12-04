import { getroBoard } from './getro';

// moved from consider to a getro network (id 59492) in december 2026, which
// renumbered every job; the stored rows were carried over to the new ids by
// their apply links. The page hides getro's name, but its next.js layout and
// the collections api are getro's own
export const board = getroBoard({ host: 'jobs.battery.com', collectionId: 59492 });
