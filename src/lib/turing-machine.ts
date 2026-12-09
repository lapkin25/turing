/**
 * Engine for the reference Turing machine emulator
 * (github.com/lapkin25/turing-machine-simulator, turing_machine.cpp).
 *
 * Program format:
 *   line 1: initial tape, e.g. "111110111"
 *   rules:  state read write direction next_state   (direction: l | r | s)
 *   optional: "accept state1 state2 ..." marks accepting states
 * Blank symbol is "_". Later rules override earlier ones for the same
 * (state, symbol) pair, matching the reference transition tables.
 *
 * Semantics replicated from the C++ original:
 * - The head starts on the first tape cell; the initial state is the state
 *   of the first rule (state id 0 there).
 * - When the head moves left of the first cell, a blank is prepended and the
 *   head sits on that new blank; moving right past the end appends blanks.
 *   We use unbounded absolute coordinates, which is content-equivalent.
 * - No matching rule stops the machine: "rejected" when accept states were
 *   declared, otherwise "halted". Entering an accept state stops it too.
 * - Reading a symbol that appears in no rule at all crashes the original
 *   (std::map::find on end); here it stops the machine gracefully.
 */

export const BLANK = "_";
/** Blank cells shown on each side of the head. */
export const TAPE_PAD = 8;
export const MAX_STEPS = 100_000;

export type Direction = "l" | "r" | "s";

export interface Rule {
  /** Line number in the source (tape line = 0). */
  line: number;
  state: string;
  read: string;
  write: string;
  direction: Direction;
  nextState: string;
}

export interface Program {
  tape: string;
  rules: Rule[];
  acceptStates: string[];
  /** State of the first rule, like state id 0 in the original. */
  initialState: string;
}

export interface ProgramError {
  line: number;
  message: string;
}

export interface ParseResult {
  program: Program | null;
  errors: ProgramError[];
}

export interface Snapshot {
  /** Absolute index -> symbol; absent cells are blank. */
  tape: Map<number, string>;
  /** Absolute head position. */
  head: number;
  state: string;
  step: number;
  status: "running" | "accepted" | "rejected" | "halted";
  /** Rule that applies to the current (state, cell), if any. */
  activeRule: Rule | null;
  /** Rule applied by the previous transition. */
  lastRule: Rule | null;
  /** Cell processed by the previous transition: absolute index -> symbol. */
  lastWrite: Map<number, string>;
}

interface CompiledRule {
  rule: Rule;
  dir: -1 | 0 | 1;
}

export function parseProgram(source: string): ParseResult {
  const errors: ProgramError[] = [];
  const lines = source.split(/\r?\n/);

  let tapeLine = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "") {
      tapeLine = i;
      break;
    }
  }
  if (tapeLine === -1) {
    return {
      program: null,
      errors: [{ line: 0, message: "Первая строка — начальная лента" }],
    };
  }

  const tape = lines[tapeLine].trim().split(/\s+/).join("") || BLANK;
  const rules: Rule[] = [];
  const acceptStates: string[] = [];

  for (let i = tapeLine + 1; i < lines.length; i++) {
    const tokens = lines[i].trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;

    if (tokens[0] === "accept") {
      if (tokens.length < 2) {
        errors.push({ line: i, message: "После accept перечислите состояния" });
      }
      for (const state of tokens.slice(1)) acceptStates.push(state);
      continue;
    }

    if (tokens.length !== 5) {
      errors.push({
        line: i,
        message:
          "Формат правила: состояние символ_чтения символ_записи направление новое_состояние",
      });
      continue;
    }

    const [state, read, write, direction, nextState] = tokens;
    if (!["l", "r", "s"].includes(direction)) {
      errors.push({
        line: i,
        message: `Неизвестное направление «${direction}» — используйте l, r или s`,
      });
      continue;
    }

    rules.push({
      line: i,
      state,
      read,
      write,
      direction: direction as Direction,
      nextState,
    });
  }

  if (rules.length === 0 && errors.length === 0) {
    errors.push({ line: tapeLine, message: "В программе нет ни одного правила" });
  }

  const program: Program = {
    tape,
    rules,
    acceptStates,
    initialState: rules[0]?.state ?? "q0",
  };
  return { program: errors.length === 0 ? program : null, errors };
}

export class Machine {
  private cells: Map<number, string>;
  private pos = 0;
  private state: string;
  private steps = 0;
  private status: Snapshot["status"] = "running";
  private lastRule: Rule | null = null;
  private lastWrite: Map<number, string> = new Map();
  private readonly table: Map<string, CompiledRule>;
  private readonly accepts: Set<string>;
  private readonly hasAccepts: boolean;
  private readonly startCells: Map<number, string>;
  private readonly initialState: string;

  constructor(program: Program) {
    this.table = new Map();
    for (const rule of program.rules) {
      this.table.set(key(rule.state, rule.read), {
        rule,
        dir: rule.direction === "l" ? -1 : rule.direction === "r" ? 1 : 0,
      });
    }
    this.accepts = new Set(program.acceptStates);
    this.hasAccepts = program.acceptStates.length > 0;
    this.startCells = new Map();
    for (let i = 0; i < program.tape.length; i++) {
      this.startCells.set(i, program.tape[i]);
    }
    this.initialState = program.initialState;
    this.state = this.initialState;
    this.cells = new Map(this.startCells);
  }

  get snapshot(): Snapshot {
    return {
      tape: new Map(this.cells),
      head: this.pos,
      state: this.state,
      step: this.steps,
      status: this.status,
      activeRule: this.lookup(this.state, this.cellAt(this.pos))?.rule ?? null,
      lastRule: this.lastRule,
      lastWrite: new Map(this.lastWrite),
    };
  }

  /** Apply one transition. Returns false once the machine has stopped. */
  step(): boolean {
    if (this.status !== "running") return false;
    if (this.steps >= MAX_STEPS) {
      this.status = "halted";
      return false;
    }

    const symbol = this.cellAt(this.pos);
    const compiled = this.lookup(this.state, symbol);
    if (!compiled) {
      this.status = this.hasAccepts ? "rejected" : "halted";
      return false;
    }

    const { rule, dir } = compiled;
    const prevPos = this.pos;
    this.cells.set(prevPos, rule.write);
    this.state = rule.nextState;
    this.pos += dir;

    this.lastRule = rule;
    this.lastWrite = new Map([[prevPos, rule.write]]);
    this.steps++;

    if (this.accepts.has(this.state)) {
      this.status = "accepted";
      return false;
    }
    return true;
  }

  run(): void {
    while (this.step()) {
      // bounded by MAX_STEPS inside step()
    }
  }

  reset(): void {
    this.cells = new Map(this.startCells);
    this.pos = 0;
    this.state = this.initialState;
    this.steps = 0;
    this.status = "running";
    this.lastRule = null;
    this.lastWrite = new Map();
  }

  /** Fixed-width window around the head for rendering. */
  view(): { cells: string[]; headIndex: number; startIndex: number } {
    const startIndex = this.pos - TAPE_PAD;
    const cells: string[] = [];
    for (let i = startIndex; i <= this.pos + TAPE_PAD; i++) {
      cells.push(this.cellAt(i));
    }
    return { cells, headIndex: TAPE_PAD, startIndex };
  }

  private cellAt(index: number): string {
    return this.cells.get(index) ?? BLANK;
  }

  private lookup(state: string, symbol: string): CompiledRule | undefined {
    return this.table.get(key(state, symbol));
  }
}

function key(state: string, symbol: string): string {
  return `${state}\u0000${symbol}`;
}
