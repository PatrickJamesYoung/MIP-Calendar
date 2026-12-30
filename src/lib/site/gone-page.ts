/**
 * The page shown with a 410 "gone" answer. Self-contained because it is
 * sent from src/proxy.ts, before any React page runs.
 */
export const GONE_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page Removed | Movement Infrastructure Project</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #3d2877; color: #fff; font: 1.125rem/1.6 "Work Sans", system-ui, sans-serif; }
  main { max-width: 36rem; padding: 2rem 1.25rem; }
  h1 { margin: 0 0 1rem; font-size: clamp(2rem, 8vw, 3rem); line-height: 1.1; color: #c2e812; }
  p { margin: 0 0 1.5rem; }
  nav { display: flex; flex-wrap: wrap; gap: .75rem; }
  a { padding: .6rem 1.25rem; border-radius: 999px; background: #c2e812; color: #1b1236; font-weight: 600; text-decoration: none; }
  a:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
</style>
</head>
<body>
<main>
  <h1>This Page Has Been Removed</h1>
  <p>It was part of our old website and is no longer available. These may help instead.</p>
  <nav aria-label="Suggested pages"><a href="/">Home</a><a href="/calendar">Calendar</a><a href="/updates">Updates</a></nav>
</main>
</body>
</html>
`;
