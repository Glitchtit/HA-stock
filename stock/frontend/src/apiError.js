// Storage (FastAPI) puts its error reason in `detail`. A 422 validation error
// has an array there instead, which is not fit for a toast.
export function apiErrorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}
