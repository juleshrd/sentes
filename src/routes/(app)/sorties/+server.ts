import { redirect } from '@sveltejs/kit';

/** The former address of the journal. */
export const GET = () => redirect(308, '/seances');
