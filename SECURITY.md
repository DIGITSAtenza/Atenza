# Security and student privacy

Report suspected exposure, authorization defects or cross-organization access privately. Use **Security → Report a vulnerability** if GitHub offers it. Otherwise contact STR4T-coder privately through the team channel. If you need a contact route, request one without publishing details.

Provide the affected branch and commit, role, synthetic reproduction, expected behavior and redacted observations. Stop if real records appear. Never attach access tokens, reset links, QR codes, GCash evidence or real student details. The lead coordinates access restriction, secret rotation, remediation and retesting. Removing a committed key from the current file does not revoke it.

Keep `.env`, `.env.local`, `.dev.vars`, signing keys and database URLs out of Git. Browser `VITE_` values are visible to users. Only a client publishable key belongs there. Enforce permissions in the database or Worker, including the active organization. Never test against production.
