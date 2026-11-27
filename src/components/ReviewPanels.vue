<template>
  <div class="grid grid-cols-1 gap-4">
    <section
      class="rounded-xl border border-slate-200 border-t-[3px] border-t-cyan-800 bg-white p-4 shadow-sm sm:p-5"
      aria-labelledby="recommendation-title"
    >
      <div class="mb-4 flex items-start justify-between gap-3">
        <div>
          <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            Review outcome
          </p>
          <h2 id="recommendation-title" class="text-base font-bold tracking-tight text-slate-900">
            Synthetic recommendation
          </h2>
        </div>
        <span class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-sm font-extrabold tracking-wider text-emerald-900">
          ASK
        </span>
      </div>
      <h3 class="mb-1.5 text-base font-bold text-slate-800">Request the missing context</h3>
      <p class="mb-4 text-sm leading-6 text-slate-600">
        This illustrative example is incomplete. It demonstrates a recommendation
        label, not an action or clinical assessment.
      </p>
      <div class="flex flex-wrap gap-2" aria-label="Recommendation labels">
        <span class="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900">Ask</span>
        <span class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">Commit</span>
        <span class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">Abstain</span>
        <span class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">Escalate</span>
      </div>
      <p class="mb-0 mt-4 text-xs text-slate-500">Labels only · no option has been executed.</p>
    </section>

    <section
      class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      aria-labelledby="evidence-title"
    >
      <div class="mb-4">
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          Context
        </p>
        <h2 id="evidence-title" class="text-base font-bold tracking-tight text-slate-900">
          Evidence &amp; missing information
        </h2>
      </div>
      <dl class="divide-y divide-slate-100">
        <div class="flex justify-between gap-4 py-3 first:pt-0">
          <dt class="text-sm text-slate-600">Referral question</dt>
          <dd class="m-0 text-right text-sm font-semibold text-amber-800">Not supplied</dd>
        </div>
        <div class="flex justify-between gap-4 py-3">
          <dt class="text-sm text-slate-600">Supporting details</dt>
          <dd class="m-0 text-right text-sm font-semibold text-slate-700">Not included</dd>
        </div>
        <div class="flex justify-between gap-4 py-3 last:pb-0">
          <dt class="text-sm text-slate-600">Data source</dt>
          <dd class="m-0 text-right text-sm font-semibold text-slate-700">Synthetic fixture</dd>
        </div>
      </dl>
      <p class="mb-0 mt-4 text-xs text-slate-500">
        No real patient record or live evidence is loaded.
      </p>
    </section>
  </div>
</template>
