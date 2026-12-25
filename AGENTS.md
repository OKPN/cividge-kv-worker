# Repository Privacy Rules

The repository operator is a regular user of this software, not a public brand identity. Never commit personal or live deployment details to GitHub:

1. **No live deployment configs**: Keep `wrangler.toml` and `HANDOFF.md` untracked (`.gitignore`). Maintain only generic `wrangler.toml.example` templates.
2. **No real domains or relay names**: Use RFC 2606 / example placeholders (`example.com`, `example.org`, `relay-a.pages.dev`, `relay-b.pages.dev`, `your-worker.your-subdomain.workers.dev`) in docs, skills, templates, and tests.
3. **No real uploaded filenames or hashes**: Use generic fixtures such as `sample.webp`, `sample.mp4`, `sample.jpg`.
4. **No local paths or usernames**: Use `<workspace>/cividge` and `<workspace>/cividge-kv-worker` instead of machine-specific paths.
5. **No personal email addresses or secrets**: Never commit tokens, KV/Zone/Account IDs, private keys, or personal email addresses. Use GitHub `noreply` addresses for commits.
