export function progressMonitorHref(sessionId: string): string {
  return `/dashboard/remote/progress?session=${encodeURIComponent(sessionId.trim())}`
}
