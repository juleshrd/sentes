/**
 * Starts a Docker image as compose.yaml does, with made-up data, and uses it like a runner and
 * their assistant would. Whatever the build left out, such as the skills, shows here and not on
 * someone's server. Usage: node scripts/try-image.mjs sentes:try
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { setTimeout as rest } from 'node:timers/promises';

const IMAGE = process.argv[2];
if (!IMAGE) throw new Error('Give an image, such as sentes:try');
const HOME = 'http://127.0.0.1:3900';
const PATIENCE_MS = 90_000;

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const list = (path) => readdirSync(new URL(path, root)).sort();
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const secret = () => randomBytes(32).toString('base64url');
const expect = (ok, problem) => {
	if (!ok) throw new Error(problem);
};

async function call(path, options = {}) {
	const response = await fetch(HOME + path, { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...options });
	expect(response.status < 400, `${path.split('?')[0]} answered HTTP ${response.status}`);
	return response;
}
const post = (path, body, headers) => call(path, { method: 'POST', body, headers: { Origin: HOME, Accept: 'text/html', ...headers } });

async function waitUntilHealthy(id) {
	const until = Date.now() + PATIENCE_MS;
	for (;;) {
		const { Status, Health } = JSON.parse(docker('inspect', '--format', '{{json .State}}', id));
		if (Health?.Status === 'healthy') return;
		expect(Status === 'running' && Date.now() < until, `The container is ${Status}, its health check ${Health?.Status}`);
		await rest(500);
	}
}

/** What an assistant goes through: registration, the runner's yes, then a token. */
async function connectAssistant(cookie) {
	const redirect = 'https://assistant.example/back';
	const verifier = secret();
	const { client_id } = await (await post('/oauth/register', JSON.stringify({ client_name: 'Try', redirect_uris: [redirect] }), { 'Content-Type': 'application/json' })).json();
	const asked = new URLSearchParams({
		response_type: 'code', client_id, redirect_uri: redirect, code_challenge_method: 'S256',
		code_challenge: createHash('sha256').update(verifier).digest('base64url')
	});
	const accepted = await post(`/oauth/authorize?${asked}`, new URLSearchParams({ choice: 'yes' }), { Cookie: cookie });
	const code = new URL(accepted.headers.get('location')).searchParams.get('code');
	const { access_token } = await (await post('/oauth/token', new URLSearchParams({
		grant_type: 'authorization_code', client_id, redirect_uri: redirect, code, code_verifier: verifier
	}))).json();
	return async (name, args = {}) => {
		const body = await (await post('/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), {
			Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18'
		})).text();
		const { result, error } = JSON.parse(/^data: (\{.*)$/m.exec(body)?.[1] ?? body);
		expect(result && !result.isError, `${name} failed: ${error?.message ?? result?.content?.[0]?.text}`);
		return result.content[0].text;
	};
}

async function use(language) {
	const login = await post('/connexion', new URLSearchParams({ password: 'demo-sentes' }));
	const cookie = login.headers.get('set-cookie')?.split(';')[0];
	expect(cookie, 'Signing in gave no cookie');
	for (const path of ['/', '/plan', '/seances', '/forme', '/course', '/nutrition', '/carte', '/reglages']) {
		const response = await call(path, { headers: { Cookie: cookie } });
		expect(response.status === 200, `${path} answered HTTP ${response.status}`);
		const html = await response.text();
		expect(html.includes(`<html lang="${language}"`), `${path} is not in ${language}`);
		// The notes of the version come from changelog/, read when the app is built.
		const version = JSON.parse(read('package.json')).version.replace(/^(\d+\.\d+)\.0$/, '$1');
		const note = read(`changelog/${language}.md`).split(`\n## ${version}\n`)[1]?.match(/^- (.+)$/m)?.[1];
		if (path === '/reglages' && note) expect(html.includes(note), 'The settings do not show the notes of this version');
	}

	const ask = await connectAssistant(cookie);
	const expected = list(`skills/${language}/`);
	const given = Object.keys(JSON.parse(await ask('get_today')).skills).sort();
	expect(given.join() === expected.join(), `Skills in ${language}: expected ${expected}, got ${given}`);
	for (const name of expected) {
		// The version is written under the title: the rest is the text of the file.
		const last = read(`skills/${language}/${name}/SKILL.md`).trim().split('\n').at(-1);
		expect((await ask('read_skill', { name })).includes(last), `read_skill gives an incomplete ${name}`);
		expect((await (await call(`/skills/${name}.zip`)).arrayBuffer()).byteLength > 0, `${name}.zip is empty`);
	}
	return expected.length;
}

for (const language of list('skills/')) {
	const id = docker(
		'run', '--detach', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--tmpfs', '/tmp:size=16m,mode=1777',
		'--publish', '127.0.0.1:3900:3000', '--env', `ORIGIN=${HOME}`, '--env', `SENTES_SECRET=${secret()}`, '--env', 'DEMO=1', '--env', `LOCALE=${language}`, IMAGE
	);
	try {
		await waitUntilHealthy(id);
		console.log(`${language}: starts, screens open, ${await use(language)} skills`);
	} catch (error) {
		// Made-up data only, so the log can be shown.
		console.error(docker('logs', '--tail', '50', id));
		throw error;
	} finally {
		docker('rm', '--force', '--volumes', id);
	}
}
