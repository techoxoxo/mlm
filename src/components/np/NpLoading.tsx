import { Skeleton, SkeletonCard, SkeletonStatCard, SkeletonTable } from "@/components/Skeleton";

/** Shimmer shown while a new-plan page loads. `kind` picks the closest page shape. */
export function NpLoading({ kind = "list" }: { kind?: "overview" | "list" | "tree" | "form" | "member" }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }} aria-busy="true" aria-label="Loading">
      {(kind === "overview" || kind === "member") && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 14 }}>
          <SkeletonStatCard /><SkeletonStatCard /><SkeletonStatCard /><SkeletonStatCard />
        </div>
      )}
      {kind === "member" && (
        <SkeletonCard>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
            <Skeleton w={260} h={260} r={999} />
            <Skeleton w={200} h={16} r={8} />
          </div>
        </SkeletonCard>
      )}
      {kind === "tree" && (
        <SkeletonCard>
          <Skeleton w="22%" h={18} r={8} style={{ marginBottom: 14 }} />
          <Skeleton w="100%" h={40} r={10} style={{ marginBottom: 20 }} />
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 24 }}><Skeleton w={170} h={74} r={14} /></div>
          <div style={{ display: "flex", justifyContent: "center", gap: 18, flexWrap: "wrap" }}>
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} w={170} h={74} r={14} />)}
          </div>
        </SkeletonCard>
      )}
      {kind === "form" && (
        <SkeletonCard>
          <Skeleton w="28%" h={18} r={8} style={{ marginBottom: 16 }} />
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} w="100%" h={42} r={10} style={{ marginBottom: 12 }} />)}
          <Skeleton w={140} h={40} r={10} />
        </SkeletonCard>
      )}
      {(kind === "overview" || kind === "list" || kind === "member") && (
        <SkeletonCard>
          <Skeleton w="25%" h={18} r={8} style={{ marginBottom: 16 }} />
          <SkeletonTable rows={6} cols={5} />
        </SkeletonCard>
      )}
    </div>
  );
}
