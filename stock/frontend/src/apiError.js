// Storage (FastAPI) puts its error reason in `detail`. A 422 validation error
// has an array there instead, which is not fit for a toast.
export function apiErrorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

// Storage reports "nothing in stock" as a 400 whose detail names the product by
// id ("No stock available for product 7"), which reads badly in a toast. Name
// the product instead.
export function consumeScanErrorText(err, product, fallback = 'Failed to consume.') {
  if (err?.response?.status === 400) {
    return `${product?.name || 'This product'}: none in stock`;
  }
  return apiErrorText(err, fallback);
}
