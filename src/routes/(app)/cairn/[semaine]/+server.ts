import { redirect } from '@sveltejs/kit';

/** The address of this page up to version 1.0. */
export const GET = ({ params }) => redirect(308, `/paliers/${encodeURIComponent(params.semaine)}`);
