import type { ErrorResult, SavedRepertoire } from '../../../shared/api.ts';
import { moveId } from '../core/position.ts';
import { createRepertoire } from '../core/repertoire.ts';
import type { RepertoireEntry, RepertoireStore } from './RepertoireStore.ts';

/** Keeps repertoires in the server's database. */
export class ServerRepertoireStore implements RepertoireStore {
  async list() {
    const saved = (await request('GET', '')) as SavedRepertoire[];
    return saved.map(fromSaved);
  }

  async save(entry: RepertoireEntry) {
    await request('PUT', `/${entry.repertoire.id}`, toSaved(entry));
  }

  async remove(id: string) {
    await request('DELETE', `/${id}`);
  }
}

export function toSaved({ repertoire, exported }: RepertoireEntry): SavedRepertoire {
  const { id, name, side, moves } = repertoire;
  return {
    id,
    name,
    side,
    exported,
    moves: [...moves.values()].map(({ from, to, uci, san }) => ({ from, to, uci, san })),
  };
}

export function fromSaved({ id, name, side, exported, moves }: SavedRepertoire): RepertoireEntry {
  // Every position except the start is reached by a move, so the moves are enough.
  const empty = createRepertoire(name, side);
  const positions = new Set([...empty.positions, ...moves.map((move) => move.to)]);
  const byId = new Map(
    moves.map((move) => {
      const id = moveId(move.from, move.uci);
      return [id, { id, ...move }] as const;
    }),
  );
  return { repertoire: { id, name, side, positions, moves: byId }, exported };
}

async function request(method: string, path: string, body?: SavedRepertoire): Promise<unknown> {
  let response: Response;
  let result: unknown;
  try {
    response = await fetch(`/api/repertoires${path}`, {
      method,
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    result = await response.json();
  } catch {
    // Without a server, the dev proxy answers with something other than JSON.
    throw new Error('The ChessTree server is not answering. Is it running?');
  }
  if (!response.ok) throw new Error((result as ErrorResult).message);
  return result;
}
