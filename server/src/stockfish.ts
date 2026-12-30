import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import type { EngineScore } from '../../shared/api.ts';
import { ServiceError } from './errors.ts';
import { createSerialQueue } from './serial.ts';

const STARTUP_TIMEOUT_MS = 20_000;

export interface Analysis {
  depth: number;
  lines: { score: EngineScore; uciMoves: string[] }[];
}

export interface AnalysisLimits {
  depth: number;
  /** Stops here even if the depth has not been reached. */
  milliseconds: number;
}

export interface Engine {
  analyze(fen: string, lines: number, signal: AbortSignal): Promise<Analysis>;
  close(): void;
}

interface Info {
  depth: number;
  line: number;
  score: EngineScore;
  uciMoves: string[];
}

/** Reads a UCI `info` line. Scores stay relative to the side to move. */
export function parseInfo(text: string): Info | undefined {
  const match =
    /^info .*?\bdepth (\d+) .*?\bmultipv (\d+) .*?\bscore (cp|mate) (-?\d+)\b(?! (?:lower|upper)bound).*? pv (.+)$/.exec(
      text,
    );
  if (!match) return undefined;
  const [, depth, line, unit, value, pv] = match;
  return {
    depth: Number(depth),
    line: Number(line),
    score: unit === 'mate' ? { mate: Number(value) } : { cp: Number(value) },
    uciMoves: pv!.trim().split(' '),
  };
}

export function fromWhite(score: EngineScore, blackToMove: boolean): EngineScore {
  if (!blackToMove) return score;
  // Adding 0 turns -0 into 0.
  return 'mate' in score ? { mate: -score.mate } : { cp: -score.cp + 0 };
}

/**
 * Runs one Stockfish process, started on first use and restarted after a crash.
 * Uses the bundled WebAssembly build unless given the path of a native one.
 */
export function createStockfish(limits: AnalysisLimits, binaryPath?: string): Engine {
  const enqueue = createSerialQueue();
  let running: Promise<UciProcess> | undefined;

  function start(): Promise<UciProcess> {
    const started = UciProcess.start(binaryPath);
    running = started;
    const forget = () => {
      if (running === started) running = undefined;
    };
    started.then((process) => process.exited.then(forget), forget);
    return started;
  }

  return {
    analyze: (fen, lines, signal) =>
      enqueue(async () => (await (running ?? start())).analyze(fen, lines, limits, signal), signal),
    close() {
      running?.then((process) => process.kill()).catch(() => {});
      running = undefined;
    },
  };
}

class UciProcess {
  readonly exited: Promise<void>;
  readonly #child: ChildProcessWithoutNullStreams;
  #onLine: (line: string) => void = () => {};

  private constructor(binaryPath: string | undefined) {
    const [command, args] = binaryPath
      ? [binaryPath, []]
      : [
          process.execPath,
          [createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js')],
        ];
    const { LICHESS_TOKEN: _, ...env } = process.env;
    this.#child = spawn(command, args, { env });
    this.exited = new Promise((resolve) => {
      this.#child.once('exit', () => resolve());
      this.#child.once('error', () => resolve());
    });
    // Without a listener, writing to a crashed engine would crash the server.
    this.#child.stdin.on('error', () => {});
    this.#child.stderr.resume();
    createInterface({ input: this.#child.stdout }).on('line', (line) => this.#onLine(line));
  }

  static async start(binaryPath: string | undefined): Promise<UciProcess> {
    const engine = new UciProcess(binaryPath);
    const timer = setTimeout(() => engine.kill(), STARTUP_TIMEOUT_MS);
    try {
      await engine.#ask('uci', (line) => line === 'uciok');
      await engine.#ask('isready', (line) => line === 'readyok');
      return engine;
    } finally {
      clearTimeout(timer);
    }
  }

  async analyze(
    fen: string,
    lineCount: number,
    limits: AnalysisLimits,
    signal: AbortSignal,
  ): Promise<Analysis> {
    // The request may have been abandoned while the engine was starting.
    signal.throwIfAborted();
    this.#send(`setoption name MultiPV value ${lineCount}`);
    this.#send(`position fen ${fen}`);
    const stop = () => this.#send('stop');
    signal.addEventListener('abort', stop, { once: true });

    let iteration: Info[] = [];
    let complete: Info[] = [];
    try {
      await this.#ask(`go depth ${limits.depth} movetime ${limits.milliseconds}`, (line) => {
        const info = parseInfo(line);
        if (info) {
          if (info.line === 1) iteration = [];
          if (info.line === iteration.length + 1) iteration.push(info);
          // Keep only full sets, in case the search stops partway through a depth.
          if (iteration.length === lineCount) complete = iteration;
        }
        return line.startsWith('bestmove');
      });
    } finally {
      signal.removeEventListener('abort', stop);
    }
    signal.throwIfAborted();
    if (complete.length === 0) throw engineFailed();

    const blackToMove = fen.split(' ')[1] === 'b';
    return {
      depth: Math.min(...complete.map((info) => info.depth)),
      lines: complete.map(({ score, uciMoves }) => ({
        score: fromWhite(score, blackToMove),
        uciMoves,
      })),
    };
  }

  kill() {
    this.#child.kill();
  }

  #send(command: string) {
    this.#child.stdin.write(`${command}\n`);
  }

  /** Sends a command and waits until `isDone` accepts a line of output. */
  #ask(command: string, isDone: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.#onLine = (line) => {
        if (isDone(line)) resolve();
      };
      void this.exited.then(() => reject(engineFailed()));
      this.#send(command);
    });
  }
}

const engineFailed = () =>
  new ServiceError(
    'engine-failed',
    'Stockfish could not analyze this position. If you set STOCKFISH_PATH, check that it is correct.',
  );
