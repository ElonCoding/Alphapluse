# Contributing to AlphaPulse

Thank you for helping keep AlphaPulse free, open-source, and scientifically honest.

## Principles

1. **Zero paid API dependencies** for core extension functionality.
2. **No lookahead / leakage:** Only finalized candles may be used for features; all walk-forward splits must purge overlapping label windows.
3. **Abstain rather than guess:** Never fabricate a directional signal on stale or insufficient data.

## Development Workflow

```bash
# Install extension devDependencies
npm --prefix extension install

# Typecheck, test, and build extension
npm run typecheck:ext
npm test
npm run build:ext
```

## Commit Style

Use clear, atomic Conventional Commits (`feat(...)`, `fix(...)`, `docs(...)`, `test(...)`, `chore(...)`).
