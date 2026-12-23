/** Sends one sealed problem report. Called only after the person has read it and pressed Send. */
export const sendSealedReport = (signal) => (url, init) => fetch(url, { ...init, signal: AbortSignal.any([init.signal, signal]), redirect: 'error', cache: 'no-store' });
