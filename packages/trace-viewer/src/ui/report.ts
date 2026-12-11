export interface ReportTrace {
  title: string
  detail: string
  extract: () => Promise<File>
}

export interface TraceReport {
  name: string
  traces: ReportTrace[]
}

export interface ArchiveLoaderModule {
  createArchiveLoader: (options: {
    showReport: (report: TraceReport | undefined) => void
    loadTrace: (file: File) => Promise<void>
    showError: (message: string) => void
  }) => (file: File) => Promise<void>
}
