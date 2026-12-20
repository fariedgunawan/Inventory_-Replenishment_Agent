export function WhatIfPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-[24px] font-bold leading-none tracking-[-0.02em] @3xl:text-[28px]">
              What if
            </h1>
            <span className="rounded-[6px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-2 py-0.5 font-mono text-[11.5px] text-[color:var(--bjork-text-muted)]">
              /what-if
            </span>
          </div>
          <p className="mt-2 text-[13px] text-[color:var(--bjork-text-muted)]">
            Simulasi skenario supplier/permintaan dan optimasi anggaran/ruang.
          </p>
        </div>
      </div>

      <section
        aria-label="What if content"
        className="flex min-h-[360px] flex-1 items-center justify-center rounded-[16px] border border-dashed border-[color:var(--bjork-border-strong)] bg-[var(--bjork-surface)]/60 p-6 text-center"
      >
        <p className="text-[13px] text-[color:var(--bjork-text-muted)]">
          Edit isi halaman <span className="font-medium text-[color:var(--bjork-text)]">What if</span> di{" "}
          <code className="font-mono text-[12px]">src/pages/WhatIfPage.tsx</code>
        </p>
      </section>
    </div>
  );
}

export default WhatIfPage;
