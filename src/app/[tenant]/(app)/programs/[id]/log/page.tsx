import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LoadCalculator, RpeChart } from "@/components/programs/load-calculator";
import { WorkoutLog } from "@/components/programs/workout-log";
import { Card, SectionTitle, TextLink } from "@/components/ui";
import { Weight } from "@/components/unit";
import { requireTenant } from "@/server/auth/session";
import { currentE1rms, getProgramLogs } from "@/server/logs/queries";
import { getProgram, programPermissions } from "@/server/programs/queries";
import { currentWeek, programViewInfo } from "@/server/programs/view";

export const metadata: Metadata = { title: "Training log" };

const LIFTS = [
  ["squat", "Squat"],
  ["bench", "Bench"],
  ["deadlift", "Deadlift"],
] as const;

/** Coaches: a client's block with everything they've logged, E1RMs and the load calculator. */
export default async function ProgramLogPage({ params }: PageProps<"/[tenant]/programs/[id]/log">) {
  const { tenant, id } = await params;
  const ctx = await requireTenant(tenant);
  if (!programPermissions(ctx).edit) notFound();
  const found = await getProgram(ctx, id);
  if (!found?.client) notFound();
  const { program: p, client } = found;
  const [info, { logs, checkins }, e1rms] = await Promise.all([
    programViewInfo(ctx, p.content),
    getProgramLogs(ctx, p.id),
    currentE1rms(ctx, client.id),
  ]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <TextLink href={`/${ctx.tenantSlug}/clients/${client.id}?tab=program`}>
        ← {client.firstName} {client.lastName}
      </TextLink>
      <header className="mt-6 mb-8">
        <p className="eyebrow mb-3">
          Training log · {client.firstName} {client.lastName}
        </p>
        <h1 className="display text-5xl">{p.name}</h1>
      </header>
      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <WorkoutLog
            slug={ctx.tenantSlug}
            programId={p.id}
            name={p.name}
            goals={p.goals}
            weeks={p.weeks}
            initialWeek={currentWeek(p.startDate, p.weeks)}
            content={p.content}
            info={info}
            initialLogs={logs}
            initialCheckins={checkins}
            estimates={{}}
            mode="coach"
          />
        </div>
        <aside className="flex flex-col gap-6">
          <Card className="border-primary">
            <SectionTitle>Current E1RMs</SectionTitle>
            <p className="text-muted -mt-2 mb-3 text-xs">
              Coach only. Best of the last two weeks of logged competition lifts; otherwise the
              intake maxes.
            </p>
            <dl className="flex flex-col gap-2">
              {LIFTS.map(([k, label]) => (
                <div key={k} className="flex items-baseline justify-between gap-3">
                  <dt className="font-heading text-sm font-semibold tracking-[0.12em] uppercase">
                    {label}
                  </dt>
                  <dd className="tabular-nums">
                    {e1rms[k] ? (
                      <>
                        <strong>
                          <Weight sbd kg={e1rms[k].kg} />
                        </strong>
                        <span className="text-muted ml-2 text-xs">
                          {e1rms[k].source === "logs" ? `logged ${e1rms[k].date}` : "from intake"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="border-primary">
            <SectionTitle>Prescribed load</SectionTitle>
            <LoadCalculator defaultE1rmKg={e1rms.squat?.kg ?? null} />
          </Card>
          <details className="border-border bg-surface border p-4">
            <summary className="font-heading cursor-pointer text-sm font-semibold tracking-[0.12em] uppercase">
              RPE % chart
            </summary>
            <div className="mt-3">
              <RpeChart />
            </div>
          </details>
        </aside>
      </div>
    </main>
  );
}
