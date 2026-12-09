"use client";

import { cn } from "@/lib/utils";
import {
  BLANK,
  MAX_STEPS,
  Machine,
  parseProgram,
  TAPE_PAD,
  type Program,
  type ProgramError,
  type Rule,
  type Snapshot,
} from "@/lib/turing-machine";
import { SAMPLES } from "@/lib/samples";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import {
  CircleCheck,
  CircleX,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  TriangleAlert,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type UIEvent,
} from "react";

const MIN_DELAY_MS = 40;
const MAX_DELAY_MS = 1000;

/* Ячейка ленты 44px (h-11 w-11) + зазор 8px (gap-2): указатель каретки
   центрируется над активной ячейкой арифметикой в пикселях. */
const CELL_PX = 44;
const GAP_PX = 8;

const STATUS_META: Record<
  Snapshot["status"],
  { label: string; className: string; icon: React.ReactNode }
> = {
  running: {
    label: "Выполняется",
    className: "bg-secondary text-secondary-foreground",
    icon: null,
  },
  accepted: {
    label: "Принято",
    className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    icon: <CircleCheck className="h-3.5 w-3.5" />,
  },
  rejected: {
    label: "Отклонено",
    className: "bg-red-500/15 text-red-600 dark:text-red-400",
    icon: <CircleX className="h-3.5 w-3.5" />,
  },
  halted: {
    label: "Останов",
    className: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    icon: <TriangleAlert className="h-3.5 w-3.5" />,
  },
};

const DIRECTION_LABEL: Record<Rule["direction"], string> = {
  l: "← влево",
  r: "вправо →",
  s: "· на месте",
};

function TapeCell({
  symbol,
  active,
  justWritten,
}: {
  symbol: string;
  active: boolean;
  justWritten: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border font-mono text-lg transition-colors duration-150",
        active
          ? "border-primary bg-primary font-semibold text-primary-foreground"
          : justWritten
            ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
            : symbol === BLANK
              ? "border-dashed text-muted-foreground/50"
              : "bg-card text-foreground"
      )}
    >
      {symbol === BLANK ? "" : symbol}
    </div>
  );
}

function RuleText({ rule }: { rule: Rule }) {
  return (
    <code className="font-mono">
      {rule.state} {rule.read} → {rule.write} {DIRECTION_LABEL[rule.direction]}{" "}
      {rule.nextState}
    </code>
  );
}

export function TuringSimulator() {
  const [source, setSource] = useState(SAMPLES[0].source);
  const [speed, setSpeed] = useState([6]);
  const [flashId, setFlashId] = useState<string | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    },
    []
  );

  const handleSample = (id: string) => {
    const sample = SAMPLES.find((s) => s.id === id);
    if (!sample) return;
    setSource(sample.source);
    setFlashId(id);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashId(null), 900);
  };

  /* Рабочая область (машина, снимок, таймеры) живёт в дочернем компоненте
     с key={source}: новая программа создаёт свежую машину без эффектов. */
  return (
    <SimulatorWorkspace
      key={source}
      source={source}
      onSourceChange={setSource}
      speed={speed}
      onSpeedChange={setSpeed}
      flashId={flashId}
      onSample={handleSample}
    />
  );
}

function SimulatorWorkspace({
  source,
  onSourceChange,
  speed,
  onSpeedChange,
  flashId,
  onSample,
}: {
  source: string;
  onSourceChange: (value: string) => void;
  speed: number[];
  onSpeedChange: (value: number[]) => void;
  flashId: string | null;
  onSample: (id: string) => void;
}) {
  const { program, errors } = useMemo(() => parseProgram(source), [source]);
  const [snap, setSnap] = useState<Snapshot | null>(null);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ProgramCard
        source={source}
        onSourceChange={onSourceChange}
        errors={errors}
        activeLine={snap?.activeRule?.line ?? null}
        lastLine={snap?.lastRule?.line ?? null}
        flashId={flashId}
        onSample={onSample}
      />
      {program ? (
        <MachineCard
          program={program}
          speed={speed}
          onSpeedChange={onSpeedChange}
          onSnapChange={setSnap}
        />
      ) : (
        <Card>
          <CardHeader>
            <div className="space-y-1.5">
              <CardTitle>Машина</CardTitle>
              <CardDescription>
                Лента, каретка и текущее состояние.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              Исправьте ошибки в программе, чтобы запустить машину
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ProgramCard({
  source,
  onSourceChange,
  errors,
  activeLine,
  lastLine,
  flashId,
  onSample,
}: {
  source: string;
  onSourceChange: (value: string) => void;
  errors: ProgramError[];
  activeLine: number | null;
  lastLine: number | null;
  flashId: string | null;
  onSample: (id: string) => void;
}) {
  const lines = useMemo(() => source.split("\n"), [source]);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const handleScroll = (event: UIEvent<HTMLTextAreaElement>) => {
    if (gutterRef.current) {
      gutterRef.current.style.transform = `translateY(${-event.currentTarget.scrollTop}px)`;
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Программа</CardTitle>
            <CardDescription>
              Первая строка — начальная лента, дальше правила.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.map((sample) => (
              <Button
                key={sample.id}
                type="button"
                variant={flashId === sample.id ? "default" : "outline"}
                size="sm"
                onClick={() => onSample(sample.id)}
                title={sample.description}
              >
                {sample.title}
                {flashId === sample.id && (
                  <CircleCheck className="h-3.5 w-3.5" />
                )}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="relative">
          {/* Номера строк: сдвиг повторяет вертикальную прокрутку поля */}
          <div
            aria-hidden
            className="absolute inset-y-0 left-0 z-10 w-10 overflow-hidden rounded-l-md border-r bg-muted/50"
          >
            <div ref={gutterRef} className="pt-3">
              {lines.map((_, index) => {
                const isActive = activeLine === index;
                const isLast = lastLine === index;
                return (
                  <div
                    key={index}
                    className={cn(
                      "flex h-6 items-center justify-end pr-2 font-mono text-xs leading-6",
                      isActive
                        ? "bg-primary/15 font-semibold text-primary"
                        : isLast
                          ? "bg-muted font-semibold text-foreground/70"
                          : "text-muted-foreground/60"
                    )}
                  >
                    {index + 1}
                  </div>
                );
              })}
            </div>
          </div>
          <Textarea
            value={source}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              onSourceChange(event.target.value)
            }
            onScroll={handleScroll}
            wrap="off"
            spellCheck={false}
            aria-label="Программа машины Тьюринга"
            className="h-64 resize-none whitespace-pre overflow-auto py-3 pl-12 font-mono text-sm leading-6"
          />
        </div>

        {errors.length > 0 && (
          <ul className="space-y-1.5" aria-live="polite">
            {errors.slice(0, 4).map((error, i) => (
              <li
                key={`${error.line}-${i}`}
                className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400"
              >
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Строка {error.line + 1}: {error.message}
                </span>
              </li>
            ))}
            {errors.length > 4 && (
              <li className="text-sm text-muted-foreground">
                …и ещё {errors.length - 4}
              </li>
            )}
          </ul>
        )}

        <details className="rounded-lg border bg-muted/30 text-sm">
          <summary className="cursor-pointer px-4 py-3 font-medium">
            Формат программы
          </summary>
          <div className="space-y-2 px-4 pb-4 text-muted-foreground">
            <p>
              <code className="font-mono text-foreground">
                состояние символ_чтения символ_записи направление
                новое_состояние
              </code>
            </p>
            <p>
              Направления:{" "}
              <code className="font-mono text-foreground">l</code> — влево,{" "}
              <code className="font-mono text-foreground">r</code> — вправо,{" "}
              <code className="font-mono text-foreground">s</code> — на месте.
              Пустой символ —{" "}
              <code className="font-mono text-foreground">_</code>.
            </p>
            <p>
              Строка{" "}
              <code className="font-mono text-foreground">
                accept q4 q5
              </code>{" "}
              задаёт принимающие состояния. Без подходящего правила машина
              останавливается.
            </p>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

function MachineCard({
  program,
  speed,
  onSpeedChange,
  onSnapChange,
}: {
  program: Program;
  speed: number[];
  onSpeedChange: (value: number[]) => void;
  onSnapChange: (snapshot: Snapshot) => void;
}) {
  // Машина создаётся один раз на монтирование; новая программа = новый key.
  const [machine] = useState(() => new Machine(program));
  const [snap, setSnap] = useState<Snapshot>(() => machine.snapshot);
  const [playing, setPlaying] = useState(false);

  const delay = useMemo(
    () => MAX_DELAY_MS - (speed[0] / 10) * (MAX_DELAY_MS - MIN_DELAY_MS),
    [speed]
  );

  const publish = useCallback(
    (snapshot: Snapshot) => {
      setSnap(snapshot);
      onSnapChange(snapshot);
    },
    [onSnapChange]
  );

  const advance = useCallback((): boolean => {
    const alive = machine.step();
    publish(machine.snapshot);
    return alive;
  }, [machine, publish]);

  // Игровой цикл: скорость меняется на ходу, интервал пересоздаётся.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (!advance()) setPlaying(false);
    }, delay);
    return () => clearInterval(id);
  }, [playing, delay, advance]);

  const statusMeta = STATUS_META[snap.status];
  const machineStopped = snap.status !== "running";

  // Окно ленты вокруг каретки на абсолютных координатах.
  const tapeCells: string[] = [];
  for (let i = snap.head - TAPE_PAD; i <= snap.head + TAPE_PAD; i++) {
    tapeCells.push(snap.tape.get(i) ?? BLANK);
  }
  const startIndex = snap.head - TAPE_PAD;
  const writtenIndex = snap.lastWrite.size
    ? [...snap.lastWrite.keys()][0]
    : null;
  const writtenPos =
    writtenIndex !== null && startIndex <= writtenIndex
      ? writtenIndex - startIndex
      : null;
  const nextRule = snap.activeRule;

  const handleStep = () => {
    setPlaying(false);
    advance();
  };

  const handleRunAll = () => {
    setPlaying(false);
    machine.run();
    publish(machine.snapshot);
  };

  const handleReset = () => {
    setPlaying(false);
    machine.reset();
    publish(machine.snapshot);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Машина</CardTitle>
            <CardDescription>
              Лента, каретка и текущее состояние.
            </CardDescription>
          </div>
          <Badge
            className={cn("gap-1", statusMeta.className)}
            aria-live="polite"
          >
            {statusMeta.icon}
            {statusMeta.label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Лента */}
        <div className="relative overflow-x-auto pb-1 pt-5">
          {/* Указатель каретки над активной ячейкой */}
          <div
            className="pointer-events-none absolute top-0 z-10 h-2"
            style={{
              left: `calc(${TAPE_PAD} * ${CELL_PX + GAP_PX}px + ${
                CELL_PX / 2
              }px - 6px)`,
            }}
          >
            <div className="h-0 w-0 border-x-[6px] border-t-[8px] border-x-transparent border-t-primary" />
          </div>
          <div className="flex w-max gap-2">
            {tapeCells.map((symbol, i) => (
              <TapeCell
                key={startIndex + i}
                symbol={symbol}
                active={i === TAPE_PAD}
                justWritten={writtenPos === i && i !== TAPE_PAD}
              />
            ))}
          </div>
        </div>

        {/* Состояние и шаги */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">Состояние: {snap.state}</Badge>
          <Badge variant="outline">
            Шаг: {snap.step.toLocaleString("ru-RU")}
            {snap.step >= MAX_STEPS ? " (лимит)" : ""}
          </Badge>
        </div>

        {/* Что делает машина */}
        <div
          className="min-h-[2.25rem] rounded-lg border bg-muted/30 px-3 py-2 text-sm"
          aria-live="polite"
        >
          {machineStopped ? (
            <span className="text-muted-foreground">
              Машина остановилась. Нажмите «Сброс» или измените программу.
            </span>
          ) : nextRule ? (
            <span className="text-muted-foreground">
              Под кареткой: <RuleText rule={nextRule} />
            </span>
          ) : (
            <span className="text-muted-foreground">
              Для пары «{snap.state} {snap.tape.get(snap.head) ?? BLANK}» нет
              правила — машина остановится.
            </span>
          )}
        </div>

        {/* Управление */}
        <div className="flex flex-wrap items-center gap-2">
          {playing ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPlaying(false)}
              className="gap-2"
            >
              <Pause className="h-4 w-4" />
              Пауза
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => setPlaying(true)}
              disabled={machineStopped}
              className="gap-2"
            >
              <Play className="h-4 w-4" />
              Запустить
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={handleStep}
            disabled={machineStopped || playing}
            className="gap-2"
          >
            <SkipForward className="h-4 w-4" />
            Шаг
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleRunAll}
            disabled={machineStopped || playing}
            className="gap-2"
          >
            <Square className="h-4 w-4" />
            До конца
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleReset}
            className="gap-2"
          >
            <RotateCcw className="h-4 w-4" />
            Сброс
          </Button>
        </div>

        {/* Скорость */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Скорость</span>
            <span className="font-mono text-xs text-muted-foreground">
              {speed[0]}/10
            </span>
          </div>
          <Slider
            value={speed}
            onValueChange={onSpeedChange}
            min={1}
            max={10}
            step={1}
            aria-label="Скорость выполнения"
          />
        </div>

        {/* Применённое правило */}
        {snap.lastRule ? (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="mb-1 text-xs text-muted-foreground">
              Последнее правило (строка {snap.lastRule.line + 1}):
            </div>
            <RuleText rule={snap.lastRule} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Правила пока не применялись — запустите машину или сделайте шаг.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
