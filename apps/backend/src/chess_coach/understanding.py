"""Deterministic chess observations. Geometry and heuristics are explicitly labelled."""
from dataclasses import asdict, dataclass
from hashlib import sha256
from typing import Literal

import chess

from .evidence import Cp, EvidencePacket, Mate

Certainty = Literal['fact', 'legal', 'geometry', 'engine', 'heuristic']
NAMES = dict(zip('pnbrqk', ('pedone', 'cavallo', 'alfiere', 'torre', 'donna', 're')))
VALUES = dict(zip(range(1, 7), (1, 3, 3, 5, 9, 0)))
CENTER = [chess.D4, chess.E4, chess.D5, chess.E5]


@dataclass(frozen=True)
class Observation:
    id: str
    position_key: str
    revision: int
    category: str
    certainty: Certainty
    squares: tuple[str, ...]
    pieces: tuple[str, ...]
    moves: tuple[str, ...]
    san: tuple[str, ...]
    source: str
    method: str
    condition: str
    text: str

    def public(self):
        return asdict(self)


def color_name(color):
    return 'Bianco' if color else 'Nero'


def score_text(score):
    if isinstance(score, Cp):
        prefix = {'exact': '', 'lower': '≥ ', 'upper': '≤ '}[score.bound]
        return f'{prefix}{score.value / 100:+.2f} (Bianco)'
    if isinstance(score, Mate):
        prefix = {'exact': '', 'lower': '≥ ', 'upper': '≤ '}[score.bound]
        return f'{prefix}matto per il {color_name(score.winner == "white")} in {score.distance_moves}'
    return score.outcome


def capture_balance(board, moves, perspective):
    variation = board.copy(stack=False)
    balance = 0
    for uci in moves:
        move = chess.Move.from_uci(uci)
        victim = variation.piece_at(move.to_square)
        value = VALUES[victim.piece_type] if victim else int(variation.is_en_passant(move))
        balance += value if variation.turn == perspective else -value
        variation.push(move)
    return balance


def mate_in_one(board):
    for move in board.legal_moves:
        if board.gives_check(move):
            board.push(move)
            is_mate = board.is_checkmate()
            board.pop()
            if is_mate:
                return move
    return None


def understand(packet: EvidencePacket, parent: EvidencePacket | None = None, alternate: EvidencePacket | None = None,
               compared: EvidencePacket | None = None):
    board = chess.Board(packet.position.root_fen)
    for uci in packet.position.moves_uci:
        board.push_uci(uci)
    observations = []

    def add(category, certainty, squares, text, method, *, moves=(), san=(), condition='', source=None):
        squares = tuple(squares)
        names = tuple(map(chess.square_name, squares))
        pieces = tuple(board.piece_at(s).symbol() if board.piece_at(s) else '-' for s in squares)
        key = (packet.context.position_key, packet.context.revision, category, names, tuple(moves), text)
        identity = sha256(repr(key).encode()).hexdigest()[:24]
        observations.append(Observation(identity, packet.context.position_key, packet.context.revision,
                                        category, certainty, names, pieces, tuple(moves), tuple(san),
                                        source or ('stockfish' if certainty == 'engine' else 'python-chess'),
                                        method, condition, text))

    outcome = board.outcome()
    if packet.played_move_uci and board.move_stack:
        last = board.pop()
        played_san = board.san(last)
        before = board.copy(stack=False)
        board.push(last)
        add('played', 'fact', (last.from_square, last.to_square),
            f'Ultima mossa: {played_san}.', 'replay', san=(played_san,), condition='Mossa già giocata')
        missed = mate_in_one(before) if not (outcome and outcome.termination == chess.Termination.CHECKMATE) else None
        if missed:
            add('missed_mate_in_one', 'legal', (missed.from_square, missed.to_square),
                f'Prima di {played_san}, {before.san(missed)} dava matto in una mossa.',
                'previous_mate_replay', san=(before.san(missed),), condition='Mossa disponibile nella posizione precedente.')
        current_material = sum(VALUES[p.piece_type] * (1 if p.color else -1) for p in board.piece_map().values())
        before_material = sum(VALUES[p.piece_type] * (1 if p.color else -1) for p in before.piece_map().values())
        if current_material != before_material:
            add('material_change', 'fact', (last.to_square,),
                f'Con {played_san} il saldo materiale del Bianco cambia di {current_material - before_material:+d} punti.',
                'material_delta', condition='Valori convenzionali dei pezzi')
        for side in chess.COLORS:
            king = board.king(side)
            ring = board.attacks(king)
            current = sum(bool(board.attackers(not side, square)) for square in ring)
            previous_king = before.king(side)
            previous = sum(bool(before.attackers(not side, square)) for square in before.attacks(previous_king))
            if current != previous:
                add('king_change', 'heuristic', (king,),
                    f'Dopo {played_san} le case attaccate attorno al re del {color_name(side)} passano da {previous} a {current}.',
                    'king_ring_delta', condition='Pressione geometrica, indizio di sicurezza')
        if parent and parent.alternatives and parent.alternatives[0].rank == 1:
            principal = parent.alternatives[0]
            add('previous_best', 'engine', (), f'Prima di {played_san}, Stockfish proponeva {principal.san[0]} '
                f'a profondità {principal.depth}, con valutazione {score_text(principal.score)}.',
                'parent_variation', san=principal.san, condition='Variante dalla posizione precedente')
            comparison = packet.comparison
            if comparison and comparison.state == 'consolidated' and comparison.loss_cp is not None:
                loss = comparison.loss_cp
                if principal.root_move_uci == packet.played_move_uci:
                    label = 'Migliore mossa'
                else:
                    label = next(label for limit, label in ((10, 'Ottima mossa'), (40, 'Buona mossa'),
                                 (90, 'Imprecisione'), (200, 'Errore'), (float('inf'), 'Grave errore')) if loss <= limit)
                add('assessment', 'engine', (), f'{label}: {loss} centipawn di perdita stimata '
                    f'dalla prospettiva di chi ha mosso.', 'm2_comparison', condition='Stima a profondità limitata')

                if compared and compared.alternatives:
                    played = compared.alternatives[0]
                    width = min(6, len(played.moves_uci), len(principal.moves_uci))
                    if principal.root_move_uci != played.root_move_uci and width >= 2:
                        lines = (played, principal)
                        positions = []
                        for line in lines:
                            end = before.copy(stack=False)
                            for uci in line.moves_uci[:width]:
                                end.push_uci(uci)
                            positions.append(end)
                        material = [sum(VALUES[p.piece_type] * (1 if p.color == before.turn else -1)
                                        for p in end.piece_map().values()) for end in positions]
                        detail = ''
                        if material[0] != material[1]:
                            detail = (f' Per il {color_name(before.turn)}, il saldo materiale a fine finestra è '
                                      f'{material[0]:+d} nella prima linea e {material[1]:+d} nella seconda.')
                        elif positions[0].is_checkmate() != positions[1].is_checkmate():
                            detail = (' La prima linea termina in matto.' if positions[0].is_checkmate()
                                      else ' La seconda linea termina in matto.')
                        observation = ('Differenza osservata nel materiale o nel matto della variante, '
                                       'senza attribuzione causale del punteggio.' if detail else
                                       'Le varianti confrontate non mostrano una differenza materiale o di matto '
                                       'in questa finestra. Il motivo del punteggio resta indeterminato.')
                        add('paired_consequence' if detail else 'paired_lines', 'engine', (),
                            f'Dopo {played.san[0]}, la risposta analizzata è {played.san[1]}; '
                            f'dopo {principal.san[0]} è {principal.san[1]}. '
                            f'A profondità {principal.depth}: {" ".join(played.san[:width])} '
                            f'({score_text(played.score)}) contro {" ".join(principal.san[:width])} '
                            f'({score_text(principal.score)}).{detail}',
                            'matched_root_lines', condition=observation)

                actual = next((line for line in packet.alternatives if line.rank == 1), None)
                if compared and compared.alternatives and len(compared.alternatives[0].moves_uci) >= 2:
                    root = compared.alternatives[0]
                    actual_moves, actual_san = root.moves_uci[1:], root.san[1:]
                else:
                    actual_moves, actual_san = (actual.moves_uci, actual.san) if actual else ([], [])
                if loss >= 90 and actual_moves and len(principal.moves_uci) >= 2:
                    reply = chess.Move.from_uci(actual_moves[0])
                    victim = board.piece_at(reply.to_square)
                    if victim and victim.piece_type in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN):
                        length = min(3, len(actual_moves), len(principal.moves_uci)-1)
                        observed = capture_balance(board, actual_moves[:length], board.turn)
                        alt = before.copy(stack=False)
                        alt.push_uci(principal.moves_uci[0])
                        alternative = capture_balance(alt, principal.moves_uci[1:1+length], board.turn)
                        if observed >= 3 and alternative < observed:
                            reply_san = actual_san[0]
                            alt_reply = principal.san[1]
                            add('comparison_capture', 'engine', (reply.from_square, reply.to_square),
                                f'Dopo {played_san}, {reply_san} cattura in {chess.square_name(reply.to_square)}. '
                                f'Dopo {principal.san[0]}, la linea proposta risponde con {alt_reply}: '
                                f'il saldo delle catture nelle {length} semimosse successive è '
                                f'{observed:+d} contro {alternative:+d} per il {color_name(board.turn)}.',
                                'matched_reply_window', moves=actual_moves[:length], san=actual_san[:length],
                                condition='Confronto fra le linee mostrate, senza attribuzione causale del punteggio.')
    if outcome:
        result = f'Vince il {color_name(outcome.winner)}.' if outcome.winner is not None else 'Patta.'
        reason = {'CHECKMATE':'Scacco matto', 'STALEMATE':'Stallo', 'INSUFFICIENT_MATERIAL':'Materiale insufficiente',
                  'SEVENTYFIVE_MOVES':'Regola delle 75 mosse', 'FIVEFOLD_REPETITION':'Quinta ripetizione'}[outcome.termination.name]
        add('terminal', 'fact', (), f'{reason}. {result}', 'board_outcome')
        return observations

    legal = list(board.legal_moves)
    castles = [move for move in legal if board.is_castling(move)]
    if castles:
        for move in castles:
            san = board.san(move)
            add('castling', 'legal', (move.from_square, move.to_square), f'{san} è legale per il {color_name(board.turn)}.',
                'legal_castling', moves=(move.uci(),), san=(san,))
    else:
        detail = (' Il re è sotto scacco.' if board.is_check() else
                  ' Mancano i diritti di arrocco.' if not board.has_castling_rights(board.turn) else
                  ' Il percorso non è libero o una casa necessaria è sotto attacco.')
        add('castling', 'fact', (board.king(board.turn),), f'Il {color_name(board.turn)} non può arroccare.{detail}', 'legal_castling')

    if board.is_check():
        add('check', 'fact', (board.king(board.turn), *board.checkers()),
            f'Il re del {color_name(board.turn)} è sotto scacco.', 'checkers')

    for move in legal:
        piece = board.piece_at(move.from_square)
        san = board.san(move)
        victim = board.piece_at(move.to_square)
        if board.is_en_passant(move):
            victim = chess.Piece(chess.PAWN, not board.turn)
        squares = (move.from_square, move.to_square)
        if san.endswith('#'):
            add('mate_in_one', 'legal', squares, f'{san} è matto in una mossa.', 'legal_replay', moves=(move.uci(),), san=(san,))
        if victim and victim.color != board.turn:
            add('capture', 'legal', squares, f'{san} è una cattura legale in {chess.square_name(move.to_square)} ({NAMES[victim.symbol().lower()]}).',
                'legal_capture', moves=(move.uci(),), san=(san,), condition='La legalità della cattura non dimostra un guadagno netto.')
        if piece.piece_type in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN, chess.PAWN):
            old_targets = board.attacks(move.from_square)
            after = board.copy(stack=False)
            after.push(move)
            targets = [s for s in after.attacks(move.to_square)
                       if (target := after.piece_at(s)) and target.color == after.turn and
                       (target.piece_type == chess.KING or VALUES[target.piece_type] > VALUES[piece.piece_type])]
            if len(targets) >= 2 and any(s not in old_targets for s in targets):
                names = ', '.join(map(chess.square_name, targets))
                add('fork', 'geometry', (*squares, *targets), f'Con {san} lo stesso pezzo attaccherebbe {names}.',
                    'fork_after_legal_move', moves=(move.uci(),), san=(san,), condition='Verificare se l’avversario può catturare il pezzo o difendere entrambi i bersagli.')

    lines = [(line, False) for line in packet.alternatives]
    if alternate:
        lines.extend((line, True) for line in alternate.alternatives)
    for line, asked in lines:
        move = chess.Move.from_uci(line.root_move_uci)
        squares = (move.from_square, move.to_square)
        prefix = 'Alternativa richiesta' if asked else 'Migliore candidata' if line.rank == 1 else f'Alternativa {line.rank}'
        add('asked_line' if asked else 'engine_line', 'engine', squares,
            f'{prefix} di Stockfish: {" ".join(line.san[:4])}. Valutazione {score_text(line.score)}, profondità {line.depth}.',
            'legal_stockfish_pv', moves=line.moves_uci, san=line.san)
        material_delta = capture_balance(board, line.moves_uci[:3], board.turn)
        if material_delta:
            side = color_name(board.turn if material_delta > 0 else not board.turn)
            add('line_material', 'engine', squares,
                f'Nella linea {" ".join(line.san[:3])} il {side} guadagna {abs(material_delta)} punti da catture.',
                'pv_capture_balance', moves=line.moves_uci[:3], san=line.san[:3],
                condition='Saldo nella singola linea; non dimostra un guadagno forzato.')

    for square, piece in board.piece_map().items():
        name = chess.square_name(square)
        if board.is_pinned(piece.color, square):
            add('absolute_pin', 'geometry', (square, board.king(piece.color)),
                f'Inchiodatura al re: {NAMES[piece.symbol().lower()]} in {name}.',
                'absolute_pin', condition='Le mosse lungo il raggio possono essere legali.')
        if piece.piece_type != chess.KING and (attackers := board.attackers(not piece.color, square)):
            defended = bool(board.attackers(piece.color, square))
            add('attacked' if defended else 'undefended', 'geometry', (square, *attackers),
                f'Pezzo attaccato in {name}: {NAMES[piece.symbol().lower()]}' +
                (' con difese geometriche.' if defended else ' senza difese geometriche.'),
                'attack_map', condition='Verificare turno, inchiodature e catture legali.')
        if piece.piece_type in (chess.BISHOP, chess.ROOK, chess.QUEEN):
            for direction in bishop_rook_rays(piece.piece_type):
                ray = ray_pieces(board, square, direction)
                if len(ray) < 2:
                    continue
                (first_sq, first), (second_sq, second) = ray[:2]
                if first.color != piece.color != second.color and first.color == second.color:
                    first_value = 100 if first.piece_type == chess.KING else VALUES[first.piece_type]
                    second_value = 100 if second.piece_type == chess.KING else VALUES[second.piece_type]
                    if first_value > second_value and 0 < second_value and second.piece_type != chess.PAWN:
                        add('skewer', 'geometry', (square, first_sq, second_sq), 'Allineamento da infilata: il bersaglio più prezioso è davanti.',
                            'slider_ray', condition='L’allineamento non dimostra una cattura forzata.')
                    if first.piece_type != chess.KING and first_value < second_value and second.piece_type != chess.KING:
                        add('relative_pin', 'geometry', (square, first_sq, second_sq), 'Inchiodatura relativa a un pezzo di maggior valore.',
                            'slider_ray', condition='Il pezzo inchiodato può muoversi legalmente.')
                elif first.color == piece.color and second.color != piece.color and piece.color == board.turn:
                    for move in legal:
                        if move.from_square != first_sq:
                            continue
                        after = board.copy(stack=False)
                        san = board.san(move)
                        after.push(move)
                        if after.piece_at(second_sq) == second and second_sq in after.attacks(square):
                            add('discovered_attack', 'geometry', (square, first_sq, second_sq),
                                f'{san} apre un attacco del pezzo in {name}.', 'legal_move_and_ray',
                                moves=(move.uci(),), san=(san,), condition='Conseguenza geometrica della mossa; risposta avversaria aperta.')
                            if any(
                                (target := after.piece_at(sq)) and target.color != piece.color and sq != second_sq
                                for sq in after.attacks(move.to_square) & ~board.attacks(move.from_square)
                            ):
                                add('double_attack', 'geometry', (move.to_square, second_sq), f'{san} crea due attacchi distinti.',
                                    'legal_move_and_attacks', moves=(move.uci(),), san=(san,),
                                    condition='Verificare catture e risposte legali.')

    for side in (board.turn, not board.turn):
        name = color_name(side)
        pawns = board.pieces(chess.PAWN, side)
        enemy_pawns = board.pieces(chess.PAWN, not side)
        king = board.king(side)
        home = chess.BB_RANK_1 if side else chess.BB_RANK_8
        minors = board.pieces(chess.KNIGHT, side) | board.pieces(chess.BISHOP, side)
        add('center', 'heuristic', CENTER, f'{name}: {sum(bool(board.attackers(side, s)) for s in CENTER)} case centrali attaccate.',
            'center_attack_map', condition='Controllo geometrico')
        add('development', 'heuristic', tuple(minors & home), f'{name}: {len(minors & home)} pezzi leggeri sulla traversa di partenza.',
            'home_rank_minors', condition='Indicatore utile soprattutto in apertura.')
        add('king_safety', 'heuristic', (king,), f'Attacchi intorno al re del {name}: '
            f'{sum(bool(board.attackers(not side, s)) for s in board.attacks(king))} case adiacenti.',
            'king_ring', condition='Pressione geometrica, non giudizio sulla sicurezza.')
        active = sum(len(board.attacks(s) & ~board.occupied_co[side]) for s in minors)
        add('activity', 'heuristic', tuple(minors), f'{name}: {active} destinazioni geometriche dei pezzi leggeri.',
            'piece_activity', condition='Include case condivise e mosse potenzialmente illegali.')
        for sq in pawns:
            file = chess.square_file(sq)
            adjacent = {f for f in (file-1, file+1) if 0 <= f < 8}
            if not any(chess.square_file(other) in adjacent for other in pawns):
                add('isolated_pawn', 'fact', (sq,), f'Pedone isolato in {chess.square_name(sq)}.', 'pawn_files')
            ahead = lambda s: (s > sq if side else s < sq) and chess.square_rank(s) != chess.square_rank(sq)
            if not any(chess.square_file(s) in adjacent | {file} and ahead(s) for s in enemy_pawns):
                add('passed_pawn', 'fact', (sq,), f'Pedone passato in {chess.square_name(sq)}.', 'opposing_pawn_files')
        for file in range(8):
            own = tuple(pawns & chess.BB_FILES[file])
            opposing = enemy_pawns & chess.BB_FILES[file]
            if len(own) >= 2:
                add('doubled_pawns', 'fact', own, f'Pedoni doppiati del {name} sulla colonna {chess.FILE_NAMES[file]}.', 'pawn_files')
            if not own:
                rook = tuple(board.pieces(chess.ROOK, side) & chess.BB_FILES[file])
                if rook:
                    label = 'semiaperta' if opposing else 'aperta'
                    add('rook_file', 'fact', rook, f'Torre del {name} su colonna {label} {chess.FILE_NAMES[file]}.', 'pawn_files')

    material = sum(VALUES[p.piece_type] * (1 if p.color else -1) for p in board.piece_map().values())
    add('material', 'fact', (), f'Saldo del materiale per il Bianco: {material:+d} punti.', 'piece_count',
        condition='Valori convenzionali dei pezzi.')
    add('mobility', 'fact', (), f'{color_name(board.turn)}: {board.legal_moves.count()} mosse legali.', 'legal_move_count')
    return observations


def bishop_rook_rays(piece_type):
    for df in (-1, 0, 1):
        for dr in (-1, 0, 1):
            if (df or dr) and (piece_type == chess.QUEEN or (bool(df and dr) == (piece_type == chess.BISHOP))):
                yield df, dr


def ray_pieces(board, square, direction):
    file, rank = chess.square_file(square), chess.square_rank(square)
    df, dr = direction
    result = []
    for distance in range(1, 8):
        f, r = file + distance*df, rank + distance*dr
        if not (0 <= f < 8 and 0 <= r < 8):
            break
        target = chess.square(f, r)
        if piece := board.piece_at(target):
            result.append((target, piece))
            if len(result) == 2:
                break
    return result
