# Deploy webhook examples

Use these examples to send successful deployment events to bisibility as
`deploy.completed` timeline signals.

In the app, open **Settings > Developers**, find **Deploy webhooks**, and select
**Add deploy hook**.
Copy the token when it is revealed. The full setup guide is in
[Deploy webhooks](../../docs/api/deploy-webhooks.mdx).

Examples:

- [`generic-curl.sh`](./generic-curl.sh) sends a generic deploy event.
- [`vercel.md`](./vercel.md) shows the project webhook setup.
- [`netlify.md`](./netlify.md) shows the deploy notification setup.
- [`amplify-eventbridge.md`](./amplify-eventbridge.md) shows the EventBridge API
  destination setup.
