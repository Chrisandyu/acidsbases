// saves the rubbing out path drawn with the mouse (record erase on the ice slide) into the project.
// only while developing
import { dev } from '$app/environment';
import { error, json } from '@sveltejs/kit';
import { writeFileSync } from 'node:fs';

export async function POST({ request }) {
	if (!dev) error(404);
	writeFileSync('src/lib/erase.json', JSON.stringify(await request.json()) + '\n');
	return json({ ok: true });
}
