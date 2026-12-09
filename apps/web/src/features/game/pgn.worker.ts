import { importPgn, exportPgn } from '../../domain/pgn.ts';
import { GameSession, type Study } from '../../domain/game.ts';
globalThis.addEventListener('message', (event: MessageEvent<{
    kind: 'pgn' | 'fen';
    text: string;
} | {
    kind: 'export';
    study: Study;
    mode: 'study' | 'current';
}>) => {
    try {
        if (event.data.kind === 'export') {
            globalThis.postMessage({ ok: true, text: exportPgn(GameSession.fromStudy(event.data.study), event.data.mode) });
            return;
        }
        const session = event.data.kind === 'pgn' ? importPgn(event.data.text) : new GameSession(event.data.text, false);
        globalThis.postMessage({ ok: true, study: session.serialize() });
    }
    catch (error) {
        globalThis.postMessage({ ok: false, error: error instanceof Error ? error.message : 'Importazione non riuscita.' });
    }
});
