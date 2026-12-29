import { render } from 'preact-render-to-string';

import Player from '../components/Player';
import RefreshToken from '../components/RefreshToken';
import type { TrackInfo } from './types';

type Env = {
	SPOTIFY_CLIENT_ID?: string;
	SPOTIFY_CLIENT_SECRET?: string;
	SPOTIFY_REFRESH_TOKEN?: string;
	API_CORS_HOST?: string;
	SPOTIFY_REDIRECT_URI?: string;
};

const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';
const NOW_PLAYING_ENDPOINT = 'https://api.spotify.com/v1/me/player/currently-playing';

function utf8ToBase64(value: string) {
	const bytes = new TextEncoder().encode(value);
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function bytesToBase64(buffer: ArrayBuffer) {
	const bytes = new Uint8Array(buffer);
	let binary = '';
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(binary);
}

async function getAccessToken(env: Env) {
	const { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN } = env;
	if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET || !SPOTIFY_REFRESH_TOKEN) return null;

	const res = await fetch(TOKEN_ENDPOINT, {
		method: 'POST',
		headers: {
			Authorization: `Basic ${utf8ToBase64(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`)}`,
			'Content-Type': 'application/x-www-form-urlencoded',
		},
		body: new URLSearchParams({
			grant_type: 'refresh_token',
			refresh_token: SPOTIFY_REFRESH_TOKEN,
		}).toString(),
	});

	if (!res.ok) return null;
	const data = (await res.json()) as { access_token?: string };
	return data.access_token ?? null;
}

function formatTrackInfo(data: unknown): TrackInfo | null {
	if (!data || typeof data !== 'object') return null;
	if (!('currently_playing_type' in data) || data.currently_playing_type !== 'track') return null;
	if (!('item' in data) || !data.item || typeof data.item !== 'object') return null;

	const item = data.item;
	if (!('duration_ms' in item) || typeof item.duration_ms !== 'number') return null;
	if (!('name' in item) || typeof item.name !== 'string') return null;

	const artists =
		'artists' in item && Array.isArray(item.artists)
			? item.artists.filter(
					(artist): artist is { name: string } =>
						!!artist && typeof artist === 'object' && 'name' in artist && typeof artist.name === 'string'
				)
			: [];
	const images =
		'album' in item && item.album && typeof item.album === 'object' && 'images' in item.album && Array.isArray(item.album.images)
			? item.album.images.filter(
					(image): image is { url: string } =>
						!!image && typeof image === 'object' && 'url' in image && typeof image.url === 'string'
				)
			: [];
	const url =
		'external_urls' in item &&
		item.external_urls &&
		typeof item.external_urls === 'object' &&
		'spotify' in item.external_urls &&
		typeof item.external_urls.spotify === 'string'
			? item.external_urls.spotify
			: '';
	const progress = 'progress_ms' in data && typeof data.progress_ms === 'number' ? data.progress_ms : 0;
	const isPlaying = 'is_playing' in data && typeof data.is_playing === 'boolean' ? data.is_playing : false;

	return {
		progress,
		duration: item.duration_ms,
		track: item.name,
		artist: artists.map((artist) => artist.name).join(', '),
		isPlaying,
		coverUrl: images[images.length - 1]?.url ?? '',
		url,
	};
}

async function getNowPlaying(
	env: Env,
	{ coverFormat }: { coverFormat?: 'url' | 'base64' } = {}
): Promise<TrackInfo | { isPlaying: false }> {
	const token = await getAccessToken(env);
	if (!token) return { isPlaying: false };

	const res = await fetch(NOW_PLAYING_ENDPOINT, {
		headers: {
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/x-www-form-urlencoded',
		},
	});
	if (res.status !== 200) return { isPlaying: false };

	const track = formatTrackInfo(await res.json());
	if (!track) return { isPlaying: false };

	if (coverFormat === 'base64' && track.coverUrl) {
		const coverRes = await fetch(track.coverUrl);
		if (coverRes.ok) {
			const base64 = bytesToBase64(await coverRes.arrayBuffer());
			return { ...track, coverUrl: `data:image/jpeg;base64,${base64}` };
		}
	}

	return track;
}

function redirectUri(env: Env, url: URL) {
	return env.SPOTIFY_REDIRECT_URI || `${url.origin}/api/auth`;
}

async function handleAuth(env: Env, url: URL) {
	const redirect = redirectUri(env, url);
	const code = url.searchParams.get('code');

	if (!code) {
		if (!env.SPOTIFY_CLIENT_ID) {
			return new Response('Missing SPOTIFY_CLIENT_ID', { status: 500 });
		}
		const query = new URLSearchParams({
			client_id: env.SPOTIFY_CLIENT_ID,
			response_type: 'code',
			redirect_uri: redirect,
			scope: 'user-read-currently-playing user-top-read',
		});
		return Response.redirect(`https://accounts.spotify.com/authorize?${query.toString()}`, 302);
	}

	if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
		return new Response('Missing Spotify client credentials', { status: 500 });
	}

	const response = await fetch(TOKEN_ENDPOINT, {
		method: 'POST',
		headers: {
			Authorization: `Basic ${utf8ToBase64(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
			'Content-Type': 'application/x-www-form-urlencoded',
		},
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			redirect_uri: redirect,
		}).toString(),
	});

	const data = (await response.json().catch(() => ({}))) as { refresh_token?: string };
	const html = render(RefreshToken({ token: data.refresh_token }));

	return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export default {
	async fetch(request: Request, env: Env) {
		const url = new URL(request.url);
		const { pathname } = url;

		try {
			if (pathname === '/api/now-playing.svg' || pathname === '/now-playing.svg') {
				const track = await getNowPlaying(env, { coverFormat: 'base64' });
				const player = render(Player(track));
				return new Response(player, {
					headers: {
						'Content-Type': 'image/svg+xml; charset=utf-8',
						'Cache-Control': 'public, max-age=1, s-maxage=1',
					},
				});
			}

			if (pathname === '/api/now-playing' || pathname === '/now-playing') {
				const track = await getNowPlaying(env);
				const headers: Record<string, string> = {
					'Content-Type': 'application/json; charset=utf-8',
					'Cache-Control': 'public, max-age=1, s-maxage=1',
				};
				if (env.API_CORS_HOST) {
					headers['Access-Control-Allow-Origin'] = env.API_CORS_HOST;
					headers['Access-Control-Allow-Methods'] = 'GET';
				}
				return new Response(JSON.stringify(track), { headers });
			}

			if (pathname === '/api/auth' || pathname === '/auth') {
				return await handleAuth(env, url);
			}

			if (pathname === '/' || pathname === '/index.html') {
				return Response.redirect('https://github.com/ismlhbb/spotify-playing-now-readme', 302);
			}

			return new Response('Not found', { status: 404 });
		} catch (error) {
			console.error(error);
			return new Response('Internal error', { status: 500 });
		}
	},
};
