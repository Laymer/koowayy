// Some HTTP clients include request headers in Error.message, stack and cause.
// Only the caller's fixed operation label is safe to use in a diagnostic.
export async function privateStep(label, action) {
  try {
    return await action();
  } catch {
    throw new Error(label + ' failed');
  }
}
