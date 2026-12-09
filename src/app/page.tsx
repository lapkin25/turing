import { ThemeToggle } from "@/components/theme-toggle";
import { TuringSimulator } from "@/components/turing-simulator";

export default function IndexPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between gap-4 px-4 pb-2 pt-6 sm:px-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Машина Тьюринга
          </h1>
          <p className="text-sm text-muted-foreground">
            Введите программу — машина выполнит её по шагам на ленте.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex-1 px-4 py-4 sm:px-6">
        <TuringSimulator />
      </main>
    </div>
  );
}
