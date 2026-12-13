"""Local SQLite memory. Conversations and model output are never stored verbatim."""
from contextlib import contextmanager
import json
from pathlib import Path
import sqlite3
from threading import RLock

VERSION = 2
MAX_POSITIONS = 256
SCHEMA = """
CREATE TABLE profile (id INTEGER PRIMARY KEY CHECK(id=1), level TEXT NOT NULL,
                      remember INTEGER NOT NULL CHECK(remember IN (0,1)));
INSERT INTO profile VALUES (1, 'beginner', 0);
CREATE TABLE game (id TEXT PRIMARY KEY, root_fen TEXT NOT NULL);
CREATE TABLE position (id INTEGER PRIMARY KEY, game_id TEXT NOT NULL REFERENCES game ON DELETE CASCADE,
                       position_key TEXT NOT NULL, moves TEXT NOT NULL, fen TEXT NOT NULL,
                       revision INTEGER NOT NULL, UNIQUE(game_id,position_key));
CREATE TABLE analysis (position_id INTEGER PRIMARY KEY REFERENCES position ON DELETE CASCADE,
                       engine_digest TEXT NOT NULL, algorithm INTEGER NOT NULL, result TEXT NOT NULL,
                       assessment TEXT);
CREATE TABLE evidence (position_id INTEGER NOT NULL REFERENCES position ON DELETE CASCADE,
                       evidence_id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(position_id,evidence_id));
CREATE TABLE comment (position_id INTEGER PRIMARY KEY REFERENCES position ON DELETE CASCADE,
                      level TEXT NOT NULL, payload TEXT NOT NULL);
CREATE TABLE observed_error (position_id INTEGER NOT NULL, evidence_id TEXT NOT NULL, category TEXT NOT NULL,
                             detector_version INTEGER NOT NULL,
                             PRIMARY KEY(position_id,category),
                             FOREIGN KEY(position_id,evidence_id) REFERENCES evidence ON DELETE CASCADE);
CREATE INDEX error_category ON observed_error(category);
PRAGMA user_version = 2;
"""


class Storage:
    def __init__(self, path: Path):
        self.path = path
        self.lock = RLock()

    @contextmanager
    def connect(self):
        with self.lock:
            self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            self.path.touch(mode=0o600, exist_ok=True)
            db = sqlite3.connect(self.path, timeout=2)
            try:
                db.execute('PRAGMA foreign_keys=ON')
                db.execute('PRAGMA secure_delete=ON')
                db.execute('PRAGMA journal_mode=DELETE')
                version = db.execute('PRAGMA user_version').fetchone()[0]
                if version == 0:
                    db.executescript('BEGIN IMMEDIATE;'+SCHEMA+'COMMIT;')
                elif version == 1:
                    db.executescript(
                        'BEGIN IMMEDIATE; ALTER TABLE observed_error ADD COLUMN detector_version '
                        'INTEGER NOT NULL DEFAULT 1; PRAGMA user_version=2; COMMIT;')
                elif version != VERSION:
                    raise sqlite3.DatabaseError('UNSUPPORTED_SCHEMA')
                with db:
                    yield db
            finally:
                db.close()

    @staticmethod
    def state(db):
        level, remember = db.execute('SELECT level,remember FROM profile WHERE id=1').fetchone()
        counts = db.execute('SELECT category,COUNT(*) FROM observed_error WHERE detector_version=? '
                            'GROUP BY category ORDER BY category', (VERSION,))
        return {'level':level, 'remember':bool(remember),
                'observations':[{'category':category,'count':count,'recurring':count >= 3} for category,count in counts]}

    def preferences(self):
        with self.connect() as db:
            return self.state(db)

    def configure(self, level, remember):
        with self.connect() as db:
            db.execute('UPDATE profile SET level=?,remember=? WHERE id=1', (level, int(remember)))
            return self.state(db)

    def record(self, packet, items, comments, level, parent, observation_game=None):
        with self.connect() as db:
            if not db.execute('SELECT remember FROM profile WHERE id=1').fetchone()[0]:
                return
            ctx, pos = packet.context, packet.position
            game = observation_game or ctx.session_id
            digest = packet.engine.profile.engine_digest
            db.execute('INSERT OR IGNORE INTO game VALUES (?,?)', (game, pos.root_fen))
            inserted = db.execute('INSERT OR IGNORE INTO position(game_id,position_key,moves,fen,revision) VALUES (?,?,?,?,?)',
                                  (game,ctx.position_key,json.dumps(pos.moves_uci),pos.fen,ctx.revision))
            position_id = inserted.lastrowid if inserted.rowcount else db.execute(
                'SELECT id FROM position WHERE game_id=? AND position_key=?',(game,ctx.position_key)).fetchone()[0]
            if not inserted.rowcount and not (parent and packet.comparison and packet.comparison.state == 'consolidated'
                                              or any(item.category == 'missed_mate_in_one' for item in items)):
                return
            assessment = packet.comparison
            result = [v.model_dump() for v in packet.alternatives]
            db.execute('INSERT OR REPLACE INTO analysis VALUES (?,?,?,?,?)', (position_id,digest,VERSION,json.dumps(result),
                assessment.model_dump_json() if assessment else None))
            db.executemany('INSERT OR IGNORE INTO evidence VALUES (?,?,?)',
                           ((position_id,item.id,json.dumps(item.public(),ensure_ascii=False)) for item in items))
            db.execute('INSERT OR REPLACE INTO comment VALUES (?,?,?)', (position_id,level,json.dumps(comments,ensure_ascii=False)))
            if packet.played_move_uci:
                categories = {'comparison_capture': 'capture_after_error', 'missed_mate_in_one': 'missed_mate_in_one'}
                for item in items:
                    if item.category in categories:
                        db.execute('INSERT INTO observed_error VALUES (?,?,?,?) '
                                   'ON CONFLICT(position_id,category) DO UPDATE SET '
                                   'evidence_id=excluded.evidence_id, detector_version=excluded.detector_version',
                                   (position_id, item.id, categories[item.category], VERSION))
            db.execute('DELETE FROM position WHERE id IN (SELECT id FROM position ORDER BY id DESC LIMIT -1 OFFSET ?)',
                       (MAX_POSITIONS,))
            db.execute('DELETE FROM game WHERE id NOT IN (SELECT game_id FROM position)')

    def erase(self):
        with self.connect() as db:
            db.execute('DELETE FROM game')
            db.execute("UPDATE profile SET level='beginner',remember=0 WHERE id=1")
        with self.connect() as db:
            db.execute('VACUUM')
