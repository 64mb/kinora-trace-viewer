<script setup lang="ts">
import type { ReportTrace, TraceReport } from '../report'
import { Button } from '@kinora/ui/button'
import { ChevronRight, FileArchive, Loader2, X } from '@lucide/vue'
import TextTooltip from './TextTooltip.vue'

defineProps<{
  report: TraceReport
  opening: ReportTrace | null
  error: string
}>()

defineEmits<{
  open: [trace: ReportTrace]
  close: []
}>()
</script>

<template>
  <div class="min-h-0 overflow-auto px-4 py-8">
    <section class="mx-auto max-w-3xl overflow-hidden rounded-lg border border-border bg-card" aria-labelledby="report-traces-title">
      <header class="flex items-center gap-2 border-b border-border px-3 py-1.5">
        <h1 id="report-traces-title" class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Traces
        </h1>
        <span class="font-mono text-[11px] text-muted-foreground/70">{{ report.traces.length }}</span>
        <Button
          class="ml-auto text-muted-foreground"
          variant="ghost"
          size="icon-sm"
          aria-label="Close trace list"
          @click="$emit('close')"
        >
          <X class="size-4" />
        </Button>
      </header>
      <p v-if="error" role="alert" class="border-b border-fail/30 bg-fail/5 px-3 py-2 text-sm text-fail">
        {{ error }}
      </p>
      <ul v-if="report.traces.length" aria-labelledby="report-traces-title" class="divide-y divide-border">
        <li v-for="(trace, index) in report.traces" :key="index">
          <button
            type="button"
            class="group flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-[13px] text-foreground/80 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-wait"
            :disabled="opening !== null"
            @click="$emit('open', trace)"
          >
            <Loader2 v-if="opening === trace" class="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            <FileArchive v-else class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span class="flex min-w-0 flex-1 flex-col">
              <TextTooltip :text="trace.title" class="min-w-0">{{ trace.title }}</TextTooltip>
              <span v-if="trace.detail" class="truncate text-[11px] text-muted-foreground" :title="trace.detail">{{ trace.detail }}</span>
            </span>
            <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <p v-else class="p-6 text-center text-sm text-muted-foreground">
        No traces in this report.
      </p>
    </section>
  </div>
</template>
