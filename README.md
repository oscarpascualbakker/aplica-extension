# Aplica browser extension

Free companion extension for [Aplica](https://aplica.cv). It saves the job offer you are looking
at to your Aplica account, gives you a quick fit check against your profile, hands you the
documents of a prepared application and helps you fill in application forms, without ever
submitting them.

Supported browsers: Chrome, Edge and Firefox, from a single Manifest V3 code base.

How to use it: [aplica.cv/en/extension](https://aplica.cv/en/extension).

## What it does and what it does not do

- It reads a page only when you press the Aplica icon on it, and only that tab. There are no
  content scripts and no host permission is granted on install. The one exception: while the
  panel is open, on the application forms you allowed it to fill in, it checks whether the page
  confirms that your application was sent, and asks before marking it as sent.
- What it reads is shown to you, editable, in the panel. Nothing about the offer is sent to Aplica
  until you press "Save to Aplica".
- To notice when a job board changes its pages, it tells Aplica which job board it read, the
  extension version and whether the job title, company and description were found. Never the
  offer, its link or its address.
- It can receive updated CSS selectors for the job boards from Aplica. They are data, never code,
  and the packaged ones remain the fallback.
- It **never submits an application for you**: it never presses a button, never submits a form
  and never fires Enter. It only writes values into fields, and tests and a check on the
  production bundle enforce it.
- Questions about visa, work permit, sponsorship, nationality, salary, disability, gender, origin,
  race, veteran status, sexual orientation, religion, age, criminal record, relocation,
  availability and notice period are never filled in: they are left empty and marked "Answer this
  yourself".
- It does not spend credits. Paid actions are confirmed on the Aplica website.
- It keeps only the connection token, your account language and a copy of the public job board
  selectors in the browser. Your profile, your answers and your CV only live in memory while they
  are used.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | Access to the current tab when you press the Aplica icon, only until you navigate away. |
| `scripting` | Runs files packaged in the extension in that tab: to read the offer, fill in a form or recognise a confirmation page. |
| `storage` | The connection token, the account language and the job board selectors. |
| `identity` | Opens the Aplica sign-in and approval page to connect the browser. |
| `sidePanel` (Chrome and Edge) | Shows the panel. Firefox uses `sidebar_action`, which needs no permission. |
| Optional host access | Asked only when you press "Fill in this form" (for that application system) or "Allow and read the job posting" (for an Ashby offer embedded in a company's website). Never on install, and you can revoke it at any time. |

Optional host access is limited to these patterns:

| Site | Patterns |
| --- | --- |
| Workday | `*://*.myworkdayjobs.com/*`, `*://*.myworkdaysite.com/*` |
| Greenhouse | `*://boards.greenhouse.io/*`, `*://job-boards.greenhouse.io/*`, `*://job-boards.eu.greenhouse.io/*` |
| Lever | `*://jobs.lever.co/*`, `*://jobs.eu.lever.co/*` |
| SmartRecruiters | `*://jobs.smartrecruiters.com/*` |
| Workable | `*://apply.workable.com/*` |
| Teamtailor | `*://*.teamtailor.com/*` |
| Personio | `*://*.jobs.personio.de/*`, `*://*.jobs.personio.com/*` |
| Ashby (reading only) | `*://jobs.ashbyhq.com/*` |

There is no `externally_connectable`, no mandatory `host_permissions` and no content scripts.

## Connecting your account

The extension connects to your Aplica account with an authorisation code flow with PKCE (`S256`,
with `state`): you sign in and approve on the Aplica website, and the browser gets a token that
only the extension uses. You can disconnect from the panel or from the website at any time.

## Security

See [SECURITY.md](SECURITY.md).

## En español

Extensión gratuita de Aplica para guardar la oferta que estás viendo, ver rápido su encaje con tu
perfil, tener a mano los documentos de una candidatura preparada y ayudarte a rellenar
formularios, sin enviarlos nunca. Solo lee una página cuando pulsas su icono, no gasta créditos y
nunca rellena las preguntas sensibles (visado, salario, discapacidad, origen…): las deja vacías y
marcadas «Contéstalo tú». Cómo se usa: [aplica.cv/es/extension](https://aplica.cv/es/extension).

## Licence

GPL-3.0. See [LICENSE](LICENSE).
