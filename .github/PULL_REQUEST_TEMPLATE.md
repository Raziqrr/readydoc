## Summary
<!-- Briefly describe what this change does and why. -->

## Checklist
- [ ] All document processing remains 100% browser-local (zero file uploads or external data transmission)
- [ ] No secrets, tokens, API keys, personal emails, or real ID/PII test images committed
- [ ] If routes/tools/guides changed, updated `public/llms.txt` and confirmed `npm run verify:dist` passes (use `--sync-docs` locally if `docs/GROWTH_DISTRIBUTION_KIT.md` exists)
- [ ] `npm run hygiene`, `npm run check`, `npm run test`, and `npm run build` pass locally
