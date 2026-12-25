import { t } from '../../i18n/index.js';
import { GarminError, saveKey } from './client.js';
import { useWatch } from '../watch/sync.js';

/** Checks and stores a key typed by the owner, then starts the import. Returns a message when it fails. */
export async function connectWatch(key: string): Promise<string | null> {
	const trimmed = key.trim();
	if (!trimmed) return t('Colle ta clé Garmin.');
	if (/\s/.test(trimmed) || trimmed.length > 4096) return t('Cette clé est mal copiée : elle ne contient pas d’espace.');
	try {
		await saveKey(trimmed);
	} catch (error) {
		console.error('[garmin]', error instanceof Error ? error.message : error);
		if (error instanceof GarminError && error.status < 500) return t('Garmin refuse cette clé. Vérifie qu’elle est complète et encore valable.');
		return t('Garmin ne répond pas. Réessaie dans quelques minutes.');
	}
	useWatch('garmin');
	return null;
}
